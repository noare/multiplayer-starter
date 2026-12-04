import Link from 'next/link';
import clsx from 'clsx';
import type { ProjectView } from '@/lib/command-center/types';
import { Board } from './board';
import { ChangeFeed } from './feed';
import { Card, Chip, Details, SectionTitle, linkHref, fmtDate, HealthDot } from './ui';

export function ProjectPage({ view }: { view: ProjectView }) {
  const { plan, state, playbook } = view;
  const fm = plan.fm;
  const changes = state?.changes ?? [];
  const waitingOnUs = state?.comms.waitingOnUs ?? [];
  const waitingOnThem = state?.comms.waitingOnThem ?? [];
  const extras = state?.extraItems ?? [];

  return (
    <div className="space-y-7">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 font-serif text-[24px] text-ink-900">
            {fm.name}
            <span className={clsx('rounded-full px-2 py-0.5 font-sans text-[11px] font-medium', view.health === 'ok' && 'bg-pos/10 text-pos-text', view.health === 'warn' && 'bg-warn/15 text-warn-text', view.health === 'bad' && 'bg-danger/10 text-danger-text')}>
              {view.health === 'ok' ? 'On track' : view.health === 'warn' ? 'Needs attention' : 'At risk'}
            </span>
          </h2>
          <div className="mt-0.5 text-[13px] text-ink-500">
            {[fm.stage, fm.summary, fm.lead ? `Lead ${fm.lead}` : '', (fm.team ?? []).join(', ')].filter(Boolean).join(' · ')}
          </div>
          <div className="mt-0.5 text-[12px] text-ink-400">{view.healthWhy}</div>
        </div>
      </section>

      {playbook && view.phaseProgress.length > 0 && (
        <section>
          <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${view.phaseProgress.length}, minmax(0, 1fr))` }}>
            {view.phaseProgress.map(({ phase, done, total, current, past }) => (
              <div key={phase.id} className={clsx('rounded-lg border px-2.5 py-2 text-[12px]', current ? 'border-accent bg-white shadow-[0_0_0_3px_rgba(31,63,191,0.25)]' : past ? 'border-ink-200 bg-ink-100/70' : 'border-ink-200 bg-white')}>
                <div className={clsx('font-serif text-[13.5px] leading-tight', past && 'text-ink-500')}>{phase.name}</div>
                <div className="mt-0.5 text-[11.5px] text-ink-500">{total > 0 ? `${done} of ${total} checklist items` : '-'}</div>
                <div className="mt-2 h-[3px] overflow-hidden rounded bg-ink-100">
                  <i className={clsx('block h-full', current ? 'bg-accent' : 'bg-pos')} style={{ width: total ? `${Math.round((done / total) * 100)}%` : '0%' }} />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}


      <section>
        <Details summary="What changed" count={`${changes.length} entries · newest first`}>
          <ChangeFeed changes={changes} limit={12} />
        </Details>
      </section>

      <section>
        <SectionTitle aside={`${plan.items.length} planned items · ${extras.length} Jira issues in scope but not in the plan`}>The work, in priority order</SectionTitle>
        <Board board={view.board} extras={extras} editable />
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <SectionTitle aside={`${view.currentChecklist.filter((c) => c.done).length} of ${view.currentChecklist.length} items checked`}>
            This phase&apos;s checklist{playbook && view.phaseProgress.find((p) => p.current) ? ` · ${view.phaseProgress.find((p) => p.current)!.phase.name}` : ''}
          </SectionTitle>
          {view.currentChecklist.length === 0 && <div className="text-sm text-ink-500">No playbook phase set for this project.</div>}
          <div className="divide-y divide-ink-100">
            {view.currentChecklist.map((c) => {
              const link = c.link ? linkHref(c.link) : null;
              return (
                <div key={c.id} className="grid grid-cols-[18px_1fr_auto] gap-2.5 py-1.5 text-[13px]">
                  <span className={clsx('mt-0.5 inline-flex h-[15px] w-[15px] items-center justify-center rounded border text-[10px]', c.done ? 'border-pos bg-pos text-white' : 'border-ink-400')}>{c.done ? '✓' : ''}</span>
                  <div className={clsx(c.done && 'text-ink-500 line-through decoration-ink-300')}>
                    {c.text}
                    {(link || c.evidence) && (
                      <div className="text-[12px] text-ink-500 no-underline">
                        {c.evidence}
                        {c.evidence && link ? ' · ' : ''}
                        {link && (
                          <Link href={link.href} className="text-sky-800 hover:underline">
                            {link.label}
                          </Link>
                        )}
                      </div>
                    )}
                  </div>
                  <div><Chip tone={c.how === 'auto' ? 'usage' : c.how === 'manual' ? 'manual' : 'neutral'}>{c.how === 'open' ? c.auto || 'open' : c.how}</Chip></div>
                </div>
              );
            })}
          </div>
        </Card>
        <Card className="p-4">
          <SectionTitle aside={`${waitingOnUs.length} waiting on us · ${waitingOnThem.length} waiting on them`}>Client comms</SectionTitle>
          <table className="w-full text-[13px]">
            <tbody>
              {waitingOnUs.map((w, i) => (
                <tr key={`u${i}`} className="border-t border-ink-100 first:border-0">
                  <td className="py-1.5 pr-2"><span className="rounded-full bg-danger/10 px-2 py-px text-[11px] font-medium text-danger-text">On us</span></td>
                  <td className="py-1.5 pr-2 text-ink-900">{w.who}{w.topic ? `, ${w.topic}` : ''}</td>
                  <td className="py-1.5 pr-2 text-ink-500 whitespace-nowrap">{fmtDate(w.since)}</td>
                  <td className="py-1.5 text-ink-500 whitespace-nowrap">{w.owner}</td>
                </tr>
              ))}
              {waitingOnThem.map((w, i) => (
                <tr key={`t${i}`} className="border-t border-ink-100 first:border-0">
                  <td className="py-1.5 pr-2"><span className="rounded-full bg-ink-100 px-2 py-px text-[11px] font-medium text-ink-600">On them</span></td>
                  <td className="py-1.5 pr-2 text-ink-900">{w.who}{w.topic ? `, ${w.topic}` : ''}</td>
                  <td className="py-1.5 pr-2 text-ink-500 whitespace-nowrap">{fmtDate(w.since)}</td>
                  <td className="py-1.5 text-ink-500 whitespace-nowrap">{w.owner}</td>
                </tr>
              ))}
              {waitingOnUs.length + waitingOnThem.length === 0 && <tr><td className="py-1.5 text-sm text-ink-500">Nothing outstanding on record.</td></tr>}
            </tbody>
          </table>
          {plan.comms.length > 0 && (
            <div className="mt-3 border-t border-ink-100 pt-2">
              <div className="mb-1 text-[10.5px] uppercase tracking-wide text-ink-400">Recent and planned touches</div>
              <div className="space-y-0.5 text-[12.5px]">
                {plan.comms.slice(-6).reverse().map((t, i) => (
                  <div key={i} className="flex gap-2">
                    <span className="w-14 shrink-0 text-ink-400">{fmtDate(t.date)}</span>
                    <span className={clsx('w-14 shrink-0', t.direction === 'planned' || t.direction === 'due' ? 'text-warn-text' : 'text-ink-500')}>{t.direction}</span>
                    <span className="text-ink-800">{t.topic}{t.who ? ` · ${t.who}` : ''}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      </section>

      <section className="space-y-2">
        <SectionTitle aside="open when you need it">Detail</SectionTitle>
        {(state?.flags.length ?? 0) > 0 && (
          <Details summary="Flags for this project" count={state!.flags.length}>
            <div className="divide-y divide-ink-100">
              {state!.flags.map((f, i) => (
                <div key={i} className="flex items-start gap-3 py-2 text-[13px]">
                  <span className={clsx('mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold', f.severity === 'bad' && 'bg-danger/10 text-danger-text', f.severity === 'warn' && 'bg-warn/15 text-warn-text', f.severity === 'info' && 'bg-sky-50 text-sky-800')}>!</span>
                  <div className="flex-1"><div className="text-ink-900">{f.text}</div>{f.detail && <div className="text-[12px] text-ink-500">{f.detail}</div>}</div>
                  <Chip tone={f.source === 'jira' ? 'jira' : f.source === 'slack' ? 'slack' : 'neutral'} href={f.url}>{f.source}</Chip>
                </div>
              ))}
            </div>
          </Details>
        )}
        <Details summary="Evidence per item" count={`${Object.keys(state?.items ?? {}).length} items with state`}>
          <div className="divide-y divide-ink-100">
            {plan.items.map((it) => {
              const s = state?.items[it.rank];
              return (
                <div key={it.rank} className="py-2 text-[13px]">
                  <div className="flex items-baseline gap-2"><span className="font-mono text-[11px] text-ink-400">{it.rank}</span><span className="text-ink-900">{it.title}</span><span className="text-[11.5px] text-ink-500">{it.owner}{it.eta ? ` · ETA ${fmtDate(it.eta)}` : ''}</span></div>
                  {s?.evidence?.length ? (
                    <ul className="mt-1 space-y-0.5 pl-8 text-[12px] text-ink-600">
                      {s.evidence.slice(0, 4).map((e, i) => (
                        <li key={i}>
                          <span className="font-mono text-[10.5px] text-ink-400">{fmtDate(e.when)}</span>{' '}
                          {e.url ? <a href={e.url} target="_blank" rel="noreferrer" className="hover:underline">{e.text}</a> : e.text}{' '}
                          <Chip tone={e.source === 'jira' ? 'jira' : e.source === 'slack' ? 'slack' : e.source === 'email' ? 'email' : 'neutral'}>{e.source}</Chip>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="pl-8 text-[12px] text-ink-400">No signal recorded yet</div>
                  )}
                </div>
              );
            })}
          </div>
        </Details>
        <Details summary="Resources" count={`${(fm.links ?? []).length} links`}>
          <div className="grid gap-1 text-[13px] sm:grid-cols-2 lg:grid-cols-3">
            {(fm.links ?? []).map((l, i) => {
              const href = l.url ?? (l.path ? `/doc/${l.path}` : '#');
              const external = /^https?:/.test(href);
              return external ? (
                <a key={i} href={href} target="_blank" rel="noreferrer" className="text-sky-800 hover:underline">{l.label} ↗</a>
              ) : (
                <Link key={i} href={href} className="text-sky-800 hover:underline">{l.label}</Link>
              );
            })}
            <Link href={`/doc/${plan.path}`} className="text-accent-ink hover:underline">Edit the plan file</Link>
          </div>
        </Details>
        <Details summary="Sources and how states are derived">
          <div className="space-y-1.5 text-[13px] text-ink-700">
            <div><b>Slack channels:</b> {(fm.sources?.slack ?? []).join(', ') || 'none listed'}</div>
            <div><b>Jira query:</b> <code className="rounded bg-ink-100 px-1 text-[12px]">{fm.sources?.jira_jql ?? 'none'}</code></div>
            <div><b>Scope keywords:</b> {(fm.sources?.keywords ?? []).join(', ') || 'none'}</div>
            <div><b>Synced:</b> Jira {state?.synced.jira ? fmtDate(state.synced.jira) : 'never'} · Slack {state?.synced.slack ? fmtDate(state.synced.slack) : 'never'} · state written by {state?.source ?? 'nobody'} at {state ? fmtDate(state.generatedAt) : '-'}</div>
            <p className="pt-1">Jira status maps to a state deterministically (In Progress and In Review are In progress; Done is Done; flagged is Stuck; anything else is Next). Slack messages that name a rank or ticket become evidence directly; the rest are read by the model, which may only report an item when a message clearly speaks about it, with a permalink. Deterministic signals beat the model. An item past its ETA is marked late; an item in progress with no signal for a week is flagged.</p>
          </div>
        </Details>
      </section>
    </div>
  );
}
