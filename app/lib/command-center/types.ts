/**
 * Command Center types.
 *
 * Two files per project, never one:
 *   projects/<slug>/plan.md    human-owned: ranked items per lane, checklist, comms log, decisions
 *   projects/<slug>/state.json agent-owned: derived states, evidence, change feed, flags
 * The page merges the two. See command-center/CLAUDE.md.
 */

export type ProjectType = 'customer' | 'initiative';

/** Work states. Every plan item is in exactly one. */
export type WorkState = 'progress' | 'next' | 'stuck' | 'done';

/** Where a stuck item is stuck: one of `commandCenter.stuckWhere` in team-os.config.ts, or 'unowned' when nobody owns the item. */
export type StuckWhere = string;

export type Health = 'ok' | 'warn' | 'bad';

export type PlanLink = { label: string; path?: string; url?: string };

export type PlanSources = {
  slack?: string[];
  jira_jql?: string;
  keywords?: string[];
  email_domains?: string[];
};

export type PlanFrontmatter = {
  slug: string;
  name: string;
  type: ProjectType;
  /** Tab and health-strip order, lowest first. Unset sorts last, then by name. */
  order?: number;
  playbook?: string;
  phase?: string;
  stage?: string;
  lead?: string;
  team?: string[];
  dates?: Record<string, string>;
  sources?: PlanSources;
  links?: PlanLink[];
  /** Short line under the name on the overview, e.g. "head-to-head with ChatGPT Enterprise". */
  summary?: string;
};

export type PlanItem = {
  rank: string; // P1, P2 ...
  rankNum: number;
  lane: string;
  title: string;
  owner: string;
  eta: string; // YYYY-MM-DD, "week 2", or ""
  links: string[]; // <KEY>-123, URLs, repo paths
  note: string;
};

export type ChecklistRow = { phase: string; item: string; done: boolean; by: string; evidence: string };
/**
 * A hand-set state from the plan's `## Overrides` table, for the cases no system can see
 * (an email sent, a session held, work that moved off Slack). Wins over the derived state
 * until a Jira ticket linked to the item moves after `since`, then the sources win again.
 */
export type PlanOverride = { rank: string; state: WorkState; stuckWhere?: StuckWhere; since: string; by: string; note: string };
export type CommsRow = { date: string; direction: string; who: string; topic: string; link: string };
export type DecisionRow = { raised: string; question: string; owner: string; by: string };

export type Plan = {
  fm: PlanFrontmatter;
  lanes: string[];
  items: PlanItem[];
  checklist: ChecklistRow[];
  comms: CommsRow[];
  decisions: DecisionRow[];
  overrides: PlanOverride[];
  path: string;
};

export type PlaybookItem = { id: string; text: string; link: string; auto: string };
export type PlaybookPhase = { id: string; name: string; exit: string; note: string; items: PlaybookItem[] };
export type Playbook = { id: string; name: string; type: ProjectType; intro: string; phases: PlaybookPhase[]; path: string };

export type Evidence = { when: string; source: 'jira' | 'slack' | 'email' | 'repo' | 'manual'; url?: string; text: string };

export type ItemState = {
  state: WorkState;
  stuckWhere?: StuckWhere;
  stuckDetail?: string;
  /** ISO date the item entered this state. */
  since?: string;
  lastSignal?: string;
  confidence: 'high' | 'medium' | 'low';
  evidence: Evidence[];
  /** Days late when the ETA passed and the item is not done. */
  lateDays?: number;
};

export type ExtraItem = {
  key: string;
  title: string;
  state: WorkState;
  status: string;
  assignee: string;
  url: string;
  updated: string;
  scope: 'derived' | 'all-customers' | 'platform';
  reason: string;
};

export type Change = {
  when: string;
  ref?: string; // P1, <KEY>-123, "comms", "phase"
  from?: string;
  to?: string;
  text: string;
  url?: string;
  source: Evidence['source'];
};

export type Flag = {
  severity: 'bad' | 'warn' | 'info';
  text: string;
  detail?: string;
  source: Evidence['source'];
  url?: string;
  ref?: string;
};

export type CommsWait = { who: string; topic: string; since: string; owner: string; url?: string };
export type CommsTouch = { when: string; direction: 'sent' | 'received' | 'meeting' | 'planned' | 'due'; who: string; topic: string; url?: string };

export type ProjectState = {
  slug: string;
  generatedAt: string;
  source: 'bootstrap' | 'cron';
  synced: { jira?: string | null; slack?: string | null; email?: string | null };
  items: Record<string, ItemState>;
  extraItems: ExtraItem[];
  changes: Change[];
  flags: Flag[];
  comms: { waitingOnUs: CommsWait[]; waitingOnThem: CommsWait[]; touches: CommsTouch[] };
  /** phaseId/itemId -> auto-check result */
  checklistAuto: Record<string, { done: boolean; evidence: string; when: string }>;
  /**
   * `slack` and `jiraComments` advance only on a model pass (see
   * `commandCenter.window.modelPassHours`); `jiraUpdated` advances every hourly
   * run. `modelAt` is the last model pass.
   */
  cursors: { slack: Record<string, string>; jiraUpdated?: string; jiraComments?: string; modelAt?: string };
  /**
   * Jira issues the model has already looked at and left out of the project,
   * key -> the issue's `updated` stamp at the time. An issue is sent again
   * only when it changes, so the same unscoped issues do not go to the model
   * on every pass.
   */
  unscopedSeen?: Record<string, string>;
};

/** Merged view of one plan item for rendering. */
export type BoardItem = PlanItem & ItemState & { lead: boolean; project: string; projectName: string; override?: PlanOverride };

export type ProjectView = {
  plan: Plan;
  state: ProjectState | null;
  playbook: Playbook | null;
  health: Health;
  healthWhy: string;
  board: Record<WorkState, BoardItem[]>;
  counts: Record<WorkState, number> & { unowned: number; late: number };
  phaseProgress: Array<{ phase: PlaybookPhase; done: number; total: number; current: boolean; past: boolean }>;
  currentChecklist: Array<PlaybookItem & { done: boolean; how: 'auto' | 'manual' | 'open'; evidence: string }>;
};
