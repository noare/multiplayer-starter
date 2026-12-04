'use client';

import { cfg } from '@/lib/config';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { format, parseISO, subDays, startOfDay, differenceInCalendarDays } from 'date-fns';
import { Flame, Sparkles } from 'lucide-react';

type DigestSummary = {
  date: string;
  path: string;
  weight: number;
  isQuiet: boolean;
};

type Cell = {
  date: string;
  hasDigest: boolean;
  weight: number;
  isQuiet: boolean;
  isToday: boolean;
};

type Props = {
  days?: number;
};

export function DigestHeatmap({ days = 30 }: Props) {
  const [entries, setEntries] = useState<DigestSummary[] | null>(null);

  useEffect(() => {
    let cancel = false;
    fetch('/api/digest/index')
      .then(async (r) => {
        if (!r.ok) throw new Error(`${r.status}`);
        return (await r.json()) as { entries: DigestSummary[] };
      })
      .then((d) => !cancel && setEntries(d.entries ?? []))
      .catch(() => !cancel && setEntries([]));
    return () => {
      cancel = true;
    };
  }, []);

  const today = startOfDay(new Date());
  const cells: Cell[] = Array.from({ length: days }, (_, i) => {
    const date = subDays(today, days - 1 - i);
    const dateStr = format(date, 'yyyy-MM-dd');
    const entry = entries?.find((e) => e.date === dateStr) ?? null;
    return {
      date: dateStr,
      hasDigest: entry !== null,
      weight: entry?.weight ?? 0,
      isQuiet: entry?.isQuiet ?? false,
      isToday: i === days - 1,
    };
  });

  const loading = entries === null;
  const totalDigests = cells.filter((c) => c.hasDigest).length;
  const thisWeek = cells.slice(-7).filter((c) => c.hasDigest).length;
  const streak = currentStreak(cells);
  const lastShipped = lastShippedDays(cells, today);

  return (
    <div className="rounded-xl border border-ink-200 bg-white p-4 sm:p-5 shadow-soft">
      <div className="flex items-baseline justify-between mb-4">
        <div className="flex items-center gap-2">
          <Sparkles className="h-3.5 w-3.5 text-heat-mint" />
          <h3 className="font-serif text-sm font-semibold tracking-wide text-ink-900">
            30-day rhythm
          </h3>
        </div>
        <Link
          href="/digests"
          className="text-xs text-ink-500 hover:text-ink-900 hover:underline"
        >
          All digests →
        </Link>
      </div>

      <div className="flex items-end gap-3 mb-4 overflow-x-auto -mx-1 px-1">
        <span className="text-[10px] uppercase tracking-wider text-ink-400 mb-0.5 shrink-0">
          {format(subDays(today, days - 1), 'MMM d')}
        </span>
        <div className="flex gap-[3px] items-center flex-1 justify-center">
          {cells.map((cell, idx) => (
            <span key={cell.date} className="flex items-center">
              <HeatmapCell {...cell} loading={loading} />
              {(idx + 1) % 7 === 0 && idx < cells.length - 1 && (
                <span className="w-[5px]" aria-hidden />
              )}
            </span>
          ))}
        </div>
        <span className="text-[10px] uppercase tracking-wider text-ink-400 mb-0.5 shrink-0">
          Today
        </span>
      </div>

      <div className="flex items-center gap-5 text-xs text-ink-500 flex-wrap">
        <Stat value={totalDigests} label={`digest${totalDigests === 1 ? '' : 's'}`} />
        <Stat value={thisWeek} label="this week" />
        {streak > 0 ? (
          <span className="flex items-center gap-1.5">
            <Flame className="h-3.5 w-3.5 text-heat-coral" />
            <span className="font-medium text-ink-900 tabular-nums">{streak}</span>
            <span>day streak</span>
          </span>
        ) : lastShipped !== null ? (
          <span className="text-ink-400">
            Last shipped{' '}
            <span className="text-ink-600">
              {lastShipped === 0 ? 'today' : lastShipped === 1 ? 'yesterday' : `${lastShipped} days ago`}
            </span>
          </span>
        ) : null}
        <Legend />
      </div>
    </div>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <span className="flex items-baseline gap-1">
      <span className="font-medium text-ink-900 tabular-nums">{value}</span>
      <span>{label}</span>
    </span>
  );
}

function Legend() {
  return (
    <span className="flex items-center gap-1.5 ml-auto text-ink-400">
      <span className="text-[10px] uppercase tracking-wider">Less</span>
      <span className="h-2.5 w-2.5 rounded-[2px] bg-heatmap-0" aria-hidden />
      <span className="h-2.5 w-2.5 rounded-[2px] bg-heatmap-1" aria-hidden />
      <span className="h-2.5 w-2.5 rounded-[2px] bg-heatmap-2" aria-hidden />
      <span className="h-2.5 w-2.5 rounded-[2px] bg-heatmap-3" aria-hidden />
      <span className="h-2.5 w-2.5 rounded-[2px] bg-heatmap-4" aria-hidden />
      <span className="text-[10px] uppercase tracking-wider">More</span>
    </span>
  );
}

function intensityClass(hasDigest: boolean, weight: number, isQuiet: boolean): string {
  if (!hasDigest) return 'bg-heatmap-0';
  if (isQuiet || weight === 0) return 'bg-heatmap-1';
  if (weight <= 2) return 'bg-heatmap-2';
  if (weight <= 5) return 'bg-heatmap-3';
  return 'bg-heatmap-4';
}

function HeatmapCell({
  date,
  hasDigest,
  weight,
  isQuiet,
  isToday,
  loading,
}: Cell & { loading: boolean }) {
  const label = format(parseISO(date), 'EEE, MMM d');
  let suffix = '';
  if (loading) {
    suffix = '';
  } else if (!hasDigest) {
    suffix = ' · no digest';
  } else if (isQuiet) {
    suffix = ' · quiet day';
  } else {
    suffix = ` · ${weight} change${weight === 1 ? '' : 's'}`;
  }
  const tooltip = `${label}${suffix}`;

  const base = 'block h-4 w-4 rounded-[3px] transition-all duration-200';
  const fill = loading
    ? 'bg-heatmap-0 animate-pulse'
    : intensityClass(hasDigest, weight, isQuiet);
  const hover = hasDigest
    ? 'hover:scale-125 hover:shadow-soft hover:z-10 relative'
    : 'hover:bg-ink-200 hover:scale-110';
  const inset = hasDigest ? 'shadow-[inset_0_0_0_1px_rgba(20,20,18,0.10)]' : '';
  const today = isToday
    ? 'ring-2 ring-heatmap-4 ring-offset-2 ring-offset-white scale-110'
    : '';

  const cell = <span className={`${base} ${fill} ${hover} ${inset} ${today}`} title={tooltip} />;

  if (hasDigest && !loading) {
    return (
      <Link
        href={`/doc/${cfg.content.dailyDir}/${date}.md`}
        aria-label={`Digest for ${label}`}
        className="block leading-none"
      >
        {cell}
      </Link>
    );
  }
  return cell;
}

function currentStreak(cells: Cell[]): number {
  let streak = 0;
  let started = false;
  for (let i = cells.length - 1; i >= 0; i--) {
    const c = cells[i];
    if (!started && !c.hasDigest && c.isToday) {
      continue;
    }
    if (c.hasDigest) {
      streak += 1;
      started = true;
    } else {
      break;
    }
  }
  return streak;
}

function lastShippedDays(cells: Cell[], today: Date): number | null {
  for (let i = cells.length - 1; i >= 0; i--) {
    if (cells[i].hasDigest) {
      return differenceInCalendarDays(today, parseISO(cells[i].date));
    }
  }
  return null;
}
