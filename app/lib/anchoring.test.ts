import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeBodies, rebaseOntoStored } from './anchor-map';
import { anchorForSelection, migrateAnchors, type Comment } from './comments';

const doc =
  'The quick brown fox.\n\nSecond paragraph with a specific phrase in it.\n\nThird paragraph that stays.\n';

function thread(body: string, quote: string): Comment {
  return {
    id: 'c_1',
    anchor: anchorForSelection(body, quote, body, body.indexOf(quote)),
    author: 'dana@example.com',
    created: '2026-01-01T00:00:00Z',
    body: 'Why?',
  };
}
const after = (next: string, c = thread(doc, 'specific phrase'), from = doc) =>
  migrateAnchors([c], from, next)[0].anchor;

test('text typed inside the commented words joins the comment', () => {
  assert.equal(after(doc.replace('specific phrase', 'specific new phrase')).quote, 'specific new phrase');
});

test('a rewrite of the commented words keeps the comment on them', () => {
  assert.equal(after(doc.replace('specific phrase', 'particular wording')).quote, 'particular wording');
});

test('edits elsewhere leave the comment alone', () => {
  assert.equal(after(doc.replace('The quick', 'The very quick')).quote, 'specific phrase');
});

test('deleting the commented text orphans the thread and keeps its quote', () => {
  const a = after(doc.replace('Second paragraph with a specific phrase in it.\n\n', ''));
  assert.equal(a.orphaned, true);
  assert.equal(a.quote, 'specific phrase');
});

test('an orphan does not move to the same words elsewhere, and returns with its own text', () => {
  const gone = doc.replace('Second paragraph with a specific phrase in it.\n\n', '');
  const orphan = migrateAnchors([thread(doc, 'specific phrase')], doc, gone)[0];
  const elsewhere = gone + '\nUnrelated: specific phrase again.\n';
  assert.equal(after(elsewhere, orphan, gone).orphaned, true);
  assert.equal(after(doc, orphan, gone).orphaned, undefined);
});

test('a selection anchors to the copy that was selected', () => {
  const body = '- Owner: Dana\n- Owner: Marco\n';
  const plain = 'Owner: Dana\nOwner: Marco\n';
  const a = anchorForSelection(body, 'Owner', plain, plain.lastIndexOf('Owner'));
  assert.match(a.after, /^: Marco/);
});

test('edits to different lines merge; edits to the same line do not', () => {
  const base = 'a\nb\nc\nd\ne\n';
  assert.deepEqual(mergeBodies(base, 'a\nB\nc\nd\ne\n', 'a\nb\nc\nd\nE\n'), { ok: true, body: 'a\nB\nc\nd\nE\n' });
  assert.equal(mergeBodies(base, 'a\nB\nc\nd\ne\n', 'a\nX\nc\nd\ne\n').ok, false);
});

test('editor re-spelling of untouched lines does not count as an edit', () => {
  const stored = 'one \\< two\n\nmiddle\n\nlast\n';
  const editor = 'one &lt; two\n\nmiddle\n\nlast\n';
  assert.equal(rebaseOntoStored(editor, editor.replace('last', 'last!'), stored), stored.replace('last', 'last!'));
});
