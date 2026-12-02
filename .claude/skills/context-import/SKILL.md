---
name: context-import
description: Bring the team's existing documentation into this repo. Interviews each function on the docs they rely on daily, collects them by upload or by pointing at where they live, has a planning agent design the repo structure and a migration plan, then has a cheaper importer agent pull, convert and file the content. Ends by writing the team's guide to working with the repo and checking that ongoing deliverables and their file formats are supported. Called by /setup; also use for "import our docs", "bring in <source>", "re-sync <source>", "/context-import".
---

# Context import

Five stages. State lives in three files in `plans/`: `source-inventory.md`, `context-architecture.md`, `import-log.md`. **Read them first on every run** and continue from where they stop.

Model use is deliberate: you (the main session) interview and review; the `context-architect` agent designs on a strong model; the `content-importer` agent does the volume on a cheap one. Do not import in the main session.

**In an agent that does not have these two named agents** (the files are `.claude/agents/context-architect.md` and `.claude/agents/content-importer.md`): read the file and hand it, word for word, to a subagent as its instructions, on a strong model for the architect and a cheap one for the importers. If the agent has no subagents at all, do the architect's part yourself from its file, get the plan approved, then do the import one batch at a time from the importer's file.

## Stage 1: What do you rely on?

**Start from what people already said.** Read every file in `team/people/`: each lists the documents that person relies on and what they produce. Build the first draft of the inventory from those, then ask only about the gaps below, and ask the person who owns that function, by name. Where two people named different documents as the source for the same thing, record both and flag it.

Go function by function. Skip functions the team does not have. For each, ask: which documents do you open or get asked about every week, and which do you wish existed?

| Function | Prompts |
|---|---|
| Engineering | Architecture notes, runbooks, API docs, ADRs or RFCs, onboarding for a new engineer, incident write-ups |
| Product | Roadmap, specs, research, feature list, release notes, metrics definitions |
| Support and success | Help center, macros and saved replies, FAQ, escalation rules, onboarding guides for customers |
| Commercial | Pricing and discount rules, proposal and contract templates, pitch deck, objection handling, competitor notes, case studies |
| Marketing | Brand guide, messaging, website copy, launch checklists |
| Operations, legal, finance | Policies, compliance commitments, vendor list, anything a customer-facing answer must not contradict |

For each document or collection capture: what it is, who owns it, how current it is, how often it changes, and who would notice if it were wrong.

Then ask about **deliverables**: what does the team produce on a regular basis (proposals, decks, reports, release notes, help articles, emails, GIFs and videos, spreadsheets)? For each: the format the recipient needs (Google Doc, Word, PDF, PowerPoint, Sheets, HTML, GIF, MP4), where it has to end up, how often, and whether a template exists. Write these to `team/deliverables.md`.

## Stage 2: Where does it live?

For every item, get one of:
- **Uploaded:** the user drops files into `_inbox/` (not committed).
- **Pointed to:** a connected system (see `team/systems.md`), a folder path on this machine, a repo, or a URL.

If a source needs a connection that is not set up, go back to `/setup` step 3.2 for that system, then return. Open each source enough to confirm you can read it and to count what is there.

Write `plans/source-inventory.md`: one row per source with function, owner, location, format, rough size, freshness, change rate, sensitivity (does it hold personal data, contracts, credentials?), and access status.

## Stage 3: Architect

Launch the `context-architect` agent. Give it: `plans/source-inventory.md`, `plans/setup-plan.md`, `team/systems.md`, `team/deliverables.md`, `.claude/skills/CLAUDE.md`, the current folder tree, and three or four sample documents from different sources. Before launching it, list the linked app repos and any folders people pointed at, and check the inventory against what is really there; sources people forgot to mention are common.

It returns `plans/context-architecture.md`: the folder structure, what each index says, and a manifest with one decision per source. Review it yourself before showing it:
- Does every goal in the setup plan have the context it needs?
- Is anything imported that should only be referenced (fast-changing, sensitive, or owned by a system)?
- Is the root `CLAUDE.md` still short?

Show the user the structure as a tree and the manifest as a table. Ask what is wrong. Have the architect revise. **Do not start importing without a yes.**

## Stage 4: Import

Create the folders and empty indexes from the approved architecture. Then launch `content-importer` agents, one per manifest batch. Batches that write to different folders may run in parallel; two importers never write to the same folder.

Each importer gets: its batch rows, the target folder, the file conventions from the architecture doc, and the sensitivity rules. It returns a short report. After each batch:
- Append the report to `plans/import-log.md`.
- Spot-check three imported files against their originals. If the checks fail, fix the instruction and re-run that batch rather than patching files by hand.
- Mark the batch done in the manifest.

Anything the importer flagged (personal data, contradictions between sources, unreadable files, duplicates) goes to the user as one list at the end, with a suggested call for each.

## Stage 5: Deliverables, sync, and the guide

1. **Deliverables.** For each row in `team/deliverables.md`, confirm the path works end to end: the context it draws on is now in the repo, the output format can be produced (check which document, spreadsheet, slide and PDF skills or connectors are available in this setup; if one is missing, say so and write the gap in the file), and the destination system is connected with the right permission. Make one real deliverable as proof.
2. **Sync.** For every source marked `mirror` in the manifest, write the rule into `team/systems.md`: what is pulled, how often, by which command, and who owns it. Offer to schedule the re-sync; otherwise it is "run `/context-import re-sync <source>`". For every source marked `reference`, make sure the pointer is in the right index.
3. **The guide.** Write `team/how-we-work.md` for this team specifically: where things are, the five or six things people will do daily and what to type for each, what gets written back and by which skill, how to add a doc, how to share changes, what never goes in the repo. One page. Then walk the user through it with one live example per person in the room.
4. Update root `CLAUDE.md` (map, rules) and every folder index. Search for folders without an index.

## Rules for all stages

- **Decide per source: import, mirror or reference.** Import what is stable and the team owns (voice, pricing rules, architecture notes). Mirror what changes but must be read often (help center, feature list). Reference what is live data or sensitive (CRM records, contracts, customer personal data, tickets).
- Every imported file carries frontmatter: `source`, `source_url`, `owner`, `imported`, `sync` (`once`, `mirror` or `reference`).
- Convert to markdown. Keep an original binary only when the layout is the content (a template, a signed form) and put it in an `assets/` folder beside the markdown.
- No credentials, no customer personal data. If a document mixes useful content with personal data, import the content and drop the data.
- When two sources disagree, do not pick. List the conflict for the owner.
- Do not import everything. A document nobody has opened in a year is listed in the manifest as `skip` with the reason.
