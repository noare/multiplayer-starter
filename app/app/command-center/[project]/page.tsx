import { notFound } from 'next/navigation';
import { AppShell } from '@/components/app-shell';
import { CCHeader } from '@/components/command-center/nav';
import { ProjectPage } from '@/components/command-center/project';
import { loadAllViews, latestSync } from '@/lib/command-center/state';

export const dynamic = 'force-dynamic';

export default async function CommandCenterProjectPage({ params }: { params: { project: string } }) {
  const views = await loadAllViews();
  const view = views.find((v) => v.plan.fm.slug === params.project);
  if (!view) notFound();
  return (
    <AppShell>
      <div className="mx-auto max-w-[1240px]">
        <CCHeader views={views} active={view.plan.fm.slug} synced={latestSync(views)} />
        <ProjectPage view={view} />
      </div>
    </AppShell>
  );
}
