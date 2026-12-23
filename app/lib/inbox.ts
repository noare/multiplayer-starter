import { currentAssignment, involved } from '@/lib/assignment';
import type { Comment } from '@/lib/comments';

type InboxMessage = {
  body: string;
  author: string;
  authorName?: string;
  created: string;
  isReply: boolean;
};

/**
 * One thread that involves the signed-in person: they are mentioned in it, it
 * is assigned to them, or someone wrote after them. A thread someone else
 * closed stays for a week, for information only.
 *
 * Nothing is stored about read state. It follows from the thread:
 *   - assigned to me                                      → needs attention until it is
 *                                                           marked done or reassigned
 *   - `myLatestEngagementAt == null`                      → unread (never engaged)
 *   - `myLatestEngagementAt <  latestActivityAt`          → re-surfaced (new activity since)
 *   - `myLatestEngagementAt >= latestActivityAt`          → handled
 *
 * The difference is deliberate: replying answers a mention, but it does not
 * finish a task.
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
  /** ISO timestamp of the user's most recent comment/reply/reaction in the thread. */
  myLatestEngagementAt: string | null;
  /** Total replies on the thread (for "N replies" hint). */
  replyCount: number;
  /** All places in the thread where the user is @-mentioned. Newest first. */
  mentions: InboxMessage[];
  /** The message that assigned the thread to me, while it is still mine. */
  assignment: InboxMessage | null;
  /** The newest message by someone else after I first wrote in the thread. */
  reply: InboxMessage | null;
  /** Set when someone else closed the thread. */
  closed: { by: string; at: string } | null;
};

/** How long a thread someone else closed stays listed. */
const CLOSED_DAYS = 7;

export type InboxStatus = 'unread' | 'resurfaced' | 'handled';

export function statusOf(
  item: Pick<InboxItem, 'latestActivityAt' | 'myLatestEngagementAt'>,
): InboxStatus {
  if (!item.myLatestEngagementAt) return 'unread';
  if (item.myLatestEngagementAt < item.latestActivityAt) return 'resurfaced';
  return 'handled';
}

export function needsAttention(
  item: Pick<InboxItem, 'latestActivityAt' | 'myLatestEngagementAt' | 'assignment' | 'closed'>,
): boolean {
  if (item.closed) return false;
  return Boolean(item.assignment) || statusOf(item) !== 'handled';
}

/** The inbox entry for `me` (lowercase email), or null if the thread does not involve them. */
export function buildInboxItem(
  docPath: string,
  comment: Comment,
  me: string,
  now: Date = new Date(),
): InboxItem | null {
  const closed = comment.resolved ? closedByOther(comment, me, now) : null;
  if (comment.resolved && !closed) return null;
  const messages = [comment, ...(comment.thread ?? [])];
  const asInboxMessage = (m: (typeof messages)[number]): InboxMessage => ({
    body: m.body,
    author: m.author,
    authorName: m.authorName,
    created: m.created,
    isReply: m !== comment,
  });

  const mentions = messages
    .filter((m) => (m.mentions ?? []).some((e) => e.toLowerCase() === me))
    .map(asInboxMessage)
    .sort((a, b) => b.created.localeCompare(a.created));

  const current = currentAssignment(comment);
  const assigning =
    current?.email.toLowerCase() === me ? messages.find((m) => m.id === current.messageId) : undefined;

  // Messages are kept in the order they were written, so position, not the clock, says who came after.
  const mine = messages.findIndex((m) => m.author.toLowerCase() === me);
  const after = mine === -1 ? [] : messages.slice(mine + 1).filter((m) => m.author.toLowerCase() !== me);
  const reply = after.length ? asInboxMessage(after[after.length - 1]) : null;

  if (closed ? !involved(comment).includes(me) : mentions.length === 0 && !assigning && !reply) return null;

  const latestActivityAt = messages.reduce((t, m) => (m.created > t ? m.created : t), '');

  // My engagement = my latest message or reaction in the thread. Mentions of
  // me don't count, only my own writes. A reaction counts as "I saw it, no
  // further action", which is exactly the "handled" signal.
  let myLatestEngagementAt: string | null = null;
  const bump = (author: string, ts: string) => {
    if (author.toLowerCase() !== me) return;
    if (!myLatestEngagementAt || ts > myLatestEngagementAt) myLatestEngagementAt = ts;
  };
  for (const m of messages) {
    bump(m.author, m.created);
    for (const r of m.reactions ?? []) bump(r.author, r.created);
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
    assignment: assigning ? asInboxMessage(assigning) : null,
    reply,
    closed,
  };
}

function closedByOther(comment: Comment, me: string, now: Date): InboxItem['closed'] {
  const { resolvedAt, resolvedBy, resolvedByName } = comment;
  if (!resolvedAt || !resolvedBy || resolvedBy.toLowerCase() === me) return null;
  if (now.getTime() - Date.parse(resolvedAt) > CLOSED_DAYS * 24 * 60 * 60 * 1000) return null;
  return { by: resolvedByName ?? resolvedBy, at: resolvedAt };
}

/** The message to show for a thread: what made it my turn, else the newest thing said to me. */
export function headline(item: InboxItem): InboxMessage | null {
  if (item.closed) return null;
  if (item.assignment) return item.assignment;
  const mention = item.mentions[0] ?? null;
  if (!item.reply) return mention;
  return mention && mention.created >= item.reply.created ? mention : item.reply;
}
