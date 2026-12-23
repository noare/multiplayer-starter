---
name: setup
description: The team onboarding interview for this repo. Built for several people, not one - interviews each teammate (together in a room, or each on their own machine), keeps every person's answers under their name, then merges them into one joint plan that shows where the team agrees and where it differs. Then walks the team through the plan - hosting the repo next to the app repos, connecting each system, linking the app repos for product GIFs and videos, loading voice and examples, importing documentation. Resumable. Use for "/setup", "get us started", "I'm new here, set me up", "join", "continue setup", "connect <system>". Someone joining an already set-up team who wants to learn the company or a skill uses onboard instead.
---

# Setup: everyone is interviewed, one plan comes out

This repo is only worth having if the whole team works from it. So setup never takes one person's word for how the team works. Each person is interviewed about their own work; the plan is built from all of them.

**Two rules that make this work with several people:**
- **Each person writes only their own file** during the interview: `team/people/<first-name>.md`. Nobody edits shared files at the same time, so nothing collides.
- **Shared files** (`plans/setup-plan.md`, `team/systems.md`, root `CLAUDE.md`, `company/`) are written in the merge step, by one session.

## Start of every run: work out where we are

1. Read `plans/setup-plan.md` and list `team/people/`.
2. Ask who is here right now (names). Then pick the mode:

| Situation | Mode |
|---|---|
| No plan, no people files | **Kickoff** (below). If more than one person is present, kickoff runs in **room mode** |
| A roster exists and someone present has no people file | **Join interview** for that person |
| Everyone **present** has a file, and the plan has no "Where we agree" section | **Merge** (provisional if people on the roster still lack files) |
| The plan is merged and has open steps | **Work the plan**, from the first open step this person can do |

Say in one line which mode you are in and why.

## How it should feel

Setup is the team's first hour with this repo. It should be quick, and it should give something back before it asks for more.

- **Say where we are.** Open every step with one line: the step, what they will have at the end, how long, who is needed. For example: "Step 4 of 11, about 15 minutes, Sam and me: by the end you have a GIF of your own product."
- **One thing at a time.** One batch of questions or one action, then stop. Never paste the plan or a list of upcoming steps at people.
- **Do it yourself when you can.** Ask a person only for what needs their knowledge, their account or their yes. Give the exact click or command, and say what they should see when it worked.
- **Give something back early.** After each interview, tell the person the one job of theirs this repo will take on first, and why. In solo mode, offer to do a small piece of it now, from the example they pasted: a draft of the message they write most often.
- **Show results, not status.** When a step works, open the thing it made: the reply, the GIF, the page. Say what is now possible that was not before, in one sentence. No applause.
- **When something fails,** say what happened in plain words and what you are trying next. If it needs someone who is not here, write them the message, mark the step blocked and move to one that is not.
- **Make stopping easy.** At every natural pause, say what is saved and that `/setup` carries on from here.

How to interview: batches of three or four questions, rough or dictated answers are fine, reflect back in two lines, move on. Never ask for something you can read yourself. Address people by name.

**When someone does not know:** write "not known" with the name of who would know, add it to the plan's open questions, and move on. Never stop the interview for a missing answer.

**When what a person says and what a document says disagree** (a feature status, a price, a decision): record what the person said, quote the document, list it under Differences with an owner. Do not pick, and do not use the disputed fact in anything customer-facing until the owner settles it.

## Kickoff (5 minutes, whoever starts)

Open with three lines and no more: what this will be (one place the team and its agents both work from), what the next hour holds (a short interview each, one plan, one real thing made), and that nobody has to prepare anything.

Only what is needed for others to join:
- Company name, what it does in two sentences, for whom.
- **The roster:** everyone who will work from this repo, with role. Who owns the repo (one name).
- Where the app code is hosted and the names of the app repos.

Write root `CLAUDE.md` (name, one-liner, team table; leave "Owns here" for the merge) and `team/people/CLAUDE.md` (the roster with status `not interviewed`). If the folder is not a git repository yet, run `git init`. Pricing, what the company is not, and who it talks to at customers are filled at the merge from what people said, and listed as open questions if nobody said. Then go straight into the interviews.

## The interview

Two lengths. Ask at the start how much time the group has.

- **Short form (4 to 5 minutes per person; use it in any live session of an hour or less):** only the questions marked ★. Six questions, one batch, no follow-ups unless an answer is unusable. The rest is picked up later in each person's solo run.
- **Full form (10 to 12 minutes per person):** everything in A to C.

**Room mode** (several people, one screen or one video call): go round one person at a time for sections A to C. Then do section D as a group, then save every file once (D adds to each). On a video call, ask people to paste their example into the call chat while someone else is being interviewed. Keep it moving: if someone runs long, say so and offer to finish their part later. If people disagree out loud, do not settle it; record both views under each name.

**Solo mode** (each person on their own machine, after the repo is hosted): the same sections for that one person. Before starting, read the other people files so you can ask sharper questions ("Mike said pricing answers come from you; where do you look them up?"). Do not quote one person's complaints (what takes longest, what makes them wince) to another in their words; themes only.

### A. Your work
- ★ What do you do in a normal week? What do you write, make or answer again and again?
- ★ What takes longest?
- What do you redo because the first version was wrong?
- What do people come to you for, because only you know it?
- ★ What do you have to ask someone else for, and whom?

### B. Your systems and documents
- ★ Which tools are open on your screen all day, and which of them do you administer? (Full form: for each, read, write or administer.)
- ★ Which documents do you open or get asked about every week, where does each live, and which one is wrong or out of date?
- What do you produce that leaves the team (emails, proposals, decks, reports, articles, GIFs, videos)? In which format, how often, and where does it go?

### C. Your voice and your examples
- ★ Paste one thing you wrote that you are proud of (an email, a reply, a doc). Full form: two. And what makes you wince when a colleague or an AI writes to a customer?

### D. Together (room mode: as a group; solo mode: asked of each person, merged later)
- If this worked, what would be different for the team in three months? Each person names one thing.
- What should the agent never do without a person approving? And what would you let it do on its own once you had approved the first few? (Ask each person; answers will differ.)
- For engineers present: which repo holds the frontend, is there a theme or token file, a design system, a logo file?
- Is there a tone guide, a brand guide, a pricing sheet everyone is supposed to follow? Does everyone follow the same one?
- The features customers ask about most, and for each: live, beta or planned. (People will disagree. Good; record it.)
- Which customer is most active this week, and is there a message from them waiting for an answer?
- Which product flow would you most like a GIF of? What does a good GIF look like to you; can anyone find an example?
- The address of the app as a customer sees it, and whose name goes on replies.

### Save
Write `team/people/<first-name>.md` using `team/people/_template.md`: their answers in their own words, their systems with read / write / admin, their documents with locations, their deliverables, their examples, and "asks of others". In examples, keep the names of the customer's staff the team works with; remove private individuals, addresses, account and payment details. Update that person's row in `team/people/CLAUDE.md` to `interviewed <date>`.

If people are missing, do not wait for them. Merge with who you have, and mark the plan "provisional: waiting on <names>". Absent people keep their `not interviewed` row, still appear in Hand-offs and Single points when others name them, and any question only they can answer becomes an open question with their name on it.

## Merge (one session; in room mode, on the shared screen)

Read every people file. Write, in this order:

1. **`team/systems.md`**: the union of everyone's systems. For each: who uses it, who administers it, and the most restrictive answer anyone gave on what the agent may do. If answers on that differed, it also goes under Differences.
2. **`team/deliverables.md`**: everyone's deliverables in one table, with the person who makes each.
3. **`company/overview.md`** and a first **`company/voice.md`** drafted from all the examples together. Where two people's examples pull in different directions, show both and ask the group which is the house style.
4. **`plans/setup-plan.md`** from `plans/_setup-plan-template.md`. It opens with a section no single interview could produce:

   **Where we agree / where we differ / who depends on whom**
   - **Shared jobs:** work that two or more people described. These become the first skills.
   - **Single points:** things only one person knows or can do. Count two ways: what a person says only they know, and anyone whom two or more others say they have to ask, even if that person has not been interviewed. These become the first context to write down.
   - **Hand-offs:** every "I have to ask X for Y". These show what the shared context must hold.
   - **Differences:** places where people described the same thing differently (which doc is the source, what the price is, what tone to use, what the agent may do). List each with the names. Do not resolve them. Until one is decided, the stricter view applies in practice, but it is still listed as open.

   Then: goals (each tagged with who asked), hosting decision, connections (ordered by how many people each unblocks), app repos, context to load, documentation to import, first skills (each with a named first user who is not the repo owner), ideas to revisit.

5. Read the "agree / differ" section aloud or show it, and ask the group what is wrong. This is the moment the team sees itself; give it time. For each difference ask: who decides, and by when? Write the name and date in. Fix the plan.

Mark `team/people/CLAUDE.md` with the merge date. If someone is interviewed after the merge, re-run the merge and show what changed.

### Hosting rules
- Host this repo **where the app repos already live** (same GitHub organization or GitLab group), as a private repo. One place for permissions, one login.
- On disk, each person clones it **as a sibling of the app repos** (same parent folder), so `../<app-repo>` works for everyone.
- People who will never use git still work from the hosted repo, through the Claude desktop app, asking Claude to save and share their changes. Do not fall back to a shared drive unless nobody on the team uses git at all.
- No code host yet: the one the engineers prefer; if no preference, GitHub.

## Work the plan

One step at a time. After each step update its status in `plans/setup-plan.md` (`todo` → `done`, or `blocked: <why and who>`). The app step can also end as `later` or `skipped`; neither counts as an open step. Steps marked **each person** are tracked per person in `team/people/CLAUDE.md`, because every teammate does them on their own machine. Stop cleanly when time runs out; the plan holds the state.

### 1. Host the repo (once, the owner or an engineer)
1. Make the first commit locally if there is none. Check where `origin` points (`git remote -v`). If it is the public starter this was copied from (`noare/multiplayer-starter`) or any repo the team does not own, it is not theirs to save to: rename that remote to `starter` (`git remote rename origin starter`) and carry on. The team's own private repo, created below, becomes `origin`. If the copy is a public fork, say so plainly and create a new private repo instead: this repo will hold customer context.
2. Check which CLI is present (`gh` or `glab`), whether it is signed in, and **whether that account belongs to the company's organization or group and may create repos there**. A personal account is not enough.
3. If the person at the keyboard can create it: walk through creating the private repo in the organization and pushing. Ask before running anything that creates or pushes.
4. If they cannot: write a short "send this to your admin" note (who, the exact command or clicks, the repo name, who to invite) and mark the step `blocked: <admin's name>`. Carry on with the steps that do not need hosting.
5. Invite everyone on the roster.

**For people who do not use git:** they never need its vocabulary. They say "save and share my changes" and you commit with a plain-language message, pull, and push; they say "get the latest" and you pull. If a pull conflicts, resolve it yourself when the two edits are in different places, and ask the person in plain words when they are not.

### 2. Join (each person)
Clone next to the app repos, open the folder in Claude, type `/setup`. It will see the roster, run the join interview if the person has no file, then take them through steps 3 and 4 for their own machine. End by having them make one small real change (correct a line in their own people file) and watch it get saved and shared, so they have seen the full loop once. Then offer `/onboard`: the working-here track for everyone, the business track as well if they are new to the company.

### 3. Connect the systems (shared config once, sign-in each person)
**Do not try to connect everything.** Connect the two or three systems the first shared job needs, prove them, then stop; the rest wait until a skill needs them. Budget 10 to 20 minutes per system, and expect some to need that system's admin to approve the connection first: check `team/people/` for who administers it and ask them before starting.

For each row in the plan, in order:
1. Find out how this system connects today. Prefer, in order: a built-in connector in the Claude app (Settings → Connectors), the vendor's own official MCP server, a CLI the agent can run (`gh`, `glab`, a cloud CLI). **Look it up in the vendor's and Anthropic's current documentation. Do not guess server addresses from memory.**
2. Add it once for the whole team at project scope (`claude mcp add --scope project ...`, which writes `.mcp.json` in this repo), and commit that file.
3. **Each person** then signs in as themselves in the browser flow (`/mcp` in the terminal, or the connector's Connect button in the app). Only connect a person to the systems their people file says they use. **Never ask for a password, token or key in chat, and never write one into a file in this repo.**
4. Prove it with one harmless read (list three recent items). Record in `team/systems.md` how it is connected and who to ask for access.
5. If a system has no connector, write down the fallback (export, paste, or skip) and move on. Do not build an integration during setup.

Every connection starts read-only in use. Writing to a system (sending, posting, updating records) is switched on per skill, with a person approving each action.

### 4. Link the app repos (shared config once, clone each person who needs it)
1. Add each app repo to `permissions.additionalDirectories` in `.claude/settings.json` (create the file if it does not exist) using the relative path (`../<repo>`), and commit it. Check it worked by reading one file from the app repo. If the relative path does not resolve on this machine, put the absolute path in that person's `.claude/settings.local.json` instead, which is not shared. Everyone who has the repo cloned as a sibling gets it automatically; people who do not need the code are unaffected.
2. With an engineer: read the frontend. Find the theme or token file, the component folder, the icon set, the logo. Fill `product/brand.md` with real values and paths.
3. Draft `product/features.md` from what the team said in the interview, then check it against a product overview or docs folder in the app repo if one exists, then the public site, then the routes. Mark everything `live?`, and have the people who talk to customers correct the statuses. The code can hold things that have not shipped.
4. Prove it: build the example in the `product-gif` skill, then make one real GIF of a flow chosen by whoever sends GIFs to customers today. Write what a good one looks like for this team into `product/brand.md` under "Our GIFs and videos": from their examples if anyone found some, otherwise from their reaction to this first one.

### 5. Load voice, style and examples (the group decides, one person writes)
1. If a tone or style guide exists, bring it in and reconcile it with the examples people gave. Where the guide and real practice differ, ask which wins.
2. Save the example messages to `comms/examples/` with the author's name, personal data removed, and a first line saying why each is good.
3. Finalise `company/voice.md`. Quote real phrases from several people in the before/after table, so everyone recognises themselves in it.
4. Brand files (logo SVG, fonts, deck template) go in `product/assets/`.

### 6. Bring in the existing documentation
Run the `context-import` skill. It starts from the documents people named in their interviews, so nobody is asked twice. It has the `context-architect` agent design the structure and the migration plan, has `content-importer` agents do the import on a cheaper model, then checks deliverables and formats and writes `team/how-we-work.md`. It keeps its own state.

### 7. First customer and the proof (two people, not one)
Create the folder for the most active customer from `customers/_template/`. One person runs `client-reply` on a real inbound message and corrects the draft; for every correction ask "is that a rule?" and write the rules into `company/voice.md`. Then a **second person** runs it on a different message without any briefing. If their draft already reflects the first person's corrections, the team has seen the point of the whole thing. Say so.

### 8. Build the onboarding curriculum (the owner, with the most recent joiner if there is one)
Run the `curriculum` skill. It interviews the owner about what a new person has to be able to do, maps the answers onto what is now in the repo, and lists what the team knows and has not written down. Do this after the import, not before: it needs real content to point at. Then have **one person who is not the owner** take one working-here module with `/onboard`. If they can run a skill on their own work at the end of it, the repo is ready for the rest of the team.

### 9. The app (recommended; the owner, with whoever deploys web apps)
The repo ships a site in `app/`: the documents in a browser with comments, tasks and an inbox, a daily digest and project status pages, behind the company sign-in, with Slack or email notifications that need no code. **Show it before you ask:** offer to start it here (`cd app && npm install && npm run dev`, a couple of minutes, nothing to configure) so they see their own documents in it. Recommend it, and say why in two lines: it is what lets the team work on the context together (comments, tasks, status), and it is easier than files for everyone, most of all for people who do not use a coding agent. Then one question: **"Shall we set it up now, or later?"** Say plainly what it costs: someone who can deploy a web app, an hour, an administrator for the sign-in, and a paid host plan in most cases (see step 6 of `plans/app-setup.md`).
- **Now:** follow `plans/app-setup.md` from its step 1. It keeps its own checks; mark this step `done` only when its "prove the gate" step has passed.
- **Later:** mark the step `later` with what would make it worth it (usually: people who do not work in a coding agent need a way in). Mention that `cd app && npm install && npm run dev` shows it on their own files with nothing to set up.
- **If they do not want it:** do not press. Mark it `skipped`. Offer to delete the `app/` folder and `team.yaml`; delete only on a yes.

Do not ask this before step 6 is done: the app is worth seeing once the repo has real content in it.

### 10. Keep it cheap to run (the owner, five minutes)
A repo like this gets more expensive to work in as it fills up: every question that makes an agent read forty captures is paid for on the most capable model. Three things keep that in check, and this step switches them on and shows the team where they stand.

1. Run `node .claude/skills/tend/scripts/weight.mjs` and read the result out in two lines: what every session starts with, and how small the indexes are next to the documents they stand in for. Right after setup there is usually nothing heavy; say so.
2. Say what is now in place, in plain words:
   - **The index comes first.** Every folder's index says what each file holds, so an agent opens the two files it needs and not the forty it does not.
   - **Long documents are read in parts.** In Claude Code a hook stops an agent from loading a document of more than 350 lines whole and tells it to search or read the section it needs (`read-guard.mjs`). The limit is `CONTEXT_READ_LIMIT`; set it in the `env` block of `.claude/settings.json`, or to `0` to switch the guard off.
   - **Reading across many files goes to a cheaper model.** The `reader` agent gathers the quotes; the session the person is working in draws the conclusion.
3. Ask one question: **"Is anyone here on Codex or Grok, or only Claude Code?"** The guard and the reader are Claude Code features. For anyone on another agent the same three rules hold as instructions in `CLAUDE.md` rather than something the tool enforces: say that plainly, and write who is on what into `team/systems.md`.
4. If the report lists anything heavy, add a row to `team/learning-log.md` for each item with the person who owns that folder. Do not split anything now.

The session-start report repeats the one-line version of this whenever something has grown heavy, so nobody has to remember to check.

### 11. Close
- Search for `{{` outside `_template` files and list what is still unfilled, with an owner for each. Files no step has filled yet (for example `company/decisions.md`) are listed as "fills as you go", not as gaps.
- Remove the setup comment from root `CLAUDE.md`.
- Check the repo keeps itself: the session-start report runs, a change made in this session was saved and shared without anyone asking, and `node .claude/skills/tend/scripts/health.mjs` is clean or its findings are in the learning log.
- Say how it stays current from here: every session saves what it makes, fixes what it finds, and asks one question when it needs something only a person knows. Nobody has to manage it. `/improve` is for when something keeps happening.
- End with: what works now, what each person still has to do on their own machine, what is blocked and on whom, and the open "differences" with their owners.
