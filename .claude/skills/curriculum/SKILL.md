---
name: curriculum
description: Builds this team's onboarding curriculum by interviewing the people who know what a new teammate needs, then mapping their answers onto the live documents in this repo. Writes team/onboarding/modules.md, which the onboard tutor teaches from. Two tracks - the business (for new joiners) and working here (for everyone, including people already on the team). Use for "/curriculum", "build our onboarding", "set up onboarding for <role>", "refresh the curriculum", and from /setup once the repo has real content.
---

# Curriculum: an interview first, then the modules

A curriculum copied from a template teaches somebody else's company. This one is built from what this team says a new person has to know and be able to do, and from the documents that are in this repo today.

**The rule that keeps it current:** the curriculum fixes the questions, the entry points and the exercises. It never holds the facts. Facts stay in the documents the modules point at, so when a document changes, the teaching changes with it.

## Start: work out where we are

Read `team/onboarding/modules.md` if it exists, `team/people/`, `team/how-we-work.md`, `.claude/skills/CLAUDE.md` and every top-level folder's `CLAUDE.md` index. Then:

| Situation | Do |
|---|---|
| No `modules.md` | The interview below, then build |
| `modules.md` exists and someone asks to refresh, or drift logs in `team/onboarding/` hold three or more entries | Refresh (last section) |
| The repo is nearly empty (no customers, no product description) | Say so. Build only the "working here" track now and note that the business track waits for content |

## The interview

Who to interview: the repo owner, and if they exist, **the person who joined most recently** (ten minutes; they remember what nobody told them) and **one manager who will have a joiner soon**. Each person's answers are kept under their name in `team/onboarding/interviews.md`. Batches of three or four questions, rough answers are fine, reflect back in two lines, move on. Never ask for something the repo already says; read it and ask whether it is still right.

### A. Who this is for
- Which roles will join in the next six months? Any contractors or partners who need a lighter version?
- By the end of week two, what must a new person be able to do without asking anyone? By day thirty? (Push for things you could watch them do. "Understand the product" is not an answer; "answer a customer's pricing question from the repo" is.)
- Who is the best recent joiner, and what did they do in their first month that made it work?

### B. What they have to understand
- The three things everyone here must understand about our customers. And about the product.
- What do new people reliably get wrong in their first month?
- Which settled decision does every newcomer want to reopen? Where is the reasoning written down?
- Which customer is the best teacher? Name one that is going well and one that is not.

### C. How we work here
- Which recurring meetings and rituals matter, and what is each for?
- Which skills in this repo must everyone be able to run in their first week? (Read them the list from the skills index.)
- Who owns what? Who does a new person go to for which kind of question?

### D. Proof
- What does a real first contribution look like for each role, and who reviews it?
- How often will the manager check in, and what do they want to see beforehand?

### For the most recent joiner only
- What did nobody tell you that you had to find out the hard way?
- What did you read that was out of date?
- What would you have skipped?

**When someone does not know:** write "not known" with who would know, list it as an open question, move on.

## Build

1. **Turn the "must be able to do" answers into module outcomes.** One module per outcome or cluster of outcomes. Five to eight modules for the business track, three to five for working here. One sitting each, 30 to 45 minutes.

2. **For each module, find the entry points in this repo.** Two to five live documents, by path, found through the folder indexes. Prefer documents that are being worked on now over polished ones. Where an answer in section B pointed at a customer or a decision, use that one.

3. **Write down every gap.** If the team said a new person must understand something and no document here covers it, the module still exists and its reading list says `GAP: <what is missing>, owner: <who would write it>`. Show the gap list to the owner on its own: it is a map of what the team knows and has not written down. Add each gap to `team/learning-log.md` as type `gap`.

4. **Give each module one exercise that produces something** a manager can look at: five sentences, a comment on a real document, a skill run on a real case, a correction to something stale. Reading is never the exercise.

5. **Mark what changes by role.** Usually one module ("your area") has a reading list per role, and the first contribution differs per role.

6. **The "working here" track** is built from the skills index and `team/how-we-work.md`:
   - How this repo is laid out and how to find things (the indexes).
   - How work gets saved and shared here, and what the agent does on its own.
   - One module per skill the team named in section C: what it is for, what it reads and writes, then the person runs it on a real case of their own.
   - How to change a skill, and how to raise something that should work better (`improve`).

   This track is for existing teammates too. Anyone can take a single module from it.

7. **Show the draft as a table before writing**: module, outcome, entry points, exercise, gaps. Ask what is wrong, what is missing and what a new person does not need. Cut before you add.

## Write

- `team/onboarding/modules.md`, from `team/onboarding/_modules-template.md`.
- `team/onboarding/interviews.md`: who was interviewed, when, their answers in their words.
- `team/onboarding/CLAUDE.md`: the index, with a row per joiner's progress file as they appear.
- A line in `team/how-we-work.md`: how a new person starts ("open this folder in your agent and say: start my onboarding").

## Refresh

Read every progress file's drift log and "Questions for the team", the learning log, and what has been added to the repo since `modules.md` was written (`git log --since=<its date> --name-only`). Propose changes as a short list: reading lists to repoint, modules that no longer match the work, new skills that need a module, gaps that have since been filled. Ask the owner two questions only: what has changed about what a new person must be able to do, and who joined since and what did they struggle with. Then update `modules.md` and note the refresh date at its top.

## Done means

- Every module has an outcome someone on the team asked for, entry points that exist (or a named gap with an owner), and an exercise that produces something.
- The interviews are saved under people's names.
- The owner has read the draft and corrected it.
- The next step is said out loud: who the first learner is, and when.
