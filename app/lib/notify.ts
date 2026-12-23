/**
 * Tell people what happened in a thread, once each: a Slack message if Slack
 * is connected and knows them, else an email if email is connected, else the
 * shared Slack channel when they were asked for by name. With neither
 * connected nothing is sent and the inbox is the only place it shows.
 *
 * Never throws and never takes long: a comment is saved whatever happens here.
 */
import { emailConfigured, mayEmail, sendEmail, threadEmail } from './email';
import type { ThreadNotice } from './notice';
import { postThreadToDefaultChannel, sendThreadDms, slackConfigured } from './slack';
import { loadTeam } from './team';

const LIMIT_MS = 10_000;

export async function notifyThread(n: ThreadNotice): Promise<void> {
  if (!n.notices.length || (!slackConfigured() && !emailConfigured())) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<void>((done) => {
    timer = setTimeout(done, LIMIT_MS);
  });
  try {
    await Promise.race([deliver(n), limit]);
  } catch (err) {
    console.error('Notify failed:', err);
  } finally {
    clearTimeout(timer);
  }
}

async function deliver(n: ThreadNotice): Promise<void> {
  const team = await loadTeam();
  const reached = slackConfigured() ? await sendThreadDms(n, team) : new Set<string>();
  await Promise.allSettled(
    n.notices
      .filter((p) => !reached.has(p.email))
      .map(async (p) => {
        if (emailConfigured() && mayEmail(p.email, team)) {
          const sent = await sendEmail({ to: p.email, ...threadEmail(n, p.reason, team) });
          if (sent.ok) return;
        }
        // Every reply would be noise in a shared channel; being asked for by name is not.
        if (p.reason === 'assigned' || p.reason === 'mentioned') await postThreadToDefaultChannel(n, p, team);
      }),
  );
}
