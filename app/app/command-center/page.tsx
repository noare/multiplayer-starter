import { AppShell } from '@/components/app-shell';
import { CCHeader } from '@/components/command-center/nav';
import { OverviewView } from '@/components/command-center/overview';
import { loadAllViews, latestSync } from '@/lib/command-center/state';
import { loadFocus, buildFocusView } from '@/lib/command-center/focus';
import { cfg } from '@/lib/config';

export const dynamic = 'force-dynamic';
export const metadata = { title: `Project status · ${cfg.brand.name}` };

export default async function CommandCenterPage() {
  const [views, focusMap] = await Promise.all([loadAllViews(), loadFocus()]);
  const focus = focusMap ? buildFocusView(focusMap, views) : null;
  return (
    <AppShell>
      <div className="mx-auto max-w-[1240px]">
        <CCHeader views={views} active="overview" synced={latestSync(views)} />
        {views.length === 0 ? (
          <div className="py-16 text-sm text-ink-600">No projects yet. Add <code>{cfg.content.commandCenterDir}/&lt;name&gt;/plan.md</code> to start one. An example is in <code>app/sample/projects/</code>.</div>
        ) : (
          <OverviewView views={views} focus={focus} />
        )}
      </div>
    </AppShell>
  );
}
