/**
 * Slack read client for the Command Center agent. Read-only.
 * Needs a bot token with channels:history, channels:read, groups:history, groups:read, users:read,
 * and the bot invited to each channel it reads.
 */

import { cfg } from '@/lib/config';

export type SlackMessage = {
  channel: string;
  channelName: string;
  ts: string;
  when: string; // ISO
  user: string;
  text: string;
  permalink: string;
  threadTs?: string;
};

// `slack.workspaceDomain` in team-os.config.ts; env SLACK_WORKSPACE_DOMAIN overrides it.
const WORKSPACE = cfg.slack.workspaceDomain;

export function slackReadConfigured(): boolean {
  return Boolean(process.env.SLACK_BOT_TOKEN);
}

async function slackApi<T>(method: string, params: Record<string, string>): Promise<T> {
  const url = new URL(`https://slack.com/api/${method}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, { headers: { Authorization: `Bearer ${process.env.SLACK_BOT_TOKEN}` }, cache: 'no-store' });
  const json = (await res.json()) as T & { ok: boolean; error?: string };
  if (!json.ok) throw new Error(`Slack ${method} failed: ${json.error}`);
  return json;
}

const userCache = new Map<string, string>();
async function userName(id: string): Promise<string> {
  if (!id) return '';
  const hit = userCache.get(id);
  if (hit) return hit;
  try {
    const r = await slackApi<{ user: { real_name?: string; name?: string } }>('users.info', { user: id });
    const name = r.user.real_name ?? r.user.name ?? id;
    userCache.set(id, name);
    return name;
  } catch {
    return id;
  }
}

const channelCache = new Map<string, string>();
async function channelName(id: string): Promise<string> {
  const hit = channelCache.get(id);
  if (hit) return hit;
  try {
    const r = await slackApi<{ channel: { name?: string } }>('conversations.info', { channel: id });
    const name = r.channel.name ? `#${r.channel.name}` : id;
    channelCache.set(id, name);
    return name;
  } catch {
    return id;
  }
}

export function permalink(channel: string, ts: string): string {
  return `https://${WORKSPACE}.slack.com/archives/${channel}/p${ts.replace('.', '')}`;
}

/** Messages in a channel newer than `oldestTs` (Slack ts string), plus replies in threads touched in that window. */
export async function readChannelSince(channel: string, oldestTs: string | undefined, limit = 200): Promise<SlackMessage[]> {
  const name = await channelName(channel);
  const params: Record<string, string> = { channel, limit: String(limit), inclusive: 'false' };
  if (oldestTs) params.oldest = oldestTs;
  const r = await slackApi<{ messages: Array<{ ts: string; user?: string; text?: string; thread_ts?: string; subtype?: string; reply_count?: number }> }>('conversations.history', params);
  const out: SlackMessage[] = [];
  const threads = new Set<string>();
  for (const m of r.messages) {
    if (m.subtype && m.subtype !== 'thread_broadcast' && m.subtype !== 'bot_message') continue;
    if (!m.text) continue;
    if (m.reply_count && m.reply_count > 0) threads.add(m.ts);
    out.push({ channel, channelName: name, ts: m.ts, when: new Date(Number(m.ts) * 1000).toISOString(), user: await userName(m.user ?? ''), text: m.text, permalink: permalink(channel, m.ts), threadTs: m.thread_ts });
  }
  for (const t of threads) {
    try {
      const rr = await slackApi<{ messages: Array<{ ts: string; user?: string; text?: string }> }>('conversations.replies', { channel, ts: t, limit: '50', ...(oldestTs ? { oldest: oldestTs } : {}) });
      for (const m of rr.messages) {
        if (m.ts === t || !m.text) continue;
        if (out.some((x) => x.ts === m.ts)) continue;
        out.push({ channel, channelName: name, ts: m.ts, when: new Date(Number(m.ts) * 1000).toISOString(), user: await userName(m.user ?? ''), text: m.text, permalink: permalink(channel, m.ts), threadTs: t });
      }
    } catch {
      // thread read is best effort
    }
  }
  return out.sort((a, b) => Number(a.ts) - Number(b.ts));
}
