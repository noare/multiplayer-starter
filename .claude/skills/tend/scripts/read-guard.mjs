#!/usr/bin/env node
// Stops an agent from loading a very long document whole when a part of it would do.
// Claude Code runs it before every Read (a PreToolUse hook in .claude/settings.json). It only ever
// looks at documents inside this repo's shared context, and a read that asks for a part of the file
// (offset or limit) always goes through.
//
//   Limit: 350 lines. Change it with CONTEXT_READ_LIMIT (for example in .claude/settings.json "env").
//   Off:   CONTEXT_READ_LIMIT=0
//
// Exit 0 lets the read happen. Exit 2 stops it and shows the agent the message below.

import { readFileSync, statSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const limit = Number(process.env.CONTEXT_READ_LIMIT ?? 350);
// Not shared context: tooling, the optional site's code, drafts, build output.
const SKIP = new Set(['.claude', '.agents', '.codex', '.grok', '.git', 'app', 'node_modules', '_inbox', '.gif-work']);
const DOCS = /\.(md|markdown|txt|csv|tsv|html?)$/i;

function allow() { process.exit(0); }

let input;
try { input = JSON.parse(readFileSync(0, 'utf8')); } catch { allow(); }
if (!Number.isFinite(limit) || limit <= 0) allow();
if (input?.tool_name && input.tool_name !== 'Read') allow();

const t = input?.tool_input ?? {};
if (!t.file_path || t.offset != null || t.limit != null) allow();

const file = resolve(input.cwd ?? root, t.file_path);
const rel = relative(root, file);
if (rel.startsWith('..') || SKIP.has(rel.split(sep)[0]) || !DOCS.test(file)) allow();

let lines = 0;
try {
  if (statSync(file).size > 20_000_000) allow(); // not a document
  lines = readFileSync(file, 'utf8').split('\n').length;
} catch { allow(); }
if (lines <= limit) allow();

process.stderr.write(
  `${rel} is ${lines} lines, over this repo's ${limit}-line limit for reading a document whole. ` +
  `Do one of these instead:\n` +
  `- Search it for what you need, then read that part (Read with offset and limit).\n` +
  `- To edit it, read the section you are changing, with offset and limit.\n` +
  `- For a question that needs the whole file, or many files, hand the reading to the reader agent ` +
  `(.claude/agents/reader.md) and work from the quotes it brings back.\n` +
  `If this file is read whole often, it is too long for one file: add a row to team/learning-log.md so the team can split it.\n`,
);
process.exit(2);
