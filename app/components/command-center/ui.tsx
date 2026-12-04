import Link from 'next/link';
import clsx from 'clsx';
import type { Health, StuckWhere, WorkState } from '@/lib/command-center/types';
import { STATE_LABEL } from '@/lib/command-center/state';
import { stuckLabel } from '@/lib/command-center/labels';
import { primaryTimezone, ticketKeyRegex, ticketUrl } from '@/lib/config';

export function HealthDot({ health, className }: { health: Health; className?: string }) {
  return (
    <span
      className={clsx(
        'inline-block h-2 w-2 rounded-full',
        health === 'ok' && 'bg-pos',
        health === 'warn' && 'bg-warn',
        health === 'bad' && 'bg-danger',
        className,
      )}
    />
  );
}

export function StatePill({ state, late }: { state: WorkState; late?: number }) {
  const cls =
    state === 'progress' ? 'bg-sky-50 text-sky-800' : state === 'stuck' ? 'bg-danger/10 text-danger-text' : state === 'done' ? 'bg-pos/10 text-pos-text' : 'bg-ink-100 text-ink-600';
  return (
    <span className={clsx('inline-block rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap', cls)}>
      {STATE_LABEL[state]}
      {late && late > 0 && state !== 'done' ? ` · ${late}d late` : ''}
    </span>
  );
}

export function WherePill({ where, detail }: { where?: StuckWhere; detail?: string }) {
  if (!where) return null;
  const cls =
    where === 'client' ? 'bg-warn/15 text-warn-text' : where === 'us' ? 'bg-danger/10 text-danger-text' : where === 'decision' ? 'bg-sky-50 text-sky-800' : where === 'unowned' ? 'bg-accent/15 text-accent-ink' : 'bg-ink-100 text-ink-600';
  return (
    <span className={clsx('block basis-full min-w-0 max-w-full rounded px-1.5 py-0.5 text-[10.5px] font-medium leading-snug whitespace-normal break-words [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] overflow-hidden', cls)} title={detail}>
      {stuckLabel(where)}
      {detail ? ` · ${detail}` : ''}
    </span>
  );
}

export function Chip({ children, tone = 'neutral', href, title }: { children: React.ReactNode; tone?: 'neutral' | 'jira' | 'slack' | 'email' | 'usage' | 'repo' | 'manual'; href?: string; title?: string }) {
  const cls =
    tone === 'manual' ? 'border-accent/40 text-accent-ink' : tone === 'neutral' ? 'border-ink-200 text-ink-600' : 'border-ink-300 text-ink-700';
  const inner = (
    <span className={clsx('inline-block rounded border px-1.5 py-px font-mono text-[10.5px] whitespace-nowrap', cls)} title={title}>
      {children}
    </span>
  );
  if (href) {
    const external = /^https?:/.test(href);
    return external ? (
      <a href={href} target="_blank" rel="noreferrer" className="relative z-10 hover:opacity-80">
        {inner}
      </a>
    ) : (
      <Link href={href} className="relative z-10 hover:opacity-80">
        {inner}
      </Link>
    );
  }
  return inner;
}

export function linkHref(target: string): { href: string; label: string; tone: 'jira' | 'slack' | 'repo' | 'neutral' } {
  if (ticketKeyRegex().test(target)) return { href: ticketUrl(target), label: target.toUpperCase(), tone: 'jira' };
  if (/slack\.com/.test(target)) return { href: target, label: 'Slack', tone: 'slack' };
  if (/^https?:/.test(target)) {
    try {
      return { href: target, label: new URL(target).hostname.replace(/^www\./, ''), tone: 'neutral' };
    } catch {
      return { href: target, label: 'link', tone: 'neutral' };
    }
  }
  return { href: `/doc/${target.replace(/^\//, '')}`, label: target.split('/').pop() ?? target, tone: 'repo' };
}

export function SectionTitle({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-4">
      <h2 className="text-[11px] font-medium uppercase tracking-[0.08em] text-ink-400">{children}</h2>
      {aside && <div className="text-xs text-ink-500">{aside}</div>}
    </div>
  );
}

export function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={clsx('rounded-xl border border-ink-200 bg-white', className)}>{children}</div>;
}

export function Details({ summary, count, children, open }: { summary: string; count?: React.ReactNode; children: React.ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group rounded-xl border border-ink-200 bg-white">
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-2.5 text-sm text-ink-800 [&::-webkit-details-marker]:hidden">
        <span className="inline-block text-ink-400 transition-transform group-open:rotate-90">›</span>
        <span>{summary}</span>
        {count !== undefined && <span className="ml-auto text-xs text-ink-500">{count}</span>}
      </summary>
      <div className="border-t border-ink-100 px-4 pb-4 pt-2">{children}</div>
    </details>
  );
}

export function fmtWhen(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const timeZone = primaryTimezone();
  const opts: Intl.DateTimeFormatOptions = sameDay ? { hour: 'numeric', minute: '2-digit', timeZone } : { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone };
  return new Intl.DateTimeFormat('en-US', opts).format(d) + (sameDay ? '' : '');
}

export function fmtDate(s?: string): string {
  if (!s) return '-';
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s;
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(d);
}
