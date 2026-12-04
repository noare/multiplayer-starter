import { cfg } from '@/lib/config';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { format, parseISO } from 'date-fns';
import { AppShell } from '@/components/app-shell';
import { getSession } from '@/lib/auth';
import { listTree } from '@/lib/gitlab';

export const dynamic = 'force-dynamic';

type DigestEntry = {
  path: string;
  date: string;
};

function groupByMonth(entries: DigestEntry[]): { key: string; label: string; items: DigestEntry[] }[] {
  const groups = new Map<string, DigestEntry[]>();
  for (const e of entries) {
    const key = e.date.slice(0, 7);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(e);
  }
  return Array.from(groups.entries()).map(([key, items]) => ({
    key,
    label: format(parseISO(`${key}-01`), 'MMMM yyyy'),
    items,
  }));
}

export default async function DigestsPage() {
  const session = await getSession();
  if (!session?.user?.email) {
    redirect('/signin');
  }

  const tree = await listTree();
  const entries: DigestEntry[] = tree
    .filter((e) => e.type === 'blob' && e.path.startsWith(`${cfg.content.dailyDir}/`) && /^\d{4}-\d{2}-\d{2}\.md$/.test(e.name))
    .map((e) => {
      const m = e.path.match(/(\d{4}-\d{2}-\d{2})/)!;
      return { path: e.path, date: m[1] };
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  const groups = groupByMonth(entries);

  return (
    <AppShell>
      <div className="py-6 max-w-3xl">
        <div className="mb-8">
          <Link
            href="/"
            className="text-xs text-ink-500 hover:text-ink-900 hover:underline"
          >
            ← Home
          </Link>
          <h1 className="font-serif text-4xl font-semibold tracking-tight text-ink-900 mt-2 mb-2">
            All digests
          </h1>
          <p className="text-ink-600">
            {entries.length} digest{entries.length === 1 ? '' : 's'} since{' '}
            {entries.length > 0
              ? format(parseISO(entries[entries.length - 1].date), 'MMM d, yyyy')
              : '—'}
            .
          </p>
        </div>

        {groups.length === 0 ? (
          <p className="text-sm text-ink-500 italic">No digests yet.</p>
        ) : (
          <div className="space-y-8">
            {groups.map((g) => (
              <section key={g.key}>
                <h2 className="font-serif text-sm font-semibold uppercase tracking-wider text-ink-500 mb-3">
                  {g.label}
                  <span className="ml-2 text-ink-400 font-sans normal-case tracking-normal">
                    · {g.items.length}
                  </span>
                </h2>
                <ul className="border border-ink-200 rounded-xl bg-white shadow-soft divide-y divide-ink-100 overflow-hidden">
                  {g.items.map((entry) => (
                    <li key={entry.path}>
                      <Link
                        href={`/doc/${entry.path}`}
                        className="flex items-baseline justify-between px-5 py-3 hover:bg-ink-50 transition-colors"
                      >
                        <span className="font-medium text-ink-900">
                          {format(parseISO(entry.date), 'EEEE, MMMM d')}
                        </span>
                        <span className="text-xs text-ink-400 font-mono">
                          {entry.date}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
