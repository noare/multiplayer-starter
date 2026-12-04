import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { listTree } from '@/lib/gitlab';
import { buildNav } from '@/lib/tree';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getSession();
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  try {
    const entries = await listTree();
    const nav = buildNav(entries);
    return NextResponse.json({ nav });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'unknown';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
