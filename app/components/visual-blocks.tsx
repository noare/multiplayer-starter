'use client';

import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { parse as parseYaml } from 'yaml';
import clsx from 'clsx';

/**
 * Inline visual blocks for docs.
 *
 * A visual block is a fenced code block whose language names the block type
 * and whose body is YAML data. The doc editor renders it as a designed
 * component in the site's own style; the git host and the markdown source show the
 * data as a readable code block. One file per doc, so the numbers can't drift
 * between a doc and a separate visual page.
 *
 * Reference with every block type and field: `.claude/skills/visual-page/SKILL.md`.
 */

export const VISUAL_BLOCK_TYPES = ['stats', 'bars', 'cards', 'steps', 'callout', 'quotes', 'schema', 'embed', 'highlights'] as const;
export type VisualBlockType = (typeof VISUAL_BLOCK_TYPES)[number];

export function isVisualBlockType(lang: string): lang is VisualBlockType {
  return (VISUAL_BLOCK_TYPES as readonly string[]).includes(lang);
}

type Tone = 'good' | 'bad' | 'warn' | 'key' | 'neutral';

// Written out in full so the stylesheet build can see each class.
const TOP_RULE: Record<Tone, string> = { good: 'border-t-pos', bad: 'border-t-danger', warn: 'border-t-warn', key: 'border-t-accent', neutral: 'border-t-ink-900' };

const TONE: Record<Tone, { border: string; bg: string; text: string; bar: string }> = {
  good: { border: 'border-pos', bg: 'bg-pos/10', text: 'text-pos-text', bar: 'bg-pos' },
  bad: { border: 'border-danger', bg: 'bg-danger/10', text: 'text-danger-text', bar: 'bg-danger' },
  warn: { border: 'border-warn', bg: 'bg-warn/15', text: 'text-warn-text', bar: 'bg-warn' },
  key: { border: 'border-accent', bg: 'bg-accent-soft/40', text: 'text-accent-ink', bar: 'bg-accent' },
  neutral: { border: 'border-ink-200', bg: 'bg-white', text: 'text-ink-500', bar: 'bg-ink-400' },
};

function tone(t: unknown): Tone {
  if (t === 'next') return 'warn';
  if (t === 'accent') return 'key';
  return typeof t === 'string' && t in TONE ? (t as Tone) : 'neutral';
}

const str = (v: unknown): string => (v === undefined || v === null ? '' : String(v));

/** Minimal inline markdown for block text fields: `code`, **bold**, [links](url). */
export function Inline({ text }: { text: unknown }) {
  const s = str(text);
  const out: ReactNode[] = [];
  const re = /`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index));
    if (m[1] !== undefined) out.push(<code key={k++}>{m[1]}</code>);
    else if (m[2] !== undefined) out.push(<strong key={k++}>{m[2]}</strong>);
    else out.push(<a key={k++} href={m[4]}>{m[3]}</a>);
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push(s.slice(last));
  return <>{out.map((n, i) => <Fragment key={i}>{n}</Fragment>)}</>;
}

/** Text field that may hold several paragraphs (blank-line separated). */
function Text({ text, className }: { text: unknown; className?: string }) {
  const paras = str(text).split(/\n\s*\n/).filter((p) => p.trim());
  if (!paras.length) return null;
  return (
    <>
      {paras.map((p, i) => (
        <p key={i} className={clsx('!my-0', className)}>
          <Inline text={p.trim()} />
        </p>
      ))}
    </>
  );
}

function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={clsx('text-[11px] font-semibold uppercase tracking-[0.08em]', className ?? 'text-accent-ink')}>
      {children}
    </div>
  );
}

function Tag({ label, t }: { label: string; t: Tone }) {
  return (
    <span
      className={clsx(
        'inline-block justify-self-start self-start rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.06em]',
        t === 'neutral' ? 'bg-ink-100' : TONE[t].bg,
        TONE[t].text,
      )}
    >
      {label}
    </span>
  );
}

function asList(data: unknown, key = 'items'): Record<string, unknown>[] {
  if (Array.isArray(data)) return data as Record<string, unknown>[];
  if (data && typeof data === 'object') {
    const v = (data as Record<string, unknown>)[key];
    if (Array.isArray(v)) return v as Record<string, unknown>[];
  }
  return [];
}

function opts(data: unknown): Record<string, unknown> {
  return data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : {};
}

// ─── stats ─────────────────────────────────────────────────────────────────

function Stats({ data }: { data: unknown }) {
  const items = asList(data);
  return (
    <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
      {items.map((it, i) => {
        const t = tone(it.tone);
        return (
          <div
            key={i}
            className={clsx(
              'border border-ink-200 bg-white px-4 py-3 border-t-2',
              TOP_RULE[t],
            )}
          >
            <div className="font-serif text-[2rem] font-semibold leading-tight tracking-tight text-ink-900 tabular-nums">
              {str(it.value)}
            </div>
            <div className="mt-1 text-[14px] leading-snug text-ink-600">
              <Inline text={it.label} />
            </div>
            {it.note ? (
              <div className="mt-1 text-[12.5px] leading-snug text-ink-400">
                <Inline text={it.note} />
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

// ─── bars ──────────────────────────────────────────────────────────────────

type Bar = { label: string; value: number; display: string };

function readBars(v: unknown): Bar[] {
  if (!Array.isArray(v)) return [];
  return v.map((b) => {
    if (Array.isArray(b)) return { label: str(b[0]), value: Number(b[1]) || 0, display: str(b[2] ?? b[1]) };
    const o = opts(b);
    return { label: str(o.label), value: Number(o.value) || 0, display: str(o.display ?? o.value) };
  });
}

function Bars({ data }: { data: unknown }) {
  const o = opts(data);
  const panels = Array.isArray(o.panels) ? (o.panels as Record<string, unknown>[]) : [o];
  const all = panels.map((p) => readBars(p.bars));
  // One scale across panels, so before/after comparisons read honestly.
  const max = Math.max(1, ...all.flat().map((b) => b.value));
  return (
    <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(260px,1fr))]">
      {panels.map((p, i) => {
        const t = tone(p.tone);
        return (
          <div
            key={i}
            className={clsx('grid gap-2.5 rounded-xl border bg-white px-5 py-4', t === 'neutral' ? 'border-ink-200' : TONE[t].border)}
          >
            {p.tag ? <Tag label={str(p.tag)} t={t} /> : null}
            {p.title ? <div className="font-semibold text-ink-900"><Inline text={p.title} /></div> : null}
            <div className="flex h-[120px] items-end gap-2 pt-5">
              {all[i].map((b, j) => (
                <div
                  key={j}
                  className={clsx('relative min-w-0 flex-1 rounded-t opacity-80', TONE[t === 'neutral' ? 'key' : t].bar)}
                  style={{ height: `${Math.max(2, (b.value / max) * 100)}%` }}
                  title={`${b.label}: ${b.display}`}
                >
                  <span className="absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap text-[11px] tabular-nums text-ink-500">
                    {b.display}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex gap-2 text-[11px] text-ink-500">
              {all[i].map((b, j) => (
                <div key={j} className="min-w-0 flex-1 truncate text-center">
                  {b.label}
                </div>
              ))}
            </div>
            {p.note ? <Text text={p.note} className="text-[14px] leading-snug text-ink-500" /> : null}
          </div>
        );
      })}
    </div>
  );
}

// ─── cards ─────────────────────────────────────────────────────────────────

function Cards({ data }: { data: unknown }) {
  const o = opts(data);
  const items = asList(data);
  const compact = o.style === 'compact';
  const cols = Number(o.columns) || 0;
  const min = compact ? 120 : 220;
  return (
    <div
      className="grid gap-3"
      style={{
        gridTemplateColumns: cols
          ? `repeat(auto-fit, minmax(max(${min}px, calc((100% - ${(cols - 1) * 12}px) / ${cols})), 1fr))`
          : `repeat(auto-fit, minmax(${min}px, 1fr))`,
      }}
    >
      {items.map((it, i) => {
        const t = tone(it.tone);
        // Toned cards are filled with the tone's soft colour unless `fill: false`.
        const filled = t !== 'neutral' && it.fill !== false;
        return (
          <div
            key={i}
            className={clsx(
              'grid content-start rounded-lg border',
              compact ? 'gap-0.5 border-dashed border-accent px-3 py-2.5 text-[13.5px]' : 'gap-1.5 px-4 py-3.5',
              !compact && (t === 'neutral' ? 'border-ink-200' : TONE[t].border),
              !compact && (filled ? TONE[t].bg : 'bg-white'),
              compact && 'bg-ink-50',
            )}
          >
            {it.tag ? <Tag label={str(it.tag)} t={t} /> : null}
            {it.eyebrow ? <Eyebrow className={t === 'neutral' ? undefined : TONE[t].text}>{str(it.eyebrow)}</Eyebrow> : null}
            {it.title ? (
              <div className={clsx('font-semibold leading-snug text-ink-900', compact ? '' : 'text-[15.5px]')}>
                <Inline text={it.title} />
              </div>
            ) : null}
            {it.body ? (
              <Text text={it.body} className={clsx('leading-snug', compact ? 'text-ink-500' : 'text-[14px] text-ink-600')} />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

// ─── steps ─────────────────────────────────────────────────────────────────

function Steps({ data }: { data: unknown }) {
  const items = asList(data);
  return (
    <div className="grid gap-4 rounded-xl border border-ink-200 bg-white p-5">
      {items.map((it, i) => (
        <div key={i} className="grid grid-cols-[28px_1fr] items-start gap-3">
          <div className="grid h-7 w-7 place-items-center rounded-full bg-accent text-[13px] font-semibold text-white tabular-nums">
            {str(it.number ?? i + 1)}
          </div>
          <div className="grid min-w-0 gap-1.5 pt-0.5">
            {it.title ? <div className="font-semibold leading-snug text-ink-900"><Inline text={it.title} /></div> : null}
            {it.code ? (
              <pre className="!my-0 !bg-ink-50 !p-3 !text-[12.5px] !leading-relaxed !text-ink-800 border border-ink-200">
                <code>{str(it.code).replace(/\n$/, '')}</code>
              </pre>
            ) : null}
            {it.body ? <Text text={it.body} className="text-[14.5px] leading-snug text-ink-600" /> : null}
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── callout ───────────────────────────────────────────────────────────────

function Callout({ data }: { data: unknown }) {
  const o = typeof data === 'string' ? { body: data } : opts(data);
  const t = tone(o.tone ?? 'good');
  return (
    <div className={clsx('grid gap-1 rounded-lg border px-4 py-3', TONE[t].border, TONE[t].bg)}>
      {o.title ? <div className={clsx('font-semibold', TONE[t].text)}><Inline text={o.title} /></div> : null}
      <Text text={o.body} className="text-[15px] leading-snug text-ink-800" />
    </div>
  );
}

// ─── quotes (copyable quote box) ───────────────────────────────────────────

type Quote = { text: string; who: string };

/** `who` at the top level is the default attribution; an item can be a string or `{ text, who }`. */
function readQuotes(data: unknown): { who: string; title: string; items: Quote[] } {
  const o = opts(data);
  const who = str(o.who);
  const raw: unknown[] = Array.isArray(data) ? data : Array.isArray(o.items) ? (o.items as unknown[]) : [];
  const items = raw
    .map((it): Quote => {
      if (typeof it === 'string') return { text: it.trim(), who };
      const r = opts(it);
      return { text: str(r.text).trim(), who: str(r.who) || who };
    })
    .filter((q) => q.text);
  return { who, title: str(o.title), items };
}

function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async (e) => {
        e.stopPropagation();
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          /* clipboard unavailable (insecure context); the text is still selectable */
        }
      }}
      className={clsx(
        'shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] transition-colors',
        done ? 'border-teal bg-teal-soft text-teal' : 'border-ink-200 bg-white text-ink-500 hover:border-accent hover:text-accent-ink',
      )}
    >
      {done ? 'Copied' : label}
    </button>
  );
}

function Quotes({ data }: { data: unknown }) {
  const { who, title, items } = readQuotes(data);
  if (!items.length) return <BlockError message="quotes: no items" />;
  const line = (q: Quote) => `"${q.text}"${q.who && q.who !== who ? ` - ${q.who}` : ''}`;
  const all = items.map(line).join('\n') + (who ? `\n- ${who}` : '');
  return (
    <div className="border border-ink-200 bg-white">
      {who || title || items.length > 1 ? (
        <div className="flex items-center justify-between gap-3 border-b border-ink-200 px-4 py-2">
          <Eyebrow>{title || who || 'Quotes'}</Eyebrow>
          {items.length > 1 ? <CopyButton text={all} label="Copy all" /> : null}
        </div>
      ) : null}
      <ul className="!my-0 !list-none !pl-0 divide-y divide-ink-200">
        {items.map((q, i) => (
          <li key={i} className="!my-0 flex items-start justify-between gap-3 px-4 py-2.5">
            <div className="min-w-0">
              <p className="!my-0 font-serif text-[16px] leading-snug text-ink-800">
                <span className="mr-0.5 text-accent">&ldquo;</span>
                <Inline text={q.text} />
                <span className="ml-0.5 text-accent">&rdquo;</span>
              </p>
              {q.who && q.who !== who ? <div className="mt-0.5 text-[12.5px] text-ink-500">{q.who}</div> : null}
            </div>
            <CopyButton text={`"${q.text}"`} />
          </li>
        ))}
      </ul>
    </div>
  );
}

// ─── embed (standalone visual page shown in the doc) ───────────────────────

/** Resolve a block's `src` against the doc's folder; a leading `/` means repo root. */
export function resolveRepoPath(src: string, docPath: string): string | null {
  const base = src.startsWith('/') ? [] : docPath.split('/').slice(0, -1);
  for (const seg of src.replace(/^\/+/, '').split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      if (!base.length) return null;
      base.pop();
    } else base.push(seg);
  }
  return base.join('/');
}

function Embed({ data, docPath }: { data: unknown; docPath: string }) {
  const o = typeof data === 'string' ? { src: data } : opts(data);
  const path = resolveRepoPath(str(o.src), docPath);
  const fixed = Number(o.height) || 0;
  const [height, setHeight] = useState(fixed || 600);
  const ref = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (fixed) return;
    const frame = ref.current;
    if (!frame) return;
    let ro: ResizeObserver | null = null;
    const onLoad = () => {
      const doc = frame.contentDocument;
      if (!doc?.body) return;
      const fit = () => setHeight(Math.min(doc.documentElement.scrollHeight, 20000));
      fit();
      ro?.disconnect();
      ro = new ResizeObserver(fit);
      ro.observe(doc.body);
    };
    frame.addEventListener('load', onLoad);
    return () => {
      frame.removeEventListener('load', onLoad);
      ro?.disconnect();
    };
  }, [fixed, path]);

  if (!path || !path.endsWith('.html')) {
    return <BlockError message="embed: `src` must point to a committed .html page" />;
  }
  const url = `/visual/${path}`;
  return (
    <div className="overflow-hidden rounded-xl border border-ink-200 bg-white">
      <iframe ref={ref} src={url} title={str(o.title) || path} className="block w-full" style={{ height }} />
      <div className="flex justify-between border-t border-ink-200 px-4 py-2 text-[12.5px] text-ink-500">
        <span>{str(o.title) || path.split('/').pop()}</span>
        <a href={url} target="_blank" rel="noopener noreferrer">
          Open full page
        </a>
      </div>
    </div>
  );
}

// ─── schema (searchable data-catalog explorer over a committed JSON) ───────

type SchemaView = { name: string; domain: string; report?: string; period?: string; kind?: string; columns: { name: string; type: string }[] };
type SchemaFile = {
  source: { catalog: string; schema: string };
  domain_order: string[];
  domain_history?: Record<string, string>;
  period_labels?: Record<string, string>;
  views: SchemaView[];
};

function Mark({ text, term }: { text: string; term: string }) {
  const i = term ? text.toLowerCase().indexOf(term) : -1;
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded-sm bg-ochre-soft px-0.5 text-ink-900">{text.slice(i, i + term.length)}</mark>
      {text.slice(i + term.length)}
    </>
  );
}

function Schema({ data, docPath }: { data: unknown; docPath: string }) {
  const o = typeof data === 'string' ? { src: data } : opts(data);
  const path = resolveRepoPath(str(o.src), docPath);
  const [file, setFile] = useState<SchemaFile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [domain, setDomain] = useState('');
  const [hideEmpty, setHideEmpty] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    fetch(`/api/raw/${path}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status} loading ${path}`))))
      .then((j: SchemaFile) => !cancelled && setFile(j))
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [path]);

  const term = q.trim().toLowerCase();
  const groups = useMemo(() => {
    if (!file) return [];
    return file.domain_order
      .filter((d) => !domain || d === domain)
      .map((d) => {
        const views = file.views.filter((v) => v.domain === d);
        const rows = views
          .filter((v) => !(hideEmpty && !v.columns.length))
          .map((v) => {
            const nameHit = v.name.toLowerCase().includes(term) || (v.report ?? '').toLowerCase().includes(term);
            const colHits = term ? v.columns.filter((c) => c.name.toLowerCase().includes(term)) : [];
            if (term && !nameHit && !colHits.length) return null;
            return { v, nameHit, colHits, cols: term && !nameHit ? colHits : v.columns };
          })
          .filter((r): r is NonNullable<typeof r> => r !== null);
        return { d, views, rows, total: views.reduce((n, v) => n + v.columns.length, 0) };
      })
      .filter((g) => g.rows.length);
  }, [file, domain, hideEmpty, term]);

  if (!path) return <BlockError message="schema: `src` must point to a committed JSON file" />;
  if (error) return <BlockError message={`schema: ${error}`} />;
  if (!file) return <div className="rounded-xl border border-ink-200 bg-white p-5 text-[14px] text-ink-500">Loading schema…</div>;

  const fqn = `${file.source.catalog}.${file.source.schema}.`;
  const nViews = groups.reduce((n, g) => n + g.rows.length, 0);
  const nCols = groups.reduce((n, g) => n + g.rows.reduce((m, r) => m + r.cols.length, 0), 0);
  const filtered = term || domain || hideEmpty;
  const periodLabel = (p?: string) => file.period_labels?.[p ?? ''] ?? (p ? p.replace(/\.$/, '') : 'period not stated');
  const copy = (name: string) => {
    const full = fqn + name;
    const done = () => {
      setCopied(name);
      setTimeout(() => setCopied((c) => (c === name ? null : c)), 1400);
    };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(full).then(done, () => window.prompt('Copy the name:', full));
    else window.prompt('Copy the name:', full);
  };

  const chip = (label: string, value: string) => (
    <button
      key={value || 'all'}
      type="button"
      onClick={() => setDomain(value)}
      className={clsx(
        'rounded-full border px-2.5 py-0.5 text-[12.5px]',
        domain === value ? 'border-ink-900 bg-ink-900 text-white' : 'border-ink-200 bg-white text-ink-600 hover:border-ink-400',
      )}
    >
      {label}
    </button>
  );

  return (
    <div className="overflow-hidden rounded-xl border border-ink-200 bg-white">
      <div className="grid gap-2.5 border-b border-ink-200 bg-ink-50 px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setQ('')}
            placeholder="Search views, report codes, columns…"
            className="min-w-[220px] flex-1 rounded-md border border-ink-200 bg-white px-3 py-1.5 text-[14px] outline-none focus:border-ink-400"
          />
          <label className="flex items-center gap-1.5 text-[13px] text-ink-600">
            <input type="checkbox" checked={hideEmpty} onChange={(e) => setHideEmpty(e.target.checked)} />
            Hide empty views
          </label>
          <span className="text-[12.5px] tabular-nums text-ink-500">
            {nViews} {nViews === 1 ? 'view' : 'views'} · {nCols} {nCols === 1 ? 'column' : 'columns'}
            {filtered ? ' shown' : ''}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {chip('All', '')}
          {file.domain_order.map((d) => chip(d, d))}
        </div>
      </div>
      <div className="max-h-[70vh] overflow-y-auto px-4 pb-4">
        {!groups.length ? (
          <div className="py-8 text-center text-[14px] text-ink-500">No view or column matches &ldquo;{q}&rdquo;.</div>
        ) : (
          groups.map((g) => (
            <section key={g.d} className="pt-4">
              <div className="flex items-baseline justify-between gap-3 border-b border-ink-200 pb-1">
                <div className="font-serif text-[18px] font-semibold text-ink-900">{g.d}</div>
                <div className="text-[12.5px] tabular-nums text-ink-500">
                  {g.views.length} views · {g.total} columns
                </div>
              </div>
              {file.domain_history?.[g.d] ? (
                <div className="pt-1 text-[13px] text-ink-500">{file.domain_history[g.d]}</div>
              ) : null}
              {g.rows.map(({ v, nameHit, colHits, cols }) => (
                <div key={v.name} className={clsx('mt-2.5 rounded-lg border px-3 py-2.5', v.columns.length ? 'border-ink-200' : 'border-dashed border-terracotta')}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[13.5px] font-medium text-ink-900">
                      <Mark text={v.name} term={nameHit ? term : ''} />
                    </span>
                    {v.columns.length ? <Tag label={periodLabel(v.period)} t="good" /> : <Tag label="No columns" t="bad" />}
                    {v.kind ? <Tag label={v.kind} t="neutral" /> : null}
                    <span className="font-mono text-[12px] text-ink-400">
                      <Mark text={v.report ?? ''} term={nameHit ? term : ''} />
                    </span>
                    <span className="ml-auto flex items-center gap-2">
                      <span className="text-[12px] tabular-nums text-ink-500">
                        {v.columns.length} col{v.columns.length === 1 ? '' : 's'}
                        {term && !nameHit && colHits.length ? ` · ${colHits.length} match${colHits.length === 1 ? '' : 'es'}` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => copy(v.name)}
                        title="Copy fully qualified name"
                        className="rounded border border-ink-200 px-1.5 py-0.5 text-[11.5px] text-ink-600 hover:border-ink-400"
                      >
                        {copied === v.name ? 'Copied' : 'Copy name'}
                      </button>
                    </span>
                  </div>
                  {v.columns.length ? (
                    <div className="mt-2 grid gap-x-4 gap-y-0.5 [grid-template-columns:repeat(auto-fill,minmax(220px,1fr))]">
                      {cols.map((c) => (
                        <div key={c.name} className="flex justify-between gap-2 border-b border-ink-100 py-0.5 text-[12.5px]">
                          <span className="truncate font-mono text-ink-800">
                            <Mark text={c.name} term={term} />
                          </span>
                          <span className="shrink-0 font-mono text-ink-400">{c.type}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="mt-1.5 text-[13px] text-terracotta-text">This view exposes no columns. Nothing can be read from it.</div>
                  )}
                </div>
              ))}
            </section>
          ))
        )}
      </div>
    </div>
  );
}

// ─── dispatcher ────────────────────────────────────────────────────────────

// ─── highlights (two reading modes for a long doc) ─────────────────────────

/**
 * A reading-mode switch for a long doc. In highlights mode (the default) the
 * block shows each section's title and gist and hides the rest of the doc
 * body, except the h1; full mode shows the whole doc and the block collapses
 * to the switch. The mode is remembered per doc in this browser. The hiding
 * is a class on the editor root (`doc-highlights-mode`, see globals.css), so
 * nothing in the content is changed and inline editing works in full mode.
 * In full mode the appendices (every top-level block from the first h2 that
 * starts with "Appendix") are collapsed to their headings; the heading or
 * the bar's button expands them. The block never writes to the editor's own
 * nodes: ProseMirror treats any attribute change on a node it manages as a
 * DOM edit, redraws the node (dropping the change) and would loop with a
 * mutation observer. Only the editor root and this block's own DOM carry
 * state; the appendix hiding is an nth-child rule generated from the index
 * of the first appendix heading.
 */
function Highlights({ data, docPath }: { data: unknown; docPath: string }) {
  const o = opts(data);
  const ref = useRef<HTMLDivElement>(null);
  const storageKey = `doc-mode:${docPath}`;
  const [full, setFull] = useState(false);
  const [appendices, setAppendices] = useState(false);
  /** 1-based index of the first appendix heading among the editor root's children, or null. */
  const [appendixAt, setAppendixAt] = useState<number | null>(null);
  const sections = asList(data, 'sections');
  const shortLabel = str(o.short) || '2 minutes';
  const fullLabel = str(o.full) || 'the whole document';

  useEffect(() => {
    try {
      if (window.localStorage.getItem(storageKey) === 'full') setFull(true);
    } catch {
      /* private mode or blocked storage: stay on highlights */
    }
  }, [storageKey]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = el.closest('.ProseMirror');
    if (!root) return;
    // The wrapper is this block's own node-view element (ProseMirror ignores
    // attribute changes on it); the root's classes are ignored by ProseMirror too.
    el.closest('.ProseMirror > *')?.classList.add('highlights-block');
    root.classList.toggle('doc-highlights-mode', !full);
    root.classList.toggle('doc-appendices-collapsed', full && !appendices);
    // Find where the appendices start. The editor builds and rebuilds its
    // children over time, so recompute on every child-list change. Setting the
    // same index again is a no-op for React, so this cannot loop.
    const isAppendixHeading = (n: Element) => n.tagName === 'H2' && /^\s*appendix/i.test(n.textContent ?? '');
    const compute = () => {
      const i = Array.from(root.children).findIndex(isAppendixHeading);
      setAppendixAt(i >= 0 ? i + 1 : null);
    };
    compute();
    const observer = new MutationObserver(compute);
    observer.observe(root, { childList: true });
    const onClick = (e: Event) => {
      const h = e.target instanceof Element ? e.target.closest('h2') : null;
      if (!h || h.parentElement !== root || !isAppendixHeading(h)) return;
      const i = Array.from(root.children).findIndex(isAppendixHeading);
      if (i >= 0 && Array.from(root.children).indexOf(h) >= i) setAppendices((v) => !v);
    };
    root.addEventListener('click', onClick);
    return () => {
      observer.disconnect();
      root.removeEventListener('click', onClick);
      root.classList.remove('doc-highlights-mode', 'doc-appendices-collapsed');
    };
  }, [full, appendices]);

  // Hide everything after the first appendix heading except headings, and mark
  // the appendix headings as collapsed. Lives in this block's DOM, so the editor
  // never sees a change on its own nodes.
  const appendixCss =
    appendixAt === null
      ? ''
      : `.ProseMirror.doc-appendices-collapsed > :nth-child(n+${appendixAt + 1}):not(h2){display:none}` +
        `.ProseMirror.doc-appendices-collapsed > h2:nth-child(n+${appendixAt}){cursor:pointer}` +
        `.ProseMirror.doc-appendices-collapsed > h2:nth-child(n+${appendixAt})::after{content:'collapsed, click to show';margin-left:.75rem;font-family:ui-sans-serif,system-ui,sans-serif;font-size:.75rem;font-weight:400;letter-spacing:normal;text-transform:none;color:#7A7368}`;

  const choose = (f: boolean) => {
    setFull(f);
    try {
      window.localStorage.setItem(storageKey, f ? 'full' : 'highlights');
    } catch {
      /* ignore */
    }
  };

  const btn = (active: boolean) =>
    clsx(
      'rounded-full border px-3.5 py-1.5 text-[13px] transition-colors',
      active ? 'border-accent bg-accent font-semibold text-white' : 'border-ink-200 bg-white text-ink-700 hover:border-ink-400',
    );

  return (
    <div ref={ref} className="grid gap-4">
      {appendixCss ? <style>{appendixCss}</style> : null}
      <div className="flex flex-wrap items-center gap-2 border-y border-ink-200 py-3">
        <span className="mr-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-500">Read</span>
        <button type="button" aria-pressed={!full} className={btn(!full)} onClick={() => choose(false)}>
          Highlights <span className={clsx('font-normal', !full ? 'text-white/85' : 'text-ink-500')}>({shortLabel})</span>
        </button>
        <button type="button" aria-pressed={full} className={btn(full)} onClick={() => choose(true)}>
          Full text <span className={clsx('font-normal', full ? 'text-white/85' : 'text-ink-500')}>({fullLabel})</span>
        </button>
        <span className="basis-full text-[12.5px] text-ink-500 sm:ml-auto sm:basis-auto">
          {full ? (
            <>
              The whole document, {fullLabel}. Appendices {appendices ? 'shown' : 'collapsed'}
              {' '}
              <button type="button" className="underline decoration-ink-300 underline-offset-2 hover:text-ink-900" onClick={() => setAppendices((v) => !v)}>
                {appendices ? 'hide' : 'show'}
              </button>
              .
            </>
          ) : (
            'Titles and the gist of each section. Switch to full text for the reasoning, numbers and sources.'
          )}
        </span>
      </div>
      {o.intro ? <Text text={o.intro} className="text-[14px] text-ink-500" /> : null}
      {full
        ? null
        : sections.map((sec, i) => {
            const items = Array.isArray(sec.items) ? sec.items : [];
            return (
              <section key={i} className="grid gap-2">
                <h3 className="font-serif text-xl font-semibold tracking-tight text-ink-900">
                  <Inline text={sec.title} />
                </h3>
                {sec.body ? <Text text={sec.body} className="text-[15.5px] leading-relaxed text-ink-800" /> : null}
                {items.length ? (
                  <ul className="grid gap-1.5 pl-5 text-[15px] leading-relaxed text-ink-800 marker:text-accent">
                    {items.map((it, j) => (
                      <li key={j} className="list-disc">
                        <Inline text={it} />
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            );
          })}
    </div>
  );
}

function BlockError({ message }: { message: string }) {
  return <div className="rounded-lg border border-terracotta bg-terracotta-soft px-4 py-3 font-mono text-[12.5px] text-terracotta-text">{message}</div>;
}

export function VisualBlock({ type, source, docPath }: { type: VisualBlockType; source: string; docPath: string }) {
  let data: unknown;
  try {
    data = parseYaml(source);
  } catch (e) {
    return <BlockError message={`${type}: ${e instanceof Error ? e.message.split('\n')[0] : 'invalid YAML'}`} />;
  }
  switch (type) {
    case 'stats':
      return <Stats data={data} />;
    case 'bars':
      return <Bars data={data} />;
    case 'cards':
      return <Cards data={data} />;
    case 'steps':
      return <Steps data={data} />;
    case 'callout':
      return <Callout data={data} />;
    case 'quotes':
      return <Quotes data={data} />;
    case 'embed':
      return <Embed data={data} docPath={docPath} />;
    case 'schema':
      return <Schema data={data} docPath={docPath} />;
    case 'highlights':
      return <Highlights data={data} docPath={docPath} />;
  }
}
