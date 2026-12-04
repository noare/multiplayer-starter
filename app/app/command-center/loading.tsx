import { AppShell } from '@/components/app-shell';

/** Shown the instant a Command Center tab is clicked, while the page loads its plans and state. */
export default function CommandCenterLoading() {
  return (
    <AppShell>
      <div className="mx-auto max-w-[1240px] animate-pulse" aria-busy="true" aria-label="Loading project status">
        <div className="mb-5 flex items-center gap-3">
          <div className="h-7 w-44 rounded bg-ink-100" />
          <div className="ml-auto h-4 w-56 rounded bg-ink-100" />
        </div>
        <div className="mb-6 flex gap-2">
          {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="h-8 w-28 rounded-full bg-ink-100" />)}
        </div>
        <div className="mb-7 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-20 rounded-lg border border-ink-200 bg-white" />)}
        </div>
        <div className="mb-7 h-48 rounded-xl border border-ink-200 bg-white" />
        <div className="h-64 rounded-xl border border-ink-200 bg-white" />
      </div>
    </AppShell>
  );
}
