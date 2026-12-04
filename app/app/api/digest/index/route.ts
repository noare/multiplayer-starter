import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { getDigestIndex } from '@/lib/digest';

export const dynamic = 'force-dynamic';

/**
 * Returns a weighted index of recent daily digests for the heatmap.
 *
 * Each entry includes a weight (top-level bullet count in "What changed"),
 * which the client maps to a color band.
 */
export async function GET() {
  const session = await getSession();
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  try {
    const entries = await getDigestIndex(60);
    return NextResponse.json({ entries });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'unknown';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
