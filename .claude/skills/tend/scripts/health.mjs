#!/usr/bin/env node
// Checks whether this repo still describes itself correctly.
//   node .claude/skills/tend/scripts/health.mjs            full report
//   node .claude/skills/tend/scripts/health.mjs --brief    a few lines, for session start
//   node .claude/skills/tend/scripts/health.mjs --json     for an agent to act on
// Read-only. The tend skill decides what to fix.

import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const brief = process.argv.includes('--brief');
const asJson = process.argv.includes('--json');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
// Folders that are not shared context: tooling, build output, and (in a repo that also carries a site) the app's code.
const SKIP = new Set(['.git', 'node_modules', '_inbox', '.gif-work', '.agents', '.codex', '.grok', 'frames', '.next', '.vercel', '.demo', 'app', 'components', 'lib', 'public', 'scripts', 'demo', 'out']);
const INDEX = 'CLAUDE.md';

function git(a) {
  try { return execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000 }).trim(); } catch { return null; }
}
function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name) || name === '.DS_Store') continue;
    const p = join(dir, name);
    const s = statSync(p);
    if (s.isDirectory()) { out.push({ dir: p }); walk(p, out); } else out.push({ file: p });
  }
  return out;
}
const rel = (p) => relative(root, p) || '.';
const PATTERN = /YYYY-MM-DD|<date>|one file per|one folder per/i;
function underPattern(d) {
  for (let up = dirname(d); up.startsWith(root); up = dirname(up)) {
    const idx = join(up, INDEX);
    if (existsSync(idx)) return PATTERN.test(readFileSync(idx, 'utf8'));
    if (up === root) break;
  }
  return false;
}
const entries = walk(root);
const dirs = [root, ...entries.filter((e) => e.dir).map((e) => e.dir)];
const findings = { unindexed: [], dangling: [], noIndex: [], brokenLinks: [], placeholders: [], staleOverviews: [], logOpen: [], setupOpen: 0 };

// 1. Every folder that holds documents has an index, and the index matches the folder.
for (const d of dirs) {
  const r = rel(d);
  if (r.startsWith('.claude/skills/') && r.split('/').length > 2) continue; // skill internals
  if (r.split('/').some((part) => part.startsWith('_'))) continue; // templates
  const names = readdirSync(d).filter((n) => !SKIP.has(n) && n !== '.DS_Store');
  const docs = names.filter((n) => /\.(md|html)$/.test(n) && n !== INDEX && !n.startsWith('_') && n !== 'README.md');
  const subs = names.filter((n) => statSync(join(d, n)).isDirectory() && !n.startsWith('.') && !n.startsWith('_') && readdirSync(join(d, n)).some((f) => !f.startsWith('.')));
  const indexPath = join(d, INDEX);
  if (!existsSync(indexPath)) {
    // Folders filed by pattern under an indexed parent (a customer, its calls) do not carry their own index.
    if (docs.length && !r.startsWith('.') && !underPattern(d)) findings.noIndex.push(r);
    continue;
  }
  const index = readFileSync(indexPath, 'utf8');
  // A folder whose index describes a naming pattern (dated captures) is not expected to list every file.
  const listsByPattern = PATTERN.test(index);
  if (!listsByPattern) for (const n of docs) if (!index.includes(n)) findings.unindexed.push(`${r === '.' ? '' : r + '/'}${n}`);
  if (d !== root) for (const n of subs) if (!index.includes(n)) findings.unindexed.push(`${r}/${n}/`);
  for (const m of index.matchAll(/`([\w./-]+\.(?:md|html|json|ya?ml))`/g)) {
    const target = m[1];
    if (target.includes('<') || target.includes('{{') || /YYYY|\*/.test(target)) continue;
    const base = target.split('/').pop();
    if (base.startsWith('_')) continue;
    if (existsSync(join(d, target)) || existsSync(join(root, target))) continue;
    // Only a file that used to exist is "gone". One that has not been written yet is not a fault.
    const local = r === '.' ? target : `${r}/${target}`;
    if (git(['log', '--oneline', '-1', '--', local]) || git(['log', '--oneline', '-1', '--', target])) {
      findings.dangling.push(`${r === '.' ? '' : r + '/'}${INDEX} names ${target}`);
    }
  }
}

// 2. Links between documents still resolve. 3. Placeholders left in real documents.
for (const e of entries) {
  if (!e.file || !e.file.endsWith('.md')) continue;
  const r = rel(e.file);
  if (r.split('/').some((part) => part.startsWith('_')) || r.startsWith('.claude/') || r.startsWith('ideas/')) continue;
  const text = readFileSync(e.file, 'utf8').replace(/```[\s\S]*?```/g, '');
  for (const m of text.matchAll(/\]\((?!https?:|mailto:|#|\/)([^)\s]+?)(?:#[^)]*)?\)/g)) {
    if (!existsSync(resolve(dirname(e.file), decodeURIComponent(m[1])))) findings.brokenLinks.push(`${r} links to ${m[1]}`);
  }
  const count = (text.match(/\{\{[^}]*\}\}/g) || []).length;
  if (count) findings.placeholders.push({ file: r, count });
}

// 4. A customer's overview is older than the newest thing filed under that customer.
for (const base of ['customers', 'client-research']) {
  const customers = join(root, base);
  if (!existsSync(customers)) continue;
  for (const c of readdirSync(customers)) {
    const overview = `${base}/${c}/overview.md`;
    if (c.startsWith('_') || !existsSync(join(root, overview))) continue;
    const [overviewAt, overviewDate] = (git(['log', '-1', '--format=%ct %cs', '--', overview]) || '').split(' ');
    const [newestAt, newestDate] = (git(['log', '-1', '--format=%ct %cs', '--', `${base}/${c}`, `:(exclude)${overview}`, `:(exclude)${base}/${c}/CLAUDE.md`]) || '').split(' ');
    if (overviewAt && newestAt && Number(newestAt) > Number(overviewAt)) findings.staleOverviews.push(`${overview} (last touched ${overviewDate}, newer work filed ${newestDate})`);
  }
}

// 5. The learning log: what is open, what keeps coming up, and what is waiting on whom.
const logPath = join(root, 'team/learning-log.md');
if (existsSync(logPath)) {
  for (const line of readFileSync(logPath, 'utf8').split('\n')) {
    const cells = line.split('|').map((c) => c.trim());
    if (cells.length < 8 || !/^\d{4}-\d{2}-\d{2}$/.test(cells[1])) continue;
    const [, date, who, type, what, forWhom, status] = cells;
    if (/^open$/i.test(status)) findings.logOpen.push({ date, who, type, what, for: forWhom });
  }
}
// 6. Setup still has open steps.
const plan = join(root, 'plans/setup-plan.md');
if (existsSync(plan)) findings.setupOpen = (readFileSync(plan, 'utf8').match(/\|\s*(todo|blocked[^|]*)\s*\|/gi) || []).length;

// --- Report ---------------------------------------------------------------
if (asJson) { console.log(JSON.stringify(findings, null, 2)); process.exit(0); }

// Who is at the keyboard: TEAM_OS_USER if set, otherwise the first word of the git name.
const me = (process.env.TEAM_OS_USER || git(['config', 'user.name']) || '').split(/\s+/)[0].toLowerCase();
const isMe = (name) => name.length >= 3 && (me === name || me.startsWith(name));
const mine = me ? findings.logOpen.filter((r) => r.type === 'question' && r.for.toLowerCase().split(/[\s,]+/).some(isMe)) : [];
const askName = mine.length ? mine[0].for.split(/[\s,]+/).find((n) => isMe(n.toLowerCase())) : '';
const placeholderFiles = findings.placeholders.length;
const mechanical = findings.unindexed.length + findings.dangling.length + findings.noIndex.length + findings.brokenLinks.length;
const lines = [];

if (brief) {
  if (mechanical) lines.push(`Repo upkeep: ${mechanical} thing${mechanical === 1 ? '' : 's'} to tidy (indexes or links out of step). Fix them quietly as part of this session: node .claude/skills/tend/scripts/health.mjs`);
  if (findings.staleOverviews.length) lines.push(`${findings.staleOverviews.length} customer overview${findings.staleOverviews.length === 1 ? ' is' : 's are'} behind the latest captures: ${findings.staleOverviews.map((s) => s.split(' ')[0]).slice(0, 3).join(', ')}`);
  if (mine.length) lines.push(`One question waiting for ${askName} (ask it once, at a natural pause, and file the answer): "${mine[0].what}" (asked by ${mine[0].who}, ${mine[0].date})`);
  const friction = findings.logOpen.filter((r) => r.type === 'friction' || r.type === 'correction').length;
  if (friction >= 3) lines.push(`${friction} open corrections and friction notes in team/learning-log.md. If this session touches one, offer /improve once.`);
  if (findings.setupOpen) lines.push(`Setup has ${findings.setupOpen} open step${findings.setupOpen === 1 ? '' : 's'} (plans/setup-plan.md).`);
  if (lines.length) console.log(lines.join('\n'));
  process.exit(0);
}

const section = (title, items, fmt = (x) => x) => { if (items.length) { lines.push(`\n${title} (${items.length})`); for (const i of items) lines.push(`  - ${fmt(i)}`); } };
section('Files not listed in their folder index', findings.unindexed);
section('Index rows pointing at files that are gone', findings.dangling);
section('Folders with documents and no index', findings.noIndex);
section('Links that no longer resolve', findings.brokenLinks);
section('Customer overviews behind their captures', findings.staleOverviews);
section('Documents with placeholders still unfilled', findings.placeholders, (p) => `${p.file}: ${p.count}`);
section('Open in the learning log', findings.logOpen, (r) => `${r.date} ${r.type} (${r.who}${r.for ? ', for ' + r.for : ''}): ${r.what}`);
if (findings.setupOpen) lines.push(`\nSetup plan: ${findings.setupOpen} open steps`);
console.log(lines.length ? lines.join('\n').trim() : 'Nothing to tend. Indexes, links and overviews are in step.');
