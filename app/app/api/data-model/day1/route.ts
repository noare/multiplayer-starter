import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { mutateFile, RateLimitError } from '@/lib/git';
import { DATA_MODEL_DOC_PATH, setDay1 } from '@/lib/data-model';

export const dynamic = 'force-dynamic';

/**
 * POST: flip one master-table row's Day 1 cell (Must <-> Recommended) in the
 * customer data map and commit it (service-account commit, the acting user in the
 * message: the same trail as doc edits and comments). The row is matched by
 * its raw Line item cell; anything else about the row is untouched.
 */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  let payload: { rawLineItem?: unknown; to?: unknown };
  try {
    payload = (await req.json()) as { rawLineItem?: unknown; to?: unknown };
  } catch {
    return NextResponse.json({ error: 'invalid json' }, { status: 400 });
  }
  const { rawLineItem, to } = payload;
  if (typeof rawLineItem !== 'string' || !rawLineItem || (to !== 'Must' && to !== 'Recommended')) {
    return NextResponse.json({ error: 'expected { rawLineItem, to: "Must" | "Recommended" }' }, { status: 400 });
  }

  const shortName = rawLineItem.replace(/\*/g, '').split(' - ')[0].trim().slice(0, 60);
  const actorEmail = session.user.email;

  try {
    const { commitId } = await mutateFile({
      path: DATA_MODEL_DOC_PATH,
      actorEmail,
      actorName: session.user.name ?? actorEmail.split('@')[0],
      message: `edit(${DATA_MODEL_DOC_PATH}): Day 1 "${shortName}" -> ${to}\n\nvia /data-model`,
      transform: (current) => setDay1(current, rawLineItem, to),
    });
    return NextResponse.json({ ok: true, commitId, to });
  } catch (err) {
    if (err instanceof RateLimitError) {
      return NextResponse.json({ error: 'the git provider is throttling writes; try again in a moment' }, { status: 503 });
    }
    const message = err instanceof Error ? err.message : 'unknown';
    return NextResponse.json({ error: message }, { status: /not found uniquely/.test(message) ? 409 : 500 });
  }
}
