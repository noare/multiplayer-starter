/**
 * Plan and playbook parsers. Both are markdown with YAML frontmatter.
 *
 * plan.md body: every `## Heading` that is not a reserved section is a lane;
 * its table is `| Rank | Item | Owner | ETA | Links | Note |`.
 * Reserved sections: Checklist, Comms log, Decisions, Notes, Overrides.
 * Overrides table: `| Rank | State | Since | By | Note |`, state is one of In progress, Next,
 * Stuck (optionally `Stuck · on client`), Done. Written by the page action or by hand.
 *
 * playbook.md body: `## N · Phase name` sections, each with an optional
 * `Exit: ...` line and a table `| Item | Link | Auto |`.
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import matter from 'gray-matter';
import { cfg } from '@/lib/config';
import { listDir, readFileTextCached } from '@/lib/gitlab';
import type {
  ChecklistRow,
  CommsRow,
  DecisionRow,
  Plan,
  PlanOverride,
  StuckWhere,
  WorkState,
  PlanFrontmatter,
  PlanItem,
  Playbook,
  PlaybookItem,
  PlaybookPhase,
} from './types';

/** Root folder of plans and playbooks: `content.commandCenterDir` in team-os.config.ts. */
export const CC_ROOT = cfg.content.commandCenterDir.replace(/\/$/, '');
export const PLAYBOOK_DIR = `${CC_ROOT}/playbooks`;

const RESERVED = new Set(['checklist', 'comms log', 'decisions', 'notes', 'overrides']);

/**
 * GitLab first, local filesystem fallback (same pattern as lib/snapshots.ts). Reads go through
 * Vercel's data cache with a 60-second revalidation: the state files change hourly and the plans
 * change by commit, so a minute of staleness is fine and every page view no longer pays a GitLab
 * round trip per file.
 */
export async function loadRepoText(path: string): Promise<string | null> {
  try {
    const text = await readFileTextCached(path, 60);
    if (text !== null) return text;
  } catch {
    // fall through to local
  }
  const local = join(process.cwd(), path);
  if (existsSync(local)) return readFileSync(local, 'utf-8');
  return null;
}

export async function listProjectSlugs(): Promise<string[]> {
  const slugs = new Set<string>();
  try {
    // One request for the folder's children; a folder is a project when it holds a plan.md.
    const dirs = (await listDir(CC_ROOT)).filter((e) => e.type === 'tree' && e.name !== 'playbooks' && /^[a-z0-9][a-z0-9-]*$/.test(e.name));
    const checks = await Promise.all(dirs.map(async (d) => ((await loadRepoText(`${CC_ROOT}/${d.name}/plan.md`)) ? d.name : null)));
    for (const name of checks) if (name) slugs.add(name);
  } catch {
    // fall through
  }
  if (slugs.size === 0) {
    const local = join(process.cwd(), CC_ROOT);
    if (existsSync(local)) {
      for (const d of readdirSync(local, { withFileTypes: true })) {
        if (d.isDirectory() && d.name !== 'playbooks' && existsSync(join(local, d.name, 'plan.md'))) slugs.add(d.name);
      }
    }
  }
  return [...slugs].sort();
}

export function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function splitRow(line: string): string[] {
  const t = line.trim();
  if (!t.startsWith('|')) return [];
  return t.slice(1, t.endsWith('|') ? -1 : undefined).split('|').map((c) => c.trim());
}

function isSeparator(cells: string[]): boolean {
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

type Section = { heading: string; lines: string[] };

function sections(body: string): { intro: string[]; sections: Section[] } {
  const intro: string[] = [];
  const out: Section[] = [];
  let cur: Section | null = null;
  for (const line of body.split('\n')) {
    const m = line.match(/^##\s+(.*)$/);
    if (m) {
      cur = { heading: m[1].trim(), lines: [] };
      out.push(cur);
    } else if (cur) cur.lines.push(line);
    else intro.push(line);
  }
  return { intro, sections: out };
}

function tableRows(lines: string[]): string[][] {
  const rows = lines.map(splitRow).filter((c) => c.length > 0);
  if (rows.length < 2) return [];
  // drop header + separator
  const [, sep, ...rest] = rows;
  if (!isSeparator(sep)) return rows.slice(1).filter((r) => !isSeparator(r));
  return rest.filter((r) => !isSeparator(r));
}

function stripMd(s: string): string {
  return s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/`/g, '').trim();
}

function linkTargets(cell: string): string[] {
  const out: string[] = [];
  const re = /\[([^\]]+)\]\(([^)]+)\)/g;
  let m: RegExpExecArray | null;
  let rest = cell;
  while ((m = re.exec(cell))) {
    out.push(m[2]);
    rest = rest.replace(m[0], '');
  }
  for (const piece of rest.split(/[,·]/)) {
    const p = piece.replace(/`/g, '').trim();
    if (p && p !== '-') out.push(p);
  }
  return out;
}

export function parsePlan(markdown: string, path: string): Plan {
  const parsed = matter(markdown);
  const fm = parsed.data as PlanFrontmatter;
  const { sections: secs } = sections(parsed.content);
  const lanes: string[] = [];
  const items: PlanItem[] = [];
  const checklist: ChecklistRow[] = [];
  const comms: CommsRow[] = [];
  const decisions: DecisionRow[] = [];
  const overrides: PlanOverride[] = [];

  for (const s of secs) {
    const key = s.heading.toLowerCase();
    const rows = tableRows(s.lines);
    if (key === 'checklist') {
      for (const r of rows) {
        const [phase = '', item = '', done = '', by = '', evidence = ''] = r;
        checklist.push({ phase: stripMd(phase), item: stripMd(item), done: /^(x|yes|done|✓|true)$/i.test(done.trim()), by, evidence });
      }
    } else if (key === 'comms log') {
      for (const r of rows) {
        const [date = '', direction = '', who = '', topic = '', link = ''] = r;
        comms.push({ date, direction: direction.toLowerCase(), who: stripMd(who), topic: stripMd(topic), link: linkTargets(link)[0] ?? '' });
      }
    } else if (key === 'decisions') {
      for (const r of rows) {
        const [raised = '', question = '', owner = '', by = ''] = r;
        decisions.push({ raised, question: stripMd(question), owner, by });
      }
    } else if (key === 'overrides') {
      for (const r of rows) {
        const [rank = '', stateRaw = '', since = '', by = '', note = ''] = r;
        const rk = rank.trim().toUpperCase();
        const parsed = parseOverrideState(stateRaw);
        if (!/^P\d+$/.test(rk) || !parsed) continue;
        overrides.push({ rank: rk, state: parsed.state, stuckWhere: parsed.stuckWhere, since: since.trim(), by: stripMd(by), note: stripMd(note) });
      }
    } else if (!RESERVED.has(key)) {
      lanes.push(s.heading);
      for (const r of rows) {
        const [rank = '', title = '', owner = '', eta = '', links = '', note = ''] = r;
        const rk = rank.trim().toUpperCase();
        if (!/^P\d+$/.test(rk)) continue;
        items.push({
          rank: rk,
          rankNum: Number(rk.slice(1)),
          lane: s.heading,
          title: stripMd(title),
          owner: stripMd(owner),
          eta: eta.trim() === '-' ? '' : eta.trim(),
          links: linkTargets(links),
          note: stripMd(note),
        });
      }
    }
  }
  items.sort((a, b) => a.rankNum - b.rankNum);
  return { fm, lanes, items, checklist, comms, decisions, overrides, path };
}

const STATE_WORDS: Array<[RegExp, WorkState]> = [
  [/^(in ?progress|progress|working)$/i, 'progress'],
  [/^(next( in line)?|planned|todo)$/i, 'next'],
  [/^stuck/i, 'stuck'],
  [/^(done|finished|complete[d]?)$/i, 'done'],
];
/** Synonyms people type in the Overrides table; any value in `commandCenter.stuckWhere` also passes as-is. */
const WHERE_WORDS: Record<string, StuckWhere> = { client: 'client', customer: 'customer', us: 'us', decision: 'decision', capacity: 'capacity', 'eng capacity': 'capacity', engineering: 'capacity', vendor: 'vendor', it: 'vendor', 'vendor / it': 'vendor', unowned: 'unowned' };

/** "Done", "In progress", "Stuck · on client" -> a state and, for stuck, where. */
export function parseOverrideState(raw: string): { state: WorkState; stuckWhere?: StuckWhere } | null {
  const t = stripMd(raw).trim();
  const [head, ...rest] = t.split(/\s*[·:,]\s*/);
  const match = STATE_WORDS.find(([re]) => re.test(head.trim()));
  if (!match) return null;
  const state = match[1];
  if (state !== 'stuck') return { state };
  const whereRaw = rest.join(' ').replace(/^on\s+/i, '').trim().toLowerCase();
  return { state, stuckWhere: WHERE_WORDS[whereRaw] ?? (cfg.commandCenter.stuckWhere.includes(whereRaw) ? whereRaw : undefined) };
}

export function formatOverrideState(state: WorkState, stuckWhere?: StuckWhere): string {
  const label: Record<WorkState, string> = { progress: 'In progress', next: 'Next', stuck: 'Stuck', done: 'Done' };
  if (state === 'stuck' && stuckWhere) return `Stuck · on ${stuckWhere === 'capacity' ? 'eng capacity' : stuckWhere === 'vendor' ? 'vendor / IT' : stuckWhere}`;
  return label[state];
}

const OVERRIDES_HEADER = ['## Overrides', '', 'Hand-set states for what no system can see. A row wins until a linked Jira ticket moves after its date.', '', '| Rank | State | Since | By | Note |', '|---|---|---|---|---|'];

/**
 * Upsert or remove one row of the `## Overrides` table in a plan's markdown. Creates the section
 * before `## Checklist` (or at the end) when it does not exist. Pure: returns the new markdown.
 */
export function applyOverride(markdown: string, change: { rank: string; remove?: boolean; state?: WorkState; stuckWhere?: StuckWhere; since: string; by: string; note?: string }): string {
  const lines = markdown.split('\n');
  const rank = change.rank.toUpperCase();
  const row = change.remove ? null : `| ${rank} | ${formatOverrideState(change.state ?? 'next', change.stuckWhere)} | ${change.since} | ${change.by} | ${(change.note ?? '').replace(/\|/g, '/')} |`;
  const start = lines.findIndex((l) => /^##\s+Overrides\s*$/i.test(l));
  if (start < 0) {
    if (!row) return markdown;
    const insertAt = lines.findIndex((l) => /^##\s+Checklist\s*$/i.test(l));
    const block = [...OVERRIDES_HEADER, row, ''];
    if (insertAt < 0) return [...lines, '', ...block].join('\n').replace(/\n{3,}/g, '\n\n');
    return [...lines.slice(0, insertAt), ...block, ...lines.slice(insertAt)].join('\n');
  }
  let end = lines.findIndex((l, i) => i > start && /^##\s+/.test(l));
  if (end < 0) end = lines.length;
  const section = lines.slice(start, end);
  const idx = section.findIndex((l) => new RegExp(`^\\|\\s*${rank}\\s*\\|`, 'i').test(l));
  if (idx >= 0) {
    if (row) section[idx] = row;
    else section.splice(idx, 1);
  } else if (row) {
    // After the last table row of the section.
    let last = -1;
    section.forEach((l, i) => {
      if (l.trim().startsWith('|')) last = i;
    });
    section.splice(last + 1, 0, row);
  }
  return [...lines.slice(0, start), ...section, ...lines.slice(end)].join('\n');
}

export function parsePlaybook(markdown: string, path: string): Playbook {
  const parsed = matter(markdown);
  const data = parsed.data as { id?: string; name?: string; type?: string };
  const { intro, sections: secs } = sections(parsed.content);
  const phases: PlaybookPhase[] = [];
  for (const s of secs) {
    const name = s.heading.replace(/^\d+\s*[·.:-]\s*/, '').trim();
    const id = slugify(name);
    let exit = '';
    let note = '';
    for (const line of s.lines) {
      const m = line.match(/^\*{0,2}Exit:?\*{0,2}\s*(.*)$/i);
      if (m) exit = m[1].trim();
      const n = line.match(/^\*{0,2}Note:?\*{0,2}\s*(.*)$/i);
      if (n) note = n[1].trim();
    }
    const items: PlaybookItem[] = tableRows(s.lines).map((r) => {
      const [text = '', link = '', auto = ''] = r;
      return { id: slugify(stripMd(text)).slice(0, 60), text: stripMd(text), link: linkTargets(link)[0] ?? '', auto: stripMd(auto) };
    });
    phases.push({ id, name, exit, note, items });
  }
  return {
    id: data.id ?? slugify(data.name ?? path),
    name: data.name ?? path,
    type: (data.type as Playbook['type']) ?? 'customer',
    intro: intro.join('\n').trim(),
    phases,
    path,
  };
}

export async function loadPlan(slug: string): Promise<Plan | null> {
  const path = `${CC_ROOT}/${slug}/plan.md`;
  const md = await loadRepoText(path);
  if (!md) return null;
  const plan = parsePlan(md, path);
  if (!plan.fm.slug) plan.fm.slug = slug;
  return plan;
}

export async function loadPlaybook(id: string): Promise<Playbook | null> {
  const path = `${PLAYBOOK_DIR}/${id}.md`;
  const md = await loadRepoText(path);
  return md ? parsePlaybook(md, path) : null;
}

export async function listPlaybookIds(): Promise<string[]> {
  const ids = new Set<string>();
  try {
    for (const e of await listDir(PLAYBOOK_DIR)) {
      const m = e.name.match(/^([a-z0-9-]+)\.md$/);
      if (e.type === 'blob' && m) ids.add(m[1]);
    }
  } catch {
    // fall through
  }
  if (ids.size === 0) {
    const local = join(process.cwd(), PLAYBOOK_DIR);
    if (existsSync(local)) for (const f of readdirSync(local)) if (f.endsWith('.md')) ids.add(f.replace(/\.md$/, ''));
  }
  return [...ids].sort();
}
