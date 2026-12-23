/**
 * Slack notification for what happens in a thread: a mention, an assignment,
 * a reply, and closing or reopening it.
 *
 * If SLACK_BOT_TOKEN is not configured, notifications silently no-op.
 * That way the comment commit always succeeds even if Slack is down or
 * not yet set up.
 *
 * Slack user IDs are resolved from email via users.lookupByEmail (cached for
 * an hour). team.yaml's `slack` field is an optional override — leave blank
 * and the system will figure it out.
 */

import type { NoticeReason } from './assignment';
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

type NotifyArgs = {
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

export async function notifyThread(args: NotifyArgs): Promise<void> {
  if (!args.notices.length) return;
  if (!TOKEN) return;

  const team = await loadTeam();
  const resolved = await Promise.all(
    args.notices.map(async (n) => ({ ...(await resolveTarget(n.email, team)), reason: n.reason })),
  );

  // Send DMs in parallel
  await Promise.allSettled(
    resolved.map(async (target) => {
      if (!target.channel) return;
      // The shared channel stands in for someone Slack does not know only when
      // they are asked for by name. Every reply would be noise there.
      if (target.isFallback && target.reason !== 'assigned' && target.reason !== 'mentioned') return;
      await slackPost('chat.postMessage', {
        channel: target.channel,
        text: plainText(args, target.name, target.reason),
        blocks: blocks(args, target.reason),
        unfurl_links: false,
      });
    }),
  );

  // After sending, persist any newly-resolved Slack IDs back into team.yaml
  // so the next mention doesn't need to hit the lookup API. Fire-and-forget.
  const toCache = resolved
    .filter((r) => r.wasLookedUp && r.channel)
    .map((r) => ({ email: r.email, slackId: r.channel as string }));
  if (toCache.length) {
    cacheSlackIds(toCache).catch((err) =>
      console.error('cacheSlackIds failed:', err),
    );
  }
}

type ResolvedTarget = {
  channel: string | null;
  name: string;
  email: string;
  /** True when we just resolved this via Slack API and should write it back */
  wasLookedUp: boolean;
  /** True when `channel` is the shared default channel, not the person. */
  isFallback?: boolean;
};

async function resolveTarget(email: string, team: TeamMember[]): Promise<ResolvedTarget> {
  const normalized = email.toLowerCase();
  const member = team.find((m) => m.email === normalized);
  const name = member?.name ?? email;

  // 1. Explicit slack ID in team.yaml wins (no write-back needed)
  if (member?.slack) {
    return { channel: member.slack, name, email: normalized, wasLookedUp: false };
  }

  // 2. Try Slack's email lookup — write back if successful AND we know who
  //    this person is from team.yaml (don't auto-add strangers).
  const userId = await resolveSlackUserId(email);
  if (userId) {
    return {
      channel: userId,
      name,
      email: normalized,
      wasLookedUp: Boolean(member),
    };
  }

  // 3. Fallback to default channel
  return {
    channel: FALLBACK_CHANNEL || null,
    name,
    email: normalized,
    wasLookedUp: false,
    isFallback: true,
  };
}

const REASON_TEXT: Record<NoticeReason, string> = {
  assigned: 'assigned you a thread',
  mentioned: 'mentioned you',
  replied: "replied in a thread you're in",
  resolved: "closed a thread you're in",
  reopened: "reopened a thread you're in",
};

function plainText(args: NotifyArgs, name: string, reason: NoticeReason): string {
  const threadUrl = threadLink(args.appUrl, args.docPath, args.commentId);
  return `${name}, ${args.fromName} ${REASON_TEXT[reason]} on ${args.docPath}: "${truncate(args.body, 140)}" ${threadUrl}`;
}

function blocks(args: NotifyArgs, reason: NoticeReason): unknown[] {
  const threadUrl = threadLink(args.appUrl, args.docPath, args.commentId);
  return [
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*${args.fromName}* ${REASON_TEXT[reason]} in *<${threadUrl}|${prettyPath(args.docPath)}>*`,
      },
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `> _${truncate(args.quote, 160)}_\n\n${args.body}`,
      },
    },
    {
      type: 'actions',
      elements: [
        {
          type: 'button',
          text: { type: 'plain_text', text: 'Open thread' },
          url: threadUrl,
          style: 'primary',
        },
      ],
    },
  ];
}

function threadLink(appUrl: string, docPath: string, commentId: string): string {
  return `${appUrl}/doc/${docPath}#comment-${commentId}`;
}

function prettyPath(path: string): string {
  return path.replace(/\.md$/, '').split('/').join(' / ');
}

function truncate(s: string, n: number): string {
  return s.length <= n ? s : s.slice(0, n - 1) + '…';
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
  if (!target.channel) return false;
  await slackPost('chat.postMessage', {
    channel: target.channel,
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
