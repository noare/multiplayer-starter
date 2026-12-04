'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import clsx from 'clsx';

/**
 * Demo only: runs the same route the hourly cron calls, then refreshes the page.
 * In demo mode that route applies the next prepared batch (see demo/README.md).
 */
export function SyncButton({ project }: { project?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [, start] = useTransition();

  async function sync() {
    setBusy(true);
    setNote(null);
    try {
      const [res] = await Promise.all([
        fetch(`/api/cron/command-center${project ? `?project=${encodeURIComponent(project)}` : ''}`),
        new Promise((r) => setTimeout(r, 1400)), // long enough to read "Reading the tracker and Slack"
      ]);
      if (!res.ok) throw new Error(String(res.status));
      const j = (await res.json()) as { results?: Record<string, string> };
      const changed = Object.values(j.results ?? {}).filter((v) => v.startsWith('applied')).length;
      setNote(changed ? `Updated ${changed} project${changed === 1 ? '' : 's'}` : 'Already up to date');
      start(() => router.refresh());
    } catch {
      setNote('Sync failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      {(busy || note) && <span className="text-xs text-ink-500" aria-live="polite">{busy ? 'Reading the tracker and Slack…' : note}</span>}
      <button
        type="button"
        onClick={sync}
        disabled={busy}
        className="inline-flex items-center gap-1.5 border border-ink-300 bg-white px-2.5 py-1 text-xs font-semibold text-ink-800 transition hover:border-accent hover:text-accent-ink disabled:opacity-60"
      >
        <RefreshCw className={clsx('h-3.5 w-3.5', busy && 'animate-spin')} />
        Sync now
      </button>
    </span>
  );
}
