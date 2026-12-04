'use client';

import { cfg } from '@/lib/config';
import { useSession, signOut } from 'next-auth/react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AtSign, LogOut, Menu, Network, X, Radar } from 'lucide-react';
import clsx from 'clsx';
import { usePathname } from 'next/navigation';
import { SidebarNav } from './sidebar-nav';
import { SearchBar } from './search-bar';

export function AppShell({ children }: { children: React.ReactNode }) {
  const { data: session } = useSession();
  const pathname = usePathname();
  const email = session?.user?.email ?? '';
  const name = session?.user?.name ?? '';
  const [unread, setUnread] = useState<number | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Close the mobile drawer whenever the user navigates.
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  // Lock body scroll when the drawer is open.
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = drawerOpen ? 'hidden' : prev;
    return () => {
      document.body.style.overflow = prev;
    };
  }, [drawerOpen]);

  useEffect(() => {
    let cancel = false;
    type InboxBadgeItem = {
      latestActivityAt: string;
      myLatestEngagementAt: string | null;
    };
    fetch('/api/inbox')
      .then((r) => r.json())
      .then((d: { items?: InboxBadgeItem[] }) => {
        if (cancel) return;
        // "Needs attention" = never engaged OR engaged before latest activity.
        const count = (d.items ?? []).filter(
          (it) =>
            !it.myLatestEngagementAt ||
            it.myLatestEngagementAt < it.latestActivityAt,
        ).length;
        setUnread(count);
      })
      .catch(() => !cancel && setUnread(null));
    return () => {
      cancel = true;
    };
  }, [pathname]);

  return (
    <div className="min-h-screen md:flex">
      {/* Mobile top bar */}
      <header className="md:hidden sticky top-0 z-30 flex items-center gap-2 h-12 px-3 bg-ink-50/95 backdrop-blur border-b border-ink-200">
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="p-2 -ml-2 rounded-md text-ink-700 hover:bg-ink-100"
          aria-label="Open navigation"
        >
          <Menu className="h-5 w-5" />
        </button>
        <Link
          href="/"
          className="font-serif text-base font-semibold tracking-tight text-ink-900 truncate"
        >
          {cfg.brand.name}
        </Link>
        <Link
          href="/inbox"
          className="ml-auto relative p-2 -mr-1 rounded-md text-ink-700 hover:bg-ink-100"
          aria-label="Mentions"
        >
          <AtSign className="h-4 w-4" />
          {unread !== null && unread > 0 && (
            <span className="absolute top-0.5 right-0.5 bg-accent text-white text-[10px] font-semibold rounded-full px-1.5 py-0.5 min-w-[1.1rem] text-center leading-none">
              {unread}
            </span>
          )}
        </Link>
      </header>

      {/* Backdrop (mobile only, when drawer open) */}
      {drawerOpen && (
        <div
          className="md:hidden fixed inset-0 z-40 bg-ink-900/40 backdrop-blur-sm"
          onClick={() => setDrawerOpen(false)}
          aria-hidden
        />
      )}

      <aside
        className={clsx(
          'fixed md:sticky inset-y-0 left-0 top-0 z-50 md:z-auto',
          'w-[280px] md:w-[260px] shrink-0',
          'h-screen flex flex-col',
          'border-r border-ink-200 bg-ink-50',
          'transform transition-transform duration-200 ease-out md:transform-none md:transition-none',
          drawerOpen ? 'translate-x-0 shadow-2xl md:shadow-none' : '-translate-x-full md:translate-x-0',
        )}
      >
        {/* Top: branding + mentions pinned */}
        <div className="px-4 pt-5 md:pt-6 pb-3 border-b border-ink-200/60">
          <div className="flex items-center justify-between mb-3">
            <Link
              href="/"
              className="flex items-center gap-2 font-serif text-lg font-semibold tracking-tight text-ink-900"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {cfg.brand.logo && <img src={cfg.brand.logo} alt="" className="h-6 w-auto" />}
              {cfg.brand.name}
            </Link>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="md:hidden p-1.5 -mr-1.5 rounded-md text-ink-500 hover:bg-ink-100"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mb-3">
            <SearchBar />
          </div>
          <Link
            href="/inbox"
            className={clsx(
              'flex items-center gap-2 px-2 py-1.5 rounded-md text-sm transition-colors',
              pathname === '/inbox'
                ? 'bg-accent/15 text-accent-ink font-medium'
                : 'text-ink-700 hover:bg-ink-100',
            )}
          >
            <AtSign className="h-3.5 w-3.5" />
            <span>Mentions</span>
            {unread !== null && unread > 0 && (
              <span className="ml-auto bg-accent text-white text-[10px] font-semibold rounded-full px-1.5 py-0.5 min-w-[1.25rem] text-center">
                {unread}
              </span>
            )}
          </Link>
          {cfg.modules.commandCenter && (
          <Link
            href="/command-center"
            className={clsx(
              'flex items-center gap-2 px-2 py-1.5 mt-0.5 rounded-md text-sm transition-colors',
              pathname.startsWith('/command-center')
                ? 'bg-accent/15 text-accent-ink font-medium'
                : 'text-ink-700 hover:bg-ink-100',
            )}
          >
            <Radar className="h-3.5 w-3.5" />
            <span>Project status</span>
          </Link>
          )}
          {cfg.modules.dataModel && (
            <Link
              href="/data-model"
              className={clsx(
                'flex items-center gap-2 px-2 py-1.5 mt-0.5 rounded-md text-sm transition-colors',
                pathname.startsWith('/data-model')
                  ? 'bg-accent/15 text-accent-ink font-medium'
                  : 'text-ink-700 hover:bg-ink-100',
              )}
            >
              <Network className="h-3.5 w-3.5" />
              <span>Data model</span>
            </Link>
          )}
        </div>

        {/* Middle: scrolling nav */}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <SidebarNav />
        </div>

        {/* Bottom: user profile */}
        <div className="border-t border-ink-200 bg-ink-50/80 backdrop-blur px-4 py-3 flex items-center gap-2">
          <div className="h-7 w-7 rounded-full bg-accent/20 text-accent-ink text-xs font-semibold flex items-center justify-center">
            {(name || email).slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium text-ink-900 truncate">{name || email}</div>
            {name && <div className="text-[10px] text-ink-500 truncate">{email}</div>}
          </div>
          {/* Local sessions (lib/local-mode.ts) have nothing to sign out of. */}
          {!(session as { local?: boolean } | null)?.local && (
            <button
              onClick={() => signOut({ callbackUrl: '/signin' })}
              className="text-ink-400 hover:text-ink-900"
              title="Sign out"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </aside>
      <main className="flex-1 min-w-0 px-4 py-5 md:px-8 md:py-8 max-w-[1700px] md:mx-auto">{children}</main>
    </div>
  );
}
