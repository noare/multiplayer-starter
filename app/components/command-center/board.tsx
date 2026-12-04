import clsx from 'clsx';
import Link from 'next/link';
import type { BoardItem, ExtraItem, WorkState } from '@/lib/command-center/types';
import { STATES, STATE_LABEL } from '@/lib/command-center/state';
import { Chip, WherePill, linkHref, fmtDate } from './ui';
import { StateMenu } from './state-menu';

export function BoardCard({ item, showProject, href, editable }: { item: BoardItem; showProject?: boolean; href?: string; editable?: boolean }) {
  const late = item.lateDays && item.lateDays > 0 && item.state !== 'done';
  const body = (
    <div className={clsx('relative rounded-lg border px-2.5 py-2 text-[12.5px]', item.lead ? 'border-ink-300 bg-white' : 'border-ink-200 bg-ink-50/60', item.state === 'done' && 'opacity-70')}>
      <div className="absolute right-2 top-1.5 font-mono text-[10.5px]">
        <span className={item.lead ? 'font-semibold text-accent-ink' : 'text-ink-400'}>
          {showProject ? `${item.projectName.split(' ')[0].slice(0, 3).toUpperCase()} ` : ''}
          {item.rank}
        </span>
      </div>
      <div className="pr-14 leading-snug text-ink-900">{item.title}</div>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px] text-ink-500">
        <span className="inline-flex flex-wrap items-center gap-1.5">
          {item.owner || <span className="text-accent-ink">unowned</span>}
          {editable && <StateMenu slug={item.project} rank={item.rank} state={item.state} stuckWhere={item.stuckWhere} overridden={Boolean(item.override)} />}
          {item.override && <Chip tone="manual" title={`Set by ${item.override.by} on ${item.override.since}${item.override.note ? `: ${item.override.note}` : ''}. Jira and Slack take over again if a linked ticket moves.`}>set by {item.override.by}</Chip>}
        </span>
        <span className={clsx(late && 'font-medium text-danger-text')}>
          {item.eta ? `ETA ${fmtDate(item.eta)}` : ''}
          {late ? ` · ${item.lateDays}d late` : ''}
        </span>
      </div>
      {(item.stuckWhere || item.links.length > 0) && (
        <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-1">
          {item.state === 'stuck' && <WherePill where={item.stuckWhere} detail={item.stuckDetail} />}
          {item.links.slice(0, 3).map((l) => {
            const h = linkHref(l);
            return (
              <Chip key={l} tone={h.tone} href={h.href}>
                {h.label}
              </Chip>
            );
          })}
        </div>
      )}
    </div>
  );
  // The card is the link, but chips inside it are links too. A link cannot sit
  // inside another link, so the card link is a layer under the chips.
  return href ? (
    <div className="group relative">
      {body}
      <Link href={href} aria-label={item.title} className="absolute inset-0 z-0 group-hover:bg-accent/5" />
    </div>
  ) : (
    body
  );
}

export function Board({ board, extras, showProject, limit, hrefFor, editable }: { board: Record<WorkState, BoardItem[]>; extras?: ExtraItem[]; showProject?: boolean; limit?: number; hrefFor?: (item: BoardItem) => string; editable?: boolean }) {
  const counts = Object.fromEntries(STATES.map((s) => [s, board[s].length])) as Record<WorkState, number>;
  const unowned = STATES.flatMap((s) => board[s]).filter((i) => i.stuckWhere === 'unowned' && i.state !== 'done').length;
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      {STATES.map((s) => {
        const items = s === 'done' ? [...board[s]].sort((a, b) => ((a.since ?? '') < (b.since ?? '') ? 1 : -1)) : board[s];
        const shown = limit ? items.slice(0, limit) : items;
        const extraHere = (extras ?? []).filter((e) => e.state === s);
        return (
          <div key={s} className="rounded-xl border border-ink-200 bg-white p-2.5">
            <div className="mb-2 flex items-baseline justify-between border-b border-ink-200 px-1 pb-2">
              <span className={clsx('font-serif text-[15px]', s === 'stuck' && 'text-danger-text', s === 'progress' && 'text-sky-800', s === 'done' && 'text-pos-text')}>{STATE_LABEL[s]}</span>
              <span className="text-[11.5px] text-ink-500">
                {counts[s]}
                {s === 'next' && unowned > 0 && <span className="text-danger-text"> · {unowned} unowned</span>}
                {s === 'stuck' && counts[s] > 0 && ' · where'}
                {s === 'done' && counts[s] > 0 && ' · newest first'}
              </span>
            </div>
            <div className="space-y-1.5">
              {shown.map((it) => (
                <BoardCard key={`${it.project}-${it.rank}`} item={it} showProject={showProject} href={hrefFor?.(it)} editable={editable} />
              ))}
              {shown.length === 0 && extraHere.length === 0 && <div className="px-1 py-2 text-xs text-ink-400">Nothing here</div>}
              {limit && items.length > limit && <div className="px-1 py-1 text-[11.5px] text-ink-500">+{items.length - limit} more</div>}
              {extraHere.length > 0 && (
                <div className="mt-2 border-t border-dashed border-ink-200 pt-2">
                  <div className="mb-1 px-1 text-[10.5px] uppercase tracking-wide text-ink-400">Jira, not in the plan · scope derived</div>
                  {extraHere.slice(0, limit ?? 8).map((e) => (
                    <a key={e.key} href={e.url} target="_blank" rel="noreferrer" className="block rounded-md px-1.5 py-1 text-[12px] text-ink-700 hover:bg-ink-50">
                      <span className="font-mono text-[10.5px] text-sky-800">{e.key}</span> {e.title}
                      <span className="ml-1 text-[10.5px] text-ink-400">
                        {e.assignee ? `· ${e.assignee.split(' ')[0]}` : ''}
                        {e.scope === 'all-customers' ? ' · affects all customers' : ''}
                        {e.scope === 'platform' ? ' · platform' : ''}
                      </span>
                    </a>
                  ))}
                  {extraHere.length > (limit ?? 8) && <div className="px-1 py-1 text-[11.5px] text-ink-500">+{extraHere.length - (limit ?? 8)} more in Jira</div>}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
