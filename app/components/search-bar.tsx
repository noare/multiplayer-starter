'use client';

import { storageKey } from '@/lib/config';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FileText, Loader2, Search } from 'lucide-react';
import clsx from 'clsx';
import { displayLabel, type TreeNode } from '@/lib/tree';
import type { SearchHit } from '@/lib/search';

// Shared with sidebar-nav so the first mount of either component
// populates the cache for the other.
const TREE_CACHE_KEY = storageKey('nav-tree:v1');
const MAX_TITLE_RESULTS = 6;
const CONTENT_DEBOUNCE_MS = 250;
const MIN_QUERY_LENGTH = 2;

type FlatDoc = {
  name: string;
  path: string;
  title: string;
  breadcrumb: string;
};

type FlatRow =
  | { kind: 'title'; doc: FlatDoc }
  | { kind: 'content'; hit: SearchHit };

function flattenTree(nodes: TreeNode[], parents: TreeNode[] = []): FlatDoc[] {
  const out: FlatDoc[] = [];
  for (const n of nodes) {
    if (n.type === 'doc') {
      out.push({
        name: n.name,
        path: n.path,
        title: displayLabel(n),
        breadcrumb: parents.map((p) => displayLabel(p)).join(' / '),
      });
    } else if (n.children) {
      out.push(...flattenTree(n.children, [...parents, n]));
    }
  }
  return out;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function scoreTitleMatch(doc: FlatDoc, q: string): number {
  const ql = q.toLowerCase();
  const title = doc.title.toLowerCase();
  const path = doc.path.toLowerCase();
  if (title.startsWith(ql)) return 100;
  if (new RegExp(`\\b${escapeRegex(ql)}`).test(title)) return 80;
  if (title.includes(ql)) return 60;
  if (path.includes(ql)) return 40;
  return 0;
}

function highlightMatches(text: string, query: string) {
  if (!query) return text;
  const ql = query.toLowerCase();
  const lower = text.toLowerCase();
  const parts: React.ReactNode[] = [];
  let i = 0;
  let next = lower.indexOf(ql);
  while (next >= 0) {
    if (next > i) parts.push(text.slice(i, next));
    parts.push(
      <mark
        key={`m-${next}`}
        className="bg-accent/25 text-accent-ink rounded-sm px-0.5"
      >
        {text.slice(next, next + query.length)}
      </mark>,
    );
    i = next + query.length;
    next = lower.indexOf(ql, i);
  }
  if (i < text.length) parts.push(text.slice(i));
  return parts;
}

export function SearchBar() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const [contentHits, setContentHits] = useState<SearchHit[]>([]);
  const [contentLoading, setContentLoading] = useState(false);
  const [contentError, setContentError] = useState<string | null>(null);
  const [docs, setDocs] = useState<FlatDoc[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = sessionStorage.getItem(TREE_CACHE_KEY);
      return raw ? flattenTree(JSON.parse(raw) as TreeNode[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    let cancel = false;
    fetch('/api/tree')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: { nav: TreeNode[] }) => {
        if (!cancel) setDocs(flattenTree(d.nav));
      })
      .catch(() => {});
    return () => {
      cancel = true;
    };
  }, []);

  // Warm the content-search index in the background so the first real
  // search is instant. No-op if the index is already cached on the
  // warm Vercel instance. Fire-and-forget — errors don't matter here.
  useEffect(() => {
    fetch('/api/search?warm=1').catch(() => {});
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const titleHits = useMemo(() => {
    const q = query.trim();
    if (!q) return [];
    return docs
      .map((d) => ({ doc: d, score: scoreTitleMatch(d, q) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || a.doc.title.localeCompare(b.doc.title))
      .slice(0, MAX_TITLE_RESULTS)
      .map((x) => x.doc);
  }, [docs, query]);

  // Debounced full-text fetch.
  useEffect(() => {
    const q = query.trim();
    if (q.length < MIN_QUERY_LENGTH) {
      setContentHits([]);
      setContentLoading(false);
      setContentError(null);
      return;
    }
    setContentLoading(true);
    setContentError(null);
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal })
        .then(async (r) => {
          if (!r.ok) {
            const text = await r.text().catch(() => '');
            throw new Error(`HTTP ${r.status}${text ? `: ${text.slice(0, 120)}` : ''}`);
          }
          return r.json();
        })
        .then((d: { hits?: SearchHit[] }) => {
          setContentHits(d.hits ?? []);
        })
        .catch((err: Error) => {
          if (err.name === 'AbortError') return;
          setContentHits([]);
          setContentError(err.message || 'Search failed');
        })
        .finally(() => setContentLoading(false));
    }, CONTENT_DEBOUNCE_MS);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query]);

  // Deduplicate: don't show a content hit for a doc that already matched by title.
  const titlePaths = useMemo(
    () => new Set(titleHits.map((h) => h.path)),
    [titleHits],
  );
  const contentOnlyHits = useMemo(
    () => contentHits.filter((h) => !titlePaths.has(h.path)),
    [contentHits, titlePaths],
  );

  const flatRows: FlatRow[] = useMemo(
    () => [
      ...titleHits.map((doc) => ({ kind: 'title' as const, doc })),
      ...contentOnlyHits.map((hit) => ({ kind: 'content' as const, hit })),
    ],
    [titleHits, contentOnlyHits],
  );

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  const selectRow = (row: FlatRow) => {
    setQuery('');
    setOpen(false);
    inputRef.current?.blur();
    const path = row.kind === 'title' ? row.doc.path : row.hit.path;
    router.push(`/doc/${path}`);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setQuery('');
      setOpen(false);
      inputRef.current?.blur();
      return;
    }
    if (!flatRows.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => (i + 1) % flatRows.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => (i - 1 + flatRows.length) % flatRows.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      selectRow(flatRows[activeIdx]);
    }
  };

  const showDropdown = open && query.trim().length > 0;
  const trimmedQuery = query.trim();
  const hasAnything =
    titleHits.length > 0 || contentOnlyHits.length > 0 || contentLoading;

  return (
    <div className="relative">
      <div className="relative">
        <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-400 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={onKeyDown}
          placeholder="Search titles + content…"
          aria-label="Search docs"
          className="w-full pl-7 pr-10 py-1.5 text-sm bg-white border border-ink-200 rounded-md text-ink-900 placeholder:text-ink-400 focus:outline-none focus:ring-1 focus:ring-accent focus:border-accent transition"
        />
        <kbd className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-ink-400 bg-ink-100 border border-ink-200 rounded px-1 py-0.5 font-mono pointer-events-none">
          ⌘K
        </kbd>
      </div>
      {showDropdown && (
        <div className="absolute left-0 right-0 top-full mt-1 z-50 bg-white border border-ink-200 rounded-md shadow-soft overflow-hidden max-h-[70vh] overflow-y-auto">
          {!hasAnything ? (
            <div className="px-3 py-2 text-xs text-ink-500">
              {trimmedQuery.length < MIN_QUERY_LENGTH
                ? 'Type at least 2 characters.'
                : 'No matches.'}
            </div>
          ) : (
            <>
              {titleHits.length > 0 && (
                <Section label="Titles">
                  {titleHits.map((doc, i) => {
                    const idx = i;
                    return (
                      <RowButton
                        key={doc.path}
                        active={idx === activeIdx}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          selectRow({ kind: 'title', doc });
                        }}
                        onMouseEnter={() => setActiveIdx(idx)}
                      >
                        <FileText className="h-3.5 w-3.5 shrink-0 opacity-60" />
                        <span className="truncate flex-1">{doc.title}</span>
                        {doc.breadcrumb && (
                          <span className="text-[10px] text-ink-400 truncate max-w-[45%] shrink-0">
                            {doc.breadcrumb}
                          </span>
                        )}
                      </RowButton>
                    );
                  })}
                </Section>
              )}
              {contentError && (
                <div className="px-3 py-2 text-[11px] text-red-600 bg-red-50 border-t border-red-100">
                  Content search error: {contentError}
                </div>
              )}
              {(contentOnlyHits.length > 0 || contentLoading) && (
                <Section
                  label="In content"
                  trailing={
                    contentLoading ? (
                      <Loader2 className="h-3 w-3 animate-spin text-ink-400" />
                    ) : null
                  }
                >
                  {contentOnlyHits.map((hit, i) => {
                    const idx = titleHits.length + i;
                    return (
                      <RowButton
                        key={hit.path}
                        active={idx === activeIdx}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          selectRow({ kind: 'content', hit });
                        }}
                        onMouseEnter={() => setActiveIdx(idx)}
                        align="start"
                      >
                        <FileText className="h-3.5 w-3.5 shrink-0 opacity-60 mt-0.5" />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-baseline gap-2">
                            <span className="truncate font-medium">{hit.title}</span>
                            {hit.occurrences > 1 && (
                              <span className="text-[10px] text-ink-400 shrink-0">
                                {hit.occurrences} matches
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-ink-500 mt-0.5 leading-snug line-clamp-2">
                            {highlightMatches(hit.snippet, trimmedQuery)}
                          </div>
                        </div>
                      </RowButton>
                    );
                  })}
                  {contentLoading && contentOnlyHits.length === 0 && (
                    <div className="px-3 py-1.5 text-[11px] text-ink-400 italic">
                      Searching content…
                    </div>
                  )}
                </Section>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function Section({
  label,
  trailing,
  children,
}: {
  label: string;
  trailing?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="py-1">
      <div className="flex items-center justify-between px-2.5 pt-1 pb-0.5">
        <div className="text-[10px] uppercase tracking-wider text-ink-400 font-medium">
          {label}
        </div>
        {trailing}
      </div>
      <ul>{children}</ul>
    </div>
  );
}

function RowButton({
  active,
  onMouseDown,
  onMouseEnter,
  align = 'center',
  children,
}: {
  active: boolean;
  onMouseDown: (e: React.MouseEvent) => void;
  onMouseEnter: () => void;
  align?: 'center' | 'start';
  children: React.ReactNode;
}) {
  return (
    <li>
      <button
        onMouseDown={onMouseDown}
        onMouseEnter={onMouseEnter}
        className={clsx(
          'flex gap-2 w-full text-left px-2.5 py-1.5 text-sm transition-colors',
          align === 'start' ? 'items-start' : 'items-center',
          active ? 'bg-accent/10 text-accent-ink' : 'text-ink-800 hover:bg-ink-50',
        )}
      >
        {children}
      </button>
    </li>
  );
}
