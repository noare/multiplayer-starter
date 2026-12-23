# Multiplayer OS

The shared context starter: a repo that gives a team one shared memory and a set of skills that run on it. Plain files that people and AI agents both read and write.

You start it once. After that it keeps itself: every session saves what it made, fixes what it finds out of step, and asks one question when it needs something only a person knows. Nobody on the team is the librarian.

By Noa Reikhav. Inspired by Hannah Stulberg's Team OS. MIT licensed, all of it: take it, change it, make it yours.

## Two layers

| Layer | What it is | What it takes |
|---|---|---|
| **1. The shared context** | Plain files and the skills that run on them. No server, nothing to deploy. Everything on this page | An hour for the first sitting, in the coding agent you already use |
| **2. The app** (recommended) | A site on top of this repo, behind your company sign-in. Everyone reads and edits the documents in a browser, comments on them, hands each other tasks, hears about it in Slack or by email, gets a daily digest of what mattered, and sees where each project stands. Comment threads are kept in the files, resolved ones included, so agents read the discussion too | Someone who can deploy a web app, and an hour. The code is in [`app/`](app/README.md) |

Both layers are in this one repo. Start with layer 1, then add the app. It is what makes collaborating on the context possible: people read, comment, hand each other tasks and see status in a browser, whether or not they use a coding agent. Two things only exist with it: discussion kept as context, and status that writes itself. Layer 1 works without it, so the app can wait until you have someone who can deploy it.

## Try it before you set anything up

Pick one. None of them needs an account, a key or a decision.

| You have | Do this | You get |
|---|---|---|
| **One minute** | Open [noareikhav.com/multiplayer-demo](https://www.noareikhav.com/multiplayer-demo) and enter the passcode below | The app, full of a fictional company's work. Click anything |
| **Five minutes** | `git clone https://github.com/noare/multiplayer-starter && cd multiplayer-starter/app && npm install && npm run dev`, then open http://localhost:3000. Needs Node 20+ | The same app on your machine with a small sample company. A task is already waiting in your inbox. [Things to try](app/README.md#things-to-try) |
| **Ten minutes** | Put this folder next to your app's frontend repo (same parent folder), open it in your agent and type `/product-gif quick` | A looping GIF and an MP4 of a flow in your own product, in your real colors and components. Needs Node 22+, Google Chrome and ffmpeg; it tells you the one command to run if something is missing |

The demo passcode:

```text
multiplayerai
```

Then get your own copy and run `/setup`.

## The idea in four lines

1. **One shared context.** What the team knows about the company, the product and each customer lives in one place, in plain files, with an index in every folder so an agent can find things without reading everything.
2. **Skills sit on top of it.** A skill is a recurring job written down once (reply to a customer, capture a call, make a product GIF). Anyone runs it and gets the same shape of output, because it reads the same context.
3. **Every use feeds it back.** Captures and corrections are written back to the repo, saved and shared without anyone remembering to, so the tenth reply is better than the first.
4. **People are brought in, not handed a link.** Everyone is interviewed about their own work at the start, and a tutor teaches each person the company and the skills from the live repo. This is the difference between a repo someone forked and a repo a team works from.

## Get your own copy

This repo is a template. Everything you do from here on, including hosting, saving and deploying the app, happens in your copy, never in this one.

- **On GitHub:** press **Use this template**, then **Create a new repository**. Choose your company's organization and set it to **Private**. Then clone your new repo.
- **Anywhere else, or just to look around:** clone or download this repo. `/setup` moves it to a private repo of your own in its first step.

Do not use Fork for a team: a fork of a public repo is public, and this repo will hold what your team knows about its customers.

## Start

Open this folder in your coding agent and run the setup skill:

| Agent | Type |
|---|---|
| Claude Code (terminal or desktop app) | `/setup` |
| Codex | `$setup` |
| Grok Build | `/setup` |

Or say "get us started" in any of them. **What to bring:** the people who will use it, an hour, and one message each that you were proud to have sent. Nothing to prepare or read first. Skill names below are written `/name`; in Codex read that as `$name`.

`/setup` is a team interview, not a form one person fills in. It interviews each teammate about their own work (round the room on one screen, or each person on their own machine), keeps every answer under that person's name in `team/people/`, and merges them into one plan that opens with where the team agrees, where it differs, and who depends on whom. Anyone who joins later types `/setup` and gets the same interview. Then it works through the plan with you, one step at a time, and always says where you are and what is next:

1. **Host the repo** next to your app repos (GitHub or GitLab).
2. **Join.** Each person opens it on their own machine, and sees one small change of theirs saved and shared.
3. **Connect your systems**, the two or three the first job needs, each person signing in as themselves.
4. **Link the app repos**, so product GIFs and videos are built from your real UI.
5. **Load voice, style guides and examples.**
6. **Bring in your existing documentation** (`/context-import`): a planning agent designs the structure, a cheaper agent does the importing, and you get a one-page guide to working with the result.
7. **Prove it** on a real customer message, twice. The second person's draft already knows what the first one corrected.
8. **Build the onboarding curriculum** (`/curriculum`): an interview with the owner and the most recent joiner about what a new person has to be able to do, mapped onto what is now in the repo. It also lists what the team knows and has not written down.
9. **The app** (recommended). Where the team works on all this together. One question: now or later. "Now" runs it on your files, puts it behind your company sign-in, and turns on Slack or email notifications if you want them.
10. **Keep it cheap to run.** A report of what the repo costs an agent to work in, and the two guards that keep that down as it grows.
11. **Close.** What works, what is left, and who has it.

The first sitting (interviews, the merged plan and one proof) takes about an hour. Hosting, connections and the documentation import take a few more hours spread over the following days, some of it needing whoever administers each system. Stop whenever you like: the plan lives in `plans/setup-plan.md` and `/setup` picks up where it stopped.

## After setup: how it stays alive

| What happens | Who does it |
|---|---|
| Work is saved and shared with the team | The agent, at the end of every piece of work. People never type a git command and never have to remember to save. A check stops passwords, keys and personal identifiers from going in |
| The latest from teammates arrives | The agent, at the start of every session, with a short list of what changed |
| Indexes, links and customer overviews stay in step | The agent, in passing (`/tend`) |
| What only a person knows gets written down | The agent asks the person who knows, one question at a time, the next time they are working here |
| Corrections become rules | The agent asks "is that a rule, or just this case?" and writes rules into the skill or the voice file |
| Repeated manual work becomes a skill, a template or a page | `/improve` finds it from the evidence, interviews the person who does the work, and builds the smallest fix with them |
| It stays cheap to work in as it grows | Indexes mean an agent opens the two files it needs. In Claude Code a guard stops long documents being read whole, and reading across many files goes to a cheaper model. `weight.mjs` reports what has grown heavy |
| New people learn the company and the skills | `/onboard`, from a curriculum the team was interviewed for |

`team/learning-log.md` is where all of this leaves a trace.

## Already set up? Get the latest version

Your copy does not change when this starter does. To bring in what is new, open your copy in your agent and say:

> Clone https://github.com/noare/multiplayer-starter to a temporary folder outside this repo, read `.claude/skills/update-starter/SKILL.md` in that clone, and follow it on this repo.

After the first time, `/update-starter` is enough. It leaves your documents alone, keeps the changes you made to skills and to the app, and tries everything on a private branch. Nothing reaches your team until you have looked and said yes. One person does it for everyone.

If you only looked around and never filled anything in, start again from a fresh copy. It is quicker.

## What is in the box

| Path | What it holds |
|---|---|
| `CLAUDE.md` | The map and the standing rules. Loaded every session, so it stays short |
| `company/` | What we do, how we sound, what we decided and why |
| `customers/` | One folder per customer: an overview that stays current, call captures, user sessions, updates and business reviews |
| `product/` | What is live and how we describe it; brand tokens; where the UI code lives; finished specs |
| `comms/examples/` | Real messages that went well. The reply skill learns from these |
| `team/` | People, systems, deliverables, the onboarding curriculum, written-down processes, the learning log |
| `plans/` | The setup plan, the context architecture, the import log, and the prompt that sets up the app (`app-setup.md`) |
| `ideas/` | A bank of things already built on a repo like this (telemetry dashboard, prompt library and more), each with the signal that says it is time. The agent suggests one when it sees the need |
| `app/` | The app, where the team works together: documents with comments and tasks, an inbox, a daily digest, project status pages, and Slack or email notifications you switch on without code. Code only; it reads the folders above. Delete the folder if you will never use it |
| `team.yaml` | The roster the app reads for @-mentions, tasks and notifications. Empty until you set up the app |
| `.claude/skills/` | Getting started: `setup`, `context-import`, `curriculum`, `onboard`. The work: `call-capture`, `user-1on1`, `client-update`, `client-reply`, `product-gif`. Keeping it alive: `tend`, `improve`, `update-starter` |
| `.claude/agents/` | `context-architect` (plans the structure), `content-importer` (does the volume on a cheap model) |

**Specs are not written here.** Use a tool built for that, such as ChatPRD. This repo is what makes that tool's output good: it holds the customer evidence and the decisions a spec should draw on, and it keeps the finished spec where the next person and the next agent will find it.

## Works with Claude Code, Codex and Grok Build

One set of files serves all three.

| | Instructions | Skills | Automatic save and session start |
|---|---|---|---|
| Claude Code | `CLAUDE.md` | `.claude/skills/` | Hooks in `.claude/settings.json`, which also enforce the long-document guard |
| Grok Build | `CLAUDE.md` | `.claude/skills/` | The agent runs the two scripts, as `CLAUDE.md` tells it to |
| Codex | `AGENTS.md`, which points at `CLAUDE.md` | `.agents/skills/`, a link to `.claude/skills/` | The agent runs the two scripts, as `CLAUDE.md` tells it to |

On Windows, `.agents/skills` needs git symlinks switched on (`git config core.symlinks true`, with Developer Mode on) before cloning; otherwise copy `.claude/skills` to `.agents/skills`.

## Add your own skill

Do the job once with Claude, by hand, until the result is right. Then say: "turn what we just did into a skill in `.claude/skills/`". Run it on a second case. Whatever you had to correct goes into the skill. A skill earns its place after the job has been done by hand two or three times, not before.

## Requirements

- Claude Code, Codex or Grok Build. Node 22+ for the save and health scripts.
- For the app: Node 20+. To deploy it, a host for a Next.js app. On Vercel that means a paid plan (Pro) for most teams: the free plan does not deploy a private repo that belongs to a GitHub organization or GitLab group, which is where this one should live.
- For `product-gif`: Node 22+, Google Chrome, and `ffmpeg` (`brew install ffmpeg`).
