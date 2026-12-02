---
name: improve
description: Finds work this team does by hand, repeatedly or painfully, shows the evidence, and walks the person through naming it, writing it down and building the smallest thing that fixes it - a rule, a template, a skill, a check, a page or a connection. Use for "/improve", "what should we automate", "this keeps happening", "there must be a better way to do this", "turn this into a skill", "we need a dashboard for", and on your own, once, when the learning log shows the same friction three times.
---

# Improve: from "this keeps happening" to something built

A coding agent can build the scaffolding around a team's work, not only its documents and its product: the checklist that became a skill, the status nobody has to collect, the page that answers the question people keep asking. Most teams never do it, because nobody stops to say what the process is. This skill does the stopping.

It has four parts and the person is in all of them: **find** it, **say** what it is, **choose** the smallest fix, **build** it and try it on a real case.

## 1. Find

If the person arrived with a specific pain, start from that and go to part 2. Otherwise look, and bring back **at most three** candidates.

Where to look, in this order:

| Source | What it shows |
|---|---|
| `team/learning-log.md`, open rows | Corrections made more than once, friction, questions that keep landing on one person |
| `team/people/*.md` | "What takes longest or gets redone", "what I have to ask others for", "what people come to me for" |
| `git log --since="6 weeks ago" --name-only` | The same kind of file made by hand again and again; one person touching what should be many people's; a folder nobody has touched |
| `team/deliverables.md` | Something produced on a rhythm with no skill or template behind it |
| `plans/setup-plan.md` | Differences never settled, single points, hand-offs |
| `team/onboarding/` progress files | Questions for the team, drift logs |
| `ideas/CLAUDE.md` | Whether a signal for something in the bank has shown up |

For each candidate give: what it is in one line, **the evidence** (paths, dates, the person's own words), who it costs and roughly how much (times a month, minutes each), and what kind of fix it probably wants. No evidence, no candidate.

Ask the person which one matters most. Their answer beats your ranking.

## 2. Say what it is

Interview the person who does the work. Do not design from the outside. Walk through **the last time it happened**, step by step, not how it is supposed to go:

- What set it off? Who asked, or what date came round?
- What did you open first? Where does each thing you needed live?
- What did you make, and who got it? Show me the last one.
- Which part was thinking, and which part was looking things up or reformatting?
- What went wrong last time, or nearly did?
- What does a good one look like? What makes you wince in a bad one?
- Which part must a person always decide?
- Who else does this, and do they do it the same way?

Then write `team/processes/<name>.md`, one page, in their words: trigger, inputs and where they live, steps, output and who receives it, what good looks like (with the example), what a person decides, how often, how long it takes today. Read it back. They correct it. If a second person does the same job, ask them the last three questions too; where they differ, write both down and ask who decides.

This page is worth having even if nothing gets built. It is also what the build is checked against.

## 3. Choose the smallest fix

Offer the smallest form that removes the pain, and say why not the next size up.

| If the pain is | The fix is | Size |
|---|---|---|
| The agent keeps getting one thing wrong | A line in the root `CLAUDE.md`, the skill, or `company/voice.md` | Minutes |
| Every instance starts from a blank page | A template, with its row in `team/deliverables.md` | Minutes |
| The same multi-step job, done by several people | A skill | An hour, plus a second run |
| Something must always be true and sometimes is not | A check: a script the health check or the save runs | An hour |
| The same question is asked again and again | A page or a small dashboard built from files already here | Hours |
| The facts live in a system the agent cannot see | A connection (see `team/systems.md` and the setup skill's rules) | Needs that system's admin |
| The job is a known one | An entry in `ideas/bank.md`, starting from its smallest version | Varies |

Rules for choosing:
- A skill earns its place when the job has been done by hand, with the agent, at least twice. If it has not, do it by hand now, together, and build the skill from that.
- Never build a page or dashboard whose numbers someone would have to type in. It shows what the files and systems already say, or it is not built.
- A person keeps every decision the interview said a person makes.
- If the honest answer is "stop doing this", say so.

## 4. Build it and try it

1. Build it with the person watching, in this session. A skill goes in `.claude/skills/<name>/SKILL.md` in the shape of the others here: what it is for, input, what it writes, rules, hand over. It reads the process page and the example.
2. **Run it on a real case now.** The next instance of the job, or the last one redone. Put the result next to the one they made by hand.
3. They correct it. Each correction: "is that a rule, or just this case?" Rules go into the skill.
4. **Name a second user**, someone who is not the author, and when they will run it. A skill only one person has run is a habit.
5. Record it:
   - The skill or template in its index (`.claude/skills/CLAUDE.md`, `team/deliverables.md`), and a row in `team/processes/CLAUDE.md`.
   - The learning log rows that led here: status set to what now holds them.
   - If it came from the ideas bank: its status in `ideas/CLAUDE.md`.
   - If the team has an onboarding curriculum: a line in the learning log (type `gap`) so the next refresh adds a module for it.
6. Save and share. Say in three lines what exists now, who tries it next, and what was left for later.

## Raising it yourself

When the session-start report or your own work shows the same friction or correction three times, say so **once**, in two lines: what you noticed, with the evidence, and the smallest fix. Then carry on with what the person asked for. If they say not now, set the rows' status to `declined, <date>` and do not raise it again for a month. Build nothing unasked.

## Done means

- The process page exists, in the words of the person who does the work, and they have read it.
- What was built was run on a real case in this session.
- A second user is named.
- The indexes and the learning log say what happened.
