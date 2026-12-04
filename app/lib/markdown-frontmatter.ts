/**
 * YAML frontmatter split/merge for markdown docs.
 *
 * Snapshot files store tags, labels, and metadata in YAML frontmatter at the
 * top of the doc. The Tiptap WYSIWYG editor's markdown roundtrip doesn't
 * recognize frontmatter — it parses `---\nkey: val\n---` as a horizontal rule
 * + paragraph + horizontal rule, then re-emits the paragraph as collapsed H2
 * headers. That destroys the YAML on save.
 *
 * Defense: keep frontmatter as an opaque header string. Strip it before the
 * editor sees content, re-prepend it before saving. This file is the boundary.
 */

// Matches a YAML frontmatter block at the very start of a file, terminated by
// a line containing only `---`. Captures the closing fence + any trailing
// newline so the returned `body` starts cleanly with the first non-frontmatter
// character — no leading blank line surprises.
const FRONTMATTER_RE = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/;

export type FrontmatterSplit = {
  /** The full frontmatter including both `---` fences. Empty string when none. */
  frontmatter: string;
  /** Everything after the closing fence. Equals the full input when there's no frontmatter. */
  body: string;
};

export function splitFrontmatter(content: string): FrontmatterSplit {
  const m = content.match(FRONTMATTER_RE);
  if (!m) return { frontmatter: '', body: content };
  return { frontmatter: m[0], body: content.slice(m[0].length) };
}

/**
 * Re-prepend a frontmatter block to a body. If the body already starts with
 * frontmatter (e.g., the editor somehow round-tripped it), that copy is
 * replaced — the server's frontmatter is authoritative.
 */
export function prependFrontmatter(frontmatter: string, body: string): string {
  if (!frontmatter) return body;
  const { body: bodyWithoutAny } = splitFrontmatter(body);
  return frontmatter + bodyWithoutAny;
}
