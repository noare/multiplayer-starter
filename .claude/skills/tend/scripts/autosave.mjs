#!/usr/bin/env node
// Saves and shares whatever is unsaved in this repo. Runs when an agent finishes
// a turn (see .claude/settings.json) and can be run by hand or by any agent:
//   node .claude/skills/tend/scripts/autosave.mjs [--check] [--no-push] [-m "message"]
// It never fails loudly: a blocked or failed save is written to .autosave-status
// (not committed), and the next session start reports it.

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, rmSync, existsSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const checkOnly = args.includes('--check');
const noPush = args.includes('--no-push');
const mIdx = args.indexOf('-m');
const givenMessage = mIdx >= 0 ? args[mIdx + 1] : null;

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../../..');
const statusFile = join(root, '.autosave-status');

function git(a, opts = {}) {
  return execFileSync('git', a, {
    cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 20000, ...opts,
  }).trim();
}
function tryGit(a, opts) { try { return git(a, opts); } catch { return null; } }
function finish(lines, code = 0) {
  if (lines.length) writeFileSync(statusFile, lines.join('\n') + '\n');
  else if (existsSync(statusFile)) rmSync(statusFile);
  if (checkOnly || process.stdout.isTTY) console.log(lines.join('\n') || 'Saved and shared. Nothing waiting.');
  process.exit(code);
}

if (tryGit(['rev-parse', '--is-inside-work-tree']) !== 'true') process.exit(0);
// A copy used for rehearsals or demos can switch saving off by keeping a file named .autosave-off at the root.
if (existsSync(join(root, '.autosave-off'))) {
  if (checkOnly || process.stdout.isTTY) console.log('Automatic saving is switched off in this copy (.autosave-off). Nothing was saved.');
  process.exit(0);
}
// Leave a merge or rebase in progress alone.
const gitDir = tryGit(['rev-parse', '--absolute-git-dir']);
if (gitDir && ['MERGE_HEAD', 'rebase-merge', 'rebase-apply'].some((f) => existsSync(join(gitDir, f)))) {
  finish(['Not saved: a merge is in progress. Ask your agent to "finish the merge".']);
}

// --- What changed ---------------------------------------------------------
// Not trimmed: the first status line can start with a space, and the path starts at column 4.
let porcelain = '';
try { porcelain = execFileSync('git', ['status', '--porcelain', '-uall'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 20000 }); } catch { /* not a repo we can read */ }
const changed = porcelain.split('\n').filter((l) => l.length > 3).map((l) => l.slice(3).replace(/^"|"$/g, '').split(' -> ').pop());

// --- The guard: things that must never be saved to a shared repo ------------
const PATTERNS = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'a private key'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'an AWS access key'],
  [/\b(sk|rk)-[A-Za-z0-9_-]{24,}\b/, 'an API key'],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}\b/, 'a GitHub token'],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}\b/, 'a Slack token'],
  [/\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\b/, 'a signed token'],
  [/\b(password|passwd|secret|api[_-]?key)\b\s*[:=]\s*["']?(?!process\.env\b)[^\s"'{}<>]{8,}/i, 'what looks like a password or key'], // code that reads a setting by name holds no value
  [/\b\d{3}-\d{2}-\d{4}\b/, 'what looks like a social security number'],
  [/\b(?:\d[ -]?){15,16}\b/, 'what looks like a card number'],
];
const TEXT = /\.(md|txt|json|ya?ml|toml|csv|tsv|html?|js|mjs|ts|sh|env)$/i;
const blocked = [];
for (const file of changed) {
  const p = join(root, file);
  if (!existsSync(p) || !statSync(p).isFile()) continue;
  if (/(^|\/)\.env\.example$/.test(file)) continue; // a list of setting names with no values
  if (/(^|\/)\.env(\.|$)/.test(file)) { blocked.push(`${file}: an environment file`); continue; }
  if (!TEXT.test(file) || statSync(p).size > 2_000_000) continue;
  // Only look at what is new in this change, not the whole file.
  const diff = tryGit(['diff', 'HEAD', '--unified=0', '--', file]);
  const added = diff ? diff.split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).join('\n') : readFileSync(p, 'utf8');
  for (const [re, what] of PATTERNS) {
    if (re.test(added)) { blocked.push(`${file}: ${what}`); break; }
  }
}

const allow = existsSync(join(root, '.autosave-allow'))
  ? readFileSync(join(root, '.autosave-allow'), 'utf8').split('\n').map((l) => l.trim()).filter(Boolean)
  : [];
const stillBlocked = blocked.filter((b) => !allow.includes(b.split(': ')[0]));
if (stillBlocked.length) {
  finish([
    'Not saved: the check found something that should not go into a shared repo.',
    ...stillBlocked.map((b) => `  - ${b}`),
    'Remove it and save again. If it is a false alarm, a person says so and the file path goes on its own line in .autosave-allow.',
  ], checkOnly ? 1 : 0);
}
if (checkOnly) finish([]);

// --- Save -----------------------------------------------------------------
const notes = [];
if (changed.length) {
  const folders = [...new Set(changed.map((f) => (f.includes('/') ? f.split('/')[0] : f)))].slice(0, 4).join(', ');
  const message = givenMessage || `Autosave: ${changed.length} file${changed.length === 1 ? '' : 's'} in ${folders}`;
  try {
    git(['add', '-A']);
    git(['commit', '-q', '-m', message]);
  } catch (e) {
    finish([`Not saved: the commit failed (${String(e.stderr || e.message).split('\n')[0]}).`]);
  }
}

// --- Share ----------------------------------------------------------------
// A fresh clone still points at the public starter. Never share a team's work there; the team's own repo comes in step 1.
const fromRemote = tryGit(['config', `branch.${tryGit(['branch', '--show-current'])}.remote`]);
const atStarter = /[/:]noare\/multiplayer-starter(\.git)?\/?$/.test(tryGit(['config', `remote.${fromRemote}.url`]) || '');
const upstream = atStarter ? null : tryGit(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']);
if (!noPush && upstream) {
  const pulled = tryGit(['pull', '--rebase', '--autostash', '-q'], { timeout: 30000 });
  if (pulled === null) {
    tryGit(['rebase', '--abort']);
    notes.push('Saved here, not shared yet: your changes and a teammate\'s touch the same lines. Ask your agent to "get the latest and sort out the overlap".');
  } else if (tryGit(['push', '-q'], { timeout: 30000 }) === null) {
    notes.push('Saved here, not shared yet: could not reach the shared repo. It will try again next time.');
  }
} else if (!upstream && changed.length && tryGit(['branch', '--show-current']) !== 'update-starter') { // that branch is private on purpose
  notes.push('Saved here. This repo is not hosted yet, so nothing is shared (see step 1 of the setup plan).');
}
finish(notes);
