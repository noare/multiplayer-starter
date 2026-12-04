import type { GitLabTreeEntry } from './gitlab';
import { cfg } from '@/lib/config';

export type TreeNode = {
  name: string;
  path: string;
  type: 'tree' | 'doc';
  children?: TreeNode[];
};

const SECTION_LABELS: Record<string, string> = Object.fromEntries(
  cfg.content.navSections.map((s) => [s.folder, s.label]),
);

// App code, tooling and the daily digests (surfaced on the home page) stay out of the nav.
const EXCLUDED_DIRS = new Set(['.git', '.next', '.vercel', '.claude', 'node_modules']);
// Configured folders are matched at the top level only, so a team folder such as product/app is still shown.
const EXCLUDED_TOP = new Set([...cfg.content.excludedDirs, cfg.content.dailyDir]);
const EXCLUDED_FILES = new Set(['CLAUDE.md', 'AGENTS.md', 'BACKLOG.md', '.gitignore', 'README.md']);

/**
 * Decide whether a tree entry should appear in the nav.
 * We hide infrastructure files and only surface .md content.
 */
function isVisible(entry: GitLabTreeEntry): boolean {
  const segments = entry.path.split('/');
  if (EXCLUDED_TOP.has(segments[0]) || segments.some((s) => EXCLUDED_DIRS.has(s) || s.startsWith('.'))) return false;
  if (entry.type === 'tree') return true;
  if (!entry.name.endsWith('.md')) return false;
  if (EXCLUDED_FILES.has(entry.name)) return false;
  return true;
}

function titleFromName(name: string): string {
  const stem = name.replace(/\.md$/, '');
  if (SECTION_LABELS[stem]) return SECTION_LABELS[stem];
  return stem
    .split(/[-_]/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

/**
 * Build a hierarchical nav tree from the provider's flat path list.
 */
export function buildNav(entries: GitLabTreeEntry[]): TreeNode[] {
  const visible = entries.filter(isVisible);

  const root: TreeNode = { name: '', path: '', type: 'tree', children: [] };

  function ensureFolder(parts: string[]): TreeNode {
    let cursor = root;
    let acc = '';
    for (const part of parts) {
      acc = acc ? `${acc}/${part}` : part;
      cursor.children ??= [];
      let next = cursor.children.find((c) => c.type === 'tree' && c.name === part);
      if (!next) {
        next = { name: part, path: acc, type: 'tree', children: [] };
        cursor.children.push(next);
      }
      cursor = next;
    }
    return cursor;
  }

  for (const entry of visible) {
    const parts = entry.path.split('/');
    if (entry.type === 'tree') {
      ensureFolder(parts);
    } else {
      const parentParts = parts.slice(0, -1);
      const parent = parentParts.length ? ensureFolder(parentParts) : root;
      parent.children ??= [];
      parent.children.push({
        name: entry.name,
        path: entry.path,
        type: 'doc',
      });
    }
  }

  return sortTree(root.children ?? []);
}

/**
 * Recursively check whether a node has any doc descendants.
 * A folder containing only empty sub-folders returns false.
 */
export function hasDocs(node: TreeNode): boolean {
  if (node.type === 'doc') return true;
  return (node.children ?? []).some(hasDocs);
}

function sortTree(nodes: TreeNode[]): TreeNode[] {
  return nodes
    .map((n) => ({
      ...n,
      children: n.children ? sortTree(n.children) : undefined,
    }))
    .sort((a, b) => {
      // Folders before docs at each level
      if (a.type !== b.type) return a.type === 'tree' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
}

export function displayLabel(node: TreeNode): string {
  return titleFromName(node.name);
}

export function displayLabelFromName(name: string): string {
  return titleFromName(name);
}

/**
 * Walk a built nav tree to find the folder node at `path` (slash-joined).
 * Returns null if the path doesn't resolve to a folder.
 */
export function findFolder(nodes: TreeNode[], path: string): TreeNode | null {
  if (!path) return { name: '', path: '', type: 'tree', children: nodes };
  const parts = path.split('/');
  let cursor: TreeNode | undefined = nodes.find(
    (n) => n.type === 'tree' && n.name === parts[0],
  );
  for (let i = 1; i < parts.length && cursor; i++) {
    cursor = cursor.children?.find(
      (n) => n.type === 'tree' && n.name === parts[i],
    );
  }
  return cursor ?? null;
}
