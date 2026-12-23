import assert from 'node:assert/strict';
import { test } from 'node:test';
import { serializeComments, type Comment } from './comments';
import { docChange, plainDigest, threadsMoved, type DigestChange } from './digest-activity';

const doc = `# Checkout redesign

Status: draft
Owner: Dana

## Goal

Cut the number of steps between the cart and the receipt so that fewer people leave before paying.

| Plan | Price |
| --- | --- |
| Basic | $20 |
`;
const thread = (extra: Partial<Comment> = {}): Comment => ({
  id: 'c_1',
  anchor: { quote: 'number of steps', before: '', after: '' },
  author: 'dana@example.com',
  authorName: 'Dana',
  created: '2026-01-01T00:00:00Z',
  body: 'How many do we have today?',
  mentions: [],
  thread: [],
  resolved: false,
  ...extra,
});
const reply = { id: 'r_1', author: 'marco@example.com', authorName: 'Marco', created: '2026-01-01T01:00:00Z', body: 'Six.', mentions: [] };

test('formatting, re-wrapping, moved sections and small wording fixes are not news', () => {
  const same = [
    doc.replace('Cut the number of steps', '**Cut** the *number*\nof steps'),
    doc.replace('| --- | --- |', '|:-------|------:|').replace('| Basic | $20 |', '|Basic|$20|'),
    doc.replace('Status: draft\nOwner: Dana', 'Owner: Dana\nStatus: draft'),
    doc.replace('fewer people leave', 'fewer shoppers leave'),
    doc.replace('## Goal', '## Goals'),
    `${doc}\nLast updated: 2026-01-02\n`,
  ];
  for (const after of same) assert.equal(docChange(doc, after), null, after);
});

test('a status, a number, a new section and a long rewrite are news, however short', () => {
  assert.deepEqual(docChange(doc, doc.replace('Status: draft', 'Status: shipped'))?.highlights, ['Status: draft → shipped']);
  assert.deepEqual(docChange(doc, doc.replace('$20', '$25'))?.highlights, ['$20 → $25']);
  assert.deepEqual(docChange(doc, `${doc}\n## Rollout\n\nTen customers first.\n`)?.highlights, ['added "Rollout"']);
  const words = Array.from({ length: 40 }, (_, i) => `word${i}`).join(' ');
  assert.deepEqual(docChange(doc, `${doc}\n${words}\n`)?.highlights, ['about 40 words added']);
});

test('a new document is news, a placeholder is not, and comments never count as an edit', () => {
  assert.equal(docChange(null, doc)?.kind, 'new');
  assert.match(docChange(null, doc)?.highlights[0] ?? '', /^Cut the number of steps .* before paying$/);
  assert.equal(docChange(null, '# Notes\n\nTBD\n'), null);
  assert.equal(docChange(doc, null)?.kind, 'removed');
  assert.equal(docChange(doc, serializeComments(doc, [thread({ thread: [reply] })])), null);
});

test('a thread is reported when it moves, not when its document does', () => {
  const at = (...c: Comment[]) => serializeComments(doc, c);
  const talked = thread({ thread: [reply] });
  assert.equal(threadsMoved('a.md', at(talked), `${at(talked)}`).length, 0);
  assert.equal(threadsMoved('a.md', at(), at(thread())).length, 0, 'a lone remark');
  assert.equal(threadsMoved('a.md', at(), at(thread({ assignee: 'marco@example.com' }))).length, 1);
  assert.equal(threadsMoved('a.md', at(thread()), at(talked))[0].newMessages, 1);
  const closed = { ...talked, resolved: true, resolvedByName: 'Marco' };
  assert.equal(threadsMoved('a.md', at(talked), at(closed))[0].state, 'resolved');
  assert.equal(threadsMoved('a.md', at(closed), at(talked))[0].state, 'reopened');
});

test('the plain digest leads with what matters and links to the thread', () => {
  const change = (docPath: string, weight: number): DigestChange => ({
    docPath, kind: 'edited', commitTitles: [], authors: ['Dana'], highlights: ['Status: draft → shipped'], diff: '', weight,
  });
  const text = plainDigest({
    changes: [change('small.md', 1), change('big.md', 900)],
    threads: threadsMoved('a.md', serializeComments(doc, [thread()]), serializeComments(doc, [thread({ thread: [reply], resolved: true, resolvedByName: 'Marco' })])),
  });
  assert.ok(text.indexOf('big.md') < text.indexOf('small.md'));
  assert.match(text, /Edited by Dana\. Status: draft → shipped/);
  assert.match(text, /Resolved by Marco in \[A\]\(\/doc\/a\.md#comment-c_1\)/);
  assert.doesNotMatch(text, /housekeeping/i);
});
