'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import type { StuckWhere, WorkState } from '@/lib/command-center/types';
import { stuckLabel } from '@/lib/command-center/labels';
import { cfg } from '@/lib/config';

type Choice = { value: string; label: string; state?: WorkState; where?: StuckWhere; remove?: boolean };

// The stuck choices come from `commandCenter.stuckWhere` in team-os.config.ts.
const CHOICES: Choice[] = [
  { value: 'progress', label: 'In progress', state: 'progress' },
  { value: 'next', label: 'Next in line', state: 'next' },
  { value: 'done', label: 'Done', state: 'done' },
  ...cfg.commandCenter.stuckWhere.map((where) => ({ value: `stuck:${where}`, label: `Stuck · ${stuckLabel(where)}`, state: 'stuck' as const, where })),
];

/**
 * Hand-set an item's state when the sources cannot see it (an email went out, work moved off
 * Slack). Writes one row to the plan's Overrides table through /api/command-center and refreshes.
 */
export function StateMenu({ slug, rank, state, stuckWhere, overridden }: { slug: string; rank: string; state: WorkState; stuckWhere?: StuckWhere; overridden: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const current = state === 'stuck' ? `stuck:${stuckWhere ?? 'us'}` : state;

  async function send(body: Record<string, unknown>) {
    setError(null);
    const res = await fetch('/api/command-center', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slug, rank, ...body }) });
    if (!res.ok) {
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      setError(j.error ?? `failed (${res.status})`);
      return;
    }
    start(() => router.refresh());
  }

  return (
    <span className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
      <select
        aria-label={`Set state of ${rank}`}
        className="h-5 rounded border border-ink-200 bg-white px-1 text-[10.5px] text-ink-700 focus:border-ink-400 focus:outline-none disabled:opacity-50"
        value={current}
        disabled={pending}
        onChange={(e) => {
          if (e.target.value === '__remove') {
            void send({ remove: true });
            return;
          }
          const c = CHOICES.find((x) => x.value === e.target.value);
          if (!c) return;
          {
            const note = c.state === 'stuck' ? window.prompt('Stuck on what, exactly? (one line, optional)') ?? '' : window.prompt('Note (optional): what happened, where?') ?? '';
            void send({ state: c.state, where: c.where, note: note.slice(0, 300) });
          }
        }}
      >
        {CHOICES.map((c) => (
          <option key={c.value} value={c.value}>{c.label}</option>
        ))}
        {overridden && <option value="__remove">Follow the sources again</option>}
      </select>
      {overridden && (
        <button type="button" className="text-[10.5px] text-ink-400 hover:text-ink-700 disabled:opacity-50" disabled={pending} title="Remove the hand-set state; Jira and Slack decide again" onClick={() => void send({ remove: true })}>
          ×
        </button>
      )}
      {pending && <span className="text-[10.5px] text-ink-400">saving…</span>}
      {error && <span className="text-[10.5px] text-danger-text" title={error}>failed</span>}
    </span>
  );
}
