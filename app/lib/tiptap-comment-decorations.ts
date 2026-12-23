import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Comment } from './comments';

/**
 * Tiptap extension that renders unresolved comments as inline ProseMirror
 * decorations (visual-only spans — they don't round-trip into the markdown).
 *
 * Each decoration carries `data-comment-id`. Clicking a decorated span fires
 * `onAnchorClick(id)`. The extension reads its current state (comments +
 * activeId) from a module-level ref so React can update it without forcing
 * editor recreation; call `setCommentDecorationsState` then dispatch any
 * transaction (or use the helper) to refresh.
 */

type DecoState = {
  comments: Comment[];
  activeId: string | null;
};

const STATE_REF: { current: DecoState } = {
  current: { comments: [], activeId: null },
};

export const commentDecorationsPluginKey = new PluginKey<DecorationSet>(
  'comment-decorations',
);

export function setCommentDecorationsState(next: DecoState): void {
  STATE_REF.current = next;
}

export const CommentDecorations = Extension.create<{
  onAnchorClick: (id: string) => void;
}>({
  name: 'commentDecorations',

  addOptions() {
    return {
      onAnchorClick: () => {},
    };
  },

  addProseMirrorPlugins() {
    const onAnchorClick = this.options.onAnchorClick;
    return [
      new Plugin({
        key: commentDecorationsPluginKey,
        state: {
          init: (_, { doc }) => buildDecorationSet(doc, STATE_REF.current),
          apply(tr, old) {
            const refresh = tr.getMeta(commentDecorationsPluginKey);
            if (refresh || tr.docChanged) {
              return buildDecorationSet(tr.doc, STATE_REF.current);
            }
            return old;
          },
        },
        props: {
          decorations(state) {
            return commentDecorationsPluginKey.getState(state);
          },
          handleClick(view, _pos, event) {
            const target = event.target as HTMLElement | null;
            const el = target?.closest?.('[data-comment-id]');
            if (!el) return false;
            const id = el.getAttribute('data-comment-id');
            if (id) {
              onAnchorClick(id);
              event.preventDefault();
              return true;
            }
            return false;
          },
        },
      }),
    ];
  },
});

function buildDecorationSet(doc: PMNode, state: DecoState): DecorationSet {
  // Orphaned threads have no text left to highlight; they are listed in the sidebar.
  const active = state.comments.filter((c) => !c.resolved && !c.anchor.orphaned);
  if (active.length === 0) return DecorationSet.empty;

  const { plain, map } = collectPlainText(doc);
  if (!plain) return DecorationSet.empty;

  const decos: Decoration[] = [];
  for (const c of active) {
    const range = findAnchorInPlain(plain, c);
    if (!range) continue;
    const from = map[range.start];
    const toBase = map[range.end - 1];
    if (from == null || toBase == null) continue;
    const to = toBase + 1;
    const isActive = c.id === state.activeId;
    decos.push(
      Decoration.inline(from, to, {
        class: isActive ? 'comment-anchor is-active' : 'comment-anchor',
        'data-comment-id': c.id,
      }),
    );
  }
  return DecorationSet.create(doc, decos);
}

/**
 * Walk the doc; produce concatenated plain text + a map of plainIndex →
 * ProseMirror position. Block boundaries become a single '\n' so contexts
 * built across paragraphs still find their match.
 */
export function collectPlainText(doc: PMNode): { plain: string; map: number[] } {
  const chars: string[] = [];
  const map: number[] = [];
  let lastBlockEnd = -1;
  doc.descendants((node, pos) => {
    if (node.isText && node.text) {
      const text = node.text;
      for (let i = 0; i < text.length; i++) {
        chars.push(text[i]);
        map.push(pos + i);
      }
      lastBlockEnd = pos + text.length;
      return true;
    }
    if (node.isBlock && chars.length > 0 && chars[chars.length - 1] !== '\n') {
      // Insert a newline at the block boundary, mapped to the prior text end
      // so any decoration ending there resolves to a valid PM position.
      chars.push('\n');
      map.push(lastBlockEnd >= 0 ? lastBlockEnd : pos);
    }
    return true;
  });
  return { plain: chars.join(''), map };
}

/** Offset into the plain text for a ProseMirror position. */
export function plainOffsetAt(map: number[], pos: number): number {
  const i = map.findIndex((p) => p >= pos);
  return i === -1 ? map.length : i;
}

/**
 * Try to locate the anchor in `plain` using the same tiered strategy as
 * `locateAnchorFuzzy`, but operating on plain text instead of raw markdown.
 * Returns offsets into `plain`.
 */
function findAnchorInPlain(
  plain: string,
  c: Comment,
): { start: number; end: number } | null {
  const a = c.anchor;
  // Prefer the rendered quote when matching against plain text; quoteRaw may
  // include markdown punctuation that's not present in the editor's rendering.
  const candidates = [a.quote, a.quoteRaw].filter(
    (s): s is string => !!s && s.length > 0,
  );
  if (candidates.length === 0) return null;

  for (const needle of candidates) {
    // Tier 1: before + needle + after
    if (a.before || a.after) {
      const full = stripMd(a.before) + needle + stripMd(a.after);
      const idx = plain.indexOf(full);
      if (idx !== -1) {
        const start = idx + stripMd(a.before).length;
        return { start, end: start + needle.length };
      }
    }
    // Tier 2: needle alone (closest-context match if non-unique)
    const firstIdx = plain.indexOf(needle);
    if (firstIdx !== -1) {
      let bestIdx = firstIdx;
      let bestScore = scoreContext(plain, firstIdx, needle, a.before, a.after);
      let idx = plain.indexOf(needle, firstIdx + 1);
      while (idx !== -1) {
        const s = scoreContext(plain, idx, needle, a.before, a.after);
        if (s > bestScore) {
          bestScore = s;
          bestIdx = idx;
        }
        idx = plain.indexOf(needle, idx + 1);
      }
      return { start: bestIdx, end: bestIdx + needle.length };
    }
    // Tier 3: normalized fuzzy match
    const { norm: np, map } = normalize(plain);
    const { norm: nn } = normalize(needle);
    if (!nn) continue;
    const fIdx = np.indexOf(nn);
    if (fIdx !== -1) {
      return { start: map[fIdx], end: map[fIdx + nn.length - 1] + 1 };
    }
  }
  return null;
}

function stripMd(s: string): string {
  return s.replace(/[\*_~`]/g, '');
}

function scoreContext(
  body: string,
  idx: number,
  needle: string,
  before: string,
  after: string,
): number {
  if (!before && !after) return 0;
  // The stored context is raw markdown and `body` is what the editor shows, so
  // compare them without spacing or markdown punctuation. Otherwise a heading
  // mark or a blank line next to the quote hides which copy is the right one.
  const wantBefore = squash(before);
  const wantAfter = squash(after);
  const hasBefore = squash(body.slice(Math.max(0, idx - before.length * 2), idx));
  const end = idx + needle.length;
  const hasAfter = squash(body.slice(end, end + after.length * 2));
  let score = 0;
  for (let i = 1; i <= Math.min(hasBefore.length, wantBefore.length); i++) {
    if (hasBefore[hasBefore.length - i] !== wantBefore[wantBefore.length - i]) break;
    score++;
  }
  for (let i = 0; i < Math.min(hasAfter.length, wantAfter.length); i++) {
    if (hasAfter[i] !== wantAfter[i]) break;
    score++;
  }
  return score;
}

function squash(s: string): string {
  return s.replace(/[\s*_~`#>|\\[\]-]/g, '');
}

function normalize(s: string): { norm: string; map: number[] } {
  const out: string[] = [];
  const map: number[] = [];
  let lastSpace = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '*' || c === '_' || c === '~' || c === '`') continue;
    if (/\s/.test(c)) {
      if (!lastSpace) {
        out.push(' ');
        map.push(i);
        lastSpace = true;
      }
      continue;
    }
    out.push(c.toLowerCase());
    map.push(i);
    lastSpace = false;
  }
  return { norm: out.join(''), map };
}
