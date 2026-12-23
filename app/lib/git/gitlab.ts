/**
 * GitLab adapter for the team-os git provider.
 *
 * - Reads/writes happen via a service-account PAT (GITLAB_TOKEN).
 * - The real user (from Google OAuth session) is recorded in:
 *     a) the commit message body (`Author:` trailer)
 *     b) the comment YAML `author` field
 * That gives us a two-layer audit trail without requiring every team member
 * to have a GitLab account with write access.
 * - With no GITLAB_TOKEN the data operations fall back to the checkout on disk
 *   (`./local`) so the site runs locally without credentials.
 *
 * Env: GITLAB_TOKEN, GITLAB_PROJECT_ID (numeric id or "group/project", raw or
 * URL-encoded), GITLAB_HOST (default https://gitlab.com). Branch: cfg.git.branch
 * (GIT_BRANCH), with the older GITLAB_BRANCH still honoured.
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

const GITLAB_HOST = (process.env.GITLAB_HOST?.trim() || 'https://gitlab.com').replace(/\/$/, '');
// Accept "123", "group/project" or "group%2Fproject"; keep both forms around.
const PROJECT_PATH = decodeURIComponent(process.env.GITLAB_PROJECT_ID?.trim() ?? '');
const PROJECT_ID = encodeURIComponent(PROJECT_PATH);
const BRANCH = process.env.GITLAB_BRANCH?.trim() || cfg.git.branch;
const TOKEN = process.env.GITLAB_TOKEN?.trim() ?? '';

// GitLab GraphQL caps query complexity at 250; 100 blob paths per request
// comes in around 210. 200 paths is rejected.
const GRAPHQL_BLOBS_PER_REQUEST = 100;

export function blobUrl(path: string): string {
  return `${GITLAB_HOST}/${PROJECT_PATH}/-/blob/${BRANCH}/${path}`;
}

export function commitsUrl(path: string): string {
  return `${GITLAB_HOST}/${PROJECT_PATH}/-/commits/${BRANCH}/${path}`;
}

function api(path: string): string {
  return `${GITLAB_HOST}/api/v4/projects/${PROJECT_ID}${path}`;
}

function headers(): HeadersInit {
  return {
    'PRIVATE-TOKEN': TOKEN,
    'Content-Type': 'application/json',
  };
}

/**
 * GitLab.com rate-limits per user (a per-minute burst plus an hourly cap)
 * and answers 429 with Retry-After. Every call in this module goes through
 * gitlabFetch so a short throttle is absorbed with one retry and a long one
 * is reported as a RateLimitError the API routes can turn into a 503.
 */
function retryAfterMs(res: Response): number {
  const retryAfter = Number(res.headers.get('retry-after'));
  if (Number.isFinite(retryAfter) && retryAfter > 0) return retryAfter * 1000;
  const reset = Number(res.headers.get('ratelimit-reset'));
  if (Number.isFinite(reset) && reset > 0) return Math.max(1000, reset * 1000 - Date.now());
  return 60_000;
}

/**
 * Log enough of a 429 to tell GitLab's own throttle (RateLimit-* headers,
 * JSON body) apart from Cloudflare's per-IP limiter in front of gitlab.com
 * (no RateLimit headers, HTML body with "error code: 1015").
 */
async function logRateLimit(res: Response, url: string, attempt: string): Promise<void> {
  const picked: Record<string, string> = {};
  for (const h of ['retry-after', 'ratelimit-name', 'ratelimit-limit', 'ratelimit-observed', 'ratelimit-reset', 'cf-ray', 'server']) {
    const v = res.headers.get(h);
    if (v) picked[h] = v;
  }
  const body = (await res.clone().text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200);
  console.warn(`gitlab 429 (${attempt}) ${url.replace(/\?.*$/, '')} headers=${JSON.stringify(picked)} body=${JSON.stringify(body)}`);
}

function gitlabFetch(url: string, init: RequestInit): Promise<Response> {
  return fetchWithRateLimit(url, init, {
    isThrottled: (res) => res.status === 429,
    waitMsOf: retryAfterMs,
    makeError: (waitMs) => new RateLimitError(waitMs, 'GitLab'),
    log: (res, attempt) => logRateLimit(res, url, attempt),
  });
}

/**
 * List the entire repo tree (recursive). Used to build the sidebar nav.
 * GitLab paginates; we collect all pages.
 */
async function listTree(): Promise<TreeEntry[]> {
  return cached(TREE_KEY, TREE_TTL_MS, async () => {
    const all: TreeEntry[] = [];
    let page = 1;
    // Per-page max is 100; bump until we get a partial page.
    while (page < 50) {
      const url = api(`/repository/tree?recursive=true&per_page=100&page=${page}&ref=${encodeURIComponent(BRANCH)}`);
      const res = await gitlabFetch(url, { headers: headers(), cache: 'no-store' });
      if (!res.ok) throw new Error(`GitLab tree fetch failed: ${res.status} ${await res.text()}`);
      const batch = (await res.json()) as TreeEntry[];
      all.push(...batch);
      if (batch.length < 100) break;
      page += 1;
    }
    return all;
  });
}

/**
 * Direct children of one directory: a single request against the tree endpoint with `path`,
 * instead of paging through the whole repo. Used by the Command Center to find its project
 * folders. Returns [] for a missing directory.
 */
async function listDir(path: string): Promise<TreeEntry[]> {
  return cached(dirKey(path), TREE_TTL_MS, async () => {
    const url = api(`/repository/tree?path=${encodeURIComponent(path)}&per_page=100&ref=${encodeURIComponent(BRANCH)}`);
    const res = await gitlabFetch(url, { headers: headers(), cache: 'no-store' });
    if (res.status === 404) return [];
    if (!res.ok) throw new Error(`GitLab dir fetch failed: ${res.status} ${await res.text()}`);
    return (await res.json()) as TreeEntry[];
  });
}

/**
 * A file's text through Vercel's data cache, shared across function instances and revalidated
 * after `revalidateSeconds`. For read-only surfaces (the Command Center pages) where a minute of
 * staleness is fine and the per-instance cache above is too short-lived to help. Never use for a
 * read that will be written back: there is no commit id here, use readFile.
 */
async function readFileTextCached(path: string, revalidateSeconds = 60): Promise<string | null> {
  const encoded = encodeURIComponent(path);
  const url = api(`/repository/files/${encoded}/raw?ref=${encodeURIComponent(BRANCH)}`);
  const res = await gitlabFetch(url, { headers: headers(), next: { revalidate: revalidateSeconds, tags: ['repo-file', `repo-file:${path}`] } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitLab raw fetch failed: ${res.status} ${await res.text()}`);
  return res.text();
}

/**
 * Fetch commits authored after `sinceIso` on the configured branch.
 * Bypasses the read cache — used by the daily digest cron.
 */
async function listCommitsSince(sinceIso: string): Promise<Commit[]> {
  const all: Commit[] = [];
  let page = 1;
  while (page < 20) {
    const url = api(
      `/repository/commits?ref_name=${encodeURIComponent(BRANCH)}&since=${encodeURIComponent(sinceIso)}&per_page=100&page=${page}`,
    );
    const res = await gitlabFetch(url, { headers: headers(), cache: 'no-store' });
    if (!res.ok) {
      throw new Error(`GitLab commits fetch failed: ${res.status} ${await res.text()}`);
    }
    const batch = (await res.json()) as Commit[];
    all.push(...batch);
    if (batch.length < 100) break;
    page += 1;
  }
  return all;
}

async function listCommitsAfter(sha: string): Promise<Commit[]> {
  const all: Commit[] = [];
  for (let page = 1; page < 20; page++) {
    const url = api(`/repository/commits?ref_name=${encodeURIComponent(`${sha}..${BRANCH}`)}&per_page=100&page=${page}`);
    const res = await gitlabFetch(url, { headers: headers(), cache: 'no-store' });
    if (!res.ok) throw new Error(`GitLab commits fetch failed: ${res.status} ${await res.text()}`);
    const batch = (await res.json()) as Commit[];
    all.push(...batch);
    if (batch.length < 100) break;
  }
  return all;
}

async function commitBefore(iso: string): Promise<string | null> {
  const url = api(`/repository/commits?ref_name=${encodeURIComponent(BRANCH)}&until=${encodeURIComponent(iso)}&per_page=1`);
  const res = await gitlabFetch(url, { headers: headers(), cache: 'no-store' });
  if (!res.ok) throw new Error(`GitLab commits fetch failed: ${res.status} ${await res.text()}`);
  return ((await res.json()) as Commit[])[0]?.id ?? null;
}

async function readFileAt(path: string, sha: string): Promise<string | null> {
  const url = api(`/repository/files/${encodeURIComponent(path)}/raw?ref=${encodeURIComponent(sha)}`);
  const res = await gitlabFetch(url, { headers: headers(), cache: 'no-store' });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitLab file fetch failed: ${res.status} ${await res.text()}`);
  return res.text();
}

async function getCommitDiff(commitId: string): Promise<CommitDiff[]> {
  const url = api(`/repository/commits/${commitId}/diff`);
  const res = await gitlabFetch(url, { headers: headers(), cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`GitLab diff fetch failed: ${res.status} ${await res.text()}`);
  }
  return (await res.json()) as CommitDiff[];
}

/**
 * Read a file's raw markdown.
 * Returns null if 404 — caller decides what that means.
 */
async function readFile(path: string): Promise<RepoFile | null> {
  return cached(fileKey(path), FILE_TTL_MS, async () => {
    const encoded = encodeURIComponent(path);
    const url = api(`/repository/files/${encoded}?ref=${encodeURIComponent(BRANCH)}`);
    const res = await gitlabFetch(url, { headers: headers(), cache: 'no-store' });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`GitLab file fetch failed: ${res.status} ${await res.text()}`);
    const json = (await res.json()) as {
      content: string;
      encoding: string;
      last_commit_id: string;
      blob_id: string;
    };
    const content = json.encoding === 'base64'
      ? Buffer.from(json.content, 'base64').toString('utf-8')
      : json.content;
    return {
      path,
      content,
      lastCommitId: json.last_commit_id,
      blobId: json.blob_id,
    };
  });
}

/**
 * Every markdown file in the repo as path -> content, in a handful of calls.
 *
 * Search and the inbox used to fetch each .md through the files endpoint
 * (about 700 calls per cold instance), which is what tripped GitLab's
 * per-user API burst limit. The archive endpoint looked ideal (one call)
 * but GitLab separately caps archive downloads of a project at 5 per
 * minute per user, which several cold instances exceed on their own.
 * GraphQL `repository.blobs(paths:)` returns 100 files per request with no
 * special limiter, so ~700 docs is 7 parallel requests against the ordinary
 * 2,000/min budget. No per-file commit ids here: use readFile for anything
 * that will be written back.
 */
async function readAllMarkdown(): Promise<Map<string, string>> {
  return cached(MARKDOWN_KEY, MARKDOWN_TTL_MS, async () => {
    const tree = await listTree();
    const paths = tree
      .filter((e) => e.type === 'blob' && e.path.endsWith('.md'))
      .map((e) => e.path);
    const batches: string[][] = [];
    for (let i = 0; i < paths.length; i += GRAPHQL_BLOBS_PER_REQUEST) {
      batches.push(paths.slice(i, i + GRAPHQL_BLOBS_PER_REQUEST));
    }
    const results = await Promise.all(batches.map(fetchBlobs));
    const out = new Map<string, string>();
    for (const nodes of results) {
      for (const node of nodes) {
        if (typeof node.rawTextBlob === 'string') out.set(node.path, node.rawTextBlob);
      }
    }
    return out;
  });
}

const BLOBS_QUERY = `
  query TeamOsBlobs($project: ID!, $ref: String!, $paths: [String!]!) {
    project(fullPath: $project) {
      repository {
        blobs(paths: $paths, ref: $ref) {
          nodes { path rawTextBlob }
        }
      }
    }
  }
`;

async function fetchBlobs(paths: string[]): Promise<Array<{ path: string; rawTextBlob: string | null }>> {
  const res = await gitlabFetch(`${GITLAB_HOST}/api/graphql`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: BLOBS_QUERY,
      variables: { project: PROJECT_PATH, ref: BRANCH, paths },
    }),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`GitLab GraphQL blobs failed: ${res.status} ${await res.text()}`);
  const json = (await res.json()) as {
    data?: { project?: { repository?: { blobs?: { nodes: Array<{ path: string; rawTextBlob: string | null }> } } } };
    errors?: Array<{ message: string }>;
  };
  if (json.errors?.length) {
    throw new Error(`GitLab GraphQL blobs failed: ${json.errors.map((e) => e.message).join('; ')}`);
  }
  return json.data?.project?.repository?.blobs?.nodes ?? [];
}

/**
 * Commit a file. By default updates an existing file. Pass `action: 'create'`
 * for new files, or `'auto'` to detect.
 */
async function commitFile(args: CommitFileArgs): Promise<{ commitId: string }> {
  const fullMessage = fullCommitMessage(args);

  let action: 'create' | 'update' = 'update';
  if (args.action === 'create') {
    action = 'create';
  } else if (args.action === 'auto') {
    // Auto-detect: check whether the file exists
    invalidate(fileKey(args.path));
    const existing = await readFile(args.path);
    action = existing ? 'update' : 'create';
  }

  const url = api(`/repository/commits`);
  const body = {
    branch: BRANCH,
    commit_message: fullMessage,
    actions: [
      {
        action,
        file_path: args.path,
        content: args.content,
        ...(action === 'update' && args.lastCommitId
          ? { last_commit_id: args.lastCommitId }
          : {}),
      },
    ],
  };

  const res = await gitlabFetch(url, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GitLab commit failed: ${res.status} ${text}`);
  }
  const json = (await res.json()) as { id: string };

  afterCommit(args.path, args.content);
  return { commitId: json.id };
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

/** True when the adapter will talk to GitLab rather than the local checkout. */
export const configured = TOKEN.length > 0;

export const gitlabProvider: GitProvider = configured ? remote : { ...localProvider, blobUrl, commitsUrl };
