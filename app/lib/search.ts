/**
 * Full-text search over the repo's markdown bodies.
 *
 * Strategy: build an in-memory index of all visible .md files with a
 * 5-minute TTL. The bodies come from readAllMarkdown (GraphQL, 100 files
 * per request) rather than one files-API call per doc, so a cold instance
 * costs about twenty API requests instead of ~700 and stays well under
 * the git provider's burst limit. Subsequent searches scan the in-memory
 * index in a few ms.
 *
 * Comment blocks (comment-block YAML) are stripped so search returns
 * doc content, not discussion text.
 */

import { cached } from './cache';
import { extractCommentBlock } from './comments';
import { listTree, readAllMarkdown, readFile } from './gitlab';
import { buildNav, displayLabel, type TreeNode } from './tree';

const INDEX_TTL_MS = 5 * 60 * 1000;
const INDEX_KEY = 'search:index';
const MAX_HITS = 8;
const SNIPPET_RADIUS = 70;
// Tree and bulk read can disagree for a moment right after a commit; a
// handful of misses fall back to per-file reads, more than this means the
// bulk read is broken and we should fail loudly instead of fanning out.
const MAX_ARCHIVE_MISSES = 20;
const MIN_QUERY_LENGTH = 2;
const MAX_OCCURRENCE_COUNT = 50;

type IndexEntry = {
  path: string;
  title: string;
  body: string;
  bodyLower: string;
};

export type SearchHit = {
  path: string;
  title: string;
  snippet: string;
  occurrences: number;
};

function flattenDocs(nodes: TreeNode[]): { path: string; title: string }[] {
  const out: { path: string; title: string }[] = [];
  for (const n of nodes) {
    if (n.type === 'doc') {
      out.push({ path: n.path, title: displayLabel(n) });
    } else if (n.children) {
      out.push(...flattenDocs(n.children));
    }
  }
  return out;
}

async function buildIndex(): Promise<IndexEntry[]> {
  const [tree, files] = await Promise.all([listTree(), readAllMarkdown()]);
  const nav = buildNav(tree);
  const docs = flattenDocs(nav);

  const missing = docs.filter((d) => !files.has(d.path));
  if (missing.length > MAX_ARCHIVE_MISSES) {
    throw new Error(
      `search index: bulk read is missing ${missing.length} of ${docs.length} docs (first: ${missing[0].path})`,
    );
  }
  for (const d of missing) {
    const file = await readFile(d.path);
    if (file) files.set(d.path, file.content);
  }

  const out: IndexEntry[] = [];
  for (const d of docs) {
    const content = files.get(d.path);
    if (content === undefined) continue;
    const { body } = extractCommentBlock(content);
    out.push({
      path: d.path,
      title: d.title,
      body,
      bodyLower: body.toLowerCase(),
    });
  }
  return out;
}

async function getIndex(): Promise<IndexEntry[]> {
  return cached(INDEX_KEY, INDEX_TTL_MS, buildIndex);
}

/**
 * Build the index without running a query. Used by the SearchBar's
 * page-load warm-up so the first real search is instant.
 */
export async function warmIndex(): Promise<{ docs: number }> {
  const index = await getIndex();
  return { docs: index.length };
}

export async function searchContent(query: string): Promise<SearchHit[]> {
  const q = query.trim();
  if (q.length < MIN_QUERY_LENGTH) return [];
  const ql = q.toLowerCase();
  const index = await getIndex();

  const hits: SearchHit[] = [];
  for (const entry of index) {
    const first = entry.bodyLower.indexOf(ql);
    if (first < 0) continue;

    let occurrences = 1;
    let pos = entry.bodyLower.indexOf(ql, first + ql.length);
    while (pos >= 0 && occurrences < MAX_OCCURRENCE_COUNT) {
      occurrences++;
      pos = entry.bodyLower.indexOf(ql, pos + ql.length);
    }

    hits.push({
      path: entry.path,
      title: entry.title,
      snippet: buildSnippet(entry.body, first, ql.length),
      occurrences,
    });
  }

  hits.sort(
    (a, b) => b.occurrences - a.occurrences || a.title.localeCompare(b.title),
  );
  return hits.slice(0, MAX_HITS);
}

/**
 * Extract ~SNIPPET_RADIUS chars of context around the match, trim partial
 * words at the edges, collapse internal whitespace so multi-line markdown
 * renders as a single readable line. Match itself is preserved in original
 * case so the client can highlight it via case-insensitive search.
 */
function buildSnippet(
  body: string,
  matchOffset: number,
  matchLength: number,
): string {
  const start = Math.max(0, matchOffset - SNIPPET_RADIUS);
  const end = Math.min(body.length, matchOffset + matchLength + SNIPPET_RADIUS);
  let snippet = body.slice(start, end);

  // Trim leading partial word.
  if (start > 0) {
    const firstSpace = snippet.search(/\s/);
    if (firstSpace >= 0 && firstSpace < SNIPPET_RADIUS) {
      snippet = snippet.slice(firstSpace + 1);
    }
    snippet = '…' + snippet;
  }
  // Trim trailing partial word.
  if (end < body.length) {
    const lastSpace = snippet.search(/\s\S*$/);
    if (lastSpace > 0) snippet = snippet.slice(0, lastSpace);
    snippet = snippet + '…';
  }

  return snippet.replace(/\s+/g, ' ').trim();
}
