/**
 * State loading and the merged view: plan (human) + state (agent) -> ProjectView.
 */

import { differenceInCalendarDays, parseISO, isValid } from 'date-fns';
import { cfg } from '@/lib/config';
import { STUCK_LABEL, stuckLabel } from './labels';
export { STUCK_LABEL, stuckLabel };
import { loadPlan, loadPlaybook, loadRepoText, listProjectSlugs, slugify, CC_ROOT } from './plan';
import type {
  BoardItem,
  Change,
  Flag,
  Health,
  ItemState,
  Plan,
  PlanOverride,
  Playbook,
  ProjectState,
  ProjectView,
  WorkState,
} from './types';

export const STATES: WorkState[] = ['progress', 'next', 'stuck', 'done'];
export const STATE_LABEL: Record<WorkState, string> = {
  progress: 'In progress',
  next: 'Next in line',
  stuck: 'Stuck',
  done: 'Done',
};
/** Labels for the known stuck-where values; anything else from `commandCenter.stuckWhere` reads as "on <value>". */


export function statePath(slug: string): string {
  return `${CC_ROOT}/${slug}/state.json`;
}

export async function loadState(slug: string): Promise<ProjectState | null> {
  const raw = await loadRepoText(statePath(slug));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as ProjectState;
  } catch {
    return null;
  }
}

export function emptyState(slug: string): ProjectState {
  return {
    slug,
    generatedAt: new Date(0).toISOString(),
    source: 'bootstrap',
    synced: {},
    items: {},
    extraItems: [],
    changes: [],
    flags: [],
    comms: { waitingOnUs: [], waitingOnThem: [], touches: [] },
    checklistAuto: {},
    cursors: { slack: {} },
  };
}

function isoDate(s: string | undefined): Date | null {
  if (!s) return null;
  const d = parseISO(s);
  return isValid(d) ? d : null;
}

export function lateDays(eta: string, state: WorkState, now = new Date()): number {
  if (state === 'done') return 0;
  const d = isoDate(eta);
  if (!d) return 0;
  const diff = differenceInCalendarDays(now, d);
  return diff > 0 ? diff : 0;
}

/**
 * The plan's override for a rank, if it still applies. It stops applying once a Jira ticket
 * linked to the item moved after the override's date to a state other than the override's.
 */
export function activeOverride(plan: Plan, rank: string, derived: ItemState): PlanOverride | null {
  const ov = plan.overrides.find((o) => o.rank === rank);
  if (!ov) return null;
  const jiraMovedAfter = derived.evidence.some((e) => e.source === 'jira' && e.when.slice(0, 10) > ov.since);
  if (jiraMovedAfter && derived.state !== ov.state) return null;
  return ov;
}

export function buildView(plan: Plan, state: ProjectState | null, playbook: Playbook | null, now = new Date()): ProjectView {
  const st = state ?? emptyState(plan.fm.slug);
  const board: Record<WorkState, BoardItem[]> = { progress: [], next: [], stuck: [], done: [] };
  const counts = { progress: 0, next: 0, stuck: 0, done: 0, unowned: 0, late: 0 };

  for (const item of plan.items) {
    const derived: ItemState = st.items[item.rank] ?? { state: 'next', confidence: 'low', evidence: [] };
    const ov = activeOverride(plan, item.rank, derived);
    const s: ItemState = ov
      ? { ...derived, state: ov.state, stuckWhere: ov.state === 'stuck' ? ov.stuckWhere ?? derived.stuckWhere : undefined, stuckDetail: ov.state === 'stuck' ? ov.note || derived.stuckDetail : undefined, confidence: 'high', since: ov.since, evidence: [...derived.evidence, { when: ov.since, source: 'manual', text: `${STATE_LABEL[ov.state]} · set by ${ov.by}${ov.note ? `: ${ov.note}` : ''}` }] }
      : derived;
    const late = lateDays(item.eta, s.state, now);
    const unowned = !item.owner || item.owner === '-';
    const merged: BoardItem = {
      ...item,
      ...s,
      lateDays: late,
      lead: item.rankNum <= 3,
      project: plan.fm.slug,
      projectName: plan.fm.name,
      override: ov ?? undefined,
    };
    if (unowned && s.state !== 'done') {
      merged.stuckWhere = merged.stuckWhere ?? 'unowned';
      counts.unowned += 1;
    }
    if (late > 0) counts.late += 1;
    board[s.state].push(merged);
    counts[s.state] += 1;
  }
  for (const k of STATES) board[k].sort((a, b) => a.rankNum - b.rankNum);

  // Health: worst signal among lead items, then flags.
  let health: Health = 'ok';
  let healthWhy = 'no lead item is stuck or late';
  const leads = plan.items.filter((i) => i.rankNum <= 3);
  for (const l of leads) {
    const s = board[(Object.keys(board) as WorkState[]).find((k) => board[k].some((b) => b.rank === l.rank)) ?? 'next'].find((b) => b.rank === l.rank) ?? st.items[l.rank];
    const late = lateDays(l.eta, s?.state ?? 'next', now);
    if (s?.state === 'stuck' && (s.stuckWhere === 'us' || late > 5)) {
      health = 'bad';
      healthWhy = `${l.rank} stuck ${stuckLabel(s.stuckWhere ?? 'us')}${late > 0 ? `, ${late} days late` : ''}`;
      break;
    }
    if (s?.state === 'stuck' || late > 0) {
      health = 'warn';
      healthWhy = `${l.rank} ${s?.state === 'stuck' ? 'stuck ' + stuckLabel(s.stuckWhere ?? cfg.commandCenter.stuckWhere[0]) : `${late} days late`}`;
    }
  }
  if (health === 'ok' && st.flags.some((f) => f.severity === 'bad')) {
    health = 'warn';
    healthWhy = st.flags.find((f) => f.severity === 'bad')?.text ?? 'open flag';
  }

  // Phase progress from the playbook + checklist (manual ticks + auto checks).
  const phaseProgress: ProjectView['phaseProgress'] = [];
  const currentChecklist: ProjectView['currentChecklist'] = [];
  if (playbook) {
    const currentId = plan.fm.phase ? slugify(plan.fm.phase) : playbook.phases[0]?.id;
    const currentIdx = Math.max(0, playbook.phases.findIndex((p) => p.id === currentId));
    playbook.phases.forEach((phase, idx) => {
      let done = 0;
      const rows = phase.items.map((it) => {
        const manual = plan.checklist.find((c) => slugify(c.phase) === phase.id && (slugify(c.item).slice(0, 60) === it.id || c.item.toLowerCase() === it.text.toLowerCase()));
        const auto = st.checklistAuto[`${phase.id}/${it.id}`];
        const isDone = Boolean(manual?.done) || Boolean(auto?.done);
        if (isDone) done += 1;
        const how: 'auto' | 'manual' | 'open' = auto?.done ? 'auto' : manual?.done ? 'manual' : 'open';
        return { ...it, done: isDone, how, evidence: auto?.evidence ?? manual?.evidence ?? '' };
      });
      // A phase before the current one with no ticks on record is treated as complete: nobody
      // back-fills old checklists, and a grey "0 of 9" on a finished phase would read as a gap.
      const past = idx < currentIdx;
      const hasRows = plan.checklist.some((c) => slugify(c.phase) === phase.id) || Object.keys(st.checklistAuto).some((k) => k.startsWith(`${phase.id}/`));
      if (past && !hasRows) done = phase.items.length;
      phaseProgress.push({ phase, done, total: phase.items.length, current: idx === currentIdx, past });
      if (idx === currentIdx) currentChecklist.push(...rows);
    });
  }

  return { plan, state: state, playbook, health, healthWhy, board, counts, phaseProgress, currentChecklist };
}

export async function loadProjectView(slug: string): Promise<ProjectView | null> {
  const plan = await loadPlan(slug);
  if (!plan) return null;
  const [state, playbook] = await Promise.all([
    loadState(slug),
    plan.fm.playbook ? loadPlaybook(plan.fm.playbook) : Promise.resolve(null),
  ]);
  return buildView(plan, state, playbook);
}

export async function loadAllViews(): Promise<ProjectView[]> {
  const slugs = await listProjectSlugs();
  const views = await Promise.all(slugs.map((s) => loadProjectView(s)));
  return views
    .filter((v): v is ProjectView => v !== null)
    .sort((a, b) => (a.plan.fm.order ?? 99) - (b.plan.fm.order ?? 99) || a.plan.fm.name.localeCompare(b.plan.fm.name));
}

/** Cross-project change feed, newest first. */
export function mergeChanges(views: ProjectView[], sinceIso?: string): Array<Change & { project: string; projectName: string }> {
  const out: Array<Change & { project: string; projectName: string }> = [];
  for (const v of views) {
    for (const c of v.state?.changes ?? []) {
      if (sinceIso && c.when < sinceIso) continue;
      out.push({ ...c, project: v.plan.fm.slug, projectName: v.plan.fm.name });
    }
  }
  return out.sort((a, b) => (a.when < b.when ? 1 : -1));
}

export function mergeFlags(views: ProjectView[]): Array<Flag & { project: string; projectName: string }> {
  const rank = { bad: 0, warn: 1, info: 2 };
  const out: Array<Flag & { project: string; projectName: string }> = [];
  for (const v of views) for (const f of v.state?.flags ?? []) out.push({ ...f, project: v.plan.fm.slug, projectName: v.plan.fm.name });
  return out.sort((a, b) => rank[a.severity] - rank[b.severity]);
}

export function latestSync(views: ProjectView[]): string | null {
  let latest: string | null = null;
  for (const v of views) {
    const g = v.state?.generatedAt;
    if (g && (!latest || g > latest)) latest = g;
  }
  return latest;
}
