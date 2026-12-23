import { currentAssignment } from '@/lib/assignment';
import type { Comment } from '@/lib/comments';

type InboxMessage = {
  body: string;
  author: string;
  authorName?: string;
  created: string;
  isReply: boolean;
};

/**
 * One open thread that involves the signed-in person: they are mentioned in
 * it, or it is assigned to them.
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
};

export type InboxStatus = 'unread' | 'resurfaced' | 'handled';

export function statusOf(
  item: Pick<InboxItem, 'latestActivityAt' | 'myLatestEngagementAt'>,
): InboxStatus {
  if (!item.myLatestEngagementAt) return 'unread';
  if (item.myLatestEngagementAt < item.latestActivityAt) return 'resurfaced';
  return 'handled';
}

export function needsAttention(
  item: Pick<InboxItem, 'latestActivityAt' | 'myLatestEngagementAt' | 'assignment'>,
): boolean {
  return Boolean(item.assignment) || statusOf(item) !== 'handled';
}

/** The inbox entry for `me` (lowercase email), or null if the thread does not involve them. */
export function buildInboxItem(docPath: string, comment: Comment, me: string): InboxItem | null {
  if (comment.resolved) return null;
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

  if (mentions.length === 0 && !assigning) return null;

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
  };
}
