import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { GitLabRateLimitError } from '@/lib/gitlab';
import { searchContent, warmIndex } from '@/lib/search';

export const dynamic = 'force-dynamic';
// First call per warm instance builds the index: one tree listing plus a few
// batched GraphQL blob reads (see lib/search.ts), a couple of seconds at most.
export const maxDuration = 30;

export async function GET(req: Request) {
  const session = await getSession();
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const warm = searchParams.get('warm') === '1';
  const q = searchParams.get('q')?.trim() ?? '';

  try {
    if (warm) {
      const { docs } = await warmIndex();
      return NextResponse.json({ warmed: true, docs });
    }
    if (!q) return NextResponse.json({ hits: [] });
    const hits = await searchContent(q);
    return NextResponse.json({ hits });
  } catch (err) {
    if (err instanceof GitLabRateLimitError) {
      // Tell the client when to come back instead of failing as a generic 500.
      return NextResponse.json(
        { error: err.message },
        { status: 503, headers: { 'Retry-After': String(Math.ceil(err.retryAfterMs / 1000)) } },
      );
    }
    const message = err instanceof Error ? err.message : 'unknown';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
