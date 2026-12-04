'use client';

import { cfg, storageKey } from '@/lib/config';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronRight, FileText, Folder } from 'lucide-react';
import {
  displayLabel,
  displayLabelFromName,
  findFolder,
  hasDocs,
  type TreeNode,
} from '@/lib/tree';

const TREE_CACHE_KEY = storageKey('nav-tree:v1');

type Crumb = { label: string; href: string | null };

export function FolderView({ path }: { path: string }) {
  const [nav, setNav] = useState<TreeNode[] | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = sessionStorage.getItem(TREE_CACHE_KEY);
      return raw ? (JSON.parse(raw) as TreeNode[]) : null;
    } catch {
      return null;
    }
  });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancel = false;
    fetch('/api/tree')
      .then(async (r) => {
        if (!r.ok) throw new Error(`tree fetch failed: ${r.status}`);
        return (await r.json()) as { nav: TreeNode[] };
      })
      .then((d) => {
        if (cancel) return;
        setNav(d.nav);
        try {
          sessionStorage.setItem(TREE_CACHE_KEY, JSON.stringify(d.nav));
        } catch {
          /* quota; non-fatal */
        }
      })
      .catch((e: Error) => !cancel && setError(e.message));
    return () => {
      cancel = true;
    };
  }, []);

  const folder = useMemo(() => (nav ? findFolder(nav, path) : null), [nav, path]);

  const crumbs = useMemo<Crumb[]>(() => {
    const parts = path ? path.split('/') : [];
    const out: Crumb[] = [{ label: cfg.brand.name, href: '/' }];
    let acc = '';
    parts.forEach((part, i) => {
      acc = acc ? `${acc}/${part}` : part;
      out.push({
        label: displayLabelFromName(part),
        href: i === parts.length - 1 ? null : `/folder/${acc}`,
      });
    });
    return out;
  }, [path]);

  if (error) {
    return <div className="py-8 text-ink-500">Couldn't load folder: {error}</div>;
  }
  if (!nav) return <FolderSkeleton />;
  if (!folder) {
    return (
      <div className="py-8 text-ink-500">
        No folder at <code className="text-ink-700">{path}</code>.
      </div>
    );
  }

  const children = folder.children ?? [];
  const subFolders = children.filter((c) => c.type === 'tree');
  const docs = children.filter((c) => c.type === 'doc');

  return (
    <div className="py-6 max-w-3xl">
      <nav className="text-xs text-ink-500 mb-3" aria-label="breadcrumb">
        {crumbs.map((c, i) => (
          <span key={i}>
            {i > 0 && <span className="mx-1.5 text-ink-300">/</span>}
            {c.href ? (
              <Link href={c.href} className="hover:text-ink-900">
                {c.label}
              </Link>
            ) : (
              <span className="text-ink-700 font-medium">{c.label}</span>
            )}
          </span>
        ))}
      </nav>

      <h1 className="font-serif text-3xl font-semibold tracking-tight text-ink-900 mb-1">
        {path ? displayLabel(folder) : cfg.brand.name}
      </h1>
      <p className="text-ink-500 text-sm mb-8">
        {children.length === 0
          ? 'Empty folder.'
          : `${docs.length} ${docs.length === 1 ? 'doc' : 'docs'}${
              subFolders.length
                ? `, ${subFolders.length} ${
                    subFolders.length === 1 ? 'subfolder' : 'subfolders'
                  }`
                : ''
            }`}
      </p>

      {subFolders.length > 0 && (
        <section className="mb-8">
          <h2 className="text-[11px] uppercase tracking-wider font-semibold text-ink-500 mb-2">
            Folders
          </h2>
          <ul className="divide-y divide-ink-100 border border-ink-200 rounded-lg overflow-hidden bg-white">
            {subFolders.map((node) => (
              <li key={node.path}>
                <Link
                  href={`/folder/${node.path}`}
                  className="flex items-center gap-3 px-4 py-2.5 hover:bg-ink-50 transition-colors group"
                >
                  <Folder
                    className={`h-4 w-4 shrink-0 ${
                      hasDocs(node) ? 'text-accent/70' : 'text-ink-300'
                    }`}
                  />
                  <span className="text-ink-800 font-medium">
                    {displayLabel(node)}
                  </span>
                  <span className="ml-auto text-xs text-ink-400">
                    {childCountLabel(node)}
                  </span>
                  <ChevronRight className="h-3.5 w-3.5 text-ink-300 group-hover:text-ink-500" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {docs.length > 0 && (
        <section>
          <h2 className="text-[11px] uppercase tracking-wider font-semibold text-ink-500 mb-2">
            Documents
          </h2>
          <ul className="divide-y divide-ink-100 border border-ink-200 rounded-lg overflow-hidden bg-white">
            {docs.map((node) => (
              <li key={node.path}>
                <Link
                  href={`/doc/${node.path}`}
                  className="flex items-center gap-3 px-4 py-2.5 hover:bg-ink-50 transition-colors"
                >
                  <FileText className="h-4 w-4 shrink-0 text-ink-400" />
                  <span className="text-ink-800">{displayLabel(node)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function childCountLabel(node: TreeNode): string {
  const children = node.children ?? [];
  if (children.length === 0) return 'empty';
  const docs = children.filter((c) => c.type === 'doc').length;
  const folders = children.filter((c) => c.type === 'tree').length;
  const parts: string[] = [];
  if (folders) parts.push(`${folders} ${folders === 1 ? 'folder' : 'folders'}`);
  if (docs) parts.push(`${docs} ${docs === 1 ? 'doc' : 'docs'}`);
  return parts.join(' · ');
}

function FolderSkeleton() {
  return (
    <div className="py-6 max-w-3xl animate-pulse">
      <div className="h-3 w-32 bg-ink-100 rounded mb-3" />
      <div className="h-8 w-56 bg-ink-100 rounded mb-2" />
      <div className="h-3 w-24 bg-ink-100 rounded mb-8" />
      <div className="space-y-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-10 bg-ink-100 rounded" />
        ))}
      </div>
    </div>
  );
}
