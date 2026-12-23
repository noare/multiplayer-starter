/**
 * Provider-neutral git types and the `GitProvider` interface.
 *
 * The site reads and writes its own repo through one of two adapters
 * (`./github`, `./gitlab`), chosen by `cfg.git.provider` in `./index`.
 * Every shape here is the one the app has always used, so the field names
 * stay GitLab-flavoured (`short_id`, `author_name`, `old_path`, ...) and
 * the GitHub adapter maps onto them.
 */

export type TreeEntry = {
  /** Blob or tree sha. */
  id: string;
  /** Basename. */
  name: string;
  type: 'tree' | 'blob';
  /** Repo-relative path. */
  path: string;
  /** Unix mode as a string, e.g. "100644" or "040000". */
  mode: string;
};

export type RepoFile = {
  path: string;
  content: string;
  /**
   * Opaque token for optimistic concurrency: pass it back to `commitFile` as
   * `lastCommitId` and the write is rejected if the file changed since this
   * read. GitLab: the last commit id that touched the file. GitHub: the blob
   * sha (what the Contents API checks). Local fallback: a content hash.
   */
  lastCommitId: string;
  blobId: string;
};

export type Commit = {
  id: string;
  short_id: string;
  title: string;
  message: string;
  author_name: string;
  author_email: string;
  authored_date: string;
};

export type CommitDiff = {
  old_path: string;
  new_path: string;
  /** Unified diff hunks ("@@ ..."), without the "diff --git" header. */
  diff: string;
  new_file: boolean;
  renamed_file: boolean;
  deleted_file: boolean;
};

export type CommitFileArgs = {
  path: string;
  content: string;
  message: string;
  actorEmail: string;
  actorName?: string;
  lastCommitId?: string;
  action?: 'create' | 'update' | 'auto';
};

export type MutateFileArgs = {
  path: string;
  transform: (current: string) => string;
  message: string;
  actorEmail: string;
  actorName?: string;
};

/**
 * Thrown when the provider throttles us for longer than the adapter is willing
 * to sleep. API routes turn it into a 503 with Retry-After. One class for all
 * providers so `instanceof` checks in the routes stay provider-agnostic.
 */
export class RateLimitError extends Error {
  readonly retryAfterMs: number;
  constructor(retryAfterMs: number, provider = 'Git provider') {
    super(`${provider} rate limit hit. Retry after ${Math.ceil(retryAfterMs / 1000)}s.`);
    this.name = 'RateLimitError';
    this.retryAfterMs = retryAfterMs;
  }
}

export interface GitProvider {
  /** The entire repo tree, recursive. Cached ~30s per instance. */
  listTree(): Promise<TreeEntry[]>;
  /** Direct children of one directory; [] when it does not exist. */
  listDir(path: string): Promise<TreeEntry[]>;
  /** A file with its concurrency token, or null on 404. Cached ~10s per instance. */
  readFile(path: string): Promise<RepoFile | null>;
  /**
   * A file's text through Next's data cache, revalidated after `revalidateSeconds`.
   * Read-only surfaces only: there is no concurrency token here.
   */
  readFileTextCached(path: string, revalidateSeconds?: number): Promise<string | null>;
  /** Every markdown file, path -> content. No concurrency tokens. */
  readAllMarkdown(): Promise<Map<string, string>>;
  /** Commits on the configured branch authored after `sinceIso`. Uncached. */
  listCommitsSince(sinceIso: string): Promise<Commit[]>;
  /** Commits on the configured branch that `sha` does not contain, whenever they were authored. Uncached. */
  listCommitsAfter(sha: string): Promise<Commit[]>;
  /** The newest commit from before `iso`, or null when the history is shorter. */
  commitBefore(iso: string): Promise<string | null>;
  /** A file's text as of a commit, or null when it did not exist then. */
  readFileAt(path: string, sha: string): Promise<string | null>;
  getCommitDiff(commitId: string): Promise<CommitDiff[]>;
  /**
   * Commit one file on the configured branch. The commit message gets an
   * `Author: Name <email>` trailer naming the acting user; the token in env is
   * a service account. With `lastCommitId` the write is rejected on conflict.
   */
  commitFile(args: CommitFileArgs): Promise<{ commitId: string }>;
  /** Read, transform, commit back; retries once on a concurrent-write conflict. */
  mutateFile(args: MutateFileArgs): Promise<{ commitId: string }>;
  /** Web URL of a file on the configured branch. */
  blobUrl(path: string): string;
  /** Web URL of a file's history on the configured branch. */
  commitsUrl(path: string): string;
}
