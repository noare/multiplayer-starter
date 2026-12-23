/**
 * GitHub adapter for the team-os git provider.
 *
 * - Reads/writes happen via a token (GITHUB_TOKEN: a fine-grained PAT or a
 *   GitHub App installation token with Contents read/write on the repo).
 * - The real user (from Google OAuth session) is recorded as the commit's
 *   `author` and in the `Author:` trailer of the message; the token's identity
 *   is the committer. Same two-layer audit trail as the GitLab adapter.
 * - With no GITHUB_TOKEN the data operations fall back to the checkout on disk
 *   (`./local`) so the site runs locally without credentials.
 *
 * Env: GITHUB_TOKEN, GITHUB_REPO ("owner/name"), optional GITHUB_API_URL for
 * GitHub Enterprise (default https://api.github.com) and GITHUB_WEB_URL
 * (default https://github.com). Branch: cfg.git.branch (GIT_BRANCH).
 *
 * Endpoints: Git Trees (recursive) for the tree, Contents for directory
 * listings, reads and writes (sha-based conflict check), Commits for history
 * and per-commit diffs, GraphQL for the bulk markdown read.
 */

import { cfg } from '../config';
import { cached, invalidate } from '../cache';
import {
  afterCommit,
  dirKey,
  fetchWithRateLimit,
  fileKey,
  FILE_TTL_MS,
  fullCommitMessage,
  MARKDOWN_KEY,
  MARKDOWN_TTL_MS,
  mutateFileWith,
  TREE_KEY,
  TREE_TTL_MS,
} from './common';
import { localProvider } from './local';
import { RateLimitError } from './types';
import type { Commit, CommitDiff, CommitFileArgs, GitProvider, MutateFileArgs, RepoFile, TreeEntry } from './types';

const API_URL = (process.env.GITHUB_API_URL?.trim() || 'https://api.github.com').replace(/\/$/, '');
const WEB_URL = (process.env.GITHUB_WEB_URL?.trim() || 'https://github.com').replace(/\/$/, '');
const REPO = (process.env.GITHUB_REPO?.trim() ?? '').replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/^\/|\/$/g, '');
const BRANCH = cfg.git.branch;
const TOKEN = process.env.GITHUB_TOKEN?.trim() ?? '';
const API_VERSION = '2022-11-28';

// Aliased `object(expression:)` fields per GraphQL query. Each is a cheap
// non-connection field; 100 keeps a query well under GitHub's node limit and
// one point of rate-limit cost.
const GRAPHQL_BLOBS_PER_REQUEST = 100;
// Per-file REST fallback concurrency when GraphQL is unavailable.
const REST_FALLBACK_CONCURRENCY = 8;
// The Contents API inlines base64 content only up to 1 MB; larger files are
// fetched raw.
const CONTENTS_INLINE_LIMIT = 1_000_000;

export function blobUrl(path: string): string {
  if (!REPO) return ''; // no repo configured (local checkout): no link rather than a broken one
  return `${WEB_URL}/${REPO}/blob/${BRANCH}/${path}`;
}

export function commitsUrl(path: string): string {
  if (!REPO) return '';
  return `${WEB_URL}/${REPO}/commits/${BRANCH}/${path}`;
}

function api(path: string): string {
  return `${API_URL}/repos/${REPO}${path}`;
}

/** Path segments encoded one by one so slashes survive. */
function encodePath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/');
}

function headers(accept = 'application/vnd.github+json'): HeadersInit {
  return {
    Authorization: `Bearer ${TOKEN}`,
    Accept: accept,
    'X-GitHub-Api-Version': API_VERSION,
    'Content-Type': 'application/json',
  };
}

/**
 * GitHub answers a spent primary budget with 403 or 429 and
 * `x-ratelimit-remaining: 0` plus `x-ratelimit-reset` (epoch seconds); a
 * secondary (abuse) limit with 403/429 plus `retry-after`. Every call goes
 * through githubFetch so a short throttle is absorbed with one retry and a
 * long one is reported as a RateLimitError the API routes turn into a 503.
 */
function isThrottled(res: Response): boolean {
  if (res.status !== 403 && res.status !== 429) return false;
  if (res.headers.get('x-ratelimit-remaining') === '0') return true;
  if (res.headers.get('retry-after')) return true;
  return res.status === 429;
}

function retryAfterMs(res: Response): number {
  const retryAfter = Number(res.headers.get('retry-after'));
  if (Number.isFinite(retryAfter) && retryAfter > 0) return retryAfter * 1000;
  const reset = Number(res.headers.get('x-ratelimit-reset'));
  if (Number.isFinite(reset) && reset > 0) return Math.max(1000, reset * 1000 - Date.now());
  return 60_000;
}

async function logRateLimit(res: Response, url: string, attempt: string): Promise<void> {
  const picked: Record<string, string> = {};
  for (const h of ['retry-after', 'x-ratelimit-limit', 'x-ratelimit-remaining', 'x-ratelimit-reset', 'x-ratelimit-resource', 'x-github-request-id']) {
    const v = res.headers.get(h);
    if (v) picked[h] = v;
  }
  const body = (await res.clone().text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200);
  console.warn(`github ${res.status} (${attempt}) ${url.replace(/\?.*$/, '')} headers=${JSON.stringify(picked)} body=${JSON.stringify(body)}`);
}

function githubFetch(url: string, init: RequestInit): Promise<Response> {
  return fetchWithRateLimit(url, init, {
    isThrottled,
    waitMsOf: retryAfterMs,
    makeError: (waitMs) => new RateLimitError(waitMs, 'GitHub'),
    log: (res, attempt) => logRateLimit(res, url, attempt),
  });
}

function basename(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

type GitTreeResponse = {
  sha: string;
  truncated: boolean;
  tree: Array<{ path: string; mode: string; type: 'blob' | 'tree' | 'commit'; sha: string; size?: number }>;
};

/**
 * The entire repo tree in one request (Git Trees API, recursive). GitHub
 * truncates past 100,000 entries / 7 MB; a team-os repo is a few thousand.
 */
async function listTree(): Promise<TreeEntry[]> {
  return cached(TREE_KEY, TREE_TTL_MS, async () => {
    const url = api(`/git/trees/${encodeURIComponent(BRANCH)}?recursive=1`);
    const res = await githubFetch(url, { headers: headers(), cache: 'no-store' });
    if (!res.ok) throw new Error(`GitHub tree fetch failed: ${res.status} ${await res.text()}`);
    const json = (await res.json()) as GitTreeResponse;
    if (json.truncated) console.warn('github: recursive tree was truncated; the nav may be incomplete');
    return json.tree
      .filter((e) => e.type === 'blob' || e.type === 'tree')
      .map((e) => ({ id: e.sha, name: basename(e.path), type: e.type as 'blob' | 'tree', path: e.path, mode: e.mode }));
  });
}

type ContentsEntry = {
  name: string;
  path: string;
  sha: string;
  type: 'file' | 'dir' | 'symlink' | 'submodule';
};

/**
 * Direct children of one directory via the Contents API (one request, up to
 * 1,000 entries). Returns [] for a missing directory.
 */
async function listDir(path: string): Promise<TreeEntry[]> {
  return cached(dirKey(path), TREE_TTL_MS, async () => {
    const url = api(`/contents/${encodePath(path)}?ref=${encodeURIComponent(BRANCH)}`);
    const res = await githubFetch(url, { headers: headers(), cache: 'no-store' });
    if (res.status === 404) return [];
    if (!res.ok) throw new Error(`GitHub dir fetch failed: ${res.status} ${await res.text()}`);
    const json = (await res.json()) as ContentsEntry[] | ContentsEntry;
    if (!Array.isArray(json)) return []; // `path` is a file, not a directory
    return json
      .filter((e) => e.type === 'file' || e.type === 'dir')
      .map((e) => ({
        id: e.sha,
        name: e.name,
        type: e.type === 'dir' ? ('tree' as const) : ('blob' as const),
        path: e.path,
        mode: e.type === 'dir' ? '040000' : '100644',
      }));
  });
}

/**
 * A file's text through Vercel's data cache, shared across function instances and revalidated
 * after `revalidateSeconds`. For read-only surfaces (the Command Center pages) where a minute of
 * staleness is fine and the per-instance cache above is too short-lived to help. Never use for a
 * read that will be written back: there is no sha here, use readFile.
 */
async function readFileTextCached(path: string, revalidateSeconds = 60): Promise<string | null> {
  const url = api(`/contents/${encodePath(path)}?ref=${encodeURIComponent(BRANCH)}`);
  const res = await githubFetch(url, {
    headers: headers('application/vnd.github.raw+json'),
    next: { revalidate: revalidateSeconds, tags: ['repo-file', `repo-file:${path}`] },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub raw fetch failed: ${res.status} ${await res.text()}`);
  return res.text();
}

type CommitResponse = {
  sha: string;
  commit: {
    message: string;
    author: { name: string; email: string; date: string } | null;
    committer: { name: string; email: string; date: string } | null;
  };
};

function toCommit(c: CommitResponse): Commit {
  const author = c.commit.author ?? c.commit.committer;
  return {
    id: c.sha,
    short_id: c.sha.slice(0, 8),
    title: c.commit.message.split('\n')[0] ?? '',
    message: c.commit.message,
    author_name: author?.name ?? '',
    author_email: author?.email ?? '',
    authored_date: author?.date ?? '',
  };
}

/**
 * Commits authored after `sinceIso` on the configured branch.
 * Bypasses the read cache — used by the daily digest cron.
 */
async function listCommitsSince(sinceIso: string): Promise<Commit[]> {
  const all: Commit[] = [];
  let page = 1;
  while (page < 20) {
    const url = api(
      `/commits?sha=${encodeURIComponent(BRANCH)}&since=${encodeURIComponent(sinceIso)}&per_page=100&page=${page}`,
    );
    const res = await githubFetch(url, { headers: headers(), cache: 'no-store' });
    if (!res.ok) {
      throw new Error(`GitHub commits fetch failed: ${res.status} ${await res.text()}`);
    }
    const batch = (await res.json()) as CommitResponse[];
    all.push(...batch.map(toCommit));
    if (batch.length < 100) break;
    page += 1;
  }
  return all;
}

async function listCommitsAfter(sha: string): Promise<Commit[]> {
  const all: Commit[] = [];
  for (let page = 1; page < 20; page++) {
    const url = api(`/compare/${encodeURIComponent(sha)}...${encodeURIComponent(BRANCH)}?per_page=100&page=${page}`);
    const res = await githubFetch(url, { headers: headers(), cache: 'no-store' });
    if (!res.ok) throw new Error(`GitHub compare failed: ${res.status} ${await res.text()}`);
    const batch = ((await res.json()) as { commits?: CommitResponse[] }).commits ?? [];
    all.push(...batch.map(toCommit));
    if (batch.length < 100) break;
  }
  return all.reverse(); // compare lists oldest first; every other listing is newest first
}

async function commitBefore(iso: string): Promise<string | null> {
  const url = api(`/commits?sha=${encodeURIComponent(BRANCH)}&until=${encodeURIComponent(iso)}&per_page=1`);
  const res = await githubFetch(url, { headers: headers(), cache: 'no-store' });
  if (!res.ok) throw new Error(`GitHub commits fetch failed: ${res.status} ${await res.text()}`);
  return ((await res.json()) as CommitResponse[])[0]?.sha ?? null;
}

async function readFileAt(path: string, sha: string): Promise<string | null> {
  const url = api(`/contents/${encodePath(path)}?ref=${encodeURIComponent(sha)}`);
  const res = await githubFetch(url, { headers: headers('application/vnd.github.raw+json'), cache: 'no-store' });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub file fetch failed: ${res.status} ${await res.text()}`);
  return res.text();
}

type CommitFile = {
  filename: string;
  previous_filename?: string;
  status: 'added' | 'removed' | 'modified' | 'renamed' | 'copied' | 'changed' | 'unchanged';
  patch?: string;
};

/**
 * Per-file diffs of one commit from the commit endpoint's `files`. GitHub
 * omits `patch` for binary and very large files and lists at most 300 files
 * per commit; those come back with an empty diff / are missing.
 */
async function getCommitDiff(commitId: string): Promise<CommitDiff[]> {
  const url = api(`/commits/${encodeURIComponent(commitId)}`);
  const res = await githubFetch(url, { headers: headers(), cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`GitHub diff fetch failed: ${res.status} ${await res.text()}`);
  }
  const json = (await res.json()) as { files?: CommitFile[] };
  return (json.files ?? []).map((f) => ({
    old_path: f.previous_filename ?? f.filename,
    new_path: f.filename,
    diff: f.patch ?? '',
    new_file: f.status === 'added',
    renamed_file: f.status === 'renamed',
    deleted_file: f.status === 'removed',
  }));
}

type ContentsFile = {
  type: 'file' | 'dir' | 'symlink' | 'submodule';
  sha: string;
  size: number;
  encoding?: 'base64' | 'none';
  content?: string;
};

/**
 * Read a file with its blob sha as the concurrency token (the Contents API
 * checks that sha on write). Returns null on 404.
 */
async function readFile(path: string): Promise<RepoFile | null> {
  return cached(fileKey(path), FILE_TTL_MS, async () => {
    const url = api(`/contents/${encodePath(path)}?ref=${encodeURIComponent(BRANCH)}`);
    const res = await githubFetch(url, { headers: headers(), cache: 'no-store' });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`GitHub file fetch failed: ${res.status} ${await res.text()}`);
    const json = (await res.json()) as ContentsFile | ContentsFile[];
    if (Array.isArray(json) || json.type !== 'file') return null; // a directory or submodule
    let content: string;
    if (json.encoding === 'base64' && typeof json.content === 'string') {
      content = Buffer.from(json.content, 'base64').toString('utf-8');
    } else {
      // Over the inline limit: a second request for the raw bytes.
      const raw = await githubFetch(url, { headers: headers('application/vnd.github.raw+json'), cache: 'no-store' });
      if (!raw.ok) throw new Error(`GitHub raw fetch failed: ${raw.status} ${await raw.text()}`);
      content = await raw.text();
    }
    return { path, content, lastCommitId: json.sha, blobId: json.sha };
  });
}

/**
 * Every markdown file in the repo as path -> content, in a handful of calls.
 *
 * One GraphQL query per 100 files, each file an aliased
 * `object(expression: "<branch>:<path>")` returning the blob text, so ~700
 * docs is 7 parallel requests at one point of rate-limit cost each. If
 * GraphQL is unavailable (token scope, enterprise setup) every file is
 * fetched raw through the Contents API instead, a few at a time. No per-file
 * shas here: use readFile for anything that will be written back.
 */
async function readAllMarkdown(): Promise<Map<string, string>> {
  return cached(MARKDOWN_KEY, MARKDOWN_TTL_MS, async () => {
    const tree = await listTree();
    const paths = tree
      .filter((e) => e.type === 'blob' && e.path.endsWith('.md'))
      .map((e) => e.path);
    const out = new Map<string, string>();
    try {
      const batches: string[][] = [];
      for (let i = 0; i < paths.length; i += GRAPHQL_BLOBS_PER_REQUEST) {
        batches.push(paths.slice(i, i + GRAPHQL_BLOBS_PER_REQUEST));
      }
      const results = await Promise.all(batches.map(fetchBlobsGraphql));
      for (const batch of results) for (const [path, text] of batch) out.set(path, text);
      return out;
    } catch (err) {
      if (err instanceof RateLimitError) throw err;
      console.warn(`github: GraphQL blob read failed, falling back to per-file REST: ${err instanceof Error ? err.message : err}`);
    }
    const queue = [...paths];
    await Promise.all(
      Array.from({ length: REST_FALLBACK_CONCURRENCY }, async () => {
        for (let path = queue.shift(); path !== undefined; path = queue.shift()) {
          const text = await readFileTextCached(path, 0);
          if (text !== null) out.set(path, text);
        }
      }),
    );
    return out;
  });
}

async function fetchBlobsGraphql(paths: string[]): Promise<Array<[string, string]>> {
  const [owner, name] = REPO.split('/');
  const fields = paths
    .map((p, i) => `b${i}: object(expression: ${JSON.stringify(`${BRANCH}:${p}`)}) { ... on Blob { text isBinary } }`)
    .join('\n');
  const query = `query TeamOsBlobs($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { ${fields} } }`;
  const res = await githubFetch(`${API_URL}/graphql`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ query, variables: { owner, name } }),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`GitHub GraphQL blobs failed: ${res.status} ${await res.text()}`);
  const json = (await res.json()) as {
    data?: { repository?: Record<string, { text: string | null; isBinary: boolean } | null> | null };
    errors?: Array<{ message: string }>;
  };
  if (json.errors?.length) {
    throw new Error(`GitHub GraphQL blobs failed: ${json.errors.map((e) => e.message).join('; ')}`);
  }
  const repo = json.data?.repository;
  if (!repo) throw new Error('GitHub GraphQL blobs failed: no repository in response');
  const out: Array<[string, string]> = [];
  paths.forEach((path, i) => {
    const blob = repo[`b${i}`];
    if (blob && typeof blob.text === 'string') out.push([path, blob.text]);
  });
  return out;
}

/**
 * Commit a file through the Contents API. By default updates an existing
 * file. Pass `action: 'create'` for new files, or `'auto'` to detect.
 *
 * GitHub requires the current blob sha to update a file, so an update
 * without `lastCommitId` reads the file first. Pass `lastCommitId` (the blob
 * sha from readFile) for an optimistic-concurrency check: a mismatch is a 409.
 */
async function commitFile(args: CommitFileArgs): Promise<{ commitId: string }> {
  let sha: string | undefined = args.lastCommitId;
  if (args.action !== 'create' && !sha) {
    // 'update' without a sha or 'auto': look the file up to learn whether it exists and its sha.
    invalidate(fileKey(args.path));
    const existing = await readFile(args.path);
    if (existing) sha = existing.lastCommitId;
    else if (args.action === 'update') throw new Error(`GitHub commit failed: 404 ${args.path} does not exist`);
  }

  const url = api(`/contents/${encodePath(args.path)}`);
  const body = {
    message: fullCommitMessage(args),
    content: Buffer.from(args.content, 'utf-8').toString('base64'),
    branch: BRANCH,
    ...(sha ? { sha } : {}),
    author: { name: args.actorName ?? args.actorEmail, email: args.actorEmail },
    committer: { name: cfg.bot.name, email: cfg.bot.email },
  };

  const res = await githubFetch(url, {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GitHub commit failed: ${res.status} ${text}`);
  }
  const json = (await res.json()) as { commit: { sha: string } };

  afterCommit(args.path, args.content);
  return { commitId: json.commit.sha };
}

const remote: GitProvider = {
  listTree,
  listDir,
  readFile,
  readFileTextCached,
  readAllMarkdown,
  listCommitsSince,
  listCommitsAfter,
  commitBefore,
  readFileAt,
  getCommitDiff,
  commitFile,
  mutateFile: (args: MutateFileArgs) => mutateFileWith(remote, args),
  blobUrl,
  commitsUrl,
};

/** True when the adapter will talk to GitHub rather than the local checkout. */
export const configured = TOKEN.length > 0;

export const githubProvider: GitProvider = configured ? remote : { ...localProvider, blobUrl, commitsUrl };
