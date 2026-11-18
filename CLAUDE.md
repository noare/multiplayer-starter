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

```
├── CLAUDE.md          # This file: who we are, the map, the rules
├── company/           # What we do, how we sound, what we decided
├── customers/         # One folder per customer: overview + call captures
├── product/           # What is live, how we describe it, brand tokens
├── comms/             # Customer-facing messages worth reusing as examples
├── team/              # Systems we use, deliverables we produce, how we work here
├── plans/             # Setup plan, context architecture, any plan worth keeping
├── ideas/             # Bank of things already built on a repo like this
├── _inbox/            # Drop zone for files to import. Not committed
└── .claude/           # skills/ (repeatable jobs) and agents/ (architect, importer)
```

## Rules

- If it matters, it is written here. A fact that lives only in someone's head or inbox does not exist for the rest of the team.
- Setup is not finished until `plans/setup-plan.md` says so. If it has open steps, mention it once per session and offer `/setup`.
- After every customer call: `/call-capture`.
- Before any customer-facing message: `/client-reply`. It drafts; a person sends.
- Before producing anything that leaves the team, check `team/deliverables.md` for the format and the template.
- If you correct the same thing twice, put the correction in the skill or in `company/voice.md`.
- Default question for any action item: who owns this?
- **Ideas bank.** `ideas/CLAUDE.md` lists things already built on a repo like this, each with the signal that says it is time. When a signal clearly shows up in the work, say so once in two lines and carry on. Build nothing from the bank unasked.
- Nothing is sent, posted or changed in another system without a person approving that action.
- **Never commit** passwords, API keys, or customers' personal data (IDs, bank details, screening results, documents). Refer to the system of record instead.
