# {{Company}} shared context

{{Company}} is {{one line: what it does and for whom}}. This repo holds what the team knows, written down so people and AI agents work from the same picture. It is not the product codebase (that lives at {{app repos, cloned as siblings: ../name}}).

<!-- Run /setup to fill every {{placeholder}}, then delete this line. -->

## Team

| Person | Role | Owns here |
|---|---|---|
| {{name}} | {{role}} | {{folder or skill}} |

## Map

Every folder has a `CLAUDE.md` index. **Read the index before opening files.** Do not search blindly.

**Maintenance rule:** when you create, rename or delete a file, update that folder's `CLAUDE.md` in the same action.

**Read only what the work needs.** Search a long document and read the part that matters, not the whole file. When a question spans more than about ten files, hand the reading to the `reader` agent (`.claude/agents/reader.md`), which gathers quotes on a cheaper model, and reason over what it brings back. If your agent cannot hand work off, go through the indexes and searches first and open only the files they point to.

```
├── CLAUDE.md          # This file: who we are, the map, the rules
├── company/           # What we do, how we sound, what we decided
├── customers/         # One folder per customer: overview + call captures
├── product/           # What is live, how we describe it, brand tokens
├── comms/             # Customer-facing messages worth reusing as examples
├── team/              # People, systems, deliverables, onboarding, processes, the learning log
├── plans/             # Setup plan, context architecture, any plan worth keeping
├── ideas/             # Bank of things already built on a repo like this
├── _inbox/            # Drop zone for files to import. Not committed
├── team.yaml          # Roster for the app's @-mentions. Only used once the app is set up
├── projects/, daily/  # Only with the app: one plan per project it shows status for, and the digests it writes
├── app/               # The app's code. Not shared context: do not read it unless the work is on the app itself
└── .claude/           # skills/ (repeatable jobs) and agents/ (architect, importer, reader). Other agents reach the same skills through .agents/skills
```

## How this repo keeps itself

Nobody here is the librarian. The repo stays current because every session does these five things, without being asked and without the person having to remember. Details and scripts: `.claude/skills/tend/SKILL.md`.

1. **Start from the latest.** At the start of a session, get the team's latest changes and read what the start report says (`node .claude/skills/tend/scripts/session-start.mjs`; Claude Code runs it for you).
2. **Capture as you go.** Work done here leaves something behind in the right place, in the same action: a call becomes a capture, a decision becomes a line in `company/decisions.md` with its reason, a corrected draft becomes a rule, a new fact about a customer goes into their overview. Do not ask "should I save this?". File it and say where.
3. **Save and share when a piece of work is done.** Run `node .claude/skills/tend/scripts/autosave.mjs -m "<what changed, in plain words>"` and say one line: "Saved and shared: ...". This is standing permission; saving to this repo needs no approval. The script refuses anything that looks like a password, key or personal identifier; when it does, show the person and fix it. Private drafts go in `_inbox/`, which is never shared.
4. **Log what you learned.** Add a row to `team/learning-log.md` whenever someone corrected you, did something by hand that will come up again, asked something nobody present could answer, or hit a fact that is missing or stale.
5. **Fix what you find, ask what you cannot know.** An index or link that has drifted: fix it in passing. Something only a person knows: ask the person in front of you one question, and write the answer down under their name. If the start report holds a question for this person, ask it once at a natural pause.

When the same friction shows up three times, say so once and offer `/improve`.

## Rules

- If it matters, it is written here. A fact that lives only in someone's head or inbox does not exist for the rest of the team.
- Setup is not finished until `plans/setup-plan.md` says so. If it has open steps, mention it once per session and offer `/setup`.
- After every customer call: `/call-capture`.
- Before any customer-facing message: `/client-reply`. It drafts; a person sends.
- After a hands-on session with a user: `/user-1on1`. For a recurring update or a business review for a customer: `/client-update`.
- Someone new, or someone who wants to learn a skill: `/onboard`.
- Specs are written in the team's spec tool (for example ChatPRD), not here. This repo gives that tool its context and keeps the finished spec: see `product/CLAUDE.md`.
- Before producing anything that leaves the team, check `team/deliverables.md` for the format and the template.
- If you correct the same thing twice, put the correction in the skill or in `company/voice.md`.
- Default question for any action item: who owns this?
- **Read the discussion before you build on a document.** If the team uses the app, comment threads are stored at the end of the document, in a block that starts `<!-- TEAM_OS_COMMENTS`. Open and resolved threads both count: they hold what was argued and why it was settled. A message with an `assignee` makes the thread that person's task until it is resolved; the last one wins. Do not edit that block by hand, and when you edit the document keep the words each thread quotes.
- **The app.** The site where the team works on this repo together, recommended once the repo has content: documents with comments, a daily digest, project status pages. Its code is in `app/` and has its own `CLAUDE.md`. If someone asks for it, or asks to put the repo behind a sign-in, follow `plans/app-setup.md`.
- **Ideas bank.** `ideas/CLAUDE.md` lists things already built on a repo like this, each with the signal that says it is time. When a signal clearly shows up in the work, say so once in two lines and carry on. Build nothing from the bank unasked.
- Nothing is sent, posted or changed in another system without a person approving that action. Saving to this repo is the one exception.
- **Never commit** passwords, API keys, or customers' personal data (IDs, bank details, screening results, documents). Refer to the system of record instead.
