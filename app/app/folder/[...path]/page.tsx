import { AppShell } from '@/components/app-shell';
import { FolderView } from '@/components/folder-view';

export default function FolderPage({ params }: { params: { path: string[] } }) {
  const path = params.path.join('/');
  return (
    <AppShell>
      <FolderView path={path} />
    </AppShell>
  );
}
