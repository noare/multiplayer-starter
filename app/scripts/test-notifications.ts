/**
 * Send yourself one real notification through each connection that is set up.
 *
 *   npm run notify:test -- you@yourcompany.com
 *
 * Reads the same settings as the app, from .env.local. Never prints a secret.
 */
import { emailConfigured, mayEmail, sendEmail } from '@/lib/email';
import { cfg } from '@/lib/config';
import { postSlackMessage, resolveSlackRecipient, slackConfigured } from '@/lib/slack';
import { findMember, loadTeam } from '@/lib/team';

const HELP: Record<string, string> = {
  invalid_auth: 'The token is wrong. Copy the Bot User OAuth Token (xoxb-...) again.',
  not_authed: 'The token is wrong. Copy the Bot User OAuth Token (xoxb-...) again.',
  account_inactive: 'The app was removed from the workspace. Install it again and copy the new token.',
  missing_scope: 'The app lacks a permission. Create it from slack-app-manifest.yaml, or add its scopes and reinstall.',
};

async function main(): Promise<void> {
  const to = process.argv[2]?.trim().toLowerCase();
  if (!to?.includes('@')) {
    console.error('Usage: npm run notify:test -- you@yourcompany.com');
    process.exit(1);
  }
  const team = await loadTeam().catch(() => []);
  const text = `Test from ${cfg.brand.name}. If you can read this, notifications work.`;
  let failed = !slackConfigured() && !emailConfigured();

  if (slackConfigured()) {
    const auth = (await fetch('https://slack.com/api/auth.test', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.SLACK_BOT_TOKEN}` },
    }).then((r) => r.json())) as { ok: boolean; team?: string; error?: string };
    const id = auth.ok ? (findMember(team, to)?.slack ?? (await resolveSlackRecipient('', to))) : null;
    const sent = id ? await postSlackMessage({ channel: id, text }) : null;
    if (sent?.ok) console.log(`Slack: sent to ${to} in ${auth.team}. Check your direct messages.`);
    else {
      failed = true;
      const error = auth.error ?? sent?.error;
      console.log(`Slack: not sent. ${error ? (HELP[error] ?? error) : `Nobody in ${auth.team} was found with ${to}. Use the address on their Slack profile, or put their member ID in team.yaml as "slack:". If the line above says missing_scope: ${HELP.missing_scope}`}`);
    }
  } else console.log('Slack: off (SLACK_BOT_TOKEN is not set).');

  if (emailConfigured()) {
    const sent = mayEmail(to, team)
      ? await sendEmail({ to, subject: `Test from ${cfg.brand.name}`, text, html: `<p>${text}</p>` })
      : { ok: false, error: `${to} is not in team.yaml or on the domain ${cfg.team.allowedDomain}, so the app would not email them.` };
    failed ||= !sent.ok;
    console.log(sent.ok ? `Email: sent to ${to}. If it is not there in a minute, check spam.` : `Email: not sent. ${sent.error}`);
  } else console.log('Email: off (RESEND_API_KEY and EMAIL_FROM are not both set).');

  if (failed) process.exit(1);
}

main();
