# Ideas bank

Built and run by Noa Reikhav on a product team's shared-context repo. Each entry: what it is, what it needs, the smallest first version, and what was learned. Read an entry only when its signal in `CLAUDE.md` has come up.

A general rule that held across all of them: **a skill or a file first, a page later, an integration last.** Most of these delivered most of their value as a skill writing a markdown file, before any interface existed.

**Four of these now come ready-made.** The docs site with comments, the mentions inbox, the daily digest and the command center are in the app that goes with this starter: https://github.com/noare/multiplayer-app. To put it on this repo, follow `plans/app-setup.md`. The entries below still say what each one is and the smallest version to try first.

---

## Docs site with comments
**What.** The repo doubles as a small website: every markdown file renders as a page that teammates read, edit and comment on in the browser, signing in with their work account. Comments anchor to a passage, like in a docs tool, but are stored in a hidden block at the end of the same markdown file. Resolved threads stay, marked resolved.
**Why it matters.** The discussion becomes context. An agent asked to extend a doc sees what was debated and what was turned down. A teammate in month three sees why, not only what.
**Needs.** A web framework deployed from the repo, work-account sign-in, a git token for the site to commit edits.
**Smallest version.** No site. A convention: decisions and objections go in a "Discussion" section at the bottom of the doc, and the root `CLAUDE.md` tells agents to read it before building on the doc.
**Learned.** Non-technical adoption depended on this more than on anything else. Keep resolved threads in the file; history alone is not read.

## Mentions inbox
**What.** A page listing every open thread that mentions you, across all docs, split into "needs attention" and "handled", with a chat DM on mention.
**Needs.** The docs site with comments.
**Smallest version.** A skill: "what is waiting on me?" that scans docs for open questions carrying your name.

## Daily digest
**What.** Each night an agent reads the day's commits and open threads and writes a short "what changed" file. The site shows yesterday's on the home page with a 30-day activity strip.
**Needs.** A scheduled job, a model key, a team that commits daily.
**Smallest version.** A skill run by hand on Monday: summarize last week's commits into one page.
**Learned.** Only meaningful doc changes belong in it. A quiet day should say "quiet day".

## Weekly recap
**What.** A Friday skill that turns the week's commits into a short post for chat, in a fixed format.
**Smallest version.** That skill. It is already small.

## Command center
**What.** One page per active customer or project. People write and rank the plan in a markdown table. An hourly agent reads the tracker and chat and derives each item's state (in progress, next, stuck and on whom, done) with the evidence linked. Adds a change feed, flags, and a customer comms calendar showing what was sent, what is due and what is late.
**Rule.** It is a reflective surface. If the page is wrong, fix the source, never the page.
**Needs.** Tracker and chat connections, a scheduled job, a page to show it.
**Smallest version.** A `plan.md` per customer with a ranked table and a comms log, plus a skill "where does <customer> stand?" that reads the tracker through its connector and answers with evidence. No page, no schedule.
**Learned.** The ranked plan written by a person is the valuable part; derived state without it is noise. Human overrides need a note and a date.

## Project playbooks
**What.** For each type of project, the phases, the checklist per phase and the exit line. Each project's plan points at its playbook, so progress is visible and nothing is skipped.
**Smallest version.** One markdown file per project type, written after the second time you run it.

## Product telemetry dashboard
**What.** One place for product usage across sources: daily per-customer snapshots pulled from the warehouse or from exports, stored as files in the repo, with dashboards on top and a written recap an agent can read. Definitions of every metric live next to the data.
**Needs.** Read access to analytics or the database, a metric definitions file, a scheduled pull.
**Smallest version.** `analytics/metrics.md` (each metric, its definition, its query) plus a skill "how did <customer> use us this week?" that runs the queries through the connector and writes a snapshot file. Add a page once the same questions are asked weekly.
**Learned.** Write the definitions before the dashboard. Snapshots as files mean the agent can compare weeks without querying again.

## Conversation or session explorer
**What.** A browsable list of real user sessions with tags, and an automatic judge that marks good use cases against a written rubric. Feeds a weekly "good use cases" list.
**Needs.** Session data, a rubric, care with personal data.
**Smallest version.** A weekly skill that samples twenty sessions, judges them against the rubric and writes a one-page read.

## Prompt library
**What.** A searchable library of prompts that work, each with its category, the customer segment it suits, what data it needs and why it works. Sales and success copy from it; customers get it as a starter set.
**Needs.** A JSON or markdown file; a page if customers will see it.
**Smallest version.** One markdown table in `product/`, added to whenever someone says "try asking it this".

## Onboarding tutor
**Installed here** as `/curriculum` (builds the modules from an interview) and `/onboard` (teaches them). What it grows into: role-specific tracks, a manager's view across joiners, modules for partners and contractors.
**Learned.** Because it reads the live repo it never goes stale, and it is the best test of whether the repo is any good. A curriculum nobody on the team was asked about does not get used.

## Spec hand-off
**What.** Specs are written and reviewed in a tool built for that (ChatPRD, or whatever the team uses). This repo does the two things that tool cannot: it supplies the evidence (customer captures, decisions and their reasons, what is live) before the spec is written, and it keeps the finished spec next to that evidence afterwards, so the next spec and the next teammate start from it.
**Smallest version.** A `product/specs/` folder with an index, a line in `team/deliverables.md` saying where specs are written and that the export lands here, and a habit: before writing, ask this repo "what do we know about <topic>, with sources" and paste the answer into the spec tool as context.
**Next size up.** Connect the spec tool (ChatPRD has an MCP server) so the agent can pull the finished spec in and push the evidence pack out.
**Not this.** A spec-writing skill here. It would be a worse copy of a tool that already exists.

## Decision log and strategy queue
**What.** `company/decisions.md` exists here already. The queue adds a standing list of open strategic questions, a weekly research digest on the top one, and a fixed weekly slot that forces one decision.
**Smallest version.** A `queue.md` with five questions, an owner and a decide-by date each.

## Customer-facing weekly report
**What.** A two-stage skill for a recurring customer update: first the numbers and a recommended message, which a person approves; then the send-ready email and a deck outline.
**Needs.** Usage data and the customer's folder.
**Learned.** The pause between stages is the point. Never draft the email before a person has agreed what the message is.

## Release and announcement emails
**What.** A skill that drafts the customer email for a release from the feature list and the changelog, in the house voice, with a product GIF.
**Smallest version.** `client-reply` plus `product-gif`, chained by hand.

## Materials tracker
**What.** A markdown table of every sales and marketing asset with owner, due date and stage (draft, v1, branded), shown as an editable board.
**Smallest version.** The table.

## Planning board
**What.** A markdown table per theme: item, what engineering gets, owner, when, status. Rendered as a filterable board.
**Smallest version.** The table.

## Visual pages
**What.** Fenced blocks in markdown (stats, bars, cards, steps, callouts) that render as designed components, and standalone HTML pages committed next to a doc for anything bespoke.
**Smallest version.** A skill that turns a doc into one self-contained HTML page for sharing.

## Meeting prep
**What.** A skill that pulls the customer's folder, open tickets and last messages into a one-page prep before a call.
**Smallest version.** That skill. It needs only `customers/`.

## Competitive file
**What.** One file per competitor, refreshed by a skill from the week's signal, with how we answer each.
**Smallest version.** One file for the competitor that came up last.

## Leader's assistant
**What.** A private layer for the founder or an executive, separate from the team repo: calendar and inbox triage, a weekly plan, commitments made and owed, 1:1 prep, a decision log.
**Needs.** A separate private repo. Personal and people matters never go in the team repo.
**Smallest version.** A private folder with a backlog, a goals file and a "what should I focus on today" skill.
