import Link from 'next/link';
import clsx from 'clsx';
import type { FocusView } from '@/lib/command-center/focus';
import { STATE_LABEL } from '@/lib/command-center/state';
import { cfg } from '@/lib/config';
import { Details, SectionTitle } from './ui';

/** Pillar id -> label, from `commandCenter.focusPillars` in team-os.config.ts. */
const PILLAR: Record<string, string> = Object.fromEntries(cfg.commandCenter.focusPillars.map((p) => [p.id, p.label]));

/**
 * The strategy's focus areas with the plan items that serve each one. An empty area is
 * the finding: either the plans should carry something for it, or we are deliberately not doing it.
 */
export function FocusStrip({ focus }: { focus: FocusView }) {
  const empty = focus.areas.filter((a) => a.items.length === 0);
  const docHref = focus.map.source ? `/doc/${focus.map.source}` : undefined;
  return (
    <section>
      <SectionTitle aside={`${focus.areas.length} areas · ${empty.length} with nothing in any plan · ${focus.unmapped.length} open items in no area`}>
        {docHref ? <Link href={docHref} className="hover:underline">{focus.map.title}</Link> : focus.map.title}
      </SectionTitle>
      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
        {focus.areas.map((a) => {
          const gap = a.items.length === 0;
          const active = a.counts.progress + a.counts.next + a.counts.stuck;
          return (
            <div key={a.id} className={clsx('rounded-lg border px-3 py-2.5', gap ? 'border-danger/40 bg-danger/5' : 'border-ink-200 bg-white')}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-serif text-[14.5px] leading-tight text-ink-900">
                    {docHref && a.section ? <Link href={`${docHref}${a.section}`} className="hover:underline">{a.name}</Link> : a.name}
                  </div>
                  <div className="mt-0.5 text-[10.5px] uppercase tracking-wide text-ink-400">{PILLAR[a.pillar] ?? a.pillar}</div>
                </div>
                <div className="shrink-0 text-right text-[11px] text-ink-500">
                  {gap ? (
                    <span className="font-medium text-danger-text">nothing in any plan</span>
                  ) : (
                    <>
                      <div><b className="text-ink-900">{active}</b> open · <b className="text-ink-900">{a.counts.done}</b> done</div>
                      {a.counts.stuck > 0 && <div className="text-danger-text">{a.counts.stuck} stuck</div>}
                    </>
                  )}
                  {a.jira.length > 0 && <div>{a.jira.length} Jira {a.jira.length === 1 ? 'issue' : 'issues'} outside the plans</div>}
                </div>
              </div>
              {gap ? (
                <p className="mt-1.5 text-[12px] leading-snug text-ink-700">{a.lands}</p>
              ) : (
                <ul className="mt-1.5 space-y-0.5 text-[12px] leading-snug">
                  {a.items.slice(0, 4).map((it) => (
                    <li key={`${it.project}/${it.rank}`} className="flex gap-1.5">
                      <span className={clsx('mt-[5px] inline-block h-1.5 w-1.5 shrink-0 rounded-full', it.state === 'done' ? 'bg-pos' : it.state === 'stuck' ? 'bg-danger' : it.state === 'progress' ? 'bg-sky-500' : 'bg-ink-300')} title={STATE_LABEL[it.state]} />
                      <Link href={`/command-center/${it.project}`} className={clsx('hover:underline', it.state === 'done' ? 'text-ink-500 line-through decoration-ink-300' : 'text-ink-800')} title={`${it.projectName} ${it.rank} · matched by ${it.how}`}>
                        <span className="font-mono text-[10px] text-ink-400">{it.projectName.split(' ')[0].slice(0, 3).toUpperCase()} {it.rank}</span> {it.title}
                      </Link>
                    </li>
                  ))}
                  {a.items.length > 4 && <li className="text-[11px] text-ink-500">+{a.items.length - 4} more</li>}
                </ul>
              )}
            </div>
          );
        })}
      </div>
      {focus.unmapped.length > 0 && (
        <div className="mt-2">
          <Details summary="Open items that sit in no focus area" count={focus.unmapped.length}>
            <ul className="space-y-0.5 text-[12px]">
              {focus.unmapped.map((it) => (
                <li key={`${it.project}/${it.rank}`}>
                  <Link href={`/command-center/${it.project}`} className="hover:underline">
                    <span className="font-mono text-[10px] text-ink-400">{it.projectName.split(' ')[0].slice(0, 3).toUpperCase()} {it.rank}</span> {it.title}
                  </Link>
                  <span className="text-ink-400"> · {it.lane}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[11.5px] text-ink-500">Either the item belongs to an area (add it under that area&apos;s <code className="rounded bg-ink-100 px-1">items</code> in {cfg.content.commandCenterDir}/focus.md) or it is work the strategy does not name, which is worth knowing.</p>
          </Details>
        </div>
      )}
    </section>
  );
}
