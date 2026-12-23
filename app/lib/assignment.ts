import type { Comment } from '@/lib/comments';

/**
 * Who a thread is for: mentions, participants and the current assignee.
 *
 * Kept apart from lib/comments.ts, which parses files, so that pages which
 * only need these rules do not load the YAML parser.
 */

export function extractMentions(body: string): string[] {
  const found = new Set<string>();
  const regex = /@([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(body))) {
    found.add(match[1]);
  }
  return Array.from(found);
}

export type Assignment = {
  email: string;
  name?: string;
  /** The message that made the assignment: the thread's own id, or a reply's. */
  messageId: string;
};

/**
 * Who a thread is assigned to now, or null.
 *
 * An assignment is part of the message that made it, not a field on the
 * thread. Reassigning adds a message, so two people doing it at once cannot
 * overwrite each other, the history stays readable, and deleting the message
 * hands the thread back to whoever had it before.
 */
export function currentAssignment(comment: Comment): Assignment | null {
  const messages = [comment, ...(comment.thread ?? [])];
  for (let i = messages.length - 1; i >= 0; i--) {
    const { assignee, assigneeName, id } = messages[i];
    if (assignee) return { email: assignee, name: assigneeName, messageId: id };
  }
  return null;
}

/** Everyone who has written in a thread, in order of first message. */
export function participants(comment: Comment): { email: string; name?: string }[] {
  const seen = new Map<string, { email: string; name?: string }>();
  for (const m of [comment, ...(comment.thread ?? [])]) {
    const key = m.author.toLowerCase();
    if (!seen.has(key)) seen.set(key, { email: m.author, name: m.authorName });
  }
  return Array.from(seen.values());
}

/** Text of a message that only assigns. Written out so the file reads on its own. */
export function assignmentText(email: string): string {
  return `Assigned to @${email}`;
}
