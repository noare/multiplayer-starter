/**
 * Strategy focus areas (command-center/focus.md) and how the plans' items map onto them.
 * An area with no items anywhere is the signal the overview exists to show.
 */

import matter from 'gray-matter';
import { ticketKeyRegex } from '@/lib/config';
import { loadRepoText, CC_ROOT } from './plan';
import type { BoardItem, ExtraItem, ProjectView, WorkState } from './types';

export const FOCUS_PATH = `${CC_ROOT}/focus.md`;

export type FocusArea = {
  id: string;
  name: string;
  pillar: string;
  lands: string;
  section: string;
  lanes: string[];
  keywords: string[];
  items: string[];
};

export type FocusMap = {
  title: string;
  source: string;
  areas: FocusArea[];
};

export type FocusAreaView = Omit<FocusArea, 'items'> & {
  items: Array<BoardItem & { how: 'explicit' | 'lane' | 'keyword' }>;
  counts: Record<WorkState, number>;
  jira: Array<ExtraItem & { project: string }>;
};

export type FocusView = { map: FocusMap; areas: FocusAreaView[]; unmapped: BoardItem[] };

export async function loadFocus(): Promise<FocusMap | null> {
  const md = await loadRepoText(FOCUS_PATH);
  if (!md) return null;
  const fm = matter(md).data as Partial<FocusMap> & { areas?: Array<Partial<FocusArea>> };
  const areas: FocusArea[] = (fm.areas ?? []).filter((a) => a.id && a.name).map((a) => ({
    id: String(a.id),
    name: String(a.name),
    pillar: String(a.pillar ?? ''),
    lands: String(a.lands ?? ''),
    section: String(a.section ?? ''),
    lanes: (a.lanes ?? []).map(String),
    keywords: (a.keywords ?? []).map(String),
    items: (a.items ?? []).map(String),
  }));
  return { title: fm.title ?? 'Strategy focus', source: fm.source ?? '', areas };
}

function keywordIn(hay: string, kw: string): boolean {
  const k = kw.toLowerCase();
  // Short keywords match as whole words so "eval" does not hit "evaluation framework" twice or "bug" hit "budget".
  if (k.length <= 5) return new RegExp(`(^|[^a-z0-9])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(s|es)?([^a-z0-9]|$)`).test(hay);
  return hay.includes(k);
}

export function buildFocusView(map: FocusMap, views: ProjectView[]): FocusView {
  const all: BoardItem[] = views.flatMap((v) => (['progress', 'next', 'stuck', 'done'] as WorkState[]).flatMap((s) => v.board[s]));
  const extras = views.flatMap((v) => (v.state?.extraItems ?? []).map((e) => ({ ...e, project: v.plan.fm.slug })));
  const mapped = new Set<string>();
  const areas: FocusAreaView[] = map.areas.map((area) => {
    const picked = new Map<string, BoardItem & { how: 'explicit' | 'lane' | 'keyword' }>();
    const key = (it: BoardItem) => `${it.project}/${it.rank}`;
    for (const it of all) {
      const k = key(it);
      // Title, note and ticket keys only: URLs and repo paths would match on words like "spreadsheets" or "template".
      const hay = `${it.title}\n${it.note}\n${it.links.filter((l) => ticketKeyRegex().test(l)).join(' ')}`.toLowerCase();
      if (area.items.some((ref) => ref.toUpperCase() === k.toUpperCase())) picked.set(k, { ...it, how: 'explicit' });
      else if (area.lanes.some((l) => l.toLowerCase() === it.lane.toLowerCase())) picked.set(k, { ...it, how: 'lane' });
      else if (area.keywords.some((kw) => keywordIn(hay, kw))) picked.set(k, { ...it, how: 'keyword' });
    }
    for (const k of picked.keys()) mapped.add(k);
    const items = [...picked.values()].sort((a, b) => Number(b.lead) - Number(a.lead) || a.rankNum - b.rankNum);
    const counts: Record<WorkState, number> = { progress: 0, next: 0, stuck: 0, done: 0 };
    for (const it of items) counts[it.state] += 1;
    const seenJira = new Set<string>();
    const jira = extras.filter((e) => {
      if (seenJira.has(e.key)) return false;
      const hay = e.title.toLowerCase();
      const hit = area.keywords.some((kw) => keywordIn(hay, kw));
      if (hit) seenJira.add(e.key);
      return hit;
    });
    return { ...area, items, counts, jira };
  });
  const unmapped = all.filter((it) => !mapped.has(`${it.project}/${it.rank}`) && it.state !== 'done');
  return { map, areas, unmapped };
}
