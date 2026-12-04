/**
 * Canonicalize markdown that's semantically equivalent but byte-different due
 * to round-trip artifacts. Used by the edit route to noop saves that would
 * otherwise commit pure serializer churn (TipTap-markdown often rewrites
 * `\<` as `&lt;`, collapses blank lines, drops trailing whitespace, etc.).
 *
 * Without this guard, every legitimate save also smuggles in re-serialized
 * bytes — git history fills with `+1 -1` no-op commits, and downstream sync
 * tooling (iCloud, Time Machine) ends up snapshotting `<file> 2.md` copies on
 * every machine that has the repo open.
 *
 * Conservative on purpose: only canonicalizes round-trips that don't change
 * any reader's rendered output. Deliberately doesn't touch `\*` ↔ `*`
 * (emphasis vs literal), list bullet styles, or indentation — those CAN
 * change semantics in edge cases, and we'd rather over-commit than mask a
 * real edit.
 */
export function normalizeMarkdown(s: string): string {
  return s
    // Unify the three equivalent forms of literal angle brackets and
    // ampersand. `&lt;`, `\<`, and `<` (when not opening a real HTML tag) all
    // render the same; tiptap-markdown emits `&lt;` on round-trip, while
    // hand-written source typically uses `\<`.
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\\</g, '<')
    .replace(/\\>/g, '>')
    .replace(/\\&/g, '&')
    // Line endings + trailing whitespace per line.
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    // Collapse 3+ blank lines (tiptap-markdown occasionally adds an extra
    // blank around block boundaries).
    .replace(/\n{3,}/g, '\n\n')
    // Overall trim.
    .trim();
}
