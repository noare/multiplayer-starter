# Skills and agents index

Skills are docs. Open `<name>/SKILL.md`, edit it, save. When you add or remove a skill or an agent, update this page.

How to run one: in Claude Code and Grok, type `/<name>`. In Codex, type `$<name>`. In any agent, say what you want in plain words ("capture this call") and it picks the skill.

## Getting started and getting people in

| Skill | Run it when | Reads | Writes |
|---|---|---|---|
| `setup` | First, by everyone: each teammate is interviewed, then answers are merged. Again until the plan is done, and whenever someone joins | Each person's answers, `team/people/`, `plans/setup-plan.md` | `team/people/<name>.md` per person, then the merged plan, root `CLAUDE.md`, `company/`, `team/systems.md`, `product/brand.md`, connections |
| `context-import` | During setup, and whenever a new doc source appears | Uploaded files in `_inbox/`, connected systems | `plans/source-inventory.md`, the imported content, `team/deliverables.md`, `team/how-we-work.md` |
| `curriculum` | Once the repo has real content, by the owner; again to refresh | Interviews with the owner, the latest joiner and a manager; every folder index; the skills index | `team/onboarding/modules.md`, `interviews.md`, the gap list in the learning log |
| `onboard` | A new person starts; anyone wants to learn the repo or a skill | `team/onboarding/modules.md` and the live documents it points at | The person's progress file; open questions and drift in the learning log |

## The work

| Skill | Run it when | Reads | Writes |
|---|---|---|---|
| `call-capture` | After every customer call | Transcript or notes | `customers/<name>/calls/`, the customer's `overview.md` |
| `user-1on1` | After a hands-on session with one user, or a small group session | Transcript or notes, the customer's overview, the last session capture | `customers/<name>/sessions/`, the customer's `overview.md` |
| `client-update` | A recurring update to a customer's sponsors, or a business review | The customer's overview, calls, sessions, a usage source, the last update | Stage 1 in chat; then a draft in `customers/<name>/updates/`. Nothing is sent |
| `client-reply` | Any customer-facing message | `company/voice.md`, `product/features.md`, the customer's folder, `comms/examples/` | A draft. Nothing is sent |
| `product-gif` | An email, deck or help article needs to show a flow moving | `product/brand.md`, `product/features.md`, the app's frontend code | A GIF and an MP4 |

## Keeping it alive

| Skill | Run it when | Reads | Writes |
|---|---|---|---|
| `tend` | On its own at session start and end; by hand for "tidy the repo" or "why was my work not saved" | The health check, the learning log, git | Fixed indexes and links, overviews brought forward, one answered question, a saved and shared repo |
| `improve` | Something keeps happening; or the learning log shows the same friction three times | The learning log, people files, git history, deliverables, the ideas bank | `team/processes/<name>.md`, then the smallest fix: a rule, template, skill, check, page or connection |
| `update-starter` | The public starter has something new you want | The starter, compared with this repo file by file | The app, skills and scripts, on a private branch until a person says share. Never the team's documents |

Not here on purpose: a spec-writing skill. Specs are written in the team's spec tool; see `product/CLAUDE.md`.

## Scripts (`tend/scripts/`)

| Script | Use |
|---|---|
| `session-start.mjs` | Gets the latest, lists what the team changed, prints the short health check. A hook runs it in Claude Code; other agents run it as the first step |
| `autosave.mjs` | `[-m "message"] [--check] [--no-push]`. Checks unsaved changes for secrets and personal identifiers, saves, gets the latest, shares. A hook runs it in Claude Code when a turn ends |
| `health.mjs` | `[--brief] [--json]`. Read-only: indexes against folders, links, overviews against captures, the learning log, the setup plan |
| `weight.mjs` | `[--brief] [--json]`. Read-only: what every session loads, documents against their indexes, and what has grown heavy |
| `read-guard.mjs` | A hook in Claude Code: stops a document over 350 lines from being read whole. `CONTEXT_READ_LIMIT` sets the limit |

## Agents (`.claude/agents/`)

| Agent | Model | Job |
|---|---|---|
| `context-architect` | strong | Designs the repo structure and the migration manifest. Plans only |
| `content-importer` | cheap | Imports one manifest batch: pull, convert to markdown, file, index |
| `reader` | cheap | Reads many files for one narrow question and hands back quotes with their sources. The caller concludes |

In an agent without these, `context-import` says how to do the same work, and reading across many files starts from the indexes and a search.
