---
name: tend
description: Keeps this repo in step with itself without anyone managing it - fixes indexes and links that have drifted, brings stale overviews up to date from the captures filed since, asks the person present the one open question only they can answer, and saves and shares the result. Also the home of the save, session-start and health scripts every agent uses here. Use for "/tend", "tidy the repo", "is anything out of date", "save and share my changes", "get the latest", "why was my work not saved", and on your own when the session-start report lists upkeep.
---

# Tend

Nobody on the team is the librarian. The repo is kept current by the work that passes through it: every session saves what it made, fixes what it finds, and asks one question when it needs something only a person knows. This skill is that upkeep, written down.

## The scripts

| Script | What it does | Runs |
|---|---|---|
| `scripts/session-start.mjs` | Gets the latest from the team, lists what changed since this person was last here, reports anything the last save could not do, prints the short health check | When a session opens. In Claude Code a hook runs it. In any other agent, run it yourself as the first step of a session |
| `scripts/autosave.mjs` | Checks the unsaved changes for things that must not go into a shared repo, saves them, gets the latest, shares | When an agent finishes a turn (a hook in Claude Code), and by you at the end of every piece of work in any agent |
| `scripts/health.mjs` | Read-only check: indexes against folders, links, overviews against captures, the learning log, the setup plan. `--brief` for a few lines, `--json` to act on | Session start, and here |
| `scripts/weight.mjs` | Read-only: what every session loads before anyone asks anything, how big the documents are next to their indexes, and which documents, indexes and folders have grown heavy. `--brief` prints one line, or nothing when all is well | Session start, setup, and here |
| `scripts/read-guard.mjs` | Stops a document of more than 350 lines from being read whole; a read of part of it always goes through. `CONTEXT_READ_LIMIT` changes the limit, `0` switches it off | Before every Read in Claude Code (a hook). Other agents follow the same rule from `CLAUDE.md` |

All of them are run from the repo root with `node .claude/skills/tend/scripts/<name>.mjs`.

## Saving: the agent's job, not the person's

At the end of a piece of work, save it with a message a teammate would understand, in plain words, naming what changed and for whom:

```
node .claude/skills/tend/scripts/autosave.mjs -m "Capture: Northgate follow-up call, overview updated"
```

Then say one line: "Saved and shared: <what>." Do not ask permission to save to this repo; that is the standing rule here. People never need git's vocabulary.

If the script says **not saved**, read why and deal with it:
- **The check found something** (a key, a password, what looks like a card or identity number): show the person the line. Remove it, or replace it with a pointer to the system that holds it. Only a person can call it a false alarm; then add the file's path to `.autosave-allow` and save again.
- **An overlap with a teammate's change**: get the latest and merge. When the two edits are in different places, resolve it yourself. When they are in the same sentence or the same table row, show both versions in plain words and ask which stands. Never drop someone's change silently.
- **Not hosted or offline**: say so once. It will share next time.

Do not save: anything in `_inbox/`, anything a person says is a private draft (put it in `_inbox/` and tell them), anything the check blocked.

## Tending

1. Run `node .claude/skills/tend/scripts/health.mjs --json`.
2. **Fix what is mechanical, without asking:**
   - A file not in its folder's index: read it, add the row (what it holds, when to read it).
   - An index row for a file that is gone: find where it went (`git log --follow`, the neighbouring folders). Repoint the row or remove it.
   - A link that no longer resolves: repoint it the same way. If the target is truly gone, say so in the text and log it.
   - A folder with documents and no index: write the index.
3. **Bring forward what is stale, from the evidence:**
   - A customer overview behind its captures: read the captures filed since, and update "Where things stand", open items, people, the tables. Change nothing that a capture does not support.
4. **Log what has grown heavy.** If `weight.mjs` lists a document over the read limit, an index too long to be a shortcut, or a folder with too many files, add a row to `team/learning-log.md` (type `gap`) with the folder's owner. Splitting is the team's call, not yours.
5. **Do not decide what needs a person.** Two documents that disagree, a price or a feature status in dispute, a placeholder only someone on the team can fill: add a row to `team/learning-log.md` (type `question` or `gap`) with the name of who would know.
6. **Ask one question.** If the learning log has an open question for the person in front of you, ask it now: one question, their answer filed where it belongs (the document it was about, or their file in `team/people/`), the row's status set to where it went. One per session. If they do not know, put the name of who would.
7. **Look for what repeats.** If three or more open rows in the log describe the same friction or the same correction, say so in two lines and offer `improve`. Once.
8. Save and share, with a message that says what was tended.
9. Report in five lines or fewer: what was fixed, what was brought forward, what is waiting on whom.

## When the session-start report lists upkeep

Do the mechanical fixes (step 2) as part of the session, alongside whatever the person asked for, and mention it in one line at the end. Do not interrupt their work for it, and do not make them ask.

## What this is not

- Not a reorganisation. Tending never moves folders or renames files. That is a decision for the team (`improve`).
- Not a rewrite. An overview is updated from captures; a document someone wrote is not edited for style.
