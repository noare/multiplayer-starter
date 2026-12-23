import type { NoticeReason } from './assignment';

/** Something that happened in a thread, and who should hear about it. Slack and email word it from here. */
export type ThreadNotice = {
  /** One entry per person, from `noticesFor`. */
  notices: { email: string; reason: NoticeReason }[];
  fromName: string;
  fromEmail: string;
  docPath: string;
  commentId: string;
  body: string;
  quote: string;
  appUrl: string;
};

export const REASON_TEXT: Record<NoticeReason, string> = {
  assigned: 'assigned you a thread',
  mentioned: 'mentioned you',
  replied: "replied in a thread you're in",
  resolved: "closed a thread you're in",
  reopened: "reopened a thread you're in",
};

export function threadLink(n: Pick<ThreadNotice, 'appUrl' | 'docPath' | 'commentId'>): string {
  return `${n.appUrl}/doc/${n.docPath}#comment-${n.commentId}`;
}

export function prettyPath(path: string): string {
  return path.replace(/\.md$/, '').split('/').join(' / ');
}

export function truncate(s: string, n: number): string {
  return s.length <= n ? s : s.slice(0, n - 1) + '…';
}
