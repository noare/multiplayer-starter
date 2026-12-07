# Instructions for agents

This repo's instructions are in `CLAUDE.md`, in this folder. Read it now and follow it; it applies to every agent, whatever its name. Every folder has its own `CLAUDE.md` index: read the index before opening files in that folder.

- Skills are in `.claude/skills/` (also reachable as `.agents/skills/`). The list is `.claude/skills/CLAUDE.md`.
- If your agent does not run this repo's hooks, do by hand what they do: run `node .claude/skills/tend/scripts/session-start.mjs` at the start of a session, and `node .claude/skills/tend/scripts/autosave.mjs -m "<what changed>"` when a piece of work is finished.
- In Claude Code a hook also stops a document of more than 350 lines from being read whole. No other agent enforces that, so keep to it yourself: search first, read the part you need, and use a cheaper model for reading across many files if your agent has one.
