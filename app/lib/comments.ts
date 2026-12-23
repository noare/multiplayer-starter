import { cfg } from '@/lib/config';
import yaml from 'js-yaml';
import { diffRegions, mapRange } from '@/lib/anchor-map';

/**
 * Comment storage format.
 *
 * Comments live in a single HTML-comment block at the bottom of each .md:
 *
 *   <!-- TEAM_OS_COMMENTS
 *   - id: c_abc123
 *     anchor:
 *       quote: "the highlighted text"
 *       before: "...30 chars before"
 *       after: "30 chars after..."
 *     author: dana@example.com
 *     authorName: Dana Whitfield
 *     created: 2026-05-12T10:00:00Z
 *     body: "comment body"
 *     mentions: [marco@example.com]
 *     thread:
 *       - id: r_xyz
 *         author: marco@example.com
 *         authorName: Marco Silva
 *         created: 2026-05-12T10:05:00Z
 *         body: "reply body"
 *         mentions: []
 *     resolved: false
 *   -->
 *
 * A message can also carry `assignee` / `assigneeName`. That makes the thread a
 * task for that person until it is resolved. The last message that has one wins.
 *
 * HTML comments are stripped by the markdown renderer in display.
 *
 * Resolved threads stay in the block. Resolving sets `resolved: true` plus
 * `resolvedAt` / `resolvedBy`; nothing is deleted. The page shows open threads
 * next to their text and resolved ones under the "Resolved" tab. The point is
 * that the file carries its own reasoning: a person or an agent who opens the
 * .md gets what was decided, what was argued on the way there, and what is
 * still open, without digging through git history.
 */

export const COMMENT_BLOCK_START = `<!-- ${cfg.content.commentMarker}`;
export const COMMENT_BLOCK_END = '-->';

export type Reaction = {
  emoji: string;
  author: string;
  authorName?: string;
  created: string;
};

export type CommentReply = {
  id: string;
  author: string;
  authorName?: string;
  created: string;
  body: string;
  mentions?: string[];
  /** Email of the person this message hands the thread to. Set when posted,
   *  never edited: see `currentAssignment`. */
  assignee?: string;
  assigneeName?: string;
  /** ISO timestamp of the last edit. Absent for unedited replies. */
  edited?: string;
  reactions?: Reaction[];
};

export type CommentAnchor = {
  /** Rendered text of the selection — what the user sees in the sidebar.
   *  Kept in sync with `quoteRaw` by `migrateAnchors` on every save, so the
   *  sidebar reflects the current body even if the quoted text was edited. */
  quote: string;
  before: string;
  after: string;
  /** Raw markdown slice (with formatting) the anchor maps to in the body.
   *  Used for matching. Falls back to `quote` for older comments that
   *  predate this field. */
  quoteRaw?: string;
  /** True once the quoted text has been deleted from the doc. The quote stays
   *  as the record of what the thread was about, and nothing searches the doc
   *  for it again: the same words elsewhere are not what was commented on. */
  orphaned?: boolean;
  /** ISO timestamp of the save that removed the quoted text. */
  orphanedAt?: string;
};

export type Comment = {
  id: string;
  anchor: CommentAnchor;
  author: string;
  authorName?: string;
  created: string;
  body: string;
  mentions?: string[];
  /** Email of the person this message hands the thread to. Set when posted,
   *  never edited: see `currentAssignment`. */
  assignee?: string;
  assigneeName?: string;
  thread?: CommentReply[];
  resolved?: boolean;
  /** ISO timestamp of when the thread was resolved. Cleared on reopen. */
  resolvedAt?: string;
  /** Email and display name of whoever resolved it. Cleared on reopen. */
  resolvedBy?: string;
  resolvedByName?: string;
  /** ISO timestamp of the last edit to the top-level body. Absent for unedited. */
  edited?: string;
  reactions?: Reaction[];
};

const BLOCK_REGEX = new RegExp(`<!--\\s*${cfg.content.commentMarker}\\s*\\n([\\s\\S]*?)\\n-->\\s*$`);

/** Strips the comment block (used by search and the table-backed views). */
export function stripCommentBlock(md: string): string {
  return md.replace(new RegExp(`<!--\\s*${cfg.content.commentMarker}[\\s\\S]*?-->`, 'g'), '');
}

export function extractCommentBlock(content: string): {
  body: string;
  comments: Comment[];
} {
  const match = content.match(BLOCK_REGEX);
  if (!match) {
    return { body: content, comments: [] };
  }
  const yamlText = match[1];
  let parsed: unknown = [];
  try {
    parsed = yaml.load(yamlText) ?? [];
  } catch (err) {
    console.error('Failed to parse comment block:', err);
    parsed = [];
  }
  const comments = Array.isArray(parsed) ? (parsed as Comment[]) : [];
  const body = content.slice(0, match.index).trimEnd() + '\n';
  return { body, comments };
}

export function serializeComments(body: string, comments: Comment[]): string {
  const trimmed = body.replace(/\s+$/, '');
  // Strip any pre-existing block before appending fresh
  const withoutBlock = trimmed.replace(BLOCK_REGEX, '').replace(/\s+$/, '');
  // Open and resolved threads are both persisted: resolved ones are the record
  // of why the doc says what it says. Only an explicit delete removes a thread.
  if (comments.length === 0) {
    return withoutBlock + '\n';
  }
  const yamlText = yaml.dump(comments, { lineWidth: 100, noRefs: true });
  return `${withoutBlock}\n\n${COMMENT_BLOCK_START}\n${yamlText.trimEnd()}\n${COMMENT_BLOCK_END}\n`;
}

export function newCommentId(): string {
  return 'c_' + Math.random().toString(36).slice(2, 10);
}

export function newReplyId(): string {
  return 'r_' + Math.random().toString(36).slice(2, 10);
}

/**
 * Convert a raw markdown slice into its rendered text — what the user would
 * see in the body, matching `window.getSelection().toString()` at the moment
 * the anchor was created. Strips inline emphasis/strike/code delimiters and
 * reduces link/image syntax to the visible text. Block-level markdown (lists,
 * headings, code fences) is out of scope — anchors are inline selections.
 */
export function renderAnchorQuote(raw: string): string {
  return raw
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/(\*\*|__|~~|\*|_|~)/g, '');
}

/**
 * Try to locate a comment's anchor in the current doc body.
 *
 * Strategy (each tier is a strict superset of the previous one):
 *   1. Exact: `before + needle + after` in the raw body.
 *   2. Exact: `needle` alone (closest-context-match if non-unique).
 *   3. Fuzzy: strip inline markdown punctuation (`*` `_` `~`) and collapse
 *      whitespace on both sides, then `indexOf`. Maps the match back to raw
 *      body positions, and expands left/right to include any adjacent
 *      stripped chars so the wrapped range contains balanced markdown.
 *
 * `needle` prefers `anchor.quoteRaw` (raw markdown slice) over `anchor.quote`
 * (rendered text). The former matches the body directly; the latter is what
 * older comments stored (before quoteRaw existed).
 */
export function locateAnchorFuzzy(
  body: string,
  anchor: CommentAnchor,
): { start: number; end: number } | null {
  const needle = (anchor.quoteRaw && anchor.quoteRaw.length > 0)
    ? anchor.quoteRaw
    : anchor.quote;
  if (!needle) return null;
  if (anchor.orphaned) return null;

  // 1. before + needle + after exact
  if (anchor.before || anchor.after) {
    const full = `${anchor.before}${needle}${anchor.after}`;
    const idx = body.indexOf(full);
    if (idx !== -1) {
      const start = idx + anchor.before.length;
      return { start, end: start + needle.length };
    }
  }

  // 2. needle alone (best-context match if non-unique)
  const firstIdx = body.indexOf(needle);
  if (firstIdx !== -1) {
    let bestIdx = firstIdx;
    let bestScore = scoreContext(body, firstIdx, needle, anchor);
    let idx = body.indexOf(needle, firstIdx + 1);
    while (idx !== -1) {
      const s = scoreContext(body, idx, needle, anchor);
      if (s > bestScore) {
        bestScore = s;
        bestIdx = idx;
      }
      idx = body.indexOf(needle, idx + 1);
    }
    return { start: bestIdx, end: bestIdx + needle.length };
  }

  // 3. Normalized fuzzy match
  const { norm: nb, map } = normalizeForMatch(body);
  const { norm: nq } = normalizeForMatch(needle);
  if (!nq) return null;
  const idx = nb.indexOf(nq);
  if (idx === -1) return null;
  const startRaw = map[idx];
  const endRaw = map[idx + nq.length - 1] + 1;
  return expandToBalance(body, startRaw, endRaw);
}

/**
 * Back-compat shim returning only the start offset.
 * Prefer `locateAnchorFuzzy`.
 */
export function locateAnchor(body: string, anchor: CommentAnchor): number | null {
  return locateAnchorFuzzy(body, anchor)?.start ?? null;
}

function scoreContext(
  body: string,
  idx: number,
  needle: string,
  anchor: CommentAnchor,
): number {
  if (!anchor.before && !anchor.after) return 0;
  const beforeBody = body.slice(Math.max(0, idx - anchor.before.length), idx);
  const afterBody = body.slice(idx + needle.length, idx + needle.length + anchor.after.length);
  let score = 0;
  for (let i = 1; i <= Math.min(beforeBody.length, anchor.before.length); i++) {
    if (beforeBody[beforeBody.length - i] !== anchor.before[anchor.before.length - i]) break;
    score++;
  }
  for (let i = 0; i < Math.min(afterBody.length, anchor.after.length); i++) {
    if (afterBody[i] !== anchor.after[i]) break;
    score++;
  }
  return score;
}

function isStrippableMarkdownChar(c: string): boolean {
  return c === '*' || c === '_' || c === '~';
}

function normalizeForMatch(s: string): { norm: string; map: number[] } {
  const norm: string[] = [];
  const map: number[] = [];
  let lastWasSpace = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (isStrippableMarkdownChar(c)) continue;
    if (/\s/.test(c)) {
      if (!lastWasSpace) {
        norm.push(' ');
        map.push(i);
        lastWasSpace = true;
      }
      continue;
    }
    norm.push(c.toLowerCase());
    map.push(i);
    lastWasSpace = false;
  }
  return { norm: norm.join(''), map };
}

/**
 * Pull in adjacent stripped markdown chars so the wrapped range contains
 * balanced delimiters (e.g. matching `bold` inside `**bold**` expands to
 * cover both pairs of asterisks).
 */
function expandToBalance(
  body: string,
  start: number,
  end: number,
): { start: number; end: number } {
  let s = start;
  let e = end;
  while (s > 0 && isStrippableMarkdownChar(body[s - 1])) s--;
  while (e < body.length && isStrippableMarkdownChar(body[e])) e++;
  return { start: s, end: e };
}

const CONTEXT_CHARS = 30;

/** Anchor for `[start, end)` of `body`, with fresh context on both sides. */
function anchorAt(body: string, start: number, end: number): CommentAnchor {
  const quoteRaw = body.slice(start, end);
  return {
    quote: renderAnchorQuote(quoteRaw),
    quoteRaw,
    before: body.slice(Math.max(0, start - CONTEXT_CHARS), start),
    after: body.slice(end, Math.min(body.length, end + CONTEXT_CHARS)),
  };
}

/**
 * Carry every open thread's anchor from `oldBody` to `newBody`.
 *
 * Each anchor is found in the old text and its range is moved through the
 * edit itself (`mapRange`), so:
 *   - text typed inside a commented phrase stays inside the comment;
 *   - an edit anywhere else just shifts the anchor;
 *   - deleting the commented text orphans the thread. The thread and its
 *     quote are kept. It is listed as orphaned and is not re-attached to the
 *     same words somewhere else.
 *
 * Fallback: an anchor that cannot be found in the old text (hand-edited file,
 * older comment) is searched for in the new text, as before.
 *
 * Resolved threads are left alone. They are a record of what was discussed,
 * so they keep the quote they were resolved on.
 */
export function migrateAnchors(
  comments: Comment[],
  oldBody: string,
  newBody: string,
  now: string = new Date().toISOString(),
): Comment[] {
  if (comments.length === 0) return comments;
  const regions = oldBody === newBody ? [] : diffRegions(oldBody, newBody);
  return comments.map((c) => {
    if (c.resolved) return c;
    if (c.anchor.orphaned) {
      // The one way back: the deleted text returns with its surroundings
      // intact (an undo, or a revert of the deleting change).
      const back = locateReturned(newBody, c.anchor);
      return back ? { ...c, anchor: anchorAt(newBody, back.start, back.end) } : c;
    }

    const inOld = locateAnchorFuzzy(oldBody, c.anchor);
    if (!inOld) {
      const inNew = locateAnchorFuzzy(newBody, c.anchor);
      return inNew ? { ...c, anchor: anchorAt(newBody, inNew.start, inNew.end) } : c;
    }

    const mapped = mapRange(regions, inOld.start, inOld.end);
    if (!mapped) return c;
    // Trim whitespace the edit left at the edges of the range.
    let { start, end } = mapped;
    while (start < end && /\s/.test(newBody[start])) start++;
    while (end > start && /\s/.test(newBody[end - 1])) end--;

    if (end === start) {
      return { ...c, anchor: { ...c.anchor, orphaned: true, orphanedAt: now } };
    }
    // A range that grew far beyond the original means the edit replaced a
    // large span around it (a rewritten section). Do not stretch the comment
    // over all of it: look for the original words, and orphan if they are gone.
    const oldLen = inOld.end - inOld.start;
    if (end - start > Math.max(oldLen * 4, oldLen + 400)) {
      const inNew = locateAnchorFuzzy(newBody, c.anchor);
      return inNew
        ? { ...c, anchor: anchorAt(newBody, inNew.start, inNew.end) }
        : { ...c, anchor: { ...c.anchor, orphaned: true, orphanedAt: now } };
    }
    return { ...c, anchor: anchorAt(newBody, start, end) };
  });
}

/**
 * Anchor for a selection made in the editor.
 *
 * `plain` is the text the editor shows and `plainStart` is where the selection
 * begins in it. The same words can appear many times in a doc, so the copy is
 * chosen by counting: the third "Owner" on screen is the third in the file.
 * If the counts differ (words inside a link address, say), the surrounding
 * text decides.
 */
export function anchorForSelection(
  body: string,
  quote: string,
  plain: string,
  plainStart: number,
): CommentAnchor {
  const { norm: nq } = normalizeForMatch(quote);
  const { norm: np, map: plainMap } = normalizeForMatch(plain);
  const { norm: nb, map: bodyMap } = normalizeForMatch(body);
  const inPlain = occurrences(np, nq);
  const inBody = occurrences(nb, nq);
  const nth = inPlain.findIndex((i) => plainMap[i] >= plainStart);
  if (nq && nth !== -1 && inPlain.length === inBody.length) {
    const at = inBody[nth];
    const { start, end } = expandToBalance(body, bodyMap[at], bodyMap[at + nq.length - 1] + 1);
    return { ...anchorAt(body, start, end), quote };
  }
  const probe = {
    quote,
    before: plain.slice(Math.max(0, plainStart - CONTEXT_CHARS), plainStart),
    after: plain.slice(plainStart + quote.length, plainStart + quote.length + CONTEXT_CHARS),
  };
  const loc = locateAnchorFuzzy(body, probe);
  if (loc) return { ...anchorAt(body, loc.start, loc.end), quote };
  return { ...probe, quote: quote.slice(0, 200) };
}

function occurrences(haystack: string, needle: string): number[] {
  const out: number[] = [];
  if (!needle) return out;
  for (let i = haystack.indexOf(needle); i !== -1; i = haystack.indexOf(needle, i + 1)) out.push(i);
  return out;
}

/**
 * Find an orphaned anchor's exact words back in the doc, but only where the
 * text around them is still what it was. Without that check a thread would
 * re-attach to the same words in an unrelated place.
 */
function locateReturned(body: string, anchor: CommentAnchor): { start: number; end: number } | null {
  const needle = anchor.quoteRaw || anchor.quote;
  const contextLen = anchor.before.length + anchor.after.length;
  if (!needle || contextLen === 0) return null;
  const probe = { ...anchor, orphaned: false };
  let best = -1;
  let bestScore = 0;
  for (let idx = body.indexOf(needle); idx !== -1; idx = body.indexOf(needle, idx + 1)) {
    const score = scoreContext(body, idx, needle, probe);
    if (score > bestScore) {
      bestScore = score;
      best = idx;
    }
  }
  // Most of the remembered surroundings must still be there.
  if (best === -1 || bestScore < Math.min(20, Math.ceil(contextLen * 0.6))) return null;
  return { start: best, end: best + needle.length };
}

/**
 * Extract anchor context from a body around a selection.
 * Caller provides the absolute selection range in the markdown body.
 */
export function buildAnchor(body: string, start: number, end: number, contextChars = 30): CommentAnchor {
  const quote = body.slice(start, end);
  const before = body.slice(Math.max(0, start - contextChars), start);
  const after = body.slice(end, Math.min(body.length, end + contextChars));
  return { quote, before, after };
}
