/**
 * Pieces shared by every adapter: cache keys and TTLs, the commit-message
 * trailer, the post-commit cache busting, and the read-modify-write loop.
 */

import { invalidate, invalidatePrefix, peek } from '../cache';
import type { CommitFileArgs, GitProvider, MutateFileArgs, RateLimitError, RepoFile } from './types';

export const TREE_TTL_MS = 30_000;
export const FILE_TTL_MS = 10_000;
export const MARKDOWN_TTL_MS = 5 * 60_000;
export const MARKDOWN_KEY = 'markdown:all';
export const TREE_KEY = 'tree';
export const fileKey = (path: string) => `file:${path}`;
export const dirKey = (path: string) => `dir:${path}`;

// A throttle whose wait is longer than this is surfaced to the caller as a
// RateLimitError instead of blocking the function on a sleep.
export const RATE_LIMIT_MAX_WAIT_MS = 8_000;

/** The message as committed: the caller's text plus the acting user as a trailer. */
export function fullCommitMessage(args: Pick<CommitFileArgs, 'message' | 'actorEmail' | 'actorName'>): string {
  return `${args.message}\n\nAuthor: ${args.actorName ?? args.actorEmail} <${args.actorEmail}>`;
}

/**
 * Bust the cached file and any per-doc downstream caches so the next reader
 * on this instance sees the new content, and patch the bulk markdown
 * snapshot in place instead of refetching it.
 */
export function afterCommit(path: string, content: string): void {
  invalidate(fileKey(path));
  invalidatePrefix('inbox:');
  const snapshot = peek<Map<string, string>>(MARKDOWN_KEY);
  if (snapshot && path.endsWith('.md')) snapshot.set(path, content);
}

/** Fresh read for a write path: drop the cached copy, then read. */
export async function readFileFresh(provider: Pick<GitProvider, 'readFile'>, path: string): Promise<RepoFile | null> {
  invalidate(fileKey(path));
  return provider.readFile(path);
}

/** How many times a read-transform-commit is tried before giving up. */
const MUTATE_MAX_ATTEMPTS = 5;

/**
 * True when a commit was refused because the file changed after it was read
 * (GitLab 400 "stale", GitHub 409 "sha", local "stale").
 */
export function isWriteConflict(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /400|409|stale|sha/i.test(msg);
}

/** Wait before retry `attempt` (0-based): 60ms, 120ms, 240ms..., with jitter so
 *  two writers that collided do not collide again in step. */
export function backoffMs(attempt: number): number {
  const base = 60 * 2 ** attempt;
  return base + Math.floor(Math.random() * base);
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Read, transform, commit back. This is the one way a small change (a comment
 * action, a table cell) is written: the transform is re-run against a fresh
 * read each time another write gets in first, so concurrent changes to one
 * file are applied one after another and none overwrites another.
 */
export async function mutateFileWith(
  provider: Pick<GitProvider, 'readFile' | 'commitFile'>,
  args: MutateFileArgs,
): Promise<{ commitId: string }> {
  for (let attempt = 0; attempt < MUTATE_MAX_ATTEMPTS; attempt++) {
    // Always use a fresh read for writes so the concurrency token is current.
    const current = await readFileFresh(provider, args.path);
    if (!current) throw new Error(`File not found: ${args.path}`);
    const next = args.transform(current.content);
    if (next === current.content) return { commitId: current.lastCommitId };
    try {
      return await provider.commitFile({
        path: args.path,
        content: next,
        message: args.message,
        actorEmail: args.actorEmail,
        actorName: args.actorName,
        lastCommitId: current.lastCommitId,
      });
    } catch (err) {
      if (isWriteConflict(err) && attempt < MUTATE_MAX_ATTEMPTS - 1) {
        await sleep(backoffMs(attempt));
        continue;
      }
      throw err;
    }
  }
  throw new Error(`mutateFile: exhausted retries for ${args.path}`);
}

/**
 * Run `fetch`; on a throttle, sleep once if the wait is short, otherwise throw
 * `makeError(waitMs)`. `isThrottled` and `waitMsOf` are provider-specific.
 */
export async function fetchWithRateLimit(
  url: string,
  init: RequestInit,
  opts: {
    isThrottled: (res: Response) => boolean;
    waitMsOf: (res: Response) => number;
    makeError: (waitMs: number) => RateLimitError;
    log: (res: Response, attempt: string) => Promise<void>;
  },
): Promise<Response> {
  const res = await fetch(url, init);
  if (!opts.isThrottled(res)) return res;
  await opts.log(res, 'first');
  const waitMs = opts.waitMsOf(res);
  if (waitMs > RATE_LIMIT_MAX_WAIT_MS) throw opts.makeError(waitMs);
  await new Promise((r) => setTimeout(r, waitMs));
  const retry = await fetch(url, init);
  if (opts.isThrottled(retry)) {
    await opts.log(retry, 'retry');
    throw opts.makeError(opts.waitMsOf(retry));
  }
  return retry;
}
