import Link from 'next/link';
import clsx from 'clsx';
import type { ProjectView } from '@/lib/command-center/types';
import { cfg, primaryTimezone, workingWindowLabel } from '@/lib/config';
import { HealthDot, fmtWhen } from './ui';
import { LOCAL_MODE } from '@/lib/local-mode';
import { SyncButton } from './sync-button';

export function CCHeader({ views, active, synced, subtitle }: { views: ProjectView[]; active: string; synced: string | null; subtitle?: string }) {
  const today = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: primaryTimezone() }).format(new Date());
  return (
    <div className="mb-5">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-ink-200 pb-3">
        <div>
          <h1 className="font-serif text-[28px] font-normal tracking-tight text-ink-900">Project status</h1>
          <div className="mt-0.5 text-[13px] text-ink-500">{[subtitle ?? cfg.commandCenter.subtitle ?? cfg.brand.productName, today].join(' · ')}</div>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-ink-500">
          <span>
          {synced ? (
            <>
              <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-pos align-middle" /> State from {fmtWhen(synced)} · refreshes hourly, {workingWindowLabel()}
            </>
          ) : (
            <>
              <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-warn align-middle" /> No state yet
            </>
          )}
          </span>
          {LOCAL_MODE && <SyncButton project={active === 'overview' ? undefined : active} />}
        </div>
      </div>
      <nav className="mt-2 flex flex-wrap gap-0.5 border-b border-ink-200">
        <Tab href="/command-center" active={active === 'overview'}>
          Overview
        </Tab>
        {views.map((v) => (
          <Tab key={v.plan.fm.slug} href={`/command-center/${v.plan.fm.slug}`} active={active === v.plan.fm.slug}>
            <HealthDot health={v.health} />
            {v.plan.fm.name}
          </Tab>
        ))}
      </nav>
    </div>
  );
}

function Tab({ href, active, children, className }: { href: string; active: boolean; children: React.ReactNode; className?: string }) {
  return (
    <Link
      href={href}
      prefetch={false}
      className={clsx('-mb-px inline-flex items-center gap-2 border-b-2 px-3 py-2 text-sm transition-colors', active ? 'border-accent font-medium text-ink-900' : 'border-transparent text-ink-500 hover:text-ink-900', className)}
    >
      {children}
    </Link>
  );
}
