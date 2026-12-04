import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { GitLabRateLimitError, readAllMarkdown } from '@/lib/gitlab';
import { extractCommentBlock, type Comment } from '@/lib/comments';
import { cached } from '@/lib/cache';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Cache aggressively — commit/reply/resolve paths call invalidatePrefix('inbox:')
// after every write, so freshness is event-driven, not TTL-driven. The TTL only
// matters when nothing has been written; in that window a 5-min hit is safe.
// The scan itself reads every .md through readAllMarkdown (GraphQL, 100 files
// per request), not one files-API call per doc, so even a cold lambda stays
// far below the git provider's rate limit.
const INBOX_TTL_MS = 5 * 60_000;

const EXCLUDE = new Set(['CLAUDE.md', 'BACKLOG.md', 'README.md']);
const EXCLUDE_DIR = new Set(['.git', '.vitepress', 'node_modules', '.next', '.vercel', '.claude']);

/**
 * Inbox item — one per thread where the signed-in user is mentioned anywhere.
 *
 * The client derives status from `myLatestEngagementAt` vs `latestActivityAt`:
 *   - `myLatestEngagementAt == null`                      → unhandled (never engaged)
 *   - `myLatestEngagementAt <  latestActivityAt`          → re-surfaced (new activity since I engaged)
 *   - `myLatestEngagementAt >= latestActivityAt`          → handled
 *
 * Engagement = the user has authored or replied within this thread. We don't
 * persist a separate "dismissed" state — derived state is sufficient for the
 * "respond, then move on, then resurface on new activity" workflow.
 */
export type InboxItem = {
  docPath: string;
  commentId: string;
  threadAuthor: string;
  threadAuthorName?: string;
  quote: string;
  threadCreated: string;
  /** ISO timestamp of the most recent activity in the thread (root or any reply). */
  latestActivityAt: string;
  /** ISO timestamp of the user's most recent comment/reply in the thread. */
  myLatestEngagementAt: string | null;
  /** Total replies on the thread (for "N replies" hint). */
  replyCount: number;
  /** All places in the thread where the user is @-mentioned. Newest first. */
  mentions: Array<{
    body: string;
    author: string;
    authorName?: string;
    created: string;
    isReply: boolean;
  }>;
};

export async function GET() {
  const session = await getSession();
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const me = session.user.email.toLowerCase();

  try {
    const results = await cached(`inbox:${me}`, INBOX_TTL_MS, async () => {
      const files = await readAllMarkdown();
      const items: InboxItem[] = [];
      for (const [p, content] of files) {
        const name = p.slice(p.lastIndexOf('/') + 1);
        if (EXCLUDE.has(name)) continue;
        if (p.split('/').some((s) => EXCLUDE_DIR.has(s) || s.startsWith('.'))) continue;
        const { comments } = extractCommentBlock(content);
        for (const c of comments) {
          if (c.resolved) continue;
          const item = buildItemIfMentioned(p, c, me);
          if (item) items.push(item);
        }
      }
      // Sort by latest activity desc, so newest noise is on top.
      items.sort((a, b) => b.latestActivityAt.localeCompare(a.latestActivityAt));
      return items;
    });

    return NextResponse.json({ items: results });
  } catch (err) {
    if (err instanceof GitLabRateLimitError) {
      // Tell the client when to come back instead of failing as a generic 500.
      return NextResponse.json(
        { error: err.message },
        { status: 503, headers: { 'Retry-After': String(Math.ceil(err.retryAfterMs / 1000)) } },
      );
    }
    const message = err instanceof Error ? err.message : 'unknown';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

function buildItemIfMentioned(
  docPath: string,
  comment: Comment,
  me: string,
): InboxItem | null {
  const mentions: InboxItem['mentions'] = [];

  const rootMentionsMe = (comment.mentions ?? []).map((e) => e.toLowerCase()).includes(me);
  if (rootMentionsMe) {
    mentions.push({
      body: comment.body,
      author: comment.author,
      authorName: comment.authorName,
      created: comment.created,
      isReply: false,
    });
  }
  for (const r of comment.thread ?? []) {
    if ((r.mentions ?? []).map((e) => e.toLowerCase()).includes(me)) {
      mentions.push({
        body: r.body,
        author: r.author,
        authorName: r.authorName,
        created: r.created,
        isReply: true,
      });
    }
  }

  if (mentions.length === 0) return null;
  mentions.sort((a, b) => b.created.localeCompare(a.created));

  // Latest activity = max of root.created and every reply.created
  let latestActivityAt = comment.created;
  for (const r of comment.thread ?? []) {
    if (r.created > latestActivityAt) latestActivityAt = r.created;
  }

  // My engagement = max timestamp of: the comment if I authored it, any reply
  // I authored, or any reaction I placed on the root or any reply. Mentions
  // of me don't count — only my own outbound writes/acks. A reaction counts
  // as "I saw it, no further action" — exactly the "handled" signal.
  let myLatestEngagementAt: string | null = null;
  function bumpEngagement(ts: string) {
    if (!myLatestEngagementAt || ts > myLatestEngagementAt) {
      myLatestEngagementAt = ts;
    }
  }
  if (comment.author.toLowerCase() === me) bumpEngagement(comment.created);
  for (const reaction of comment.reactions ?? []) {
    if (reaction.author.toLowerCase() === me) bumpEngagement(reaction.created);
  }
  for (const r of comment.thread ?? []) {
    if (r.author.toLowerCase() === me) bumpEngagement(r.created);
    for (const reaction of r.reactions ?? []) {
      if (reaction.author.toLowerCase() === me) bumpEngagement(reaction.created);
    }
  }

  return {
    docPath,
    commentId: comment.id,
    threadAuthor: comment.author,
    threadAuthorName: comment.authorName,
    quote: comment.anchor.quote,
    threadCreated: comment.created,
    latestActivityAt,
    myLatestEngagementAt,
    replyCount: comment.thread?.length ?? 0,
    mentions,
  };
}
