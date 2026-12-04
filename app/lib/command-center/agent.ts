/**
 * The Command Center agent: one run per project.
 *
 *  1. Jira: issues matching the plan's query. Status maps to a work state deterministically.
 *     Issues linked from the plan update their item; the rest become "extra items" with a derived scope.
 *  2. Slack: messages since the last cursor in the plan's channels. Ticket keys and P-ranks match directly;
 *     the rest go to the model with a fixed output schema. Slack is read and the model is asked
 *     only on a model pass (lib/command-center/window.ts modelPassDue); the other hourly
 *     runs refresh Jira only. Short acknowledgements never reach the model, and a
 *     Jira issue the model already left out of the project is not sent again until it changes.
 *  3. Merge: deterministic beats model; the diff against the previous state becomes the change feed.
 *
 * Nothing is asserted without a permalink. The agent never writes to Jira or Slack.
 */

import Anthropic from '@anthropic-ai/sdk';
import { formatISO } from 'date-fns';
import { cfg, ticketKeyInText, ticketKeyRegex } from '@/lib/config';
import { jiraState, searchJira, type JiraIssue } from './jira';
import { readChannelSince, type SlackMessage } from './slack';
import { lateDays, emptyState, STUCK_LABEL, STATE_LABEL } from './state';
import type { Change, Evidence, ExtraItem, Flag, ItemState, Plan, ProjectState, StuckWhere, WorkState } from './types';

// The "standard" model from team-os.config.ts; COMMAND_CENTER_MODEL in env overrides it.
export const CC_MODEL = process.env.COMMAND_CENTER_MODEL ?? cfg.models.standard;

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY ?? '' });

type ModelOut = {
  items: Array<{
    rank: string;
    state?: WorkState;
    stuckWhere?: StuckWhere;
    stuckDetail?: string;
    promisedDate?: string;
    confidence: 'high' | 'medium' | 'low';
    evidence: Array<{ url: string; quote: string }>;
  }>;
  flags: Array<{ severity: 'bad' | 'warn' | 'info'; text: string; detail?: string; url: string }>;
  comms: Array<{ direction: 'sent' | 'received' | 'meeting' | 'planned'; who: string; topic: string; when: string; url: string; waitingOn?: 'us' | 'them' }>;
  jiraScope: Array<{ key: string; scope: 'this-project' | 'all-customers' | 'platform' | 'other'; reason: string }>;
};

const STUCK_WHERE = cfg.commandCenter.stuckWhere;

const OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['items', 'flags', 'comms', 'jiraScope'],
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['rank', 'confidence', 'evidence'],
        properties: {
          rank: { type: 'string' },
          state: { type: 'string', enum: ['progress', 'next', 'stuck', 'done'] },
          stuckWhere: { type: 'string', enum: STUCK_WHERE },
          stuckDetail: { type: 'string' },
          promisedDate: { type: 'string' },
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
          evidence: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['url', 'quote'], properties: { url: { type: 'string' }, quote: { type: 'string' } } } },
        },
      },
    },
    flags: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['severity', 'text', 'url'], properties: { severity: { type: 'string', enum: ['bad', 'warn', 'info'] }, text: { type: 'string' }, detail: { type: 'string' }, url: { type: 'string' } } },
    },
    comms: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['direction', 'who', 'topic', 'when', 'url'], properties: { direction: { type: 'string', enum: ['sent', 'received', 'meeting', 'planned'] }, who: { type: 'string' }, topic: { type: 'string' }, when: { type: 'string' }, url: { type: 'string' }, waitingOn: { type: 'string', enum: ['us', 'them'] } } },
    },
    jiraScope: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['key', 'scope', 'reason'], properties: { key: { type: 'string' }, scope: { type: 'string', enum: ['this-project', 'all-customers', 'platform', 'other'] }, reason: { type: 'string' } } },
    },
  },
};

const SYSTEM_RULES = `You read Slack messages and Jira comments for one project of a small team, and you update the state of the project's planned items. ${cfg.commandCenter.agentPersona}

States: "progress" (someone is working on it now), "next" (planned, not started), "stuck" (cannot move until something outside the owner's control happens), "done" (finished).
Where a stuck item is stuck, one of: ${STUCK_WHERE.map((w) => `"${w}"`).join(', ')}. In stuckDetail name the person and the thing that is owed, or whose decision is needed.

Rules:
- Only report an item when a message clearly speaks about it. Omit items with no news. Omitting means "no change".
- Never invent. Every claim carries the permalink of the message that supports it, and a short verbatim quote.
- Prefer "no change" over a guess. Use confidence "low" when the message is suggestive, "high" only when it states the fact.
- "Should be done tomorrow" is not done. A promised date goes in promisedDate, the state stays.
- A customer message with no reply from us is a comms entry with waitingOn "us"; something we asked the customer for is waitingOn "them".
- Flags are risks a lead should see: a blocker, a customer-facing failure, a missed promise, a person who went silent. Severity "bad" means a client is affected now.
- For Jira issues listed under "unscoped issues", say whether each belongs to this project, to all customers (a general bug or feature that affects every customer), to the platform (internal infra or tooling), or to something else. Base it on the text only.
- Output only the JSON described by the schema.`;

function planBlock(plan: Plan): string {
  const lines = [`Project: ${plan.fm.name} (${plan.fm.slug}). Stage: ${plan.fm.stage ?? ''}. Lead: ${plan.fm.lead ?? ''}.`, `Keywords: ${(plan.fm.sources?.keywords ?? []).join(', ')}`, '', 'Planned items (rank | lane | title | owner | ETA | links):'];
  for (const it of plan.items) lines.push(`${it.rank} | ${it.lane} | ${it.title} | ${it.owner} | ${it.eta || '-'} | ${it.links.join(' ') || '-'}`);
  return lines.join('\n');
}

function messagesBlock(msgs: SlackMessage[], jiraComments: Array<{ key: string; url: string; author: string; created: string; body: string }>, unscoped: JiraIssue[]): string {
  const out: string[] = [];
  if (msgs.length) {
    out.push('New Slack messages (channel · time · author · permalink):');
    for (const m of msgs) out.push(`${m.channelName} · ${m.when} · ${m.user} · ${m.permalink}\n${m.text.slice(0, 600)}\n`);
  }
  if (jiraComments.length) {
    out.push('New Jira comments:');
    for (const c of jiraComments) out.push(`${c.key} · ${c.created} · ${c.author} · ${c.url}\n${c.body.slice(0, 800)}\n`);
  }
  if (unscoped.length) {
    out.push('Unscoped issues (key · status · assignee · summary):');
    for (const u of unscoped) out.push(`${u.key} · ${u.status} · ${u.assignee || '-'} · ${u.summary}`);
  }
  return out.join('\n');
}

export async function askModel(plan: Plan, msgs: SlackMessage[], jiraComments: Array<{ key: string; url: string; author: string; created: string; body: string }>, unscoped: JiraIssue[]): Promise<ModelOut | null> {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  if (msgs.length === 0 && jiraComments.length === 0 && unscoped.length === 0) return null;
  // No prompt cache: with two passes a day nothing would hit, and the 1h
  // write used to cost double on every call.
  const res = await anthropic.messages.create({
    model: CC_MODEL,
    max_tokens: 4000,
    thinking: { type: 'adaptive' },
    output_config: { effort: 'low', format: { type: 'json_schema', schema: OUTPUT_SCHEMA } },
    system: [
      { type: 'text', text: SYSTEM_RULES },
      { type: 'text', text: planBlock(plan) },
    ],
    messages: [{ role: 'user', content: `Today is ${formatISO(new Date(), { representation: 'date' })}.\n\n${messagesBlock(msgs, jiraComments, unscoped)}` }],
  });
  if (res.stop_reason === 'refusal') return null;
  const text = res.content.filter((b): b is Anthropic.TextBlock => b.type === 'text').map((b) => b.text).join('');
  try {
    return JSON.parse(text) as ModelOut;
  } catch {
    return null;
  }
}

/** Does this issue mention any of the plan's scoping keywords? */
function textMatchesPlan(issue: JiraIssue, plan: Plan): string | null {
  const hay = `${issue.summary}\n${issue.description}\n${issue.labels.join(' ')}\n${issue.parent ?? ''}`.toLowerCase();
  for (const k of [plan.fm.name, ...(plan.fm.sources?.keywords ?? [])]) {
    if (k && hay.includes(k.toLowerCase())) return k;
  }
  return null;
}

function itemForKey(plan: Plan, key: string): string | null {
  const it = plan.items.find((i) => i.links.some((l) => l.toUpperCase() === key || l.toUpperCase().endsWith(`/${key}`)));
  return it?.rank ?? null;
}

function pushEvidence(target: ItemState, ev: Evidence, max = 8) {
  if (target.evidence.some((e) => e.url && e.url === ev.url && e.text === ev.text)) return;
  target.evidence.unshift(ev);
  target.evidence = target.evidence.slice(0, max);
}

export type RunResult = { state: ProjectState; summary: string };

/**
 * Messages worth the model's time. Ranks and ticket keys were already matched
 * deterministically above, so a short message with no link and no rank is an
 * acknowledgement ("on it", "thanks", "yes") and is dropped.
 */
export function slackForModel(msgs: SlackMessage[], plan: Plan): SlackMessage[] {
  const ranks = plan.items.map((i) => i.rank);
  return msgs.filter((m) => {
    const text = m.text.trim();
    const words = text.split(/\s+/).filter(Boolean).length;
    if (words >= 12) return true;
    if (/https?:\/\//.test(text)) return true;
    if (ticketKeyInText('i').test(text)) return true;
    return ranks.some((r) => new RegExp(`\\b${r}\\b`).test(text));
  });
}

export async function runProject(plan: Plan, prev: ProjectState | null, opts: { jira: boolean; slack: boolean; model?: boolean; now?: Date }): Promise<RunResult> {
  const now = opts.now ?? new Date();
  const modelPass = opts.model === true;
  const nowIso = now.toISOString();
  const base = prev ?? emptyState(plan.fm.slug);
  // Deep-ish copy so we can diff against prev.
  const next: ProjectState = JSON.parse(JSON.stringify(base)) as ProjectState;
  next.source = 'cron';
  next.generatedAt = nowIso;
  const changes: Change[] = [];
  const notes: string[] = [];

  // Ensure every plan item has a state entry.
  for (const it of plan.items) if (!next.items[it.rank]) next.items[it.rank] = { state: 'next', confidence: 'low', evidence: [] };

  // ---- Jira (deterministic)
  let jiraComments: Array<{ key: string; url: string; author: string; created: string; body: string }> = [];
  let unscoped: JiraIssue[] = [];
  if (opts.jira && plan.fm.sources?.jira_jql) {
    const issues = await searchJira(plan.fm.sources.jira_jql);
    // Comments accumulate until a model pass reads them (the cursor moves only then).
    const cursor = base.cursors.jiraComments ?? base.cursors.jiraUpdated;
    const linkedKeys = new Set<string>();
    for (const issue of issues) {
      const rank = itemForKey(plan, issue.key);
      const js = jiraState(issue);
      if (rank) {
        linkedKeys.add(issue.key);
        const cur = next.items[rank];
        // A linked item follows the worst of its tickets; done only when all linked tickets are done.
        const siblings = plan.items.find((i) => i.rank === rank)?.links.filter((l) => ticketKeyRegex().test(l)) ?? [];
        const allDone = siblings.length > 0 && siblings.every((k) => issues.find((x) => x.key === k.toUpperCase())?.statusCategory === 'Done');
        const proposed: WorkState = allDone ? 'done' : js.state === 'done' ? cur.state === 'done' ? 'done' : cur.state : js.state;
        if (proposed !== cur.state) {
          changes.push({ when: nowIso, ref: rank, from: STATE_LABEL[cur.state], to: STATE_LABEL[proposed], text: `${issue.key} moved to ${issue.status}`, url: issue.url, source: 'jira' });
          cur.state = proposed;
          cur.since = nowIso;
          if (proposed !== 'stuck') delete cur.stuckWhere;
        }
        if (js.stuck && proposed === 'stuck') cur.stuckWhere = cur.stuckWhere ?? js.stuck;
        cur.lastSignal = issue.updated;
        cur.confidence = 'high';
        pushEvidence(cur, { when: issue.updated, source: 'jira', url: issue.url, text: `${issue.key} ${issue.status}${issue.assignee ? ` · ${issue.assignee}` : ''}` });
      }
      if (cursor) {
        for (const c of issue.comments) if (c.created > cursor) jiraComments.push({ key: issue.key, url: issue.url, author: c.author, created: c.created, body: c.body });
      }
    }
    // Extra items: in scope by query but not linked from the plan.
    const extras: ExtraItem[] = [];
    for (const issue of issues) {
      if (linkedKeys.has(issue.key) || issue.statusCategory === 'Done') continue;
      const hit = textMatchesPlan(issue, plan);
      const prevExtra = base.extraItems.find((e) => e.key === issue.key);
      if (hit) {
        extras.push({ key: issue.key, title: issue.summary, state: jiraState(issue).state, status: issue.status, assignee: issue.assignee, url: issue.url, updated: issue.updated, scope: 'derived', reason: `mentions "${hit}"` });
      } else if (prevExtra && prevExtra.updated === issue.updated) {
        extras.push({ ...prevExtra, state: jiraState(issue).state, status: issue.status, assignee: issue.assignee });
      } else if (base.unscopedSeen?.[issue.key] === issue.updated) {
        // The model already looked at this version of the issue and left it out.
      } else {
        unscoped.push(issue);
      }
    }
    next.extraItems = extras;
    next.cursors.jiraUpdated = nowIso;
    if (modelPass) next.cursors.jiraComments = nowIso;
    // Forget verdicts on issues that left the query.
    const live = new Set(issues.map((i) => i.key));
    next.unscopedSeen = Object.fromEntries(Object.entries(base.unscopedSeen ?? {}).filter(([k]) => live.has(k)));
    next.synced.jira = nowIso;
    notes.push(`jira ${issues.length} issues, ${jiraComments.length} new comments, ${unscoped.length} unscoped`);
  }

  // ---- Slack (model)
  let msgs: SlackMessage[] = [];
  if (!modelPass) {
    notes.push('model pass not due');
  } else if (opts.slack && plan.fm.sources?.slack?.length) {
    for (const ch of plan.fm.sources.slack) {
      try {
        const got = await readChannelSince(ch, base.cursors.slack[ch]);
        msgs.push(...got);
        if (got.length) next.cursors.slack[ch] = got[got.length - 1].ts;
        else if (!next.cursors.slack[ch]) next.cursors.slack[ch] = String(Math.floor(now.getTime() / 1000));
      } catch (err) {
        notes.push(`slack ${ch} failed: ${(err as Error).message}`);
      }
    }
    next.synced.slack = nowIso;
    notes.push(`slack ${msgs.length} messages`);
  }

  // Direct matches: a message naming a P-rank or a linked ticket key becomes evidence without the model.
  for (const m of msgs) {
    for (const it of plan.items) {
      const keys = it.links.filter((l) => ticketKeyRegex().test(l)).map((k) => k.toUpperCase());
      const mentions = new RegExp(`\\b${it.rank}\\b`).test(m.text) || keys.some((k) => m.text.toUpperCase().includes(k));
      if (mentions) pushEvidence(next.items[it.rank], { when: m.when, source: 'slack', url: m.permalink, text: `${m.user} in ${m.channelName}: ${m.text.slice(0, 160)}` });
    }
  }

  const forModel = modelPass ? slackForModel(msgs, plan) : [];
  const out = modelPass
    ? await askModel(plan, forModel, jiraComments, unscoped).catch((err) => {
        notes.push(`model failed: ${(err as Error).message}`);
        return null;
      })
    : null;
  if (modelPass) {
    next.cursors.modelAt = nowIso;
    notes.push(`model pass: ${forModel.length} of ${msgs.length} messages, ${jiraComments.length} comments, ${unscoped.length} unscoped${out ? '' : ', no model output'}`);
  }
  if (out) {
    // Every unscoped issue the model saw is settled for this version of it.
    next.unscopedSeen = next.unscopedSeen ?? {};
    for (const u of unscoped) next.unscopedSeen[u.key] = u.updated;
    for (const o of out.items) {
      const cur = next.items[o.rank];
      if (!cur) continue;
      for (const e of o.evidence) pushEvidence(cur, { when: nowIso, source: 'slack', url: e.url, text: e.quote.slice(0, 200) });
      cur.lastSignal = nowIso;
      // Model may not override a high-confidence Jira state unless it is confident too.
      const jiraBacked = cur.evidence.some((e) => e.source === 'jira');
      if (o.state && o.state !== cur.state && (o.confidence === 'high' || !jiraBacked)) {
        changes.push({ when: nowIso, ref: o.rank, from: STATE_LABEL[cur.state], to: STATE_LABEL[o.state], text: o.evidence[0]?.quote.slice(0, 140) ?? 'reported in Slack', url: o.evidence[0]?.url, source: 'slack' });
        cur.state = o.state;
        cur.since = nowIso;
        cur.confidence = o.confidence;
      }
      if (o.stuckWhere && cur.state === 'stuck') {
        cur.stuckWhere = o.stuckWhere;
        cur.stuckDetail = o.stuckDetail;
      }
    }
    const flags: Flag[] = out.flags.map((f) => ({ severity: f.severity, text: f.text, detail: f.detail, source: 'slack', url: f.url }));
    // Keep prior flags that are not superseded (same text), drop nothing automatically except duplicates.
    next.flags = [...flags, ...base.flags.filter((f) => !flags.some((g) => g.text === f.text))].slice(0, 25);
    for (const c of out.comms) {
      next.comms.touches.unshift({ when: c.when, direction: c.direction, who: c.who, topic: c.topic, url: c.url });
      if (c.waitingOn === 'us') next.comms.waitingOnUs.unshift({ who: c.who, topic: c.topic, since: c.when, owner: '', url: c.url });
      if (c.waitingOn === 'them') next.comms.waitingOnThem.unshift({ who: c.who, topic: c.topic, since: c.when, owner: '', url: c.url });
    }
    next.comms.touches = next.comms.touches.slice(0, 60);
    for (const s of out.jiraScope) {
      const issue = unscoped.find((u) => u.key === s.key);
      if (!issue) continue;
      if (s.scope === 'this-project' || s.scope === 'all-customers' || s.scope === 'platform') {
        next.extraItems.push({ key: issue.key, title: issue.summary, state: jiraState(issue).state, status: issue.status, assignee: issue.assignee, url: issue.url, updated: issue.updated, scope: s.scope === 'this-project' ? 'derived' : s.scope, reason: s.reason });
      }
    }
  }

  // ---- Late and silent detection (deterministic). Items with a hand-set state in the plan are left alone.
  for (const it of plan.items) {
    const cur = next.items[it.rank];
    if (plan.overrides.some((o) => o.rank === it.rank)) {
      cur.lateDays = 0;
      continue;
    }
    const late = lateDays(it.eta, cur.state, now);
    cur.lateDays = late;
    if (late > 0 && cur.state === 'progress' && !(base.items[it.rank]?.lateDays)) {
      changes.push({ when: nowIso, ref: it.rank, from: STATE_LABEL[cur.state], to: 'Late', text: `${it.title} passed its ETA (${it.eta})`, source: 'repo' });
    }
    if (cur.state === 'progress' && cur.lastSignal && (now.getTime() - new Date(cur.lastSignal).getTime()) / 86400000 > 7) {
      if (!next.flags.some((f) => f.ref === it.rank && f.text.startsWith('No signal'))) {
        next.flags.push({ severity: 'warn', text: `No signal on ${it.rank} for over a week`, detail: it.title, source: 'repo', ref: it.rank });
      }
    }
  }

  next.changes = [...changes, ...base.changes].slice(0, 200);
  return { state: next, summary: notes.join('; ') || 'no sources configured' };
}

export { STUCK_LABEL };
