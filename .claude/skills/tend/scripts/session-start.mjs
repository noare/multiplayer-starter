#!/usr/bin/env node
// Runs when a session opens in this repo (see .claude/settings.json), and can be run
// by any agent as its first step: node .claude/skills/tend/scripts/session-start.mjs
// Gets the latest from the team, says what changed, reports anything the last save
// could not do, and prints the short health check. Prints nothing when there is nothing to say.

import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../../..');
function git(a, timeout = 15000) {
  try { return execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout }).trim(); } catch { return null; }
}
const out = [];
const savingOff = existsSync(join(root, '.autosave-off'));
if (!savingOff && git(['rev-parse', '--is-inside-work-tree']) === 'true') {
  const before = git(['rev-parse', 'HEAD']);
  // A fresh clone still points at the public starter, which is not the team: nothing to get or share there yet.
  const fromRemote = git(['config', `branch.${git(['branch', '--show-current'])}.remote`]);
  const atStarter = /[/:]noare\/multiplayer-starter(\.git)?\/?$/.test(git(['config', `remote.${fromRemote}.url`]) || '');
  const upstream = atStarter ? null : git(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']);
  if (upstream) {
    if (git(['pull', '--rebase', '--autostash', '-q'], 30000) === null) {
      git(['rebase', '--abort']);
      out.push('Could not get the latest from the team (offline, or an overlap with your unsaved work). Working from what is here.');
    }
    const after = git(['rev-parse', 'HEAD']);
    if (before && after && before !== after) {
      const log = (git(['log', '--format=%an: %s', `${before}..${after}`]) || '').split('\n').filter(Boolean);
      const files = (git(['diff', '--name-only', before, after]) || '').split('\n').filter(Boolean);
      out.push(`Since you were last here, ${log.length} change${log.length === 1 ? '' : 's'} from the team across ${files.length} file${files.length === 1 ? '' : 's'}:`);
      for (const l of log.slice(0, 6)) out.push(`  - ${l}`);
      if (log.length > 6) out.push(`  - and ${log.length - 6} more (git log)`);
    }
    const ahead = git(['rev-list', '--count', '@{u}..HEAD']);
    if (ahead && ahead !== '0') out.push(`${ahead} saved change${ahead === '1' ? ' is' : 's are'} not shared with the team yet. Share them now: node .claude/skills/tend/scripts/autosave.mjs`);
  }
}
const status = join(root, '.autosave-status');
if (existsSync(status)) out.push(readFileSync(status, 'utf8').trim());
try {
  const health = execFileSync('node', [join(here, 'health.mjs'), '--brief'], { cwd: root, encoding: 'utf8', timeout: 20000 }).trim();
  if (health) out.push(health);
  const weight = execFileSync('node', [join(here, 'weight.mjs'), '--brief'], { cwd: root, encoding: 'utf8', timeout: 20000 }).trim();
  if (weight) out.push(weight);
} catch { /* the check is a convenience; never block a session on it */ }
if (out.length) console.log(out.join('\n'));
