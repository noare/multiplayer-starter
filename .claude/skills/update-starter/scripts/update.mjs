#!/usr/bin/env node
// Brings a team's copy up to the latest version of the starter without touching what the team wrote.
// Run it from a fresh clone of the starter, pointed at the team's repo:
//   node <starter clone>/.claude/skills/update-starter/scripts/update.mjs --repo <team repo>           look only
//   node <starter clone>/.claude/skills/update-starter/scripts/update.mjs --repo <team repo> --apply   do it, on a local branch
//
// How it decides, file by file: a file that is identical to ANY version the starter ever published was
// never changed by the team, so the new version is safe to take. A file the team changed is merged when
// the two sets of changes do not overlap, and otherwise left exactly as it is and listed.
// Documents the team changed are never written to, merged or not.

import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BRANCH = 'update-starter';
const STAMP = '.claude/starter-version';
const args = process.argv.slice(2);
const apply = args.includes('--apply');
const starter = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../../..'));
const stop = (m) => { console.error(m); process.exit(1); };
const run = (cwd, a, opts = {}) => execFileSync('git', a, { cwd, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['pipe', 'pipe', 'pipe'], ...opts });
const attempt = (cwd, a) => { try { return run(cwd, a).trim(); } catch { return null; } };

const at = args.indexOf('--repo');
const team = attempt(resolve(at >= 0 ? args[at + 1] ?? '.' : '.'), ['rev-parse', '--show-toplevel']);
if (!team) stop('That folder is not a git repository yet. Save it first (git init, then a first commit), so there is a way back.');
if (realpathSync(team) === starter) stop('This is the starter clone itself. Pass the team\'s repo: --repo <folder>.');
if (attempt(starter, ['rev-parse', '--is-shallow-repository']) !== 'false') stop('The starter clone needs its full history. Clone it again without --depth.');
if (!existsSync(join(team, '.claude/skills'))) stop('This does not look like a copy of the starter: there is no .claude/skills folder at its root.');

// The machinery: code, skills and prompts. Everything else is the team's own writing.
const isMachinery = (p) =>
  p.startsWith('app/') || p.startsWith('.claude/') ||
  ['README.md', 'AGENTS.md', 'LICENSE', '.gitignore', 'plans/app-setup.md', 'plans/_setup-plan-template.md'].includes(p);

// ---- Every version of every file the starter ever published
const commits = run(starter, ['log', '--format=%H']).trim().split('\n'); // newest first
const trees = new Map();
const published = new Map(); // path -> set of blob ids
for (const c of commits) {
  const tree = new Map();
  for (const line of run(starter, ['ls-tree', '-r', '-z', c]).split('\0').filter(Boolean)) {
    const [meta, path] = line.split('\t');
    const [mode, , blob] = meta.split(' ');
    if (mode === '120000') continue; // links are not compared
    tree.set(path, blob);
    if (!published.has(path)) published.set(path, new Set());
    published.get(path).add(blob);
  }
  trees.set(c, tree);
}
const latest = trees.get(commits[0]);

// ---- What the team has now
const here = [...published.keys()].filter((p) => { try { return lstatSync(join(team, p)).isFile(); } catch { return false; } });
const ids = here.length ? run(team, ['hash-object', '--stdin-paths'], { input: here.join('\n') + '\n' }).trim().split('\n') : [];
const mine = new Map(here.map((p, i) => [p, ids[i]]));
// And everything it ever had: this shows the version it started from, and what was removed on purpose.
const had = new Map([...mine].map(([p, b]) => [p, new Set([b])]));
for (const m of (attempt(team, ['-c', 'log.showRoot=true', 'log', '--format=', '--raw', '--no-abbrev', '--no-renames', '-z']) ?? '').matchAll(/:\d+ \d+ [0-9a-f]+ ([0-9a-f]+) [A-Z]\0([^\0]+)\0?/g)) {
  if (/^0+$/.test(m[1])) continue;
  if (!had.has(m[2])) had.set(m[2], new Set());
  had.get(m[2]).add(m[1]);
}

// ---- Which version the copy came from: the one recorded by the last update, else the closest match
function closest() {
  const score = (c) => { let n = 0; for (const [p, b] of trees.get(c)) n += had.get(p)?.has(b) ? 1 : -0.001; return n; };
  return commits.map((c) => [score(c), c]).reduce((a, b) => (b[0] > a[0] ? b : a))[1];
}
const stamped = existsSync(join(team, STAMP)) ? readFileSync(join(team, STAMP), 'utf8').trim() : '';
const base = trees.has(stamped) ? stamped : closest();
const from = trees.get(base);

// ---- Decide
const work = mkdtempSync(join(tmpdir(), 'starter-update-'));
const blobTo = (blob, file) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, blob ? execFileSync('git', ['cat-file', 'blob', blob], { cwd: starter, maxBuffer: 1 << 28 }) : ''); return file; };
// The app or a skill that was removed whole stays out, new files included.
const unit = (p) => (p.startsWith('app/') ? 'app/' : /^\.claude\/skills\/[^/]+\//.exec(p)?.[0]);
const removedWhole = (p) => { const u = unit(p); return Boolean(u) && !existsSync(join(team, u)) && [...had.keys()].some((h) => h.startsWith(u)); };
const plan = { take: [], add: [], drop: [], merge: [], combine: [], yours: [], leftOut: [] };

for (const [path, blob] of latest) {
  const now = mine.get(path);
  if (now === blob) continue;
  if (!now) {
    if (existsSync(join(team, path))) plan.yours.push(path); // something else is there, such as a link
    else if (from.has(path) || had.has(path) || removedWhole(path)) plan.leftOut.push(path); // they had it and removed it
    else plan.add.push(path);
    continue;
  }
  if (published.get(path).has(now)) { plan.take.push(path); continue; }
  if (from.get(path) === blob) continue; // only the team changed it
  if (!isMachinery(path)) { plan.yours.push(path); continue; }
  if (path.endsWith('package-lock.json')) { plan.take.push(path); continue; } // npm install settles it
  const ours = join(work, 'yours', path), old = blobTo(from.get(path), join(work, 'before', path)), next = blobTo(blob, join(work, 'new', path));
  mkdirSync(dirname(ours), { recursive: true });
  copyFileSync(join(team, path), ours);
  const m = spawnSync('git', ['merge-file', '-p', ours, old, next], { maxBuffer: 1 << 28 });
  let clean = m.status === 0;
  if (clean && path.endsWith('.json')) { try { JSON.parse(m.stdout.toString()); } catch { clean = false; } }
  if (clean) { const f = join(work, 'merged', path); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, m.stdout); plan.merge.push(path); }
  else plan.combine.push(path);
}
for (const [path, versions] of published) {
  if (latest.has(path) || !mine.has(path) || !isMachinery(path)) continue;
  if (versions.has(mine.get(path))) plan.drop.push(path);
}
for (const path of plan.yours) { blobTo(from.get(path), join(work, 'before', path)); blobTo(latest.get(path), join(work, 'new', path)); }

// ---- Do it, on a branch that is never shared by itself
const was = attempt(team, ['branch', '--show-current']);
const changes = plan.take.length + plan.add.length + plan.drop.length + plan.merge.length;
const upToDate = !changes && !plan.combine.length && base === commits[0];
if (apply && !upToDate) {
  if (run(team, ['status', '--porcelain', '--', '.', ':!.autosave-status']).trim()) stop('There is unsaved work in the repo. Save it first, then run this again. Nothing was changed.');
  if (!attempt(team, ['rev-parse', '--verify', 'HEAD'])) stop('The repo has no first commit yet. Save it first. Nothing was changed.');
  if (attempt(team, ['rev-parse', '--verify', `refs/heads/${BRANCH}`])) stop(`A branch called ${BRANCH} is already there, from an update that was not finished. Finish or remove that one first. Nothing was changed.`);
  run(team, ['switch', '-q', '--no-track', '-c', BRANCH]);
  for (const p of [...plan.take, ...plan.add]) blobTo(latest.get(p), join(team, p));
  for (const p of plan.merge) copyFileSync(join(work, 'merged', p), join(team, p));
  for (const p of plan.drop) rmSync(join(team, p));
  // Codex reaches the skills through this link. Copies older than it do not have one.
  if (!existsSync(join(team, '.agents')) && !had.has('.agents/skills')) {
    try { mkdirSync(join(team, '.agents')); symlinkSync('../.claude/skills', join(team, '.agents/skills'), 'dir'); } catch { /* Windows without symlinks: see the README */ }
  }
  writeFileSync(join(team, STAMP), commits[0] + '\n');
}

// ---- Say it
const day = (c) => run(starter, ['log', '-1', '--format=%ad', '--date=short', c]).trim();
const list = (title, paths, all = true) => {
  if (!paths.length) return;
  console.log(`\n${title} (${paths.length})`);
  if (all) for (const p of paths) console.log(`  ${p}`);
  else { const n = {}; for (const p of paths) { const k = p.split('/').slice(0, p.startsWith('.claude/skills/') ? 3 : 2).join('/'); n[k] = (n[k] ?? 0) + 1; } for (const [k, v] of Object.entries(n)) console.log(`  ${k}${v > 1 ? `: ${v} files` : ''}`); }
};
if (upToDate) { console.log(`Up to date with the starter (${day(base)}).`); if (!plan.yours.length) rmSync(work, { recursive: true }); process.exit(0); }
console.log(`Your copy: starter of ${day(base)}. Latest: ${day(commits[0])}.`);
if (base !== commits[0]) console.log(`\nWhat is new since then\n${run(starter, ['log', '--reverse', '--format=  - %s', `${base}..${commits[0]}`]).trimEnd()}`);
list('Safe to replace: nobody here changed these', plan.take, false);
list('New files', plan.add, false);
list('No longer part of the starter, and unchanged here: removed', plan.drop);
list('Changed by you and by the starter, merged without overlap: check them', plan.merge);
list('Changed by you and by the starter in the same place: LEFT AS YOURS, combine by hand', plan.combine);
list('Your documents, NOT TOUCHED. The starter\'s version also changed: see if you want any of it', plan.yours);
list('Removed by you earlier: left out', plan.leftOut, false);
if (plan.merge.length || plan.combine.length || plan.yours.length) console.log(`\nTo compare, for each file: ${work}/before (starter, old) and ${work}/new (starter, latest).`);
console.log(apply ? `\nDone, on the local branch "${BRANCH}". Nothing is shared. You were on "${was}".` : '\nThis was a look only. Nothing was changed. Add --apply to do it.');
