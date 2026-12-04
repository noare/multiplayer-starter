'use client';

import { cfg } from '@/lib/config';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Check, ChevronDown, Link2, Pencil, Search, X } from 'lucide-react';
import clsx from 'clsx';
import type { DataModel, ModelCategory, ModelRecord } from '@/lib/data-model';

/**
 * Reading surface for the customer data model. The markdown doc stays the source of
 * truth; this view lays every line item out as a record under its category,
 * with a category index, a customer-type lens, the model's derived lists as
 * filters, search, and a link to each record. Read-only by design (edits happen
 * on the doc page) with one exception: the Day 1 pill flips Must / Recommended
 * and commits the change to the doc.
 */

// ───────────────────────────── inline markdown ─────────────────────────────

function InlineMd({ text, docDir }: { text: string; docDir: string }) {
  const nodes: React.ReactNode[] = [];
  let rest = text;
  let key = 0;
  const pattern = /\[([^\]]+)\]\(([^)]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*/;
  while (rest.length > 0) {
    const m = rest.match(pattern);
    if (!m || m.index === undefined) {
      nodes.push(rest);
      break;
    }
    if (m.index > 0) nodes.push(rest.slice(0, m.index));
    if (m[1] && m[2]) {
      const raw = m[2];
      const external = /^https?:\/\//.test(raw);
      const href = external || raw.startsWith('/') ? raw : raw.startsWith('../') ? `/doc/${raw.replace(/^(\.\.\/)+/, '')}` : `/doc/${docDir}${raw.replace(/^\.\//, '')}`;
      nodes.push(
        <a
          key={key++}
          href={href}
          target={external ? '_blank' : undefined}
          rel={external ? 'noopener noreferrer' : undefined}
          onClick={(e) => e.stopPropagation()}
          className="text-accent-ink underline decoration-accent/40 underline-offset-2 hover:decoration-accent"
        >
          {m[1]}
        </a>,
      );
    } else if (m[3]) {
      nodes.push(
        <code key={key++} className="bg-ink-100 px-1 py-0.5 font-mono text-[0.85em] text-ink-800">
          {m[3]}
        </code>,
      );
    } else if (m[4]) {
      nodes.push(
        <strong key={key++} className="font-semibold text-ink-900">
          {m[4]}
        </strong>,
      );
    } else if (m[5]) {
      nodes.push(<em key={key++}>{m[5]}</em>);
    }
    rest = rest.slice(m.index + m[0].length);
  }
  return <>{nodes}</>;
}

// ───────────────────────────── lenses and filters ─────────────────────────────

/** Customer types (`dataModel.customerTypes` in team-os.config.ts), matched against the words in a row's "Applies to" cell. */
const FIRM_TYPES = cfg.dataModel.customerTypes.map((t) => ({ key: t.key, label: t.label, match: new RegExp(t.match, 'i') }));
type FirmKey = string;

const appliesToAll = (r: ModelRecord) => !r.appliesTo.trim() || /^(all|every|any)\b/i.test(r.appliesTo.trim());

function appliesTo(r: ModelRecord, firm: FirmKey): boolean {
  if (firm === 'all' || appliesToAll(r)) return true;
  const type = FIRM_TYPES.find((t) => t.key === firm);
  return type ? type.match.test(r.appliesTo) : true;
}

/** "**Template import** - 20 closed jobs ..." -> { method: "Template import", detail: "20 closed jobs ..." }. */
function splitMethod(cell: string): { method: string; detail: string } {
  const m = cell.match(/^\*\*([^*]+)\*\*\s*(?:-\s*)?([\s\S]*)$/);
  return m ? { method: m[1].trim(), detail: m[2].trim() } : { method: '', detail: cell };
}

const cap = (t: string) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
const isBlank = (cell: string) => !cell.trim() || /^(none|-|n\/a)\.?$/i.test(cell.trim());
const isMust = (day1: string) => /^must/i.test(day1.trim());
const needsHandling = (r: ModelRecord) => !isBlank(r.specialHandling);
/** The customer acts: a connection to authorize, a template to fill, a call to attend. */
const isHomework = (r: ModelRecord) => /^(integration sync|template import|set up together)/i.test(splitMethod(r.acquireAtOnboarding).method);
const notBroughtIn = (r: ModelRecord) => /^not (brought|held)/i.test(r.heldIn.trim());

type FilterKey = 'all' | 'must' | 'later' | 'homework' | 'special';
const FILTERS: Record<FilterKey, { label: string; rule: string; match: (r: ModelRecord) => boolean }> = {
  all: { label: 'Everything', rule: '', match: () => true },
  must: { label: 'Day 1: Must', rule: 'In place before go-live. A missing one blocks handover.', match: (r) => isMust(r.day1) },
  later: { label: 'Recommended', rule: 'Brought in when the customer reaches for it. Never chased.', match: (r) => /^recommended/i.test(r.day1.trim()) },
  homework: { label: 'Customer has homework', rule: 'The customer acts: a connection to authorize, a template to fill, a call to attend. The list a kickoff call walks through.', match: isHomework },
  special: { label: 'Special handling', rule: 'A plain load is not enough: a privacy rule, a known sync gap, a number that is usually wrong when it arrives.', match: needsHandling },
};
const FILTER_KEYS = Object.keys(FILTERS) as FilterKey[];

function matchesQuery(r: ModelRecord, q: string): boolean {
  return [r.name, r.definition, r.appliesTo, r.systemOfRecord, r.heldIn, r.day1, r.acquireAtOnboarding, r.endState, r.specialHandling, r.refresh].join(' ').toLowerCase().includes(q);
}

// ───────────────────────────── small parts ─────────────────────────────

function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={clsx('text-[11px] font-medium uppercase tracking-[0.08em] text-ink-500', className)}>{children}</div>;
}

function StatusPill({ verified }: { verified: boolean }) {
  return (
    <span className={clsx('inline-flex items-center whitespace-nowrap px-1.5 py-0.5 text-[11px] font-medium leading-[1.35]', verified ? 'bg-pos/10 text-pos-text' : 'bg-ink-100 text-ink-600')}>
      {verified ? 'Verified' : 'Initial mapping'}
    </span>
  );
}

/** Filled dot for a verified category, ring for an initial mapping. */
function StatusDot({ verified }: { verified: boolean }) {
  return <span className={clsx('inline-block h-2 w-2 shrink-0 rounded-full', verified ? 'bg-pos' : 'border border-ink-400')} title={verified ? 'Verified' : 'Initial mapping'} aria-hidden />;
}

function Stat({ label, value, sub, active, onClick }: { label: string; value: React.ReactNode; sub?: React.ReactNode; active?: boolean; onClick?: () => void }) {
  const body = (
    <>
      <Eyebrow className={active ? 'text-accent-ink' : undefined}>{label}</Eyebrow>
      <div className="mt-1 font-serif text-[28px] leading-none tabular-nums text-ink-900">{value}</div>
      {sub && <div className="mt-1.5 text-[12px] leading-snug text-ink-500">{sub}</div>}
    </>
  );
  if (!onClick) return <div className="min-w-0 bg-white px-4 py-3">{body}</div>;
  return (
    <button type="button" onClick={onClick} aria-pressed={active} className={clsx('flex min-w-0 flex-col items-start justify-start px-4 py-3 text-left transition-colors', active ? 'bg-accent-soft/50' : 'bg-white hover:bg-ink-50')}>
      {body}
    </button>
  );
}

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={clsx('min-w-0', className)}>
      <Eyebrow>{label}</Eyebrow>
      <div className="mt-1 text-[13.5px] leading-[1.55] text-ink-800">{children}</div>
    </div>
  );
}

function FirmTags({ record, quiet }: { record: ModelRecord; quiet?: boolean }) {
  if (appliesToAll(record)) return <span className="text-ink-600">All customer types</span>;
  // On a collapsed row, "everyone but one" reads better as a phrase than as three tags.
  const missing = FIRM_TYPES.filter((t) => !t.match.test(record.appliesTo));
  if (quiet && missing.length === 1) return <span className="text-ink-500">Not for {missing[0].label.toLowerCase()}</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {record.appliesTo
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => (
          <span key={s} className="whitespace-nowrap border border-ink-300 px-1.5 py-px text-[11px] leading-[1.45] text-ink-700">
            {s}
          </span>
        ))}
    </span>
  );
}

// ───────────────────────────── a record ─────────────────────────────

const ROW_GRID = 'lg:grid lg:grid-cols-[minmax(0,1fr)_190px_170px_124px] lg:gap-x-5';

function RecordRow({
  record,
  docDir,
  open,
  linked,
  day1,
  day1Pending,
  copied,
  onToggle,
  onToggleDay1,
  onCopyLink,
}: {
  record: ModelRecord;
  docDir: string;
  open: boolean;
  linked: boolean;
  day1: string;
  day1Pending: boolean;
  copied: boolean;
  onToggle: () => void;
  onToggleDay1: () => void;
  onCopyLink: () => void;
}) {
  const must = isMust(day1);
  const { method, detail } = splitMethod(record.acquireAtOnboarding);
  const [changes, pull] = record.refresh.split(/\s*·\s*pull:\s*/i);
  const special = needsHandling(record);
  const absent = notBroughtIn(record);

  return (
    <li id={record.id} className={clsx('scroll-mt-[calc(var(--dm-top)+var(--dm-bar)+12px)] border-b border-ink-200 last:border-b-0', linked && 'bg-accent-soft/30')}>
      <div className={clsx('cursor-pointer px-4 py-3 transition-colors hover:bg-ink-50', ROW_GRID, open && 'bg-ink-50')} onClick={onToggle}>
        <div className="min-w-0">
          <div className="flex items-start gap-2">
            <button type="button" aria-expanded={open} aria-controls={`${record.id}-detail`} onClick={(e) => (e.stopPropagation(), onToggle())} className="min-w-0 text-left text-[14.5px] font-semibold leading-snug text-ink-900">
              {record.name}
            </button>
            {special && (
              <span className="mt-[7px] inline-block h-1.5 w-1.5 shrink-0 bg-warn" title="Special handling: open the record">
                <span className="sr-only">Special handling</span>
              </span>
            )}
          </div>
          {record.definition && (
            <p className={clsx('mt-0.5 text-[13px] leading-snug text-ink-600', !open && 'line-clamp-2')}>
              <InlineMd text={record.definition} docDir={docDir} />
            </p>
          )}
          {!appliesToAll(record) && (
            <div className="mt-1.5 text-[12px]">
              <FirmTags record={record} quiet />
            </div>
          )}
        </div>

        {/* Lives today -> lands in: two columns on desktop, one line on a phone. */}
        <div className="mt-2 min-w-0 text-[12.5px] leading-snug text-ink-700 lg:mt-0.5">
          <span className="text-ink-400 lg:hidden">Lives today: </span>
          <span className={clsx(!open && 'lg:line-clamp-2')}>
            <InlineMd text={record.systemOfRecord || '-'} docDir={docDir} />
          </span>
        </div>
        <div className={clsx('mt-1 min-w-0 text-[12.5px] leading-snug lg:mt-0.5', absent ? 'text-ink-400' : 'font-medium text-ink-900')}>
          <span className="font-normal text-ink-400 lg:hidden">Lands in: </span>
          <span className={clsx(!open && 'lg:line-clamp-2')}>
            <InlineMd text={record.heldIn || '-'} docDir={docDir} />
          </span>
        </div>

        <div className="mt-2.5 flex items-center justify-between gap-2 lg:mt-0 lg:items-start">
          {day1 ? (
            <button
              type="button"
              onClick={(e) => (e.stopPropagation(), onToggleDay1())}
              disabled={day1Pending}
              aria-label={`Day 1: ${day1}. Change to ${must ? 'Recommended' : 'Must'}`}
              title={`Flip to ${must ? 'Recommended' : 'Must'}. Writes to the doc.`}
              className={clsx(
                'inline-flex items-center whitespace-nowrap border px-2 py-[3px] text-[11.5px] font-medium leading-[1.35] transition-colors',
                must ? 'border-accent bg-accent text-white hover:bg-accent-ink' : 'border-ink-300 bg-white text-ink-600 hover:border-ink-500 hover:text-ink-900',
                day1Pending && 'cursor-wait opacity-50',
              )}
            >
              {day1}
            </button>
          ) : (
            <span />
          )}
          <ChevronDown className={clsx('h-4 w-4 shrink-0 text-ink-400 transition-transform lg:mt-0.5', open && 'rotate-180')} aria-hidden />
        </div>
      </div>

      {open && (
        <div id={`${record.id}-detail`} className="border-t border-ink-200 bg-ink-50 px-4 pb-4 pt-3.5">
          <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
            <Field label="At onboarding">
              {method && <span className="mr-1.5 inline-block bg-accent-soft px-1.5 py-px text-[11.5px] font-medium text-accent-ink">{method}</span>}
              <InlineMd text={cap(detail) || '-'} docDir={docDir} />
            </Field>
            <Field label="End state">
              <InlineMd text={record.endState || '-'} docDir={docDir} />
            </Field>
            {special && (
              <Field label="Special handling" className="sm:col-span-2">
                <span className="mr-2 inline-block h-1.5 w-1.5 -translate-y-0.5 bg-warn" aria-hidden />
                <InlineMd text={record.specialHandling} docDir={docDir} />
              </Field>
            )}
            <Field label="How the source changes">{changes || '-'}</Field>
            <Field label="How we pull it">{cap(pull ?? '') || '-'}</Field>
            <Field label="Applies to">
              <FirmTags record={record} />
            </Field>
            <Field label="Day 1">
              {must ? 'Must: in place before go-live.' : day1 ? 'Recommended: brought in when the customer reaches for it.' : '-'}{' '}
              <span className="text-ink-500">The pill above changes it, and the change is written to the doc.</span>
            </Field>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-ink-200 pt-2.5 text-[12px] text-ink-500">
            <button type="button" onClick={onCopyLink} className="inline-flex items-center gap-1.5 hover:text-accent-ink">
              {copied ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
              {copied ? 'Link copied' : 'Copy link to this record'}
            </button>
            <span className="font-mono text-[11px] text-ink-400">#{record.id}</span>
          </div>
        </div>
      )}
    </li>
  );
}

// ───────────────────────────── the view ─────────────────────────────

export function DataModelView({ model, docPath }: { model: DataModel; docPath: string }) {
  const docDir = docPath.includes('/') ? docPath.slice(0, docPath.lastIndexOf('/') + 1) : '';
  const [firm, setFirm] = useState<FirmKey>('all');
  const [filter, setFilter] = useState<FilterKey>('all');
  const [query, setQuery] = useState('');
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());
  const [expandAll, setExpandAll] = useState(false);
  const [linkedId, setLinkedId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activeCat, setActiveCat] = useState<number | null>(null);
  // Day 1 flips applied this session (optimistic; the doc commit is the truth).
  const [day1Overrides, setDay1Overrides] = useState<Record<string, string>>({});
  const [day1Pending, setDay1Pending] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [barHeight, setBarHeight] = useState(96);
  const [ready, setReady] = useState(false);
  const barRef = useRef<HTMLDivElement | null>(null);
  const mainRef = useRef<HTMLDivElement | null>(null);

  const allRecords = useMemo(() => model.categories.flatMap((c) => c.subgroups.flatMap((sg) => sg.records)), [model]);
  const byId = useMemo(() => new Map(allRecords.map((r) => [r.id, r])), [allRecords]);
  const day1For = useCallback((r: ModelRecord) => day1Overrides[r.id] ?? r.day1, [day1Overrides]);
  const effective = useCallback((r: ModelRecord): ModelRecord => (day1Overrides[r.id] ? { ...r, day1: day1Overrides[r.id] } : r), [day1Overrides]);

  // ── URL state: ?firm=&show=&q= for the lenses, #record-id for one record ──
  const goToHash = useCallback(() => {
    const id = decodeURIComponent(window.location.hash.replace(/^#/, ''));
    if (!id) return;
    if (byId.has(id)) {
      // A linked record always shows, whatever the filters were.
      setFirm('all');
      setFilter('all');
      setQuery('');
      setOpenIds((s) => new Set(s).add(id));
      setLinkedId(id);
    }
    // Wait for the record (or category) to be on the page at its final position.
    window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }), 60);
  }, [byId]);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const f = p.get('firm');
    if (f && FIRM_TYPES.some((t) => t.key === f)) setFirm(f as FirmKey);
    const s = p.get('show');
    if (s && FILTER_KEYS.includes(s as FilterKey)) setFilter(s as FilterKey);
    const q = p.get('q');
    if (q) setQuery(q);
    setReady(true);
    goToHash();
    window.addEventListener('hashchange', goToHash);
    return () => window.removeEventListener('hashchange', goToHash);
  }, [goToHash]);

  useEffect(() => {
    if (!ready) return;
    const p = new URLSearchParams();
    if (firm !== 'all') p.set('firm', firm);
    if (filter !== 'all') p.set('show', filter);
    if (query.trim()) p.set('q', query.trim());
    const qs = p.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`);
  }, [ready, firm, filter, query]);

  // The sticky bar's height sets where the sticky spine sits and where anchors land.
  useEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const measure = () => setBarHeight(Math.round(el.getBoundingClientRect().height));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ── what is showing ──
  const inLens = useMemo(() => allRecords.filter((r) => appliesTo(r, firm)), [allRecords, firm]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const ids = new Set<string>();
    for (const r of inLens) {
      const eff = effective(r);
      if (!FILTERS[filter].match(eff)) continue;
      if (q && !matchesQuery(eff, q)) continue;
      ids.add(r.id);
    }
    return ids;
  }, [inLens, filter, query, effective]);

  const stats = useMemo(() => {
    const rows = inLens.map(effective);
    return {
      total: rows.length,
      must: rows.filter((r) => isMust(r.day1)).length,
      later: rows.filter(FILTERS.later.match).length,
      homework: rows.filter(isHomework).length,
      special: rows.filter(needsHandling).length,
    };
  }, [inLens, effective]);

  const perCategory = useMemo(() => {
    const m = new Map<number, { shown: number; inLens: number; must: number }>();
    for (const cat of model.categories) {
      const rows = cat.subgroups.flatMap((sg) => sg.records).filter((r) => appliesTo(r, firm));
      const shown = rows.filter((r) => visible.has(r.id));
      m.set(cat.number, { shown: shown.length, inLens: rows.length, must: shown.filter((r) => isMust(day1For(r))).length });
    }
    return m;
  }, [model, firm, visible, day1For]);

  const verifiedCount = model.categories.filter((c) => c.verified).length;
  const filtering = firm !== 'all' || filter !== 'all' || query.trim() !== '';
  const firmLabel = FIRM_TYPES.find((t) => t.key === firm)?.label ?? '';
  const firmNote = firm === 'all' ? null : (model.firmTypeNotes.find((n) => FIRM_TYPES.find((t) => t.key === firm)?.match.test(n.firmType)) ?? null);

  // Scroll-spy for the category index.
  useEffect(() => {
    const sections = mainRef.current?.querySelectorAll('[data-category]');
    if (!sections || sections.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (hit) setActiveCat(Number((hit.target as HTMLElement).dataset.category));
      },
      { rootMargin: '-20% 0px -65% 0px' },
    );
    sections.forEach((s) => observer.observe(s));
    return () => observer.disconnect();
  }, [visible]);

  // ── actions ──
  function toggleRecord(id: string) {
    const isOpen = expandAll || openIds.has(id);
    if (expandAll) {
      // Leaving "expand all" by closing one row: keep the others open.
      setExpandAll(false);
      setOpenIds(new Set([...visible].filter((x) => x !== id)));
    } else {
      setOpenIds((s) => {
        const next = new Set(s);
        if (isOpen) next.delete(id);
        else next.add(id);
        return next;
      });
    }
    // The address bar follows the record you opened, so the URL is always shareable.
    if (!isOpen) window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#${id}`);
  }

  async function copyLink(id: string) {
    const url = `${window.location.origin}${window.location.pathname}#${id}`;
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#${id}`);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1800);
    } catch {
      /* clipboard blocked: the address bar already carries the link */
    }
  }

  async function toggleDay1(r: ModelRecord) {
    const prev = day1For(r);
    const to = isMust(prev) ? 'Recommended' : 'Must';
    setError(null);
    setDay1Overrides((o) => ({ ...o, [r.id]: to }));
    setDay1Pending((s) => new Set(s).add(r.id));
    try {
      const res = await fetch('/api/data-model/day1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawLineItem: r.rawLineItem, to }),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? `HTTP ${res.status}`);
      }
    } catch (err) {
      setDay1Overrides((o) => ({ ...o, [r.id]: prev }));
      setError(`Could not change "${r.name}": ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setDay1Pending((s) => {
        const next = new Set(s);
        next.delete(r.id);
        return next;
      });
    }
  }

  function clearFilters() {
    setFirm('all');
    setFilter('all');
    setQuery('');
  }

  function jumpTo(n: number) {
    document.getElementById(`cat-${n}`)?.scrollIntoView({ block: 'start' });
  }

  const [headline, ...tagline] = model.title.split(':');
  const subtitle = tagline.join(':').trim();
  const seg = (active: boolean) => clsx('whitespace-nowrap border-r border-ink-300 px-3 py-1.5 last:border-r-0', active ? 'bg-ink-900 text-white' : 'text-ink-700 hover:bg-ink-100');
  const chip = (active: boolean) => clsx('whitespace-nowrap border px-2.5 py-1 text-[12.5px] transition-colors', active ? 'border-accent bg-accent-soft font-medium text-accent-ink' : 'border-ink-200 bg-white text-ink-600 hover:bg-ink-100');
  const select = 'min-w-0 flex-1 border border-ink-300 bg-white px-2 py-1.5 text-[13px] text-ink-800';

  return (
    <div className="mx-auto max-w-[1280px] pb-24 [--dm-top:48px] md:[--dm-top:0px]" style={{ ['--dm-bar' as string]: `${barHeight}px` }}>
      {/* Title */}
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 border-b border-ink-200 pb-3">
        <div className="min-w-0">
          <h1 className="font-serif text-[28px] leading-tight tracking-tight text-ink-900">{headline.trim().replace(/\bmap$/i, 'model')}</h1>
          {subtitle && <div className="mt-0.5 text-[13px] text-ink-500">{subtitle.charAt(0).toUpperCase() + subtitle.slice(1)}</div>}
        </div>
        <Link href={`/doc/${docPath}`} className="flex shrink-0 items-center gap-1.5 border border-accent/40 bg-accent/10 px-2.5 py-1.5 text-xs font-medium text-accent-ink hover:bg-accent/20">
          <Pencil className="h-3 w-3" />
          Open as doc
        </Link>
      </div>

      <div className="mt-4 grid gap-x-10 gap-y-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <p className="max-w-[78ch] text-[14.5px] leading-relaxed text-ink-700">
          <InlineMd text={model.whatThisIs.charAt(0).toUpperCase() + model.whatThisIs.slice(1)} docDir={docDir} />
        </p>
        <p className="text-[12.5px] leading-relaxed text-ink-500">
          Drawn from <code className="bg-ink-100 px-1 py-0.5 font-mono text-[11.5px] text-ink-700">{docPath}</code> on every load. The markdown is the source: add a row or a category there and it appears here. The Day 1 pill on a record is the one thing this page writes back.
        </p>
      </div>

      {/* The model in numbers. Four of the tiles are the model's derived lists: click one to see it. */}
      <div className="mt-5 grid grid-cols-2 gap-px border border-ink-200 bg-ink-200 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Line items" value={stats.total} sub={firm === 'all' ? `in ${model.categories.length} categories` : `apply to ${firmLabel.toLowerCase()}`} active={filter === 'all'} onClick={() => setFilter('all')} />
        <Stat label="Day 1: Must" value={stats.must} sub="before go-live" active={filter === 'must'} onClick={() => setFilter('must')} />
        <Stat label="Recommended" value={stats.later} sub="when the customer reaches for it" active={filter === 'later'} onClick={() => setFilter('later')} />
        <Stat label="Customer has homework" value={stats.homework} sub="a sync, a template or a call" active={filter === 'homework'} onClick={() => setFilter('homework')} />
        <Stat label="Special handling" value={stats.special} sub="a plain load is not enough" active={filter === 'special'} onClick={() => setFilter('special')} />
        <Stat label="Verified" value={<>{verifiedCount}<span className="text-[15px] text-ink-500"> of {model.categories.length}</span></>} sub="categories checked against a running system" />
      </div>

      {/* How to read it, from the doc's own sections 1 and 2 */}
      <div className="mt-3 border border-ink-200 bg-white">
        <details className="group border-b border-ink-200">
          <summary className="flex cursor-pointer select-none items-center justify-between gap-3 px-4 py-2.5 text-[13px] font-medium text-ink-800 hover:text-accent-ink">
            How to read a record, and what the model derives
            <ChevronDown className="h-4 w-4 text-ink-400 transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <div className="grid gap-x-10 gap-y-5 border-t border-ink-200 px-4 py-4 text-[13.5px] leading-relaxed text-ink-700 lg:grid-cols-2">
            {model.fieldDefs.length > 0 && (
              <div>
                <Eyebrow className="mb-2">Fields on every record</Eyebrow>
                <dl className="space-y-2">
                  {model.fieldDefs.map((f) => (
                    <div key={f.field} className="sm:grid sm:grid-cols-[140px_1fr] sm:gap-3">
                      <dt className="font-semibold text-ink-900">
                        <InlineMd text={f.field} docDir={docDir} />
                      </dt>
                      <dd className="text-ink-600">
                        <InlineMd text={f.answers} docDir={docDir} />
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
            <div className="space-y-4">
              {model.derives.length > 0 && (
                <div>
                  <Eyebrow className="mb-2">Derived from the model, nothing kept twice</Eyebrow>
                  <ol className="list-decimal space-y-1.5 pl-5">
                    {model.derives.map((d, i) => (
                      <li key={i}>
                        <InlineMd text={d} docDir={docDir} />
                      </li>
                    ))}
                  </ol>
                </div>
              )}
              {model.howToReadNotes.map((n, i) => (
                <p key={i}>
                  <InlineMd text={n} docDir={docDir} />
                </p>
              ))}
              {model.notThisDoc && (
                <p className="text-ink-600">
                  <strong className="font-semibold text-ink-900">Not on this map: </strong>
                  <InlineMd text={model.notThisDoc} docDir={docDir} />
                </p>
              )}
            </div>
          </div>
        </details>
        {model.acquisitionMethods.length > 0 && (
          <details className="group">
            <summary className="flex cursor-pointer select-none items-center justify-between gap-3 px-4 py-2.5 text-[13px] font-medium text-ink-800 hover:text-accent-ink">
              How we bring it in: the {model.acquisitionMethods.length} acquisition methods
              <ChevronDown className="h-4 w-4 text-ink-400 transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <div className="border-t border-ink-200 px-4 py-4 text-[13.5px] leading-relaxed text-ink-700">
              {model.methodsIntro.map((p, i) => (
                <p key={i} className="mb-3 max-w-[90ch]">
                  <InlineMd text={p} docDir={docDir} />
                </p>
              ))}
              <ol className="grid gap-px border border-ink-200 bg-ink-200 sm:grid-cols-2 lg:grid-cols-5">
                {model.acquisitionMethods.map((m, i) => (
                  <li key={m.method} className="bg-white px-3 py-3">
                    <div className="font-mono text-[11px] text-ink-400">{i + 1}</div>
                    <div className="font-serif text-[15px] leading-tight text-ink-900">{m.method.replace(/\*/g, '')}</div>
                    <p className="mt-1.5 text-[12.5px] leading-snug text-ink-600">
                      <InlineMd text={m.howItWorks} docDir={docDir} />
                    </p>
                    <dl className="mt-2.5 space-y-1.5 text-[12px] leading-snug">
                      {[
                        ['Who acts', m.whoActs],
                        ['The ask', m.ask],
                        ['Stays fresh', m.freshness],
                      ].map(([k, v]) => (
                        <div key={k}>
                          <dt className="text-[10.5px] font-medium uppercase tracking-[0.08em] text-ink-400">{k}</dt>
                          <dd className="text-ink-800">
                            <InlineMd text={v} docDir={docDir} />
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </li>
                ))}
              </ol>
              {model.methodsNotes.map((n, i) => (
                <p key={i} className="mt-3 max-w-[90ch]">
                  <InlineMd text={n} docDir={docDir} />
                </p>
              ))}
            </div>
          </details>
        )}
      </div>

      {/* Sticky bar: firm type lens, derived-list filter, category jump, search */}
      <div ref={barRef} className="sticky top-[var(--dm-top)] z-20 -mx-4 mt-5 border-b border-ink-300 bg-ink-50/95 px-4 py-2.5 backdrop-blur md:-mx-8 md:px-8">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {/* Firm type: segmented from sm up, a select on a phone */}
          <div className="hidden items-center gap-2 sm:flex">
            <Eyebrow>Customer type</Eyebrow>
            <div className="inline-flex border border-ink-300 bg-white text-[13px]" role="group" aria-label="Customer type">
              <button type="button" aria-pressed={firm === 'all'} onClick={() => setFirm('all')} className={seg(firm === 'all')}>
                All
              </button>
              {FIRM_TYPES.map((t) => (
                <button key={t.key} type="button" aria-pressed={firm === t.key} onClick={() => setFirm(t.key)} className={seg(firm === t.key)}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex w-full gap-2 sm:hidden">
            <select aria-label="Customer type" value={firm} onChange={(e) => setFirm(e.target.value as FirmKey)} className={select}>
              <option value="all">All customer types</option>
              {FIRM_TYPES.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </select>
            <select aria-label="Show" value={filter} onChange={(e) => setFilter(e.target.value as FilterKey)} className={select}>
              {FILTER_KEYS.map((k) => (
                <option key={k} value={k}>
                  {FILTERS[k].label}
                </option>
              ))}
            </select>
          </div>

          <div className="relative w-full sm:ml-auto sm:w-60">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400" aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search line items"
              aria-label="Search line items"
              className="w-full border border-ink-300 bg-white py-1.5 pl-8 pr-3 text-[13px] text-ink-900 placeholder:text-ink-400"
            />
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="hidden items-center gap-2 sm:flex">
            <Eyebrow>Show</Eyebrow>
            <div className="flex flex-wrap gap-1">
              {FILTER_KEYS.map((k) => (
                <button key={k} type="button" aria-pressed={filter === k} title={FILTERS[k].rule || undefined} onClick={() => setFilter(k)} className={chip(filter === k)}>
                  {FILTERS[k].label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex w-full items-center gap-2 sm:ml-auto sm:w-auto">
            {/* Category jump: the index while you scroll, on screens too narrow for the spine */}
            <select aria-label="Jump to a category" value={activeCat && (perCategory.get(activeCat)?.shown ?? 0) > 0 ? activeCat : ''} onChange={(e) => jumpTo(Number(e.target.value))} className={clsx(select, 'sm:w-56 sm:flex-none min-[1440px]:hidden')}>
              <option value="" disabled>
                Jump to a category
              </option>
              {model.categories.map((c) => (
                <option key={c.number} value={c.number} disabled={(perCategory.get(c.number)?.shown ?? 0) === 0}>
                  {c.number}. {c.name} ({perCategory.get(c.number)?.shown ?? 0})
                </option>
              ))}
            </select>
            <button type="button" aria-pressed={expandAll} onClick={() => (setExpandAll((v) => !v), setOpenIds(new Set()))} className={clsx(chip(expandAll), 'shrink-0')}>
              {expandAll ? 'Collapse all' : 'Expand all'}
            </button>
          </div>
        </div>

        <p className={clsx('mt-2 text-[12px] leading-snug text-ink-500', !filtering && 'hidden sm:block')} aria-live="polite">
          <span className="font-medium tabular-nums text-ink-800">
            {visible.size} of {allRecords.length}
          </span>{' '}
          line items
          {firm !== 'all' && <> · apply to {firmLabel.toLowerCase()}</>}
          {filter !== 'all' && <> · {FILTERS[filter].rule}</>}
          {query.trim() && <> · matching &ldquo;{query.trim()}&rdquo;</>}
          {filtering && (
            <button type="button" onClick={clearFilters} className="ml-2 inline-flex items-center gap-0.5 text-accent-ink underline decoration-accent/40 underline-offset-2 hover:decoration-accent">
              <X className="h-3 w-3" aria-hidden />
              Clear
            </button>
          )}
        </p>
      </div>

      {error && (
        <div role="alert" className="mt-3 flex items-start gap-2 border border-danger/40 bg-danger/10 px-3 py-2 text-[13px] text-danger-text">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">{error}</span>
          <button type="button" onClick={() => setError(null)} aria-label="Dismiss" className="shrink-0 hover:text-ink-900">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="mt-5 flex gap-8">
        {/* Category spine (wide screens) */}
        <nav aria-label="Categories" className="sticky top-[calc(var(--dm-bar)+16px)] hidden max-h-[calc(100vh-var(--dm-bar)-32px)] w-[208px] shrink-0 self-start overflow-y-auto min-[1440px]:block">
          <Eyebrow className="mb-2">Categories</Eyebrow>
          <ul className="border-t border-ink-200">
            {model.categories.map((cat) => {
              const n = perCategory.get(cat.number)?.shown ?? 0;
              const active = activeCat === cat.number;
              return (
                <li key={cat.number} className="border-b border-ink-200">
                  <a href={`#cat-${cat.number}`} aria-current={active ? 'true' : undefined} className={clsx('flex items-baseline gap-2 px-2 py-1.5 text-[12.5px] leading-snug transition-colors', active ? 'bg-accent-soft/70 font-medium text-accent-ink' : 'text-ink-700 hover:bg-ink-100', n === 0 && 'opacity-40')}>
                    <span className="w-4 shrink-0 text-right font-mono text-[10.5px] text-ink-400">{cat.number}</span>
                    <span className="min-w-0 flex-1">{cat.name}</span>
                    <span className="self-center">
                      <StatusDot verified={cat.verified} />
                    </span>
                    <span className="w-5 shrink-0 text-right font-mono text-[10.5px] tabular-nums text-ink-500">{n}</span>
                  </a>
                </li>
              );
            })}
          </ul>
          <div className="mt-3 space-y-1.5 text-[11.5px] text-ink-500">
            <div className="flex items-center gap-2">
              <StatusDot verified /> verified
            </div>
            <div className="flex items-center gap-2">
              <StatusDot verified={false} /> initial mapping
            </div>
            <div className="flex items-center gap-2">
              <span className="mx-px inline-block h-1.5 w-1.5 bg-warn" aria-hidden /> special handling
            </div>
          </div>
        </nav>

        <div ref={mainRef} className="min-w-0 flex-1">
          {/* What changes for the firm type in the lens */}
          {firmNote && (
            <section className="mb-5 border border-ink-200 bg-white px-4 py-3">
              <Eyebrow className="text-accent-ink">What changes for {firmLabel.toLowerCase()}</Eyebrow>
              <p className="mt-1 max-w-[95ch] text-[14px] leading-relaxed text-ink-800">
                <InlineMd text={firmNote.text.charAt(0).toUpperCase() + firmNote.text.slice(1)} docDir={docDir} />
              </p>
            </section>
          )}

          {/* Category index (screens without the spine) */}
          <nav aria-label="Category index" className="mb-8 grid grid-cols-2 gap-px border border-ink-200 bg-ink-200 sm:grid-cols-3 lg:grid-cols-4 min-[1440px]:hidden">
            {model.categories.map((cat) => {
              const c = perCategory.get(cat.number) ?? { shown: 0, inLens: 0, must: 0 };
              return (
                <a key={cat.number} href={`#cat-${cat.number}`} className={clsx('group flex min-w-0 flex-col bg-white px-3 py-2.5 transition-colors hover:bg-accent-soft/40', c.shown === 0 && 'text-ink-400')}>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] text-ink-400">{String(cat.number).padStart(2, '0')}</span>
                    <StatusDot verified={cat.verified} />
                  </div>
                  <div className={clsx('mt-1 flex-1 font-serif text-[15px] leading-[1.15]', c.shown === 0 ? 'text-ink-400' : 'text-ink-900 group-hover:text-accent-ink')}>{cat.name}</div>
                  {/* Share of the rows showing that are Day 1: Must */}
                  <div className="mt-2.5 h-1 bg-ink-100" aria-hidden>
                    <div className="h-full bg-accent" style={{ width: c.shown ? `${Math.round((c.must / c.shown) * 100)}%` : 0 }} />
                  </div>
                  <div className="mt-1.5 text-[11.5px] tabular-nums text-ink-500">
                    {filtering ? `${c.shown} of ${cat.recordCount} shown` : `${cat.recordCount} line items`}
                    {c.shown > 0 && ` · ${c.must} Must`}
                  </div>
                </a>
              );
            })}
          </nav>

          {visible.size === 0 ? (
            <div className="border border-ink-200 bg-white px-4 py-12 text-center text-[14px] text-ink-600">
              No line items match.{' '}
              <button type="button" onClick={clearFilters} className="text-accent-ink underline decoration-accent/40 underline-offset-2">
                Clear the filters
              </button>
            </div>
          ) : (
            model.categories.map((cat) => {
              const shown = cat.subgroups.map((sg) => ({ ...sg, records: sg.records.filter((r) => visible.has(r.id)) })).filter((sg) => sg.records.length > 0);
              if (shown.length === 0) return null;
              return (
                <CategorySection key={cat.number} category={cat} docDir={docDir} shownCount={perCategory.get(cat.number)?.shown ?? 0}>
                  {shown.map((sg) => (
                    <div key={sg.title || 'main'}>
                      {sg.title && <div className="border-b border-ink-200 bg-ink-50 px-4 py-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-ink-500">{sg.title}</div>}
                      <ul>
                        {sg.records.map((r) => (
                          <RecordRow
                            key={r.id}
                            record={r}
                            docDir={docDir}
                            open={expandAll || openIds.has(r.id)}
                            linked={linkedId === r.id}
                            day1={day1For(r)}
                            day1Pending={day1Pending.has(r.id)}
                            copied={copiedId === r.id}
                            onToggle={() => toggleRecord(r.id)}
                            onToggleDay1={() => void toggleDay1(r)}
                            onCopyLink={() => void copyLink(r.id)}
                          />
                        ))}
                      </ul>
                    </div>
                  ))}
                </CategorySection>
              );
            })
          )}

          {model.openQuestions.length > 0 && (
            <section id="open-questions" className="mt-12 scroll-mt-[calc(var(--dm-top)+var(--dm-bar)+12px)] border-t-2 border-ink-900 pt-3">
              <h2 className="font-serif text-[22px] leading-tight text-ink-900">Open questions</h2>
              <ol className="mt-3 max-w-[90ch] list-decimal space-y-2 pl-5 text-[14px] leading-relaxed text-ink-700">
                {model.openQuestions.map((q, i) => (
                  <li key={i}>
                    <InlineMd text={q} docDir={docDir} />
                  </li>
                ))}
              </ol>
              {model.standingNote && (
                <p className="mt-4 max-w-[90ch] text-[13px] text-ink-500">
                  <InlineMd text={model.standingNote} docDir={docDir} />
                </p>
              )}
            </section>
          )}

          {model.statusLine && (
            <p className="mt-10 max-w-[100ch] border-t border-ink-200 pt-3 text-[12px] leading-relaxed text-ink-500">
              <InlineMd text={model.statusLine} docDir={docDir} />
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function CategorySection({ category, docDir, shownCount, children }: { category: ModelCategory; docDir: string; shownCount: number; children: React.ReactNode }) {
  const verifyNote = category.verified ? '' : category.statusNote.replace(/^initial mapping,?\s*/i, '');
  return (
    <section id={`cat-${category.number}`} data-category={category.number} className="mb-10 scroll-mt-[calc(var(--dm-top)+var(--dm-bar)+12px)] border-t-2 border-ink-900 pt-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-mono text-[12px] text-ink-400">{String(category.number).padStart(2, '0')}</span>
        <h2 className="font-serif text-[22px] leading-tight text-ink-900">{category.name}</h2>
        <span className="self-center">
          <StatusPill verified={category.verified} />
        </span>
        <span className="ml-auto text-[12px] tabular-nums text-ink-500">{shownCount === category.recordCount ? `${category.recordCount} line items` : `${shownCount} of ${category.recordCount} line items`}</span>
      </div>
      {verifyNote && (
        <p className="mt-1 text-[12.5px] text-ink-500">
          <InlineMd text={verifyNote.charAt(0).toUpperCase() + verifyNote.slice(1)} docDir={docDir} />
        </p>
      )}
      {category.intro.map((p, i) => (
        <p key={i} className="mt-2 max-w-[90ch] text-[13.5px] leading-relaxed text-ink-600">
          <InlineMd text={p} docDir={docDir} />
        </p>
      ))}
      <div className="mt-3 border border-ink-200 bg-white">
        <div className={clsx('hidden border-b border-ink-200 px-4 py-2 text-[11px] font-medium uppercase tracking-[0.08em] text-ink-500', ROW_GRID)}>
          <div>Line item</div>
          <div>Lives today</div>
          <div>Lands in</div>
          <div>Day 1</div>
        </div>
        {children}
      </div>
    </section>
  );
}
