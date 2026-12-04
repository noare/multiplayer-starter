/**
 * Jira Cloud REST client for the Command Center agent. Read-only.
 * Auth: Basic with JIRA_EMAIL + JIRA_API_TOKEN against the tracker site (`tracker.site` in
 * team-os.config.ts, e.g. https://<workspace>.atlassian.net; env JIRA_SITE overrides).
 */

import { cfg } from '@/lib/config';
import type { WorkState } from './types';

export type JiraIssue = {
  key: string;
  summary: string;
  status: string;
  statusCategory: string; // "To Do" | "In Progress" | "Done"
  issuetype: string;
  assignee: string;
  updated: string;
  created: string;
  duedate: string | null;
  labels: string[];
  parent: string | null;
  flagged: boolean;
  description: string;
  comments: Array<{ author: string; created: string; body: string }>;
  url: string;
};

export function jiraConfigured(): boolean {
  return Boolean(process.env.JIRA_SITE && process.env.JIRA_EMAIL && process.env.JIRA_API_TOKEN);
}

function site(): string {
  return cfg.tracker.site.replace(/\/$/, '');
}

function authHeader(): string {
  const token = Buffer.from(`${process.env.JIRA_EMAIL}:${process.env.JIRA_API_TOKEN}`).toString('base64');
  return `Basic ${token}`;
}

/** Flatten Atlassian Document Format to plain text, roughly. */
function adfText(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  const n = node as { type?: string; text?: string; content?: unknown[] };
  if (n.type === 'text') return n.text ?? '';
  const inner = (n.content ?? []).map(adfText).join(n.type === 'paragraph' || n.type === 'listItem' ? '' : '');
  return n.type === 'paragraph' || n.type === 'heading' || n.type === 'listItem' ? inner + '\n' : inner;
}

export async function searchJira(jql: string, maxResults = 100): Promise<JiraIssue[]> {
  const out: JiraIssue[] = [];
  let nextPageToken: string | undefined;
  const fields = ['summary', 'status', 'issuetype', 'assignee', 'updated', 'created', 'duedate', 'labels', 'parent', 'description', 'comment', 'priority'];
  for (let page = 0; page < 5; page += 1) {
    const res = await fetch(`${site()}/rest/api/3/search/jql`, {
      method: 'POST',
      headers: { Authorization: authHeader(), 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ jql, fields, maxResults, nextPageToken }),
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`Jira search failed: ${res.status} ${await res.text()}`);
    const json = (await res.json()) as { issues: Array<{ key: string; fields: Record<string, unknown> }>; nextPageToken?: string; isLast?: boolean };
    for (const it of json.issues ?? []) {
      const f = it.fields;
      const status = f.status as { name: string; statusCategory?: { name: string } } | undefined;
      const assignee = f.assignee as { displayName?: string } | null;
      const parent = f.parent as { fields?: { summary?: string } } | null;
      const comment = f.comment as { comments?: Array<{ author?: { displayName?: string }; created: string; body: unknown }> } | undefined;
      out.push({
        key: it.key,
        summary: String(f.summary ?? ''),
        status: status?.name ?? '',
        statusCategory: status?.statusCategory?.name ?? '',
        issuetype: (f.issuetype as { name?: string } | undefined)?.name ?? '',
        assignee: assignee?.displayName ?? '',
        updated: String(f.updated ?? ''),
        created: String(f.created ?? ''),
        duedate: (f.duedate as string | null) ?? null,
        labels: (f.labels as string[]) ?? [],
        parent: parent?.fields?.summary ?? null,
        flagged: Array.isArray(f.customfield_10021) && (f.customfield_10021 as unknown[]).length > 0,
        description: adfText(f.description).slice(0, 2000),
        comments: (comment?.comments ?? []).slice(-10).map((c) => ({ author: c.author?.displayName ?? '', created: c.created, body: adfText(c.body).slice(0, 1500) })),
        url: `${site()}/browse/${it.key}`,
      });
    }
    if (json.isLast || !json.nextPageToken) break;
    nextPageToken = json.nextPageToken;
  }
  return out;
}

/** Deterministic mapping from Jira status to a work state. */
export function jiraState(issue: JiraIssue): { state: WorkState; stuck?: 'capacity' } {
  if (issue.statusCategory === 'Done' || /^done$/i.test(issue.status)) return { state: 'done' };
  if (issue.flagged || /blocked/i.test(issue.status)) return { state: 'stuck', stuck: 'capacity' };
  if (/in progress|in review/i.test(issue.status)) return { state: 'progress' };
  return { state: 'next' };
}
