import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { readFile } from '@/lib/gitlab';

export const dynamic = 'force-dynamic';

/**
 * Serve a committed JSON data file from the repo, for visual blocks that
 * render data kept next to a doc (e.g. the ```schema explorer reads
 * `<name>-schema.json`). JSON only: this is a data feed, not a file browser.
 */
export async function GET(_req: Request, { params }: { params: { path: string[] } }) {
  const session = await getSession();
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const rel = params.path.join('/');
  if (!rel.endsWith('.json') || rel.split('/').some((seg) => seg === '..' || seg === '' || seg.startsWith('.'))) {
    return NextResponse.json({ error: 'not found' }, { status: 404 });
  }
  const file = await readFile(rel);
  if (!file) {
    return NextResponse.json({ error: 'not found' }, { status: 404 });
  }
  return new NextResponse(file.content, {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
