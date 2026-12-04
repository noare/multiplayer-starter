import { redirect } from 'next/navigation';
import { AppShell } from '@/components/app-shell';
import { DocView } from '@/components/doc-view';

export default function DocPage({
  params,
}: {
  params: { path: string[] };
}) {
  const path = params.path.join('/');
  // /doc/<folder> (no .md) is a folder, not a doc — the doc API would answer
  // 400. Relative links inside docs (`../engineering/`) and hand-typed URLs
  // land here, so send them to the folder page instead.
  if (!path.endsWith('.md')) {
    redirect(`/folder/${path}`);
  }
  return (
    <AppShell>
      <DocView path={path} />
    </AppShell>
  );
}
