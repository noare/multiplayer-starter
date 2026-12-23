/**
 * Local-filesystem provider: used by either adapter when its token is not set.
 * Reads and writes a content folder on disk, so the site works with no provider
 * credentials.
 *
 * Which folder: CONTENT_DIR when it is set (absolute, or relative to this app
 * folder). Otherwise the team's repo this app sits in (the parent folder),
 * once `/setup` has filled it in; until then `sample/`, the fictional content
 * shipped here, so the app has something to show on day one.
 *
 * Saving writes the file but does not run `git commit`; history comes from
 * `git log` of that folder.
 *
 * Server-only (node:fs). Never imported by client components.
 */

import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { Dirent } from 'node:fs';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readdir, readFile as fsReadFile, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, posix, resolve, sep } from 'node:path';
import { cached } from '../cache';
import {
  afterCommit,
  dirKey,
  fileKey,
  FILE_TTL_MS,
  fullCommitMessage,
  MARKDOWN_KEY,
  MARKDOWN_TTL_MS,
  mutateFileWith,
  TREE_KEY,
  TREE_TTL_MS,
} from './common';
import type { Commit, CommitDiff, CommitFileArgs, GitProvider, MutateFileArgs, RepoFile, TreeEntry } from './types';

const exec = promisify(execFile);

const SKIP_DIRS = new Set(['.git', 'node_modules', '.next', '.vercel', 'out']);

/** True when the folder is a team's repo that `/setup` has started filling in. */
function isSetUpRepo(dir: string): boolean {
  const map = resolve(dir, 'CLAUDE.md');
  if (!existsSync(map) || !existsSync(resolve(dir, 'team'))) return false;
  try {
    return !readFileSync(map, 'utf-8').includes('{{Company}}');
  } catch {
    return false;
  }
}

const ROOT = (() => {
  const set = process.env.CONTENT_DIR?.trim();
  if (set) return isAbsolute(set) ? resolve(set) : resolve(process.cwd(), set);
  const parent = resolve(process.cwd(), '..');
  const dir = isSetUpRepo(parent) ? parent : resolve(process.cwd(), 'sample');
  console.info(`[content] reading ${dir}${dir === parent ? '' : ' (the sample company; your own repo takes over once /setup has run, or set CONTENT_DIR)'}`);
  return dir;
})();

/** The content folder on disk. */
export function root(): string {
  return ROOT;
}

function abs(path: string): string {
  const resolved = join(root(), path);
  if (resolved !== root() && !resolved.startsWith(root() + sep)) throw new Error(`Path escapes repo: ${path}`);
  return resolved;
}

/** git's own blob id for the content: `sha1("blob <len>\0" + bytes)`. */
function blobSha(content: string): string {
  const bytes = Buffer.from(content, 'utf-8');
  return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
}

async function walk(dir: string, out: TreeEntry[]): Promise<void> {
  let entries: Dirent[];
  try {
    entries = await readdir(abs(dir), { withFileTypes: true });
  } catch {
    return;
  }
  for (const d of entries) {
    if (SKIP_DIRS.has(d.name)) continue;
    const path = dir ? posix.join(dir, d.name) : d.name;
    if (d.isDirectory()) {
      out.push({ id: '', name: d.name, type: 'tree', path, mode: '040000' });
      await walk(path, out);
    } else if (d.isFile()) {
      out.push({ id: '', name: d.name, type: 'blob', path, mode: '100644' });
    }
  }
}

async function readText(path: string): Promise<string | null> {
  try {
    return await fsReadFile(abs(path), 'utf-8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
}

async function listTree(): Promise<TreeEntry[]> {
  return cached(TREE_KEY, TREE_TTL_MS, async () => {
    const out: TreeEntry[] = [];
    await walk('', out);
    return out;
  });
}

async function listDir(path: string): Promise<TreeEntry[]> {
  return cached(dirKey(path), TREE_TTL_MS, async () => {
    let entries: Dirent[];
    try {
      entries = await readdir(abs(path), { withFileTypes: true });
    } catch {
      return [];
    }
    return entries
      .filter((d) => (d.isDirectory() || d.isFile()) && !SKIP_DIRS.has(d.name))
      .map((d) => ({
        id: '',
        name: d.name,
        type: d.isDirectory() ? ('tree' as const) : ('blob' as const),
        path: path ? posix.join(path, d.name) : d.name,
        mode: d.isDirectory() ? '040000' : '100644',
      }));
  });
}

async function readFile(path: string): Promise<RepoFile | null> {
  return cached(fileKey(path), FILE_TTL_MS, async () => {
    // After any write in progress, so a file is never read half-written.
    const content = await inWriteOrder(path, () => readText(path));
    if (content === null) return null;
    const sha = blobSha(content);
    return { path, content, lastCommitId: sha, blobId: sha };
  });
}

async function readFileTextCached(path: string): Promise<string | null> {
  return readText(path);
}

async function readAllMarkdown(): Promise<Map<string, string>> {
  return cached(MARKDOWN_KEY, MARKDOWN_TTL_MS, async () => {
    const tree = await listTree();
    const out = new Map<string, string>();
    for (const e of tree) {
      if (e.type !== 'blob' || !e.path.endsWith('.md')) continue;
      const text = await readText(e.path);
      if (text !== null) out.set(e.path, text);
    }
    return out;
  });
}

async function git(args: string[]): Promise<string | null> {
  try {
    const { stdout } = await exec('git', args, { cwd: root(), maxBuffer: 32 * 1024 * 1024 });
    return stdout;
  } catch {
    return null;
  }
}

async function log(...range: string[]): Promise<Commit[]> {
  // Records split by \x1e, fields by \x1f; %B is the full message.
  // `-- .` keeps to commits that touched the content folder when it sits inside a larger repo.
  const out = await git(['log', '--format=%H%x1f%an%x1f%ae%x1f%aI%x1f%B%x1e', ...range, '--', '.']);
  if (!out) return [];
  return out
    .split('\x1e')
    .map((rec) => rec.replace(/^\n/, ''))
    .filter((rec) => rec.trim())
    .map((rec) => {
      const [id, author_name, author_email, authored_date, message = ''] = rec.split('\x1f');
      return {
        id,
        short_id: id.slice(0, 8),
        title: message.split('\n')[0] ?? '',
        message: message.trimEnd(),
        author_name,
        author_email,
        authored_date,
      };
    });
}

const listCommitsSince = (sinceIso: string): Promise<Commit[]> => log(`--since=${sinceIso}`, 'HEAD');

/** Saving on disk does not commit, so what is not committed yet counts as one more change, by you. */
const UNCOMMITTED = 'uncommitted';

async function listCommitsAfter(sha: string): Promise<Commit[]> {
  const commits = await log(`${sha}..HEAD`);
  if (!(await git(['status', '--porcelain', '--', '.']))?.trim()) return commits;
  const [name, email] = await Promise.all([git(['config', 'user.name']), git(['config', 'user.email'])]);
  const pending: Commit = {
    id: UNCOMMITTED,
    short_id: UNCOMMITTED,
    title: '',
    message: '',
    author_name: name?.trim() || 'you',
    author_email: email?.trim() ?? '',
    authored_date: new Date().toISOString(),
  };
  return [pending, ...commits];
}

async function commitBefore(iso: string): Promise<string | null> {
  return (await git(['log', '-1', '--format=%H', `--until=${iso}`, 'HEAD']))?.trim() || null;
}

async function readFileAt(path: string, sha: string): Promise<string | null> {
  return git(['show', `${sha}:./${path}`]);
}

async function getCommitDiff(commitId: string): Promise<CommitDiff[]> {
  // --relative: paths as seen from the content folder, and nothing outside it.
  const pending = commitId === UNCOMMITTED;
  const flags = ['--patch', '--no-color', '--find-renames', '--relative'];
  const out = await git(pending ? ['diff', ...flags, 'HEAD'] : ['show', '--format=', ...flags, commitId]);
  const diffs: CommitDiff[] = [];
  if (pending) {
    const untracked = (await git(['ls-files', '--others', '--exclude-standard', '-z']))?.split('\0').filter(Boolean) ?? [];
    for (const path of untracked) {
      diffs.push({ old_path: path, new_path: path, diff: '', new_file: true, renamed_file: false, deleted_file: false });
    }
  }
  if (!out) return diffs;
  for (const block of out.split(/^(?=diff --git )/m)) {
    const m = /^diff --git a\/(.+?) b\/(.+?)\n/.exec(block);
    if (!m) continue;
    const header = block.slice(0, block.indexOf('\n@@') === -1 ? block.length : block.indexOf('\n@@') + 1);
    const hunks = block.slice(header.length);
    diffs.push({
      old_path: m[1],
      new_path: m[2],
      diff: hunks,
      new_file: /^new file mode/m.test(header),
      renamed_file: /^rename from/m.test(header),
      deleted_file: /^deleted file mode/m.test(header),
    });
  }
  return diffs;
}

/**
 * One writer per file at a time. The hosted providers do the version check
 * and the write as one step on their side; on disk they are two steps, and
 * without this two writers that read the same version would both pass the
 * check and the second would overwrite the first.
 */
const writeQueues = new Map<string, Promise<unknown>>();

function inWriteOrder<T>(path: string, task: () => Promise<T>): Promise<T> {
  const previous = writeQueues.get(path) ?? Promise.resolve();
  const run = previous.then(task, task);
  const settled = run.catch(() => undefined);
  writeQueues.set(path, settled);
  settled.then(() => {
    if (writeQueues.get(path) === settled) writeQueues.delete(path);
  });
  return run;
}

async function commitFile(args: CommitFileArgs): Promise<{ commitId: string }> {
  return inWriteOrder(args.path, async () => {
    const current = await readText(args.path);
    if (args.action === 'create' && current !== null) {
      throw new Error(`Local commit failed: 400 ${args.path} already exists`);
    }
    if (args.lastCommitId && current !== null && blobSha(current) !== args.lastCommitId) {
      throw new Error(`Local commit failed: 409 ${args.path} changed on disk (stale sha)`);
    }
    const target = abs(args.path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, args.content, 'utf-8');
    console.info(`[git:local] wrote ${args.path}: ${fullCommitMessage(args).split('\n')[0]}`);
    afterCommit(args.path, args.content);
    return { commitId: blobSha(args.content) };
  });
}

async function mutateFile(args: MutateFileArgs): Promise<{ commitId: string }> {
  return mutateFileWith(localProvider, args);
}

/** Data operations only: the wrapping adapter supplies blobUrl/commitsUrl for its host. */
export const localProvider: Omit<GitProvider, 'blobUrl' | 'commitsUrl'> = {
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
  mutateFile,
};
