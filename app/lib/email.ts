/**
 * Email, through Resend's HTTP API. Off unless RESEND_API_KEY and EMAIL_FROM
 * are both set. To use another service, change `sendEmail`; nothing else
 * knows which one it is.
 */
import type { NoticeReason } from './assignment';
import { cfg } from './config';
import { REASON_TEXT, prettyPath, threadLink, truncate, type ThreadNotice } from './notice';
import { findMember, type TeamMember } from './team';

const KEY = process.env.RESEND_API_KEY?.trim() ?? '';
const FROM = process.env.EMAIL_FROM?.trim() ?? '';

export function emailConfigured(): boolean {
  return Boolean(KEY && FROM);
}

/** Only teammates are emailed: a comment can name any address, and the message quotes the document. */
export function mayEmail(email: string, team: TeamMember[]): boolean {
  const domain = email.split('@')[1]?.toLowerCase();
  return Boolean(findMember(team, email)) || (Boolean(domain) && domain === cfg.team.allowedDomain);
}

export async function sendEmail(m: { to: string; subject: string; text: string; html: string }): Promise<{ ok: boolean; error?: string }> {
  if (!emailConfigured()) return { ok: false, error: 'RESEND_API_KEY and EMAIL_FROM are not both set' };
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json', 'User-Agent': 'team-os/1.0' },
      body: JSON.stringify({ from: FROM, ...m }),
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) return { ok: true };
    const error = `${res.status} ${truncate(await res.text(), 300)}`;
    console.error('Email failed:', error);
    return { ok: false, error };
  } catch (err) {
    console.error('Email threw:', err);
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const oneLine = (s: string): string => s.replace(/\s+/g, ' ').trim();

/** The message for one person. Plain on purpose: it has to read well in every mail client. */
export function threadEmail(n: ThreadNotice, reason: NoticeReason, team: TeamMember[]): { subject: string; text: string; html: string } {
  // Mentions are stored as "@name@company.com"; people read names.
  const body = n.body.replace(/@([\w.%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/g, (_, e: string) => `@${findMember(team, e)?.name ?? e}`);
  const what = `${n.fromName} ${REASON_TEXT[reason]}`;
  const doc = prettyPath(n.docPath);
  const link = threadLink(n);
  const quote = truncate(oneLine(n.quote), 200);
  return {
    subject: oneLine(`${what}: ${doc}`),
    text: `${what} in ${doc}.\n\n> ${quote}\n\n${body}\n\nOpen the thread: ${link}\n\nSent by ${cfg.brand.name}.`,
    html:
      `<div style="font-family:sans-serif;font-size:15px;line-height:1.5;color:#222;max-width:560px">` +
      `<p><strong>${esc(n.fromName)}</strong> ${esc(REASON_TEXT[reason])} in ${esc(doc)}.</p>` +
      `<blockquote style="margin:0 0 12px;padding-left:12px;border-left:3px solid #ccc;color:#666">${esc(quote)}</blockquote>` +
      `<p style="white-space:pre-wrap">${esc(body)}</p>` +
      `<p><a href="${esc(link)}">Open the thread</a></p>` +
      `<p style="font-size:12px;color:#888">Sent by ${esc(cfg.brand.name)}.</p></div>`,
  };
}
