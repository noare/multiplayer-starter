---
name: update-starter
description: Brings a team's own copy of this repo up to the latest version of the public starter (app, skills, scripts, prompts) without touching what the team wrote. Works out which files the team changed, merges those, tries everything on a private branch, and shares only after a person has looked. Use for "/update-starter", "update the starter", "get the new version of the app", "is there a newer version of this". Not for getting teammates' changes; that is "get the latest" (tend).
---

# Update from the starter

Whatever the team wrote stays as it is. What moves is the machinery (`app/`, `.claude/`, the README, the setup prompts) and the blank templates and indexes nobody has written in. One person does this for the whole team; everyone else receives it the next time they open the repo.

Tell the person at the start: about ten minutes, their documents are not touched, and nothing reaches the team until they say so.

## 1. Is it worth it here?

If root `CLAUDE.md` still says `{{Company}}` and `team/people/` holds nobody, setup never really started. Say that a fresh copy is quicker, and let them choose.

## 2. Save, then look

1. Save and share what is here (`node .claude/skills/tend/scripts/autosave.mjs -m "Before updating from the starter"`) and check that `git status` is clean and you are on the team's main branch, up to date. If something could not be saved, sort that out first.
2. Clone the starter, with its full history, to a temporary folder **outside** this repo, unless you are already reading this from such a clone: `git clone https://github.com/noare/multiplayer-starter <temp>/starter`.
3. Run the look. It changes nothing: `node <temp>/starter/.claude/skills/update-starter/scripts/update.mjs --repo .` Always run the script from the clone, never this repo's own copy: the clone holds the versions it compares with.
4. Tell the person in five lines or fewer what is new for them, what was changed on both sides, and whether the app is live (`team/systems.md`). Ask: **"Shall I try it, on a private branch?"**

## 3. Do it on a branch

Run the same command with `--apply`. It moves to a local branch named `update-starter`. That matters: this repo saves and shares by itself when an agent finishes a turn, and this branch is the one place where that does not reach the team. **Stay on it, and do not push it, until step 5.**

Then work through what it lists:

- **Merged without overlap:** read each result. Two changes can sit in different lines and still contradict each other.
- **Left as yours, combine by hand:** the file is still the team's version. Compare it with `before` and `new` in the folder the script names, and bring in what the starter changed while keeping what the team changed. If both cannot be true, show the person the two versions in plain words and ask.
- **Your documents, not touched:** see what the starter changed between `before` and `new`. Mention only what matters, such as a new rule in root `CLAUDE.md`. Add it only on a yes.
- **Removed by you earlier:** leave it out.

## 4. Check it

1. If there is an `app/` folder: in it, `npm install`, `npm test`, `npm run typecheck`, `npm run build`. Fix what the update broke. If something already failed before the update, say so.
2. `node .claude/skills/tend/scripts/health.mjs`: nothing new compared with before.
3. `git diff --stat <main branch> -- . ':!app' ':!.claude'` should list only the README, the setup prompts, and templates or indexes that came with the starter and nobody here had written in. Nothing the team wrote, unless the person agreed to it.
4. If they use the app, start it (`npm run dev`) and have them open a document they know, with its comments. Wait for them to say it looks right.
5. Compare `app/.env.example` with the version before. List any new setting by name and what it switches on. New connections stay off until someone fills them in. Never ask for a value in chat.

## 5. Share it

Ask in one question, naming the consequence: **"Share this with the team?"** and, if the app is live, **"This also puts the new version of the site live."** Only on a yes:

1. Save what is left on the branch: `git add -A`, then `git commit`.
2. `git switch <main branch>`, `git pull`, `git merge --no-ff update-starter -m "Updated from the starter"`, `git push`.
3. `git branch -d update-starter`, and delete the temporary folders.
4. If the app is live, check that the new version came up and still asks for a sign-in.

**On a no:** save the branch as above, `git switch <main branch>`, and leave it there or remove it (`git branch -D update-starter`), whichever they want. The team never saw it.

**To undo it later:** `git revert -m 1 <the merge>`, and push.

## 6. Close

Say in five lines or fewer: what is new and where to try it first, what was kept as theirs, any setting that switches on something new, and that teammates who run the app on their own machine need `npm install` once.
