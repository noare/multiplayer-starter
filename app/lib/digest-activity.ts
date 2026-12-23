import { diffIndices } from 'node-diff3';
import { extractCommentBlock, type Comment } from '@/lib/comments';

/**
 * What the daily digest reports, decided from the documents themselves.
 *
 * Each document is compared with how it stood at the previous digest. It does
 * not matter who changed it or how: an edit in the app, a push from a code
 * editor and a file rewritten by an agent all look the same here. Formatting,
 * re-wrapped lines, moved sections and small wording fixes are not news.
 *
 * Pure functions. Reading the repo is lib/digest-collect.ts.
 */

export type DigestChange = {
  docPath: string;
  kind: 'new' | 'edited' | 'removed';
  commitTitles: string[];
  authors: string[];
  /** The facts worth naming, in words: 'Status: draft → shipped', 'added "Rollout"'. */
  highlights: string[];
  /** Lines removed and added since the last digest, comments left out. */
  diff: string;
  /** Higher is more significant. Only for ordering. */
  weight: number;
};

export type DigestThread = {
  docPath: string;
  id: string;
  /** Quoted text the thread is anchored to. */
  quote: string;
  /** Number of messages including the root and replies. */
  messageCount: number;
  /** Messages posted since the last digest. */
  newMessages: number;
  state: 'open' | 'resolved' | 'reopened';
  resolvedBy?: string;
  /** Who has it now, if it is a task. */
  assignee?: string;
  /** Everyone who wrote in the thread, root author first. */
  participants: string[];
  /** Compact "Author: body" lines, root first then replies in order. */
  transcript: string;
};

/** Words that must differ before an edit with nothing else notable counts as significant. */
export const SIGNIFICANT_WORDS = 25;
/** A new file with less text than this is a placeholder. */
const MIN_NEW_DOC_WORDS = 15;

const UPKEEP_LINE = /^(last[ _-]?(updated|reviewed|synced|modified)|updated|modified|generated)( (on|at))?\s*:/i;
const FACT_LINE = /^(?:- )?(status|decision|owner|priority|due|deadline|target(?: date)?|launch(?: date)?|ship(?: date)?|scope|phase)\s*:\s*(.+)$/i;
const AMOUNT = /[$€£]\s?\d[\d,.]*\s?[kmb]?\b|\b\d[\d,.]*\s?%/gi;

/** A line with its formatting removed, or '' when it carries no words. */
function plain(line: string): string {
  if (/^\s*\|?[\s:|-]+\|?\s*$/.test(line)) return '';
  const text = line
    .replace(/\\([^\w\s])/g, '$1')
    .replace(/^\s*[*+-]\s+/, '- ')
    .replace(/(\*\*|__|~~|[*_`])/g, '')
    .replace(/\s*\|\s*/g, ' | ')
    .replace(/\s+/g, ' ')
    .trim();
  return UPKEEP_LINE.test(text) ? '' : text;
}

const linesOf = (body: string): string[] => body.split('\n').map(plain).filter(Boolean);
const wordsOf = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'’.,%-]*/gu) ?? [];
const headingsOf = (body: string): string[] =>
  body
    .replace(/^(```|~~~)[\s\S]*?^\1/gm, '')
    .split('\n')
    .filter((l) => /^#{1,4}\s+\S/.test(l))
    .map((l) => plain(l.replace(/^#+\s+/, '')));

/** Items of `a` that are not in `b`, counting repeats. */
function minus(a: string[], b: string[]): string[] {
  const left = new Map<string, number>();
  for (const x of b) left.set(x, (left.get(x) ?? 0) + 1);
  return a.filter((x) => {
    const n = left.get(x) ?? 0;
    if (n > 0) left.set(x, n - 1);
    return n === 0;
  });
}

function facts(lines: string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const l of lines) {
    const m = l.match(FACT_LINE);
    if (m && !out.has(m[1].toLowerCase())) out.set(m[1].toLowerCase(), m[2].trim());
  }
  return out;
}

const short = (s: string, n = 60): string => (s.length <= n ? s : `${s.slice(0, n - 1).trimEnd()}…`);
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const bodyOf = (content: string | null): string => (content === null ? '' : extractCommentBlock(content).body);

/** The first sentence of running text in a new document, which usually says what it is for. */
function opening(body: string): string[] {
  const prose = body
    .replace(/^---\n[\s\S]*?\n---\n/, '')
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .find((block) => /^[\p{L}*_"“]/u.test(block) && !/^[^\n:]{1,30}:/.test(plain(block)) && wordsOf(block).length >= 6);
  if (!prose) return [];
  const text = plain(prose.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\n/g, ' '));
  return [short(text.match(/^.+?[.!?](?=\s|$)/)?.[0] ?? text, 160).replace(/\.$/, '')];
}

/** Text identity ignoring formatting: used to tell a moved file from a new one. */
export const fingerprint = (content: string): string => linesOf(bodyOf(content)).join('\n');

/**
 * What changed in one document, or null when it is not worth a reader's time.
 * `before` / `after` are whole files; null means the file did not exist.
 */
export function docChange(
  before: string | null,
  after: string | null,
): Pick<DigestChange, 'kind' | 'highlights' | 'diff' | 'weight'> | null {
  const oldBody = bodyOf(before);
  const newBody = bodyOf(after);
  const oldLines = linesOf(oldBody);
  const newLines = linesOf(newBody);

  if (before === null || after === null) {
    const lines = after === null ? oldLines : newLines;
    const count = wordsOf(lines.join(' ')).length;
    if (count < MIN_NEW_DOC_WORDS) return null;
    const sign = after === null ? '-' : '+';
    return {
      kind: after === null ? 'removed' : 'new',
      highlights: after === null ? [] : opening(newBody),
      diff: lines.map((l) => `${sign} ${l}`).join('\n'),
      weight: (after === null ? 400 : 1000) + Math.min(count, 500),
    };
  }

  const removedLines: string[] = [];
  const addedLines: string[] = [];
  const diff: string[] = [];
  for (const d of diffIndices(oldLines, newLines)) {
    removedLines.push(...d.buffer1Content);
    addedLines.push(...d.buffer2Content);
    diff.push(...d.buffer1Content.map((l) => `- ${l}`), ...d.buffer2Content.map((l) => `+ ${l}`));
  }
  if (diff.length === 0) return null;

  // Counted across the whole document, so text that only moved or re-wrapped is zero.
  const oldWords = wordsOf(removedLines.join(' '));
  const newWords = wordsOf(addedLines.join(' '));
  const added = minus(newWords, oldWords).length;
  const removed = minus(oldWords, newWords).length;
  if (added + removed === 0) return null;

  const highlights: string[] = [];
  let weight = added + removed;

  const oldFacts = facts(oldLines);
  for (const [key, value] of facts(newLines)) {
    const was = oldFacts.get(key);
    if (was !== undefined && was !== value) {
      highlights.push(`${capital(key)}: ${short(was)} → ${short(value)}`);
      weight += 500;
    }
  }
  const newHeadings = minus(headingsOf(newBody), headingsOf(oldBody));
  const oldHeadings = minus(headingsOf(oldBody), headingsOf(newBody));
  // One heading out and one in is a rename, which on its own is a tweak.
  if (newHeadings.length > oldHeadings.length) {
    highlights.push(`added ${newHeadings.slice(0, 3).map((h) => `"${short(h)}"`).join(', ')}${newHeadings.length > 3 ? ` and ${newHeadings.length - 3} more sections` : ''}`);
    weight += 300;
  } else if (oldHeadings.length > newHeadings.length) {
    highlights.push(`removed ${oldHeadings.slice(0, 3).map((h) => `"${short(h)}"`).join(', ')}`);
    weight += 200;
  }
  const amounts = (lines: string[]) => lines.join(' ').match(AMOUNT) ?? [];
  const goneAmounts = minus(amounts(removedLines), amounts(addedLines));
  const newAmounts = minus(amounts(addedLines), amounts(removedLines));
  if (goneAmounts.length && newAmounts.length) {
    if (goneAmounts.length === 1 && newAmounts.length === 1) highlights.push(`${goneAmounts[0].trim()} → ${newAmounts[0].trim()}`);
    else highlights.push(`${newAmounts.length} figures changed`);
    weight += 200;
  }

  if (highlights.length === 0 && added + removed < SIGNIFICANT_WORDS) return null;
  if (highlights.length === 0) {
    highlights.push(added >= removed * 3 ? `about ${added} words added` : removed >= added * 3 ? `about ${removed} words cut` : 'rewritten in part');
  }
  return { kind: 'edited', highlights, diff: diff.join('\n'), weight };
}

/**
 * Threads that moved between two versions of a document: new messages, closed
 * or reopened. Compared by message id, so the time a message was written does
 * not matter. A lone remark that asks nobody anything is left out.
 */
export function threadsMoved(docPath: string, before: string | null, after: string | null): DigestThread[] {
  if (after === null) return [];
  const old = new Map((before === null ? [] : extractCommentBlock(before).comments).map((c) => [c.id, c]));
  const messagesOf = (c: Comment) => [c, ...(c.thread ?? [])];
  const out: DigestThread[] = [];
  for (const c of extractCommentBlock(after).comments) {
    const was = old.get(c.id);
    const seen = new Set(was ? messagesOf(was).map((m) => m.id) : []);
    const messages = messagesOf(c);
    const newMessages = messages.filter((m) => !seen.has(m.id)).length;
    const closed = Boolean(c.resolved) && !was?.resolved;
    const reopened = !c.resolved && Boolean(was?.resolved);
    if (newMessages === 0 && !closed && !reopened) continue;
    const asksSomeone = messages.some((m) => m.assignee || (m.mentions?.length ?? 0) > 0);
    if (messages.length < 2 && !asksSomeone) continue;
    const owner = [...messages].reverse().find((m) => m.assignee);
    out.push({
      docPath,
      id: c.id,
      quote: c.anchor.quote,
      messageCount: messages.length,
      newMessages,
      state: c.resolved ? 'resolved' : reopened ? 'reopened' : 'open',
      resolvedBy: c.resolved ? c.resolvedByName ?? c.resolvedBy : undefined,
      assignee: owner ? owner.assigneeName ?? owner.assignee : undefined,
      participants: Array.from(new Set(messages.map((m) => m.authorName ?? m.author))),
      transcript: messages.map((m) => `${m.authorName ?? m.author}: ${m.body}`).join('\n'),
    });
  }
  return out;
}

const threadWeight = (t: DigestThread): number => t.newMessages + (t.state === 'open' ? 0 : 10) + (t.assignee ? 2 : 0);

export function ranked(input: { changes: DigestChange[]; threads: DigestThread[] }) {
  return {
    changes: [...input.changes].sort((a, b) => b.weight - a.weight),
    threads: [...input.threads].sort((a, b) => threadWeight(b) - threadWeight(a)),
  };
}

const MAX_CHANGES = 8;
const MAX_THREADS = 6;

/**
 * The digest with no model: the main changes and the discussions that moved,
 * as a plain list. Same headings as the written version, so the home page
 * reads either.
 */
export function plainDigest(input: { changes: DigestChange[]; threads: DigestThread[] }): string {
  // "customers/bayview-dental/overview.md" reads better as "Bayview dental: overview".
  const words = (x: string) => x.replace(/\.md$/, '').replace(/[-_]+/g, ' ');
  const title = (p: string) => {
    const parts = p.split('/');
    const leaf = words(parts[parts.length - 1] ?? p);
    const generic = /^(overview|plan|index|notes|readme)$/i.test(leaf) && parts.length > 1;
    return capital(generic ? `${words(parts[parts.length - 2])}: ${leaf}` : leaf);
  };
  const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
  const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;
  const { changes, threads } = ranked(input);

  // A commit note shared by several documents (a bulk save) says nothing about any one of them.
  const uses = new Map<string, number>();
  for (const c of changes) for (const t of c.commitTitles) uses.set(t, (uses.get(t) ?? 0) + 1);

  const lines: string[] = [];
  if (changes.length) {
    lines.push('## What changed');
    for (const c of changes.slice(0, MAX_CHANGES)) {
      const what = { new: 'New document', edited: 'Edited', removed: 'Removed' }[c.kind];
      const by = c.authors.length ? ` by ${list(c.authors)}` : '';
      const note = c.commitTitles.find((t) => t && !/^(edit|comment)\(/.test(t) && (uses.get(t) ?? 0) <= 2);
      const detail = [c.highlights.slice(0, 3).join('; '), note ? short(note, 90) : ''].filter(Boolean).map(capital).join('. ');
      const name = c.kind === 'removed' ? title(c.docPath) : `[${title(c.docPath)}](/doc/${c.docPath})`;
      lines.push(`- ${name}: ${what}${by}${detail ? `. ${detail}` : ''}`);
    }
    if (changes.length > MAX_CHANGES) lines.push(`- And ${count(changes.length - MAX_CHANGES, 'more document')} with real changes`);
    lines.push('');
  }
  if (threads.length) {
    lines.push('## Discussions');
    for (const t of threads.slice(0, MAX_THREADS)) {
      const who = list(t.participants.map((n) => n.split(' ')[0]));
      const link = `[${title(t.docPath)}](/doc/${t.docPath}#comment-${t.id})`;
      const about = `"${short(t.quote.replace(/\s+/g, ' ').trim(), 80)}"`;
      const lead =
        t.state === 'resolved'
          ? `${t.assignee ? 'Marked done' : 'Resolved'}${t.resolvedBy ? ` by ${t.resolvedBy.split(' ')[0]}` : ''}`
          : t.state === 'reopened'
            ? 'Reopened'
            : 'Open';
      const owner = t.assignee && t.state !== 'resolved' ? `, assigned to ${t.assignee.split(' ')[0]}` : '';
      lines.push(`- ${lead} in ${link}: ${about} (${count(t.messageCount, 'message')}, ${who}${owner})`);
    }
    if (threads.length > MAX_THREADS) lines.push(`- And ${count(threads.length - MAX_THREADS, 'more discussion')}`);
    lines.push('');
  }
  return lines.join('\n').trim();
}
