import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, test } from 'node:test';
import type { ThreadNotice } from './notice';

// Settings are read when the modules load, so they are set before the imports below. Nothing leaves the machine.
const dir = mkdtempSync(join(tmpdir(), 'notify-'));
writeFileSync(
  join(dir, 'team.yaml'),
  ['dana', 'marco', 'priya'].map((n) => `- email: ${n}@example.com\n  name: ${n[0].toUpperCase()}${n.slice(1)}\n`).join(''),
);
Object.assign(process.env, {
  CONTENT_DIR: dir, GITHUB_TOKEN: '', GITLAB_TOKEN: '', ALLOWED_EMAIL_DOMAIN: 'example.com',
  SLACK_BOT_TOKEN: 'test', SLACK_DEFAULT_CHANNEL: 'C_SHARED', RESEND_API_KEY: 'test', EMAIL_FROM: 'Multiplayer OS <os@example.com>',
});

type Sent = { via: 'slack' | 'email'; to: string; body: Record<string, any> };
let sent: Sent[] = [];
let emailWorks = true;
beforeEach(() => {
  sent = [];
  emailWorks = true;
});
globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
  const url = String(input);
  if (url.includes('users.lookupByEmail')) {
    return Response.json(url.includes('marco') ? { ok: true, user: { id: 'U_MARCO' } } : { ok: false, error: 'users_not_found' });
  }
  const body = JSON.parse(String(init?.body));
  if (url.startsWith('https://slack.com/')) sent.push({ via: 'slack', to: body.channel, body });
  else if (url === 'https://api.resend.com/emails') {
    if (!emailWorks) return new Response('{"name":"validation_error"}', { status: 403 });
    sent.push({ via: 'email', to: body.to, body });
  } else throw new Error(`unexpected request to ${url}`);
  return Response.json({ ok: true, id: '1' });
}) as typeof fetch;

const notice = (...notices: ThreadNotice['notices']): ThreadNotice => ({
  notices, fromName: 'Dana', fromEmail: 'dana@example.com', docPath: 'plans/launch.md', commentId: 'c_1',
  body: '@priya@example.com is <b>this</b> right?', quote: 'ten clinics', appUrl: 'https://os.example.com',
});
const notify = async (n: ThreadNotice) => (await import('./notify')).notifyThread(n);
const where = () => sent.map((s) => `${s.via}:${s.to}`).sort();

test('Slack first, email for whoever Slack does not know, nobody twice', async () => {
  await notify(notice({ email: 'marco@example.com', reason: 'replied' }, { email: 'priya@example.com', reason: 'mentioned' }));
  assert.deepEqual(where(), ['email:priya@example.com', 'slack:U_MARCO']);
});

test('the email names people, links to the thread and treats the comment as text', async () => {
  await notify(notice({ email: 'priya@example.com', reason: 'mentioned' }));
  const { subject, text, html } = sent[0].body;
  assert.equal(subject, 'Dana mentioned you: plans / launch');
  assert.match(text, /@Priya is <b>this<\/b> right\?/);
  assert.match(text, /https:\/\/os\.example\.com\/doc\/plans\/launch\.md#comment-c_1/);
  assert.match(html, /&lt;b&gt;this/);
});

test('someone outside the team is never emailed the document', async () => {
  await notify(notice({ email: 'someone@elsewhere.org', reason: 'replied' }));
  assert.deepEqual(where(), []);
});

test('the shared channel is the last resort, and only for people asked for by name', async () => {
  emailWorks = false;
  await notify(notice({ email: 'priya@example.com', reason: 'assigned' }));
  assert.deepEqual(where(), ['slack:C_SHARED']);
  sent = [];
  await notify(notice({ email: 'priya@example.com', reason: 'replied' }));
  assert.deepEqual(where(), []);
});
