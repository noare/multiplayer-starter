import { cfg } from '@/lib/config';
import { NextResponse } from 'next/server';
import { commitFile } from '@/lib/git';
import { generateDigest } from '@/lib/anthropic';
import { collectActivity } from '@/lib/digest-collect';
import { LOCAL_MODE, isLocalRequest } from '@/lib/local-mode';

export const dynamic = 'force-dynamic';
// Allow the run up to 60s (several git reads, and a model call when a key is set)
export const maxDuration = 60;

const DIGEST_AUTHOR_EMAIL = cfg.bot.email;
const DIGEST_AUTHOR_NAME = `${cfg.bot.name} Digest`;

function isAuthorized(req: Request): boolean {
  const auth = req.headers.get('authorization');
  return Boolean(
    process.env.CRON_SECRET && auth === `Bearer ${process.env.CRON_SECRET}`,
  );
}

export async function GET(req: Request) {
  // The scheduler sends `Authorization: Bearer ${CRON_SECRET}`; use the same header for a manual run.
  // Local mode needs no secret for requests addressed to this machine.
  if (!(LOCAL_MODE && isLocalRequest(req)) && !isAuthorized(req)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  try {
    const now = new Date();
    const isoDate = now.toISOString().slice(0, 10);

    // What people changed since the last digest, however they changed it.
    const { changes, threads } = await collectActivity(now);

    // If nothing significant happened, write a tiny note and return
    if (changes.length === 0 && threads.length === 0) {
      const quiet =
        `# Daily digest — ${isoDate}\n\n_Quiet day. No material doc changes or new discussions in the last 24 hours._\n`;
      await commitDigest(isoDate, quiet);
      return NextResponse.json({
        ok: true,
        date: isoDate,
        wrote: true,
        quiet: true,
      });
    }

    // Write it: a narrative when a model key is set, a plain list otherwise
    const body = await generateDigest({ isoDate, changes, threads });
    const full = `# Daily digest — ${isoDate}\n\n${body.trim()}\n`;

    // Commit as daily/YYYY-MM-DD.md
    const { commitId } = await commitDigest(isoDate, full);

    return NextResponse.json({
      ok: true,
      date: isoDate,
      changes: changes.length,
      threads: threads.length,
      commitId,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'unknown';
    console.error('daily-digest cron failed:', err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

async function commitDigest(isoDate: string, body: string) {
  const path = `${cfg.content.dailyDir}/${isoDate}.md`;
  return commitFile({
    path,
    content: body,
    message: `daily digest: ${isoDate}`,
    actorEmail: DIGEST_AUTHOR_EMAIL,
    actorName: DIGEST_AUTHOR_NAME,
    action: 'auto',
  });
}
