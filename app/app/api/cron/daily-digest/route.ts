import { cfg } from '@/lib/config';
import { NextResponse } from 'next/server';
import {
  commitFile,
  getCommitDiff,
  listCommitsSince,
  readFile,
  type GitLabCommit,
  type GitLabCommitDiff,
} from '@/lib/gitlab';
import { extractCommentBlock, type Comment, type CommentReply } from '@/lib/comments';
import { generateDigest, type DigestChange, type DigestThread } from '@/lib/anthropic';
import { LOCAL_MODE, isLocalRequest } from '@/lib/local-mode';

export const dynamic = 'force-dynamic';
// Allow the run up to 60s (several git reads, and a model call when a key is set)
export const maxDuration = 60;

const WINDOW_MS = 24 * 60 * 60 * 1000;
const DIGEST_AUTHOR_EMAIL = cfg.bot.email;
const DIGEST_AUTHOR_NAME = `${cfg.bot.name} Digest`;
const SKIP_EMAILS = new Set([DIGEST_AUTHOR_EMAIL]);
const SKIP_TITLE = /^(command-center|daily digest)[(:]/;

function isAuthorized(req: Request): boolean {
  const auth = req.headers.get('authorization');
  return Boolean(
    process.env.CRON_SECRET && auth === `Bearer ${process.env.CRON_SECRET}`,
  );
}

export async function GET(req: Request) {
  // The scheduler sends `Authorization: Bearer ${CRON_SECRET}`; use the same header for a manual run.
  // Local mode needs no secret for requests addressed to this machine.
  if (!(LOCAL_MODE && isLocalRequest(req)) && !isAuthorized(req)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  try {
    const now = new Date();
    const since = new Date(now.getTime() - WINDOW_MS);
    const isoDate = now.toISOString().slice(0, 10);

    // 1. Pull commits in the window
    const commits = await listCommitsSince(since.toISOString());

    // 2. Filter out our own digest commits, team.yaml auto-cache noise and the
    //    bot's markdown writes (snapshot scaffolds, automatic good-use-case
    //    tags): they would otherwise be the bulk of the diff the model reads.
    const relevant = commits.filter((c) => {
      if (SKIP_EMAILS.has(c.author_email)) return false;
      if (c.title.startsWith('team.yaml: cache Slack IDs')) return false;
      if (SKIP_TITLE.test(c.title)) return false;
      return true;
    });

    // 3. Pull diffs for each commit; group by affected .md doc path
    const changesByPath = new Map<
      string,
      { commits: GitLabCommit[]; diffs: GitLabCommitDiff[] }
    >();
    const concurrency = 6;
    for (let i = 0; i < relevant.length; i += concurrency) {
      const batch = relevant.slice(i, i + concurrency);
      const diffs = await Promise.all(batch.map((c) => getCommitDiff(c.id)));
      batch.forEach((commit, j) => {
        for (const d of diffs[j]) {
          const p = d.new_path || d.old_path;
          if (!p.endsWith('.md')) continue;
          if (/(^|\/)(CLAUDE|AGENTS|README)\.md$/.test(p)) continue; // folder indexes are upkeep, not news
          if (isInfraPath(p)) continue;
          let entry = changesByPath.get(p);
          if (!entry) {
            entry = { commits: [], diffs: [] };
            changesByPath.set(p, entry);
          }
          entry.commits.push(commit);
          entry.diffs.push(d);
        }
      });
    }

    // 4. Build DigestChange list (skip files where only the comment block changed)
    const changes: DigestChange[] = [];
    for (const [docPath, { commits: docCommits, diffs }] of changesByPath) {
      const isCommentOnlyEdit = docCommits.every((c) =>
        /^(comment\(|edit\()/.test(c.title) &&
        c.title.startsWith('comment('),
      );
      if (isCommentOnlyEdit) continue;
      const titles = Array.from(new Set(docCommits.map((c) => c.title)));
      const authors = Array.from(new Set(docCommits.map((c) => c.author_name)));
      const diff = diffs.map((d) => d.diff).join('\n');
      changes.push({ docPath, commitTitles: titles, authors, diff, isNew: diffs.some((d) => d.new_file) });
    }

    // 5. Identify significant comment threads — read the affected files'
    //    current state and pick threads with >= 2 messages.
    const docsWithComments = new Set<string>();
    for (const c of relevant) {
      if (c.title.startsWith('comment(')) {
        const m = c.title.match(/^comment\(([^)]+)\)/);
        if (m) docsWithComments.add(m[1]);
      }
    }
    // Also include docs that were edited — they may have pre-existing threads
    for (const path of changesByPath.keys()) docsWithComments.add(path);

    const threads: DigestThread[] = [];
    const paths = Array.from(docsWithComments);
    for (let i = 0; i < paths.length; i += concurrency) {
      const batch = paths.slice(i, i + concurrency);
      const files = await Promise.all(batch.map((p) => readFile(p)));
      files.forEach((file, j) => {
        if (!file) return;
        const path = batch[j];
        const { comments } = extractCommentBlock(file.content);
        for (const c of comments) {
          // A thread resolved in the window is news; one resolved earlier is not.
          const resolvedNow = Boolean(c.resolved && c.resolvedAt && c.resolvedAt >= since.toISOString());
          if (c.resolved && !resolvedNow) continue;
          const messageCount = 1 + (c.thread?.length ?? 0);
          const openedNow = c.created >= since.toISOString();
          if (messageCount < 2 && !resolvedNow && !openedNow) continue;
          threads.push({
            docPath: path,
            id: c.id,
            quote: c.anchor.quote,
            messageCount,
            rootAuthor: c.authorName ?? c.author,
            participants: Array.from(new Set([c.authorName ?? c.author, ...(c.thread ?? []).map((r) => r.authorName ?? r.author)])),
            resolved: resolvedNow,
            resolvedBy: resolvedNow ? c.resolvedByName ?? c.resolvedBy : undefined,
            transcript: transcriptOf(c),
          });
        }
      });
    }

    // 6. If literally nothing happened, write a tiny note and return
    if (changes.length === 0 && threads.length === 0) {
      const quiet =
        `# Daily digest — ${isoDate}\n\n_Quiet day. No material doc changes or new discussions in the last 24 hours._\n`;
      await commitDigest(isoDate, quiet);
      return NextResponse.json({
        ok: true,
        date: isoDate,
        wrote: true,
        quiet: true,
      });
    }

    // 7. Write it: a narrative when a model key is set, a plain list otherwise
    const body = await generateDigest({ isoDate, changes, threads });
    const full = `# Daily digest — ${isoDate}\n\n${body.trim()}\n`;

    // 8. Commit as daily/YYYY-MM-DD.md
    const { commitId } = await commitDigest(isoDate, full);

    return NextResponse.json({
      ok: true,
      date: isoDate,
      changes: changes.length,
      threads: threads.length,
      commitId,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'unknown';
    console.error('daily-digest cron failed:', err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

async function commitDigest(isoDate: string, body: string) {
  const path = `${cfg.content.dailyDir}/${isoDate}.md`;
  return commitFile({
    path,
    content: body,
    message: `daily digest: ${isoDate}`,
    actorEmail: DIGEST_AUTHOR_EMAIL,
    actorName: DIGEST_AUTHOR_NAME,
    action: 'auto',
  });
}

function transcriptOf(c: Comment): string {
  const lines: string[] = [];
  lines.push(`${c.authorName ?? c.author}: ${c.body}`);
  for (const r of c.thread ?? []) {
    lines.push(`${r.authorName ?? r.author}: ${r.body}`);
  }
  return lines.join('\n');
}

const INFRA_DIRS = new Set([...cfg.content.excludedDirs, cfg.content.dailyDir, '.git']);
function isInfraPath(p: string): boolean {
  const segments = p.split('/');
  return INFRA_DIRS.has(segments[0]) || segments.some((s) => s === 'node_modules' || s.startsWith('.'));
}
