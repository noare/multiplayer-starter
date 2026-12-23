/**
 * The git provider the app talks to, picked by `cfg.git.provider`
 * (team-os.config.ts `git.provider`, env GIT_PROVIDER overrides).
 *
 * Import the operations from here (`@/lib/git`) as plain functions. The
 * adapters live in `./github` and `./gitlab`; `./local` is the dev fallback
 * either one uses when its token is not set. `@/lib/gitlab` re-exports this
 * module for older imports.
 */

import { cfg } from '../config';
import { configured as githubConfigured, githubProvider } from './github';
import { configured as gitlabConfigured, gitlabProvider } from './gitlab';
import type { CommitFileArgs, GitProvider, MutateFileArgs } from './types';

export type { Commit, CommitDiff, CommitFileArgs, GitProvider, MutateFileArgs, RepoFile, TreeEntry } from './types';
export { RateLimitError } from './types';

// Aliases for the names the app used when GitLab was the only provider.
export type {
  TreeEntry as GitLabTreeEntry,
  RepoFile as GitLabFile,
  Commit as GitLabCommit,
  CommitDiff as GitLabCommitDiff,
} from './types';
export { RateLimitError as GitLabRateLimitError } from './types';

export const provider: GitProvider = cfg.git.provider === 'gitlab' ? gitlabProvider : githubProvider;

const configured = cfg.git.provider === 'gitlab' ? gitlabConfigured : githubConfigured;
if (!configured && typeof window === 'undefined') {
  const tokenName = cfg.git.provider === 'gitlab' ? 'GITLAB_TOKEN' : 'GITHUB_TOKEN';
  console.warn(`[git] ${tokenName} not set: reading and writing the local checkout instead of ${cfg.git.provider}`);
}

// Folders that are not the team's content (this app's own code, when it sits inside the team's repo).
const HIDDEN = new Set(cfg.content.excludedDirs);
const hidden = (path: string): boolean => HIDDEN.has(path.split('/')[0]);

export const listTree = async (): ReturnType<GitProvider['listTree']> => (await provider.listTree()).filter((e) => !hidden(e.path));
export const listDir = (path: string): ReturnType<GitProvider['listDir']> => provider.listDir(path);
const guard = (path: string): string => {
  if (hidden(path.replace(/^\/+/, ''))) throw new Error(`File not found: ${path}`);
  return path;
};
export const readFile = (path: string): ReturnType<GitProvider['readFile']> => provider.readFile(guard(path));
export const readFileTextCached = (path: string, revalidateSeconds?: number): ReturnType<GitProvider['readFileTextCached']> =>
  provider.readFileTextCached(guard(path), revalidateSeconds);
export const readAllMarkdown = async (): ReturnType<GitProvider['readAllMarkdown']> =>
  new Map([...(await provider.readAllMarkdown())].filter(([path]) => !hidden(path)));
export const listCommitsSince = (sinceIso: string): ReturnType<GitProvider['listCommitsSince']> => provider.listCommitsSince(sinceIso);
export const listCommitsAfter = (sha: string): ReturnType<GitProvider['listCommitsAfter']> => provider.listCommitsAfter(sha);
export const commitBefore = (iso: string): ReturnType<GitProvider['commitBefore']> => provider.commitBefore(iso);
export const readFileAt = (path: string, sha: string): ReturnType<GitProvider['readFileAt']> => provider.readFileAt(guard(path), sha);
export const getCommitDiff = (commitId: string): ReturnType<GitProvider['getCommitDiff']> => provider.getCommitDiff(commitId);
export const commitFile = (args: CommitFileArgs): ReturnType<GitProvider['commitFile']> => provider.commitFile({ ...args, path: guard(args.path) });
export const mutateFile = (args: MutateFileArgs): ReturnType<GitProvider['mutateFile']> => provider.mutateFile({ ...args, path: guard(args.path) });
export const blobUrl = (path: string): string => provider.blobUrl(path);
export const commitsUrl = (path: string): string => provider.commitsUrl(path);
