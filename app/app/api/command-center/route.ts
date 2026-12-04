/**
 * Command Center page action: set an item's state by hand.
 *
 * POST { slug, rank, state, where?, note? }  -> upserts a row in the plan's `## Overrides` table
 * POST { slug, rank, remove: true }           -> removes the row, the sources decide again
 *
 * The one place a person types into the Command Center besides the plan tables themselves.
 * Commits plan.md as the service account with the signed-in user in the message.
 */

import { NextResponse } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { getSession } from '@/lib/auth';
import { mutateFile } from '@/lib/gitlab';
import { invalidate } from '@/lib/cache';
import { applyOverride, formatOverrideState } from '@/lib/command-center/plan';
import type { StuckWhere, WorkState } from '@/lib/command-center/types';
import { cfg, primaryTimezone } from '@/lib/config';

export const dynamic = 'force-dynamic';

const STATES: WorkState[] = ['progress', 'next', 'stuck', 'done'];
const WHERES: StuckWhere[] = [...cfg.commandCenter.stuckWhere, 'unowned'];

type Body = { slug: string; rank: string; state?: WorkState; where?: StuckWhere; note?: string; remove?: boolean };

function valid(b: unknown): b is Body {
  if (!b || typeof b !== 'object') return false;
  const x = b as Record<string, unknown>;
  if (typeof x.slug !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(x.slug)) return false;
  if (typeof x.rank !== 'string' || !/^P\d+$/i.test(x.rank)) return false;
  if (x.remove === true) return true;
  if (!STATES.includes(x.state as WorkState)) return false;
  if (x.where !== undefined && !WHERES.includes(x.where as StuckWhere)) return false;
  if (x.note !== undefined && (typeof x.note !== 'string' || x.note.length > 300)) return false;
  return true;
}

/** Today's date in the display timezone (the first of `commandCenter.window.timezones`). */
function todayNewYork(): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: primaryTimezone(), year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session?.user?.email) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'invalid json' }, { status: 400 });
  }
  if (!valid(body)) return NextResponse.json({ error: 'invalid request' }, { status: 400 });

  const actorEmail = session.user.email;
  const actorName = session.user.name ?? actorEmail.split('@')[0];
  const by = actorName.split(' ')[0];
  const path = `${cfg.content.commandCenterDir}/${body.slug}/plan.md`;
  const rank = body.rank.toUpperCase();
  const since = todayNewYork();
  const message = body.remove
    ? `command-center: ${body.slug} ${rank} follows the sources again (${by})\n\nvia /command-center`
    : `command-center: ${body.slug} ${rank} set to ${formatOverrideState(body.state!, body.where)} by ${by}${body.note ? ` · ${body.note}` : ''}\n\nvia /command-center`;

  try {
    const { commitId } = await mutateFile({
      path,
      message,
      actorEmail,
      actorName,
      transform: (current) => applyOverride(current, { rank, remove: body.remove, state: body.state, stuckWhere: body.where, since, by, note: body.note }),
    });
    invalidate(`file:${path}`);
    revalidateTag(`repo-file:${path}`);
    revalidatePath('/command-center', 'layout');
    return NextResponse.json({ ok: true, commitId });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 502 });
  }
}
