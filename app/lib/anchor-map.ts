import { diff3Merge, diffIndices } from 'node-diff3';

/**
 * Two primitives the write path is built on.
 *
 * 1. `mapRange`: carry a character range from one version of a document to
 *    the next by following the actual edit, instead of searching the new text
 *    for the old words. This is what keeps a comment on its text when someone
 *    edits inside the commented phrase, and what tells us the text is gone
 *    when it was deleted (the range collapses to nothing).
 *
 * 2. `mergeBodies`: a three-way merge of two edits that started from the same
 *    version. This is what lets a save that arrives late be rebased onto the
 *    newer version instead of rejected.
 *
 * Both are pure functions over strings. They know nothing about git, comments
 * or the editor.
 */

/** A changed region: `[oldStart, oldEnd)` in the old text became `[newStart, newEnd)`. */
export type EditRegion = {
  oldStart: number;
  oldEnd: number;
  newStart: number;
  newEnd: number;
};

/** Docs larger than this skip the token diff and are treated as one changed region. */
const MAX_DIFF_TOKENS = 40_000;

/**
 * Split into words that carry their trailing whitespace ("the ", "quick\n").
 * Whitespace on its own would be thousands of identical tokens, which is the
 * slow case for an LCS diff.
 */
function tokenize(s: string): string[] {
  return s.match(/\S+\s*|\s+/g) ?? [];
}

/**
 * The regions that differ between `oldText` and `newText`, in order, as
 * character offsets. Unchanged prefix and suffix are trimmed first, so the
 * usual case (one local edit in a long doc) diffs only a few tokens.
 */
export function diffRegions(oldText: string, newText: string): EditRegion[] {
  if (oldText === newText) return [];

  let prefix = 0;
  const maxPrefix = Math.min(oldText.length, newText.length);
  while (prefix < maxPrefix && oldText[prefix] === newText[prefix]) prefix++;
  let suffix = 0;
  const maxSuffix = Math.min(oldText.length, newText.length) - prefix;
  while (
    suffix < maxSuffix &&
    oldText[oldText.length - 1 - suffix] === newText[newText.length - 1 - suffix]
  ) {
    suffix++;
  }
  // Back the prefix up to a token boundary so the middle tokenizes the same
  // way the whole text would. The suffix needs no such care: a ragged edge
  // there only makes one changed region a few characters wider.
  while (prefix > 0 && !/\s/.test(oldText[prefix - 1])) prefix--;

  const oldMid = oldText.slice(prefix, oldText.length - suffix);
  const newMid = newText.slice(prefix, newText.length - suffix);
  const whole: EditRegion = {
    oldStart: prefix,
    oldEnd: prefix + oldMid.length,
    newStart: prefix,
    newEnd: prefix + newMid.length,
  };

  const oldTokens = tokenize(oldMid);
  const newTokens = tokenize(newMid);
  if (oldTokens.length === 0 || newTokens.length === 0) return [whole];
  if (oldTokens.length > MAX_DIFF_TOKENS || newTokens.length > MAX_DIFF_TOKENS) return [whole];

  const oldOffsets = offsetsOf(oldTokens, prefix);
  const newOffsets = offsetsOf(newTokens, prefix);

  return diffIndices(oldTokens, newTokens).map((d) => ({
    oldStart: oldOffsets[d.buffer1[0]],
    oldEnd: oldOffsets[d.buffer1[0] + d.buffer1[1]],
    newStart: newOffsets[d.buffer2[0]],
    newEnd: newOffsets[d.buffer2[0] + d.buffer2[1]],
  }));
}

/** Character offset of each token, plus one final entry for the end. */
function offsetsOf(tokens: string[], base: number): number[] {
  const out = new Array<number>(tokens.length + 1);
  let at = base;
  for (let i = 0; i < tokens.length; i++) {
    out[i] = at;
    at += tokens[i].length;
  }
  out[tokens.length] = at;
  return out;
}

/**
 * Where a range in the old text sits in the new text.
 *
 * - Text outside every changed region shifts by however much was added or
 *   removed before it.
 * - A range edge that falls inside a changed region snaps outward to that
 *   region's edge, so text typed in the middle of a commented phrase joins
 *   the phrase.
 * - A range whose whole content was deleted comes back with `start === end`.
 *
 * Returns null only when the input range is invalid.
 */
export function mapRange(
  regions: EditRegion[],
  start: number,
  end: number,
): { start: number; end: number } | null {
  if (start < 0 || end < start) return null;
  let newStart: number | null = null;
  let newEnd: number | null = null;
  // How far text after the regions seen so far has moved.
  let shift = 0;

  for (const r of regions) {
    if (newStart === null) {
      if (start < r.oldStart) newStart = start + shift;
      // Inside a replaced span: take the replacement from its start. Text
      // inserted exactly at `start` stays outside the range.
      else if (start < r.oldEnd) newStart = r.newStart;
    }
    if (newEnd === null) {
      // Text inserted exactly at `end` stays outside the range.
      if (end <= r.oldStart) newEnd = end + shift;
      else if (end <= r.oldEnd) newEnd = r.newEnd;
    }
    if (newStart !== null && newEnd !== null) break;
    shift = r.newEnd - r.oldEnd;
  }
  if (newStart === null) newStart = start + shift;
  if (newEnd === null) newEnd = end + shift;
  return { start: newStart, end: Math.max(newStart, newEnd) };
}

export type MergeResult =
  | { ok: true; body: string }
  | { ok: false; conflicts: number };

/**
 * Three-way merge by line. `base` is the version both sides started from.
 * A change made identically on both sides is not a conflict. Two changes that
 * touch the same or adjacent lines are, and the merge fails as a whole: it
 * never guesses, because a wrong guess silently drops someone's lines.
 */
export function mergeBodies(base: string, mine: string, theirs: string): MergeResult {
  if (mine === base) return { ok: true, body: theirs };
  if (theirs === base || theirs === mine) return { ok: true, body: mine };

  const regions = diff3Merge(lines(mine), lines(base), lines(theirs), {
    excludeFalseConflicts: true,
  });
  const out: string[] = [];
  let conflicts = 0;
  for (const region of regions) {
    if (region.ok) out.push(...region.ok);
    else conflicts++;
  }
  if (conflicts > 0) return { ok: false, conflicts };
  return { ok: true, body: out.join('') };
}

/** Split into lines that keep their newline, so joining them back is exact. */
function lines(s: string): string[] {
  return s.match(/[^\n]*\n|[^\n]+$/g) ?? [];
}

/**
 * The editor does not write markdown back byte for byte: a doc nobody touched
 * comes out with different escapes and blank lines. So "what the person
 * changed" is the difference between the editor's output when the doc loaded
 * (`editorBase`) and its output now (`editorNow`), not the difference from
 * the stored file.
 *
 * This applies exactly that difference to the stored text (`storedBase`),
 * leaving every line the person did not touch as it is in the file. When an
 * edit sits right next to a line the editor re-spelled, the two cannot be
 * told apart safely, and the editor's full output is returned unchanged.
 */
export function rebaseOntoStored(editorBase: string, editorNow: string, storedBase: string): string {
  const merged = mergeBodies(editorBase, editorNow, storedBase);
  return merged.ok ? merged.body : editorNow;
}
