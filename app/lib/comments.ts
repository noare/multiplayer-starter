import { cfg } from '@/lib/config';
import yaml from 'js-yaml';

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
};

export type Comment = {
  id: string;
  anchor: CommentAnchor;
  author: string;
  authorName?: string;
  created: string;
  body: string;
  mentions?: string[];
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

export function extractMentions(body: string): string[] {
  const found = new Set<string>();
  const regex = /@([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(body))) {
    found.add(match[1]);
  }
  return Array.from(found);
}
