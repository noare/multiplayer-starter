/**
 * Slack notification for what happens in a thread: a mention, an assignment,
 * a reply, and closing or reopening it.
 *
 * Who gets Slack and who gets email is decided in lib/notify.ts.
 * If SLACK_BOT_TOKEN is not configured, notifications silently no-op.
 * That way the comment commit always succeeds even if Slack is down or
 * not yet set up.
 *
 * Slack user IDs are resolved from email via users.lookupByEmail (cached for
 * an hour). team.yaml's `slack` field is an optional override — leave blank
 * and the system will figure it out.
 */

import type { NoticeReason } from './assignment';
import { REASON_TEXT, prettyPath, threadLink, truncate, type ThreadNotice } from './notice';
import { cacheSlackIds, findMember, loadTeam, type TeamMember } from './team';

const TOKEN = process.env.SLACK_BOT_TOKEN ?? '';
const FALLBACK_CHANNEL = process.env.SLACK_DEFAULT_CHANNEL ?? '';

const userIdCache = new Map<string, { userId: string | null; fetchedAt: number }>();
const CACHE_TTL_MS = 60 * 60 * 1000;

async function resolveSlackUserId(email: string): Promise<string | null> {
  const key = email.toLowerCase();
  const hit = userIdCache.get(key);
  if (hit && Date.now() - hit.fetchedAt < CACHE_TTL_MS) {
    return hit.userId;
  }
  const url = `https://slack.com/api/users.lookupByEmail?email=${encodeURIComponent(email)}`;
  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${TOKEN}` },
    });
    const data = (await res.json()) as { ok: boolean; user?: { id: string }; error?: string };
    const userId = data.ok && data.user ? data.user.id : null;
    userIdCache.set(key, { userId, fetchedAt: Date.now() });
    if (!data.ok) console.error('users.lookupByEmail failed for', email, ':', data.error);
    return userId;
  } catch (err) {
    console.error('users.lookupByEmail threw for', email, ':', err);
    return null;
  }
}

/**
 * One direct message per person. Returns the emails (lowercase) of the people
 * Slack accepted a message for, so the caller can reach the rest another way.
 */
export async function sendThreadDms(n: ThreadNotice, team: TeamMember[]): Promise<Set<string>> {
  const reached = new Set<string>();
  const toCache: { email: string; slackId: string }[] = [];
  await Promise.allSettled(
    n.notices.map(async ({ email, reason }) => {
      const { channel, name, wasLookedUp } = await resolveTarget(email, team);
      if (!channel) return;
      const sent = await slackPost('chat.postMessage', message(n, channel, name, reason));
      if (!sent.ok) return;
      reached.add(email.toLowerCase());
      if (wasLookedUp) toCache.push({ email: email.toLowerCase(), slackId: channel });
    }),
  );
  // Persist newly-resolved Slack IDs into team.yaml so the next mention doesn't
  // need the lookup API. Fire-and-forget.
  if (toCache.length) {
    cacheSlackIds(toCache).catch((err) => console.error('cacheSlackIds failed:', err));
  }
  return reached;
}

/** SLACK_DEFAULT_CHANNEL stands in for someone who could not be reached. No-op when it is not set. */
export async function postThreadToDefaultChannel(
  n: ThreadNotice,
  person: { email: string; reason: NoticeReason },
  team: TeamMember[],
): Promise<void> {
  if (!TOKEN || !FALLBACK_CHANNEL) return;
  const name = findMember(team, person.email)?.name ?? person.email;
  await slackPost('chat.postMessage', message(n, FALLBACK_CHANNEL, name, person.reason));
}

type ResolvedTarget = {
  /** The person's Slack ID, or null when Slack does not know them. */
  channel: string | null;
  name: string;
  /** True when we just resolved this via Slack API and should write it back */
  wasLookedUp: boolean;
};

async function resolveTarget(email: string, team: TeamMember[]): Promise<ResolvedTarget> {
  const member = findMember(team, email);
  const name = member?.name ?? email;
  // An explicit Slack ID in team.yaml wins.
  if (member?.slack) return { channel: member.slack, name, wasLookedUp: false };
  // Only people already in team.yaml are written back (don't auto-add strangers).
  const userId = await resolveSlackUserId(email);
  return { channel: userId, name, wasLookedUp: Boolean(userId && member) };
}

function message(n: ThreadNotice, channel: string, name: string, reason: NoticeReason): Record<string, unknown> {
  const url = threadLink(n);
  const section = (text: string) => ({ type: 'section', text: { type: 'mrkdwn', text } });
  return {
    channel,
    text: `${name}, ${n.fromName} ${REASON_TEXT[reason]} on ${n.docPath}: "${truncate(n.body, 140)}" ${url}`,
    // A plain link, not a button: Slack expects an app with buttons to answer clicks.
    blocks: [
      section(`*${n.fromName}* ${REASON_TEXT[reason]} in *<${url}|${prettyPath(n.docPath)}>*`),
      section(`> _${truncate(n.quote, 160)}_\n\n${truncate(n.body, 2500)}`),
      section(`<${url}|Open thread>`),
    ],
    unfurl_links: false,
  };
}

async function slackPost(method: string, payload: Record<string, unknown>): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`https://slack.com/api/${method}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${TOKEN}`,
        'Content-Type': 'application/json; charset=utf-8',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8000),
    });
    const data = (await res.json()) as { ok: boolean; error?: string };
    if (!data.ok) {
      console.error(`Slack ${method} failed:`, data.error);
    }
    return { ok: data.ok, error: data.error };
  } catch (err) {
    console.error(`Slack ${method} threw:`, err);
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Send a direct message to one person by email (team.yaml override, then
 * users.lookupByEmail, then the default channel). No-op without a bot
 * token. Used by "Train the recap" to route reviewer feedback.
 */
export async function sendSlackDm(args: { toEmail: string; text: string; blocks?: unknown[] }): Promise<boolean> {
  if (!TOKEN) return false;
  const team = await loadTeam();
  const target = await resolveTarget(args.toEmail, team);
  const channel = target.channel ?? (FALLBACK_CHANNEL || null);
  if (!channel) return false;
  await slackPost('chat.postMessage', {
    channel,
    text: args.text,
    ...(args.blocks ? { blocks: args.blocks } : {}),
    unfurl_links: false,
  });
  return true;
}

export function slackConfigured(): boolean {
  return Boolean(TOKEN);
}

/** Post to a member ID (lands in the app's DM with them) or a channel ID. */
export async function postSlackMessage(args: { channel: string; text: string; blocks?: unknown[] }): Promise<{ ok: boolean; error?: string }> {
  if (!TOKEN) return { ok: false, error: 'SLACK_BOT_TOKEN not set' };
  return slackPost('chat.postMessage', {
    channel: args.channel,
    text: args.text,
    ...(args.blocks ? { blocks: args.blocks } : {}),
    unfurl_links: false,
    unfurl_media: false,
  });
}

/**
 * Turn what someone typed into a Slack ID: a member / channel ID passes
 * through, an @handle is matched against users.list (handle or display
 * name, needs users:read), and blank falls back to their email
 * (users.lookupByEmail). Null when nothing matches.
 */
export async function resolveSlackRecipient(input: string, email: string): Promise<string | null> {
  if (!TOKEN) return null;
  const raw = input.trim();
  if (!raw) return resolveSlackUserId(email);
  if (/^[UWCG][A-Z0-9]{6,}$/.test(raw)) return raw;
  const handle = raw.replace(/^@/, '').toLowerCase();
  let cursor = '';
  for (let page = 0; page < 20; page++) {
    const url = new URL('https://slack.com/api/users.list');
    url.searchParams.set('limit', '200');
    if (cursor) url.searchParams.set('cursor', cursor);
    try {
      const res = await fetch(url, { headers: { Authorization: `Bearer ${TOKEN}` } });
      const data = (await res.json()) as {
        ok: boolean;
        error?: string;
        members?: Array<{ id: string; name?: string; deleted?: boolean; profile?: { display_name?: string } }>;
        response_metadata?: { next_cursor?: string };
      };
      if (!data.ok) {
        console.error('users.list failed:', data.error);
        return null;
      }
      const hit = (data.members ?? []).find(
        (m) => !m.deleted && (m.name?.toLowerCase() === handle || m.profile?.display_name?.toLowerCase() === handle),
      );
      if (hit) return hit.id;
      cursor = data.response_metadata?.next_cursor ?? '';
      if (!cursor) return null;
    } catch (err) {
      console.error('users.list threw:', err);
      return null;
    }
  }
  return null;
}
