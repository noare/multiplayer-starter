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

/** Everyone a thread concerns, lowercase: who wrote in it, who was mentioned, who has it now. */
export function involved(comment: Comment): string[] {
  const out = new Set<string>();
  for (const m of [comment, ...(comment.thread ?? [])]) {
    out.add(m.author.toLowerCase());
    for (const e of m.mentions ?? []) out.add(e.toLowerCase());
  }
  const current = currentAssignment(comment);
  if (current) out.add(current.email.toLowerCase());
  return Array.from(out);
}

export type ThreadEvent = 'message' | 'resolved' | 'reopened';
export type NoticeReason = 'assigned' | 'mentioned' | 'replied' | 'resolved' | 'reopened';

/**
 * Who hears about something that happened in a thread, and why. Each person is
 * told once, for the strongest reason, and nobody is told about their own action.
 */
export function noticesFor(args: {
  event: ThreadEvent;
  actor: string;
  assignee?: string;
  mentions?: string[];
  /** People already in the thread. Leave empty when only the new names matter, as for an edit. */
  others?: string[];
}): { email: string; reason: NoticeReason }[] {
  const reasons = new Map<string, NoticeReason>();
  const add = (email: string, reason: NoticeReason) => {
    const key = email.toLowerCase();
    if (key !== args.actor.toLowerCase() && !reasons.has(key)) reasons.set(key, reason);
  };
  if (args.assignee) add(args.assignee, 'assigned');
  for (const e of args.mentions ?? []) add(e, 'mentioned');
  for (const e of args.others ?? []) add(e, args.event === 'message' ? 'replied' : args.event);
  return Array.from(reasons, ([email, reason]) => ({ email, reason }));
}

/** Text of a message that only assigns. Written out so the file reads on its own. */
export function assignmentText(email: string): string {
  return `Assigned to @${email}`;
}
