/**
 * Customer data model: data layer.
 *
 * The model's source of truth is a markdown doc (cfg.content.dataModelDoc),
 * edited like any other doc (site editor, commits). This module reads it
 * through the git provider and parses it into a typed structure for the
 * /data-model view. The parser is deliberately tolerant: `###` sections under
 * "The master table" become categories, columns are matched by header name
 * (not position), and a bold line between two tables names a sub-group. So the
 * team can add rows, reorder columns or add a category without touching code.
 *
 * It also holds the one write the view makes: flipping a row's Day 1 cell.
 */

import { cfg } from '@/lib/config';
import { stripCommentBlock } from '@/lib/comments';
import { readFile } from '@/lib/git';

export const DATA_MODEL_DOC_PATH = cfg.content.dataModelDoc;

export type Day1 = 'Must' | 'Recommended';

export type ModelRecord = {
  /** Stable anchor slug: `${categoryNumber}-${slug of the line-item name}`. */
  id: string;
  /** The raw, unstripped Line item cell: the match key for row-level writes (the Day 1 flip). */
  rawLineItem: string;
  /** The line-item name (text before the first " - " in the cell). */
  name: string;
  /** The definition sentence (text after the first " - "), may be empty. */
  definition: string;
  /** Customer types the row applies to, as written ("All", or a comma list). */
  appliesTo: string;
  /** Where the data lives at the customer before your product. */
  systemOfRecord: string;
  /** The module or setting it lands in ("Not brought in" is a value). */
  heldIn: string;
  /** "Must" (in place before go-live) or "Recommended" (brought in when the customer reaches for it). */
  day1: string;
  acquireAtOnboarding: string;
  endState: string;
  specialHandling: string;
  refresh: string;
};

export type ModelSubgroup = {
  /** Empty string when the category has a single unnamed table. */
  title: string;
  records: ModelRecord[];
};

export type ModelCategory = {
  number: number;
  name: string;
  /** The status marker after the dash in the heading, e.g. "verified" or "initial mapping, verify with ...". */
  statusNote: string;
  verified: boolean;
  /** Prose lines between the heading and the first table. */
  intro: string[];
  subgroups: ModelSubgroup[];
  recordCount: number;
};

export type CategoryIndexRow = {
  number: number;
  category: string;
  appliesTo: string;
  lineItems: string;
  askedBy: string;
};

export type FieldDef = { field: string; answers: string };

export type AcquisitionMethod = {
  method: string;
  whoActs: string;
  howItWorks: string;
  ask: string;
  freshness: string;
};

/** One bullet of the "What changes by customer type" section: `- **Agencies** - a short model ...`. */
export type FirmTypeNote = { firmType: string; text: string };

export type DataModel = {
  title: string;
  statusLine: string;
  whatThisIs: string;
  derives: string[];
  notThisDoc: string;
  references: string;
  fieldDefs: FieldDef[];
  /** Prose after the field-definitions table in section 1 (the standing rules). */
  howToReadNotes: string[];
  /** Section 2, prose before the methods table. */
  methodsIntro: string[];
  acquisitionMethods: AcquisitionMethod[];
  /** Section 2, prose after the methods table. */
  methodsNotes: string[];
  categoriesIntro: string[];
  categoryIndex: CategoryIndexRow[];
  categoriesOutro: string[];
  firmTypeNotes: FirmTypeNote[];
  masterIntro: string[];
  categories: ModelCategory[];
  openQuestions: string[];
  /** Trailing italic line of the open-questions section, if present. */
  standingNote: string;
};

// ───────────────────────────── markdown helpers ─────────────────────────────

function splitRow(line: string): string[] {
  return line
    .replace(/^\s*\|/, '')
    .replace(/\|\s*$/, '')
    .split('|')
    .map((c) => c.trim());
}

function isTableLine(line: string): boolean {
  return /^\s*\|.*\|\s*$/.test(line);
}

function isSeparatorRow(cells: string[]): boolean {
  return cells.every((c) => /^:?-{3,}:?$/.test(c));
}

function columnIndex(header: string[], ...names: string[]): number {
  const lower = header.map((h) => h.toLowerCase());
  for (const name of names) {
    const i = lower.findIndex((h) => h.includes(name));
    if (i !== -1) return i;
  }
  return -1;
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .split(/\s+/)
    .slice(0, 7)
    .join('-');
}

function stripMd(text: string): string {
  return text.replace(/\*\*/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
}

/** Split a line-item cell into name + definition on the first " - ". */
function splitNameDefinition(cell: string): { name: string; definition: string } {
  const clean = cell.trim();
  const idx = clean.indexOf(' - ');
  if (idx === -1) return { name: clean, definition: '' };
  return { name: clean.slice(0, idx).trim(), definition: clean.slice(idx + 3).trim() };
}

/** Where each known column sits in a record table's header row (-1 when absent). */
function recordColumns(header: string[]) {
  return {
    lineItem: columnIndex(header, 'line item'),
    appliesTo: columnIndex(header, 'applies'),
    systemOfRecord: columnIndex(header, 'system of record', 'lives today'),
    heldIn: columnIndex(header, 'held in', 'held at', 'lands in'),
    day1: columnIndex(header, 'day 1', 'day one'),
    acquire: columnIndex(header, 'onboarding', 'acquire'),
    endState: columnIndex(header, 'end state'),
    special: columnIndex(header, 'special'),
    refresh: columnIndex(header, 'refresh'),
  };
}

function parseRecordTable(lines: string[], categoryNumber: number, usedIds: Set<string>): ModelRecord[] {
  const rows = lines.map(splitRow).filter((cells) => !isSeparatorRow(cells));
  if (rows.length < 2) return [];
  const col = recordColumns(rows[0]);
  if (col.lineItem === -1) return [];
  const records: ModelRecord[] = [];
  for (const cells of rows.slice(1)) {
    const at = (i: number) => (i >= 0 && i < cells.length ? cells[i] : '');
    const raw = at(col.lineItem);
    if (!raw) continue;
    const { name, definition } = splitNameDefinition(stripMd(raw));
    let id = `${categoryNumber}-${slugify(name)}`;
    while (usedIds.has(id)) id = `${id}-x`;
    usedIds.add(id);
    records.push({
      id,
      rawLineItem: raw,
      name,
      definition,
      appliesTo: at(col.appliesTo),
      systemOfRecord: at(col.systemOfRecord),
      heldIn: at(col.heldIn),
      day1: at(col.day1),
      acquireAtOnboarding: at(col.acquire),
      endState: at(col.endState),
      specialHandling: at(col.special),
      refresh: at(col.refresh),
    });
  }
  return records;
}

function parseCategoryIndex(lines: string[]): CategoryIndexRow[] {
  const rows = lines.map(splitRow).filter((cells) => !isSeparatorRow(cells));
  if (rows.length < 2) return [];
  const header = rows[0];
  const num = columnIndex(header, '#');
  const cat = columnIndex(header, 'category');
  const applies = columnIndex(header, 'applies');
  const items = columnIndex(header, 'line items');
  const asked = columnIndex(header, 'asked');
  const out: CategoryIndexRow[] = [];
  for (const cells of rows.slice(1)) {
    const at = (i: number) => (i >= 0 && i < cells.length ? cells[i] : '');
    const n = Number.parseInt(at(num), 10);
    if (Number.isNaN(n)) continue;
    out.push({ number: n, category: at(cat), appliesTo: at(applies), lineItems: at(items), askedBy: at(asked) });
  }
  return out;
}

function parseFieldDefs(lines: string[]): FieldDef[] {
  const rows = lines.map(splitRow).filter((cells) => !isSeparatorRow(cells));
  return rows.slice(1).map((cells) => ({ field: cells[0] ?? '', answers: cells[1] ?? '' }));
}

function parseMethodsTable(lines: string[]): AcquisitionMethod[] {
  const rows = lines.map(splitRow).filter((cells) => !isSeparatorRow(cells));
  if (rows.length < 2) return [];
  const header = rows[0];
  const col = {
    method: columnIndex(header, 'method'),
    whoActs: columnIndex(header, 'who'),
    howItWorks: columnIndex(header, 'how it works'),
    ask: columnIndex(header, 'ask'),
    freshness: columnIndex(header, 'fresh'),
  };
  if (col.method === -1) return [];
  return rows.slice(1).map((cells) => {
    const at = (i: number) => (i >= 0 && i < cells.length ? cells[i] : '');
    return { method: at(col.method), whoActs: at(col.whoActs), howItWorks: at(col.howItWorks), ask: at(col.ask), freshness: at(col.freshness) };
  });
}

/** Heading shape: `### 7 · Purchase orders and deliveries - initial mapping, verify with ...` */
function parseCategoryHeading(text: string): { number: number; name: string; statusNote: string } | null {
  const m = text.match(/^(\d+)\s*[·.]\s*(.*)$/);
  if (!m) return null;
  const number = Number.parseInt(m[1], 10);
  const rest = m[2].trim();
  const dash = rest.indexOf(' - ');
  if (dash === -1) return { number, name: rest, statusNote: '' };
  return { number, name: rest.slice(0, dash).trim(), statusNote: rest.slice(dash + 3).trim() };
}

// ───────────────────────────── parse ─────────────────────────────

export function parseDataModel(markdown: string): DataModel {
  const md = stripCommentBlock(markdown);
  const lines = md.split('\n');

  const model: DataModel = {
    title: 'Customer data model',
    statusLine: '',
    whatThisIs: '',
    derives: [],
    notThisDoc: '',
    references: '',
    fieldDefs: [],
    howToReadNotes: [],
    methodsIntro: [],
    acquisitionMethods: [],
    methodsNotes: [],
    categoriesIntro: [],
    categoryIndex: [],
    categoriesOutro: [],
    firmTypeNotes: [],
    masterIntro: [],
    categories: [],
    openQuestions: [],
    standingNote: '',
  };

  type Zone = 'header' | 'howToRead' | 'methods' | 'categories' | 'firmTypes' | 'master' | 'questions' | 'other';
  let zone: Zone = 'header';
  let currentCategory: ModelCategory | null = null;
  let pendingSubgroup = '';
  let tableBuffer: string[] = [];
  let indexTableParsed = false;
  let fieldTableParsed = false;
  let methodsTableParsed = false;
  const usedIds = new Set<string>();

  const flushTable = () => {
    if (tableBuffer.length === 0) return;
    const buffer = tableBuffer;
    tableBuffer = [];
    if (zone === 'howToRead' && !fieldTableParsed) {
      model.fieldDefs = parseFieldDefs(buffer);
      fieldTableParsed = true;
      return;
    }
    if (zone === 'methods' && !methodsTableParsed) {
      model.acquisitionMethods = parseMethodsTable(buffer);
      methodsTableParsed = true;
      return;
    }
    if (zone === 'categories' && !indexTableParsed) {
      model.categoryIndex = parseCategoryIndex(buffer);
      indexTableParsed = true;
      return;
    }
    if (zone === 'master' && currentCategory) {
      const records = parseRecordTable(buffer, currentCategory.number, usedIds);
      if (records.length > 0) {
        currentCategory.subgroups.push({ title: pendingSubgroup, records });
        currentCategory.recordCount += records.length;
      }
      pendingSubgroup = '';
    }
  };

  for (const raw of lines) {
    if (isTableLine(raw)) {
      tableBuffer.push(raw);
      continue;
    }
    flushTable();
    const line = raw.trim();

    const h2 = line.match(/^##\s+(.*)/);
    if (h2) {
      currentCategory = null;
      const t = h2[1].toLowerCase();
      if (t.includes('how to read')) zone = 'howToRead';
      else if (t.includes('how we bring') || t.includes('acquisition')) zone = 'methods';
      else if (t.includes('categories')) zone = 'categories';
      else if (t.includes('customer type') || t.includes('firm type')) zone = 'firmTypes';
      else if (t.includes('master table')) zone = 'master';
      else if (t.includes('open questions')) zone = 'questions';
      else zone = 'other';
      continue;
    }

    const h3 = line.match(/^###\s+(.*)/);
    if (h3 && zone === 'master') {
      const parsed = parseCategoryHeading(h3[1].trim());
      if (parsed) {
        currentCategory = { ...parsed, verified: /^verified/i.test(parsed.statusNote), intro: [], subgroups: [], recordCount: 0 };
        model.categories.push(currentCategory);
        pendingSubgroup = '';
      }
      continue;
    }

    const h1 = line.match(/^#\s+(.*)/);
    if (h1) {
      model.title = h1[1].trim();
      continue;
    }
    if (!line || /^---+$/.test(line)) continue;

    if (zone === 'header') {
      if (line.startsWith('**Status:**')) model.statusLine = line.replace('**Status:**', '').trim();
      else if (line.startsWith('**What this is:**')) model.whatThisIs = line.replace('**What this is:**', '').trim();
      else if (line.startsWith('**Not this doc:**')) model.notThisDoc = line.replace('**Not this doc:**', '').trim();
      else if (line.startsWith('**References:**')) model.references = line.replace('**References:**', '').trim();
      else {
        const numbered = line.match(/^\d+\.\s+(.*)/);
        if (numbered) model.derives.push(numbered[1].trim());
      }
      continue;
    }
    if (zone === 'howToRead') {
      if (fieldTableParsed) model.howToReadNotes.push(line);
      continue;
    }
    if (zone === 'methods') {
      if (methodsTableParsed) model.methodsNotes.push(line);
      else model.methodsIntro.push(line);
      continue;
    }
    if (zone === 'categories') {
      if (indexTableParsed) model.categoriesOutro.push(line);
      else model.categoriesIntro.push(line);
      continue;
    }
    if (zone === 'firmTypes') {
      const bullet = line.match(/^[-*]\s+\*\*([^*]+)\*\*\s*(?:-\s*)?(.*)/);
      if (bullet) model.firmTypeNotes.push({ firmType: bullet[1].trim(), text: bullet[2].trim() });
      continue;
    }
    if (zone === 'master') {
      const bold = line.match(/^\*\*([^*]+)\*\*$/);
      if (bold && currentCategory) {
        pendingSubgroup = bold[1].trim();
        continue;
      }
      if (currentCategory && currentCategory.subgroups.length === 0) currentCategory.intro.push(line);
      else if (!currentCategory) model.masterIntro.push(line);
      continue;
    }
    if (zone === 'questions') {
      const numbered = line.match(/^\d+\.\s+(.*)/);
      if (numbered) model.openQuestions.push(numbered[1].trim());
      else if (/^\*[^*].*\*$/.test(line)) model.standingNote = line.replace(/^\*/, '').replace(/\*$/, '').trim();
      continue;
    }
  }
  flushTable();

  return model;
}

/** Read the doc through the git provider (the content folder on disk when no provider token is set). */
export async function loadDataModel(): Promise<DataModel | null> {
  try {
    const file = await readFile(DATA_MODEL_DOC_PATH);
    if (!file) return null;
    return parseDataModel(file.content);
  } catch {
    return null;
  }
}

// ───────────────────────────── the one write ─────────────────────────────

/**
 * Set one master-table row's Day 1 cell. The row is found by its raw Line item
 * cell, which is unique across the doc, inside a table whose header has both a
 * "Line item" and a "Day 1" column; nothing else about the row or the doc
 * changes. Throws "row not found uniquely" when the doc has moved on.
 */
export function setDay1(markdown: string, rawLineItem: string, to: Day1): string {
  const lines = markdown.split('\n');
  let col: { lineItem: number; day1: number; width: number } | null = null;
  const hits: Array<{ line: number; day1: number }> = [];
  for (let i = 0; i < lines.length; i++) {
    if (!isTableLine(lines[i])) {
      col = null;
      continue;
    }
    const cells = splitRow(lines[i]);
    if (!col) {
      // First line of a table is its header.
      const c = recordColumns(cells);
      col = { lineItem: c.lineItem, day1: c.day1, width: cells.length };
      continue;
    }
    if (col.lineItem === -1 || col.day1 === -1 || isSeparatorRow(cells)) continue;
    if (cells.length === col.width && cells[col.lineItem] === rawLineItem) hits.push({ line: i, day1: col.day1 });
  }
  if (hits.length !== 1) throw new Error(`row not found uniquely (${hits.length} matches): reload and retry`);
  const cells = splitRow(lines[hits[0].line]);
  cells[hits[0].day1] = to;
  lines[hits[0].line] = '| ' + cells.join(' | ') + ' |';
  return lines.join('\n');
}
