import Link from 'next/link';
import { cfg } from '@/lib/config';
import clsx from 'clsx';
import type { BoardItem, ProjectView, WorkState } from '@/lib/command-center/types';
import { STATES, mergeChanges, mergeFlags } from '@/lib/command-center/state';
import { Board } from './board';
import { ChangeFeed } from './feed';
import { Card, Details, HealthDot, SectionTitle, Chip } from './ui';
import type { FocusView } from '@/lib/command-center/focus';
import { FocusStrip } from './focus';

export function OverviewView({ views, focus }: { views: ProjectView[]; focus?: FocusView | null }) {
  const board: Record<WorkState, BoardItem[]> = { progress: [], next: [], stuck: [], done: [] };
  for (const v of views) for (const s of STATES) board[s].push(...v.board[s]);
  // Lead items first, then by project order, then rank.
  for (const s of STATES) board[s].sort((a, b) => Number(b.lead) - Number(a.lead) || (a.lateDays ?? 0) < (b.lateDays ?? 0) ? 1 : -1);
  const since = new Date(Date.now() - 36 * 3600 * 1000).toISOString();
  const changes = mergeChanges(views, since);
  const allChanges = mergeChanges(views);
  const flags = mergeFlags(views);
  const decisions = views.flatMap((v) => v.plan.decisions.map((d) => ({ ...d, project: v.plan.fm.name })));
  const extras = views.flatMap((v) => (v.state?.extraItems ?? []).filter((e) => e.scope !== 'derived'));
  // Deduplicate all-customer issues across projects.
  const seen = new Set<string>();
  const sharedExtras = extras.filter((e) => (seen.has(e.key) ? false : (seen.add(e.key), true)));

  return (
    <div className="space-y-7">
      <section>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {views.map((v) => (
            <Link key={v.plan.fm.slug} href={`/command-center/${v.plan.fm.slug}`} className="group relative rounded-lg border border-ink-200 bg-white px-3 py-2.5 pl-3.5 hover:border-ink-300">
              <span aria-hidden className={clsx('absolute right-3 top-3.5 h-2 w-2 rounded-full', v.health === 'ok' && 'bg-pos', v.health === 'warn' && 'bg-warn', v.health === 'bad' && 'bg-danger')} />
              <div className="font-serif text-[16px] text-ink-900">{v.plan.fm.name}</div>
              <div className="text-[12px] text-ink-500">{v.plan.fm.stage}</div>
              <div className="mt-1.5 text-[12px] text-ink-700">
                {v.counts.progress} in progress · <span className={v.counts.stuck > 0 ? 'text-danger-text' : ''}>{v.counts.stuck} stuck</span> · {v.counts.done} done
              </div>
              <div className="mt-0.5 truncate text-[11px] text-ink-400" title={v.healthWhy}>
                {v.healthWhy}
              </div>
            </Link>
          ))}
        </div>
      </section>

      {focus && <FocusStrip focus={focus} />}

      <section>
        <Details summary="What changed" count={`${changes.length > 0 ? `${changes.length} since yesterday morning` : `${allChanges.length} on record`} · newest first`}>
          <ChangeFeed changes={changes.length > 0 ? changes : allChanges} showProject limit={15} />
        </Details>
      </section>

      <section>
        <SectionTitle aside="ranked · P1 to P3 of each project are highlighted · stuck items say where">The work, across projects</SectionTitle>
        <Board board={board} extras={sharedExtras} showProject limit={6} hrefFor={(it) => `/command-center/${it.project}`} />
      </section>


      <section className="space-y-2">
        <SectionTitle aside="open when you need it">Everything else</SectionTitle>
        <Details summary="Flags, ranked" count={`${flags.length} open`}>
          <div className="divide-y divide-ink-100">
            {flags.map((f, i) => (
              <div key={i} className="flex items-start gap-3 py-2 text-[13px]">
                <span className={clsx('mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold', f.severity === 'bad' && 'bg-danger/10 text-danger-text', f.severity === 'warn' && 'bg-warn/15 text-warn-text', f.severity === 'info' && 'bg-sky-50 text-sky-800')}>!</span>
                <div className="flex-1">
                  <div className="text-ink-900">{f.text}</div>
                  {f.detail && <div className="text-[12px] text-ink-500">{f.detail}</div>}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="rounded bg-ink-100 px-1.5 py-px text-[10.5px] text-ink-600">{f.projectName}</span>
                  <Chip tone={f.source === 'jira' ? 'jira' : f.source === 'slack' ? 'slack' : 'neutral'} href={f.url}>
                    {f.source}
                  </Chip>
                </div>
              </div>
            ))}
            {flags.length === 0 && <div className="py-2 text-sm text-ink-500">No open flags.</div>}
          </div>
        </Details>
        <Details summary="Decisions needed" count={decisions.length}>
          <table className="w-full text-[13px]">
            <tbody>
              {decisions.map((d, i) => (
                <tr key={i} className="border-t border-ink-100 first:border-0">
                  <td className="py-2 pr-3 text-ink-900">{d.question}</td>
                  <td className="py-2 pr-3 text-ink-500 whitespace-nowrap">{d.owner}</td>
                  <td className="py-2 pr-3 text-ink-500 whitespace-nowrap">{d.by}</td>
                  <td className="py-2 text-right"><span className="rounded bg-ink-100 px-1.5 py-px text-[10.5px] text-ink-600">{d.project}</span></td>
                </tr>
              ))}
              {decisions.length === 0 && <tr><td className="py-2 text-sm text-ink-500">None recorded.</td></tr>}
            </tbody>
          </table>
        </Details>
        <Details summary="How this page works">
          <div className="space-y-2 text-[13px] text-ink-700">
            <p>This is a reflective surface. It shows what your tracker, Slack and the team's repo say. If something on it is wrong, fix the source and the page follows on the next refresh. Nobody has a job called &quot;update the command center&quot;.</p>
            <p>Each project has a plan file (<code className="rounded bg-ink-100 px-1">{cfg.content.commandCenterDir}/&lt;project&gt;/plan.md</code>, human-owned: ranked items, checklist ticks, comms log, decisions) and a state file (<code className="rounded bg-ink-100 px-1">state.json</code>, agent-owned: derived states, evidence, change feed, flags). Items are ranked P1 downwards by a person; states are derived.</p>
            <p>States: <b>In progress</b> (someone is working on it now), <b>Next in line</b> (planned, not started), <b>Stuck</b> (cannot move until something outside the owner&apos;s control happens, and it says where: on the customer, on us, on a decision, on a vendor), <b>Done</b> (finished this week). Jira status maps deterministically; Slack is read by the model with the rule that nothing is asserted without a permalink.</p>
                      </div>
        </Details>
      </section>
    </div>
  );
}
