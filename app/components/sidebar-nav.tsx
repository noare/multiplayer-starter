'use client';

import { cfg, storageKey } from '@/lib/config';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronRight, FileText, Folder } from 'lucide-react';
import clsx from 'clsx';
import { displayLabel, hasDocs, type TreeNode } from '@/lib/tree';

const TREE_CACHE_KEY = storageKey('nav-tree:v1');
const NAV_OPEN_KEY = storageKey('nav-open:v1');

type OpenMap = Record<string, boolean>;

function readOpenMap(): OpenMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(NAV_OPEN_KEY);
    return raw ? (JSON.parse(raw) as OpenMap) : {};
  } catch {
    return {};
  }
}

function writeOpenState(path: string, open: boolean) {
  if (typeof window === 'undefined') return;
  try {
    const map = readOpenMap();
    map[path] = open;
    localStorage.setItem(NAV_OPEN_KEY, JSON.stringify(map));
  } catch {
    /* quota; non-fatal */
  }
}

export function SidebarNav() {
  // Hydrate from sessionStorage so the sidebar renders instantly on
  // subsequent page loads. We still revalidate against the server in
  // the background to pick up any new docs.
  // The cached tree is read after mount, never in the initial state: the server
  // has no sessionStorage, so reading it during the first render made the
  // client's first paint differ from the server's and React reported a
  // hydration error on every page after the first.
  const [nav, setNav] = useState<TreeNode[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancel = false;
    try {
      const raw = sessionStorage.getItem(TREE_CACHE_KEY);
      if (raw) setNav(JSON.parse(raw) as TreeNode[]);
    } catch {
      /* unreadable cache: the fetch below fills the tree */
    }
    fetch('/api/tree')
      .then(async (r) => {
        if (!r.ok) throw new Error(`tree fetch failed: ${r.status}`);
        return (await r.json()) as { nav: TreeNode[] };
      })
      .then((d) => {
        if (!cancel) {
          setNav(d.nav);
          try {
            sessionStorage.setItem(TREE_CACHE_KEY, JSON.stringify(d.nav));
          } catch {
            /* quota; non-fatal */
          }
        }
      })
      .catch((e: Error) => !cancel && setError(e.message));
    return () => {
      cancel = true;
    };
  }, []);

  const pathname = usePathname();

  return (
    <nav className="px-4 py-4 text-[14px]">
      {/* Pinned pages live on the home page only; the shell already links the status pages. */}
      <div className="text-[10px] font-mono uppercase tracking-wider text-ink-400 px-2 mb-2 mt-3">Docs</div>
      {error && <div className="text-ink-500 text-xs">Couldn’t load nav: {error}</div>}
      {!nav && !error && <NavSkeleton />}
      {nav && <NavList nodes={nav} depth={0} />}
    </nav>
  );
}

function NavSkeleton() {
  return (
    <div className="space-y-2 animate-pulse">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="h-4 bg-ink-100 rounded" style={{ width: `${60 + (i * 7) % 40}%` }} />
      ))}
    </div>
  );
}

function NavList({ nodes, depth }: { nodes: TreeNode[]; depth: number }) {
  return (
    <ul className="space-y-0.5">
      {nodes.map((n) => (
        <NavItem key={n.path || n.name} node={n} depth={depth} />
      ))}
    </ul>
  );
}

function NavItem({ node, depth }: { node: TreeNode; depth: number }) {
  const pathname = usePathname();
  const href = node.type === 'doc' ? `/doc/${node.path}` : `/folder/${node.path}`;
  const isActive =
    (node.type === 'doc' && pathname === href) ||
    (node.type === 'tree' && pathname === href);
  const isAncestor =
    node.type === 'tree' &&
    (pathname.startsWith(`/doc/${node.path}/`) ||
      pathname.startsWith(`/folder/${node.path}/`));
  const initialOpen = useMemo(() => {
    if (node.type !== 'tree') return false;
    const saved = readOpenMap()[node.path];
    if (typeof saved === 'boolean') return saved;
    return isAncestor;
  }, [node, isAncestor]);
  const [open, setOpen] = useState(initialOpen);
  useEffect(() => {
    if (isAncestor) setOpen(true);
  }, [isAncestor]);
  const toggle = () => {
    setOpen((o) => {
      const next = !o;
      if (node.type === 'tree') writeOpenState(node.path, next);
      return next;
    });
  };

  const padding = { paddingLeft: `${depth * 12 + 4}px` };

  if (node.type === 'doc') {
    return (
      <li>
        <Link
          href={href}
          className={clsx(
            'flex items-center gap-2 px-2 py-1 rounded-md text-ink-700 hover:bg-ink-100 transition-colors',
            isActive && 'bg-accent/10 text-accent-ink font-medium hover:bg-accent/15',
          )}
          style={padding}
        >
          <FileText className="h-3.5 w-3.5 shrink-0 opacity-60" />
          <span className="truncate">{displayLabel(node)}</span>
        </Link>
      </li>
    );
  }

  const empty = !hasDocs(node);

  return (
    <li>
      <div
        className={clsx(
          'group flex w-full items-center gap-1 rounded-md font-medium transition-colors hover:bg-ink-100',
          isActive && 'bg-accent/10 hover:bg-accent/15',
          empty ? 'text-ink-400 italic' : 'text-ink-800',
          isActive && !empty && 'text-accent-ink',
        )}
        style={padding}
      >
        <button
          onClick={toggle}
          className="flex items-center justify-center p-1 -m-1 rounded hover:bg-ink-200/60"
          aria-label={open ? 'Collapse' : 'Expand'}
          aria-expanded={open}
        >
          <ChevronRight
            className={clsx('h-3 w-3 transition-transform opacity-60', open && 'rotate-90')}
          />
        </button>
        <Link
          href={href}
          className="flex flex-1 items-center gap-1.5 min-w-0 px-1 py-1 rounded-md"
          title={empty ? 'No docs here yet' : `Open ${displayLabel(node)}`}
        >
          <Folder className={clsx('h-3.5 w-3.5 shrink-0', empty ? 'opacity-40' : 'opacity-60')} />
          <span className="truncate">{displayLabel(node)}</span>
        </Link>
      </div>
      {open && (
        <div className="mt-0.5">
          {empty ? (
            <div
              className="px-2 py-1 text-[12px] italic text-ink-400"
              style={{ paddingLeft: `${(depth + 1) * 12 + 24}px` }}
            >
              No docs here yet
            </div>
          ) : (
            node.children && <NavList nodes={node.children} depth={depth + 1} />
          )}
        </div>
      )}
    </li>
  );
}
