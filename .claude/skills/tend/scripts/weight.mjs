#!/usr/bin/env node
// What does this repo cost an agent to work in? Read-only, no model calls.
//   node .claude/skills/tend/scripts/weight.mjs            full report
//   node .claude/skills/tend/scripts/weight.mjs --brief    one line, or nothing when all is well
//   node .claude/skills/tend/scripts/weight.mjs --json     for an agent to act on
// Sizes are estimates: about four characters to a token. Good enough to see what is heavy.

import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const brief = process.argv.includes('--brief');
const asJson = process.argv.includes('--json');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const READ_LIMIT = Number(process.env.CONTEXT_READ_LIMIT ?? 350) || 350;
const LIMITS = { always: 4000, index: 120, folder: 40 }; // tokens loaded every session; lines in an index; documents in one folder
const SKIP = new Set(['.git', 'node_modules', '_inbox', '.gif-work', '.claude', '.agents', '.codex', '.grok', '.next', '.vercel', 'app']);
const DOCS = /\.(md|markdown|txt|csv|tsv|html?)$/i;
const INDEX = 'CLAUDE.md';

const tok = (chars) => Math.round(chars / 4);
const read = (p) => { try { return readFileSync(p, 'utf8'); } catch { return ''; } };
const rel = (p) => relative(root, p) || '.';
const n = (x) => x.toLocaleString('en-US');

// 1. What every session loads before anyone asks anything.
const always = [];
for (const f of ['CLAUDE.md', 'AGENTS.md']) if (existsSync(join(root, f))) always.push({ what: f, tokens: tok(read(join(root, f)).length) });
const skillsDir = join(root, '.claude/skills');
let skills = 0, descChars = 0;
if (existsSync(skillsDir)) for (const s of readdirSync(skillsDir)) {
  const m = read(join(skillsDir, s, 'SKILL.md')).match(/^---\n([\s\S]*?)\n---/);
  if (!m) continue;
  skills++;
  descChars += (m[1].match(/^name:.*$/m)?.[0].length ?? 0) + (m[1].match(/^description:.*$/m)?.[0].length ?? 0);
}
if (skills) always.push({ what: `${skills} skill descriptions`, tokens: tok(descChars) });
const alwaysTotal = always.reduce((a, b) => a + b.tokens, 0);

// 2. The shared context itself: documents, and the indexes that stand in for them.
const docs = [], indexes = [], folders = new Map();
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name) || name === '.DS_Store') continue;
    const p = join(dir, name);
    const s = statSync(p);
    if (s.isDirectory()) { walk(p); continue; }
    if (!DOCS.test(name) || s.size > 20_000_000) continue;
    const text = read(p);
    const row = { file: rel(p), lines: text.split('\n').length, tokens: tok(text.length) };
    if (name === INDEX) indexes.push(row);
    else { docs.push(row); folders.set(rel(dir), (folders.get(rel(dir)) ?? 0) + 1); }
  }
})(root);
const docTokens = docs.reduce((a, b) => a + b.tokens, 0);
const indexTokens = indexes.reduce((a, b) => a + b.tokens, 0);

// 3. What is heavy.
const longDocs = docs.filter((d) => d.lines > READ_LIMIT).sort((a, b) => b.lines - a.lines);
const longIndexes = indexes.filter((i) => i.file !== INDEX && i.lines > LIMITS.index).sort((a, b) => b.lines - a.lines);
const bigFolders = [...folders].filter(([, c]) => c > LIMITS.folder).map(([folder, count]) => ({ folder, count })).sort((a, b) => b.count - a.count);
const alwaysHeavy = alwaysTotal > LIMITS.always;
const findings = longDocs.length + longIndexes.length + bigFolders.length + (alwaysHeavy ? 1 : 0);

const out = {
  everySession: { tokens: alwaysTotal, parts: always, over: alwaysHeavy, limit: LIMITS.always },
  context: { documents: docs.length, documentTokens: docTokens, indexes: indexes.length, indexTokens },
  readLimit: READ_LIMIT, longDocuments: longDocs, longIndexes, bigFolders, findings,
};

if (asJson) { console.log(JSON.stringify(out, null, 2)); process.exit(0); }
if (brief) {
  if (findings) console.log(`Weight: ${[
    alwaysHeavy && `every session starts with ~${n(alwaysTotal)} tokens of instructions`,
    longDocs.length && `${longDocs.length} document${longDocs.length > 1 ? 's' : ''} over ${READ_LIMIT} lines`,
    longIndexes.length && `${longIndexes.length} index${longIndexes.length > 1 ? 'es' : ''} over ${LIMITS.index} lines`,
    bigFolders.length && `${bigFolders.length} folder${bigFolders.length > 1 ? 's' : ''} with more than ${LIMITS.folder} documents`,
  ].filter(Boolean).join('; ')}. Details: node .claude/skills/tend/scripts/weight.mjs`);
  process.exit(0);
}

console.log('What this repo costs an agent to work in (estimates, about four characters to a token)\n');
console.log(`Every session starts with about ${n(alwaysTotal)} tokens${alwaysHeavy ? `  <- over ${n(LIMITS.always)}: move detail out of the root file into the folder indexes` : ''}`);
for (const a of always) console.log(`  ${String(n(a.tokens)).padStart(7)}  ${a.what}`);
console.log(`\nThe shared context: ${n(docs.length)} documents, about ${n(docTokens)} tokens if an agent read all of it.`);
console.log(`The ${indexes.length} indexes that stand in for it: about ${n(indexTokens)} tokens${docTokens > indexTokens && indexTokens ? ` (${Math.round((indexTokens / docTokens) * 100)}% of the whole)` : ''}.`);
console.log(`\nDocuments over ${READ_LIMIT} lines (an agent is stopped from reading these whole): ${longDocs.length || 'none'}`);
for (const d of longDocs.slice(0, 15)) console.log(`  ${String(d.lines).padStart(6)} lines  ${d.file}`);
console.log(`\nIndexes over ${LIMITS.index} lines (an index this long is no longer a shortcut): ${longIndexes.length || 'none'}`);
for (const i of longIndexes.slice(0, 15)) console.log(`  ${String(i.lines).padStart(6)} lines  ${i.file}`);
console.log(`\nFolders with more than ${LIMITS.folder} documents (questions across these go to the reader agent): ${bigFolders.length || 'none'}`);
for (const f of bigFolders.slice(0, 15)) console.log(`  ${String(f.count).padStart(6)} files  ${f.folder}`);
console.log(findings ? '\nNothing here is fixed by this script. Splitting a document or a folder is the team\'s call: log it in team/learning-log.md.' : '\nNothing heavy. The indexes are doing their job.');
