import Link from 'next/link';
import { AppShell } from '@/components/app-shell';
import { DailyDigest } from '@/components/daily-digest';
import { cfg } from '@/lib/config';
import { listTree } from '@/lib/git';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  // Show only the links whose target exists in the repo being read, so a team's own
  // repo never shows links to the sample's pages.
  const paths = new Set((await listTree().catch(() => [])).map((e) => e.path));
  const target = (href: string): string | null => {
    if (href.startsWith('/doc/')) return href.slice(5).split('#')[0];
    if (href.startsWith('/visual/')) return href.slice(8);
    if (href === '/data-model') return cfg.content.dataModelDoc;
    return null;
  };
  const pinned = cfg.content.pinnedPages.filter((p) => {
    const t = target(p.href);
    return t === null || paths.has(t);
  });
  return (
    <AppShell>
      <div className="py-6">
        <h1 className="font-serif text-5xl text-ink-900 mb-4">
          <span className="penline">{cfg.brand.name}</span>
        </h1>
        <p className="text-ink-600 text-lg max-w-2xl">{cfg.brand.tagline}</p>

        <div className="mt-8 flex flex-col lg:flex-row gap-8 items-start">
          <div className="flex-1 min-w-0 max-w-3xl">
            <DailyDigest />
          </div>
          <aside className="w-full lg:w-[300px] lg:mt-11 shrink-0 border border-ink-200 bg-white p-5">
            <h2 className="text-sm font-semibold text-ink-900 mb-2">How to collaborate</h2>
            <ul className="text-sm text-ink-700 space-y-1.5 list-disc pl-5">
              <li>Open any document from the sidebar.</li>
              <li>
                Highlight text and click <span className="font-medium">Comment</span> to start a thread.
              </li>
              <li>
                Reply, <code className="text-xs">@mention</code> teammates, and resolve when done.
              </li>
              <li>Every edit is saved to the team&apos;s repo with your name on it.</li>
            </ul>
            {pinned.length > 0 && (
              <>
                <h2 className="mt-5 border-t border-ink-200 pt-4 text-sm font-semibold text-ink-900 mb-2">Start here</h2>
                <ul className="space-y-1.5 text-sm">
                  {pinned.map((p) => (
                    <li key={p.href} className="flex items-baseline justify-between gap-3">
                      <Link href={p.href} prefetch={false} className="text-ink-800 underline decoration-ink-300 underline-offset-2 hover:text-accent-ink hover:decoration-accent">
                        {p.label}
                      </Link>
                      {p.caption && <span className="shrink-0 text-[10px] font-mono uppercase tracking-wider text-ink-400">{p.caption}</span>}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </aside>
        </div>
      </div>
    </AppShell>
  );
}
