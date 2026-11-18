# Shared context starter

A repo that gives a team one shared memory and a set of skills that run on it. Content and skills only: no app, no server. Plain files that people and AI agents both read and write.

By Noa Reikhav. Inspired by Hannah Stulberg's Team OS.

## The idea in three lines

1. **One shared context.** What the team knows about the company, the product and each customer lives in one place, in plain files, with an index in every folder so an agent can find things without reading everything.
2. **Skills sit on top of it.** A skill is a recurring job written down once (reply to a customer, capture a call, make a product GIF). Anyone runs it and gets the same shape of output, because it reads the same context.
3. **Every use feeds it back.** Captures and corrections are written back to the repo, so the tenth reply is better than the first.

## Just want to see it work? A product GIF in ten minutes

1. Put this folder next to your app's frontend repo (same parent folder).
2. Open this folder in Claude Code and type: `/product-gif quick` (or "make a quick GIF of the sign-up flow").

It checks what is installed, finds your app repo, reads your real colors and components, offers three flows, and builds a looping GIF and an MP4. Needs Node 22+, Google Chrome and ffmpeg; it tells you the one command to run if something is missing.

## Start

Open this folder in Claude Code (terminal or the desktop app) and type `/setup`.

`/setup` is a team interview, not a form one person fills in. It interviews each teammate about their own work (round the room on one screen, or each person on their own machine), keeps every answer under that person's name in `team/people/`, and merges them into one plan that opens with where the team agrees, where it differs, and who depends on whom. Anyone who joins later types `/setup` and gets the same interview. Then it works through the plan with you:

1. **Host the repo** next to your app repos (GitHub or GitLab).
2. **Connect your systems** one by one, each person signing in as themselves.
3. **Link the app repos**, so product GIFs and videos are built from your real UI.
4. **Load voice, style guides and examples.**
5. **Bring in your existing documentation** (`/context-import`): a planning agent designs the structure, a cheaper agent does the importing, and you get a one-page guide to working with the result.
6. **Prove it** with one real customer reply and one real product GIF.

The first sitting (interviews, the merged plan and one proof) takes about an hour. Hosting, connections and the documentation import take a few more hours spread over the following days, some of it needing whoever administers each system. The plan lives in `plans/setup-plan.md` and `/setup` picks up where it stopped.

## What is in the box

| Path | What it holds |
|---|---|
| `CLAUDE.md` | The map. Loaded every session, so it stays short |
| `company/` | What we do, how we sound, what we decided and why |
| `customers/` | One folder per customer: an overview that stays current, plus call captures |
| `product/` | What is live and how we describe it; brand tokens; where the UI code lives |
| `comms/examples/` | Real messages that went well. The reply skill learns from these |
| `team/` | Systems and how each is connected, deliverables and their formats, how we work here |
| `plans/` | The setup plan, the context architecture, the import log |
| `ideas/` | A bank of things already built on a repo like this (command center, telemetry dashboard, prompt library, onboarding tutor and more), each with the signal that says it is time. The agent suggests one when it sees the need |
| `.claude/skills/` | `setup`, `context-import`, `client-reply`, `call-capture`, `product-gif` |
| `.claude/agents/` | `context-architect` (plans the structure), `content-importer` (does the volume on a cheap model) |

## Add your own skill

Do the job once with Claude, by hand, until the result is right. Then say: "turn what we just did into a skill in `.claude/skills/`". Run it on a second case. Whatever you had to correct goes into the skill. A skill earns its place after the job has been done by hand two or three times, not before.

## Requirements

- Claude Code (terminal or the desktop app).
- For `product-gif`: Node 22+, Google Chrome, and `ffmpeg` (`brew install ffmpeg`).
