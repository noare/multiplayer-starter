import assert from 'node:assert/strict';
import { test } from 'node:test';
import { currentAssignment } from './assignment';
import {
  extractCommentBlock,
  migrateAnchors,
  serializeComments,
  type Comment,
  type CommentReply,
} from './comments';
import { buildInboxItem, needsAttention, statusOf } from './inbox';

const dana = 'dana@example.com';
const marco = 'marco@example.com';
const priya = 'priya@example.com';

const reply = (n: number, author: string, extra: Partial<CommentReply> = {}): CommentReply => ({
  id: `r_${n}`,
  author,
  created: `2026-01-01T00:0${n}:00Z`,
  body: 'ok',
  mentions: [],
  ...extra,
});
const thread = (extra: Partial<Comment> = {}): Comment => ({
  id: 'c_1',
  anchor: { quote: 'some words', before: '', after: '' },
  author: dana,
  created: '2026-01-01T00:00:00Z',
  body: 'Can you check this?',
  mentions: [],
  thread: [],
  resolved: false,
  ...extra,
});
const inbox = (c: Comment, me: string) => buildInboxItem('a.md', c, me);

test('the last message with an assignee decides who has the thread', () => {
  assert.equal(currentAssignment(thread()), null);
  const c = thread({ assignee: marco, thread: [reply(1, marco, { assignee: priya }), reply(2, priya)] });
  assert.equal(currentAssignment(c)?.email, priya);
  assert.equal(currentAssignment(c)?.messageId, 'r_1');
});

test('deleting the reassigning message hands the thread back', () => {
  const c = thread({ assignee: marco, thread: [reply(1, marco, { assignee: priya })] });
  assert.equal(currentAssignment({ ...c, thread: [] })?.email, marco);
});

test('an assigned thread is in the inbox without a mention, and a reply does not clear it', () => {
  const c = thread({ assignee: marco });
  assert.ok(needsAttention(inbox(c, marco)!));
  const answered = inbox({ ...c, thread: [reply(1, marco)] }, marco)!;
  assert.equal(statusOf(answered), 'handled');
  assert.ok(needsAttention(answered));
});

test('marking it done or reassigning it clears it', () => {
  const c = thread({ assignee: marco });
  assert.equal(inbox({ ...c, resolved: true }, marco), null);
  const moved = { ...c, thread: [reply(1, marco, { assignee: priya })] };
  assert.equal(inbox(moved, marco), null);
  assert.ok(inbox(moved, priya)?.assignment);
});

test('a mention is still cleared by a reply and comes back on new activity', () => {
  const c = thread({ mentions: [marco] });
  assert.equal(statusOf(inbox(c, marco)!), 'unread');
  const replied = { ...c, thread: [reply(1, marco)] };
  assert.ok(!needsAttention(inbox(replied, marco)!));
  const again = { ...replied, thread: [...replied.thread, reply(2, dana)] };
  assert.equal(statusOf(inbox(again, marco)!), 'resurfaced');
});

test('the assignment survives the file and an edit to the document', () => {
  const body = 'Here are some words to discuss.\n';
  const stored = extractCommentBlock(serializeComments(body, [thread({ assignee: marco, assigneeName: 'Marco' })]));
  const [moved] = migrateAnchors(stored.comments, stored.body, stored.body.replace('Here', 'There'));
  assert.deepEqual(currentAssignment(moved), { email: marco, name: 'Marco', messageId: 'c_1' });
});
