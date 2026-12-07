---
name: client-update
description: A strategic update to a customer, in two stages. Covers the recurring update to a customer's sponsors (weekly, monthly) and the larger business review (a quarterly or executive business review). Stage 1 is the period's facts against what the customer said they wanted, with a recommended message and questions to check. Stage 2, after the owner has weighed in, is the update as a draft in the customer's folder. Use for "/client-update", "the monthly update for <customer>", "prepare the business review", "EBR for <customer>", "where do we stand with <customer>".
---

# Client update

A customer's sponsors should hear from us on a rhythm: where things stand against what they asked for, what is working, what is not, and one ask. The audience is the customer, so there are no ticket numbers and no internal names beyond the sender. Every number can be traced.

Two sizes, one method:

| | Regular update | Business review |
|---|---|---|
| Period | The week or month since the last one | The quarter or the contract period |
| Length | One page | A document or the outline for a deck |
| Adds | | The period's goals and whether they were met, value delivered in the customer's own terms, what changes next period, the renewal or expansion question if one is open |

## Two stages, always

Do not skip to the draft. The person whose name goes on the update decides what it leads with.

### Stage 1: the facts and a recommended message, then stop

Give, in chat:

1. **Where things stand against what they asked for.** One line per goal or success measure, with last period's value beside this one. The goals come from the customer's `overview.md` or a goals file in their folder. If nothing written says what this customer wanted, say so first: that is the most important finding, and the question to settle before any update is sent.
2. **A source for every number and claim**: which file, which system, which dates.
3. **A recommended message**: what you would lead with, what you would leave out and why. Say which numbers are strong, which are soft, and which would mislead if reported as they are.
4. **Questions to check before sending**: a name, a date, anything in the sources that disagrees.

Then ask for direction and wait.

### Stage 2: the draft, after their input

Write `customers/<customer>/updates/YYYY-MM-DD-<update-or-review>.md`. Match the most recent file in that folder section for section. If there is none, use:

```
# <Customer>: <update or business review>, <period>

**To:** <sponsors, from the People table> · **From:** <the sender> · **Status:** DRAFT, not sent

<One or two sentences: where things are and what this covers.>

## Against what you asked for      (a table: Goal | Last period | Now | Where that leaves us)
## What is working                 (three bullets at most, each naming a team or a person and their job)
## What is not                     (plain statement, what we are doing about it, what we need from them)
## Next period                     (dates and owners)
## One ask                         (one concrete thing a sponsor can do)

<details><summary>Internal: where each number comes from (not sent)</summary>

| Number or claim | Source | Note |
|---|---|---|

Left out on purpose: <what and why>.
Still to do before sending: <open questions, numbers still to confirm>.

</details>
```

A business review adds, after the opening: `## The period in one page` (goals set, goals met, the two or three moments that mattered) and, before the ask, `## What we propose for next period`.

This skill never sends anything and never marks an update as sent. When it goes out, the sender replaces the Status with `**Sent:** <date>`.

## Where the facts come from

| What | Where |
|---|---|
| What they wanted, who the sponsors are | The customer's `overview.md` |
| What was said | `customers/<customer>/calls/` for the period |
| What users did | `customers/<customer>/sessions/` |
| Usage or results | A connected system listed in `team/systems.md`, or an export the user points at. If no source covers the period, say so and stop |
| What we promised | Open items in the overview, follow-ups in the captures |
| Last update | The latest file in `updates/`, for continuity and last period's values |
| How we sound | `company/voice.md` |

For a period with more than about ten captures, have the `reader` agent gather what was said, promised and done, with quotes and file paths, and write the update from that. Read the overview and the last update yourself.

## Reporting rules

- **Their goals, their words.** Report against what the customer said they wanted, phrased as they phrased it.
- **Do not round up.** A goal is met when it is met. Something that cannot be measured yet is "not measurable yet", never zero and never implied.
- **The same denominator every period.** Everyone who was meant to use it, including the teams that went quiet.
- **Name the people whose work you cite**, from the session captures. That is what lets a sponsor see their own team in it.
- **Say plainly what is not working**, with what we are doing and who on their side it needs.
- **Leave out our plumbing**: a failed sync, a ticket number, an internal date that slipped without affecting them.
- **Every number in the sent part has a row in the internal table.**
- **Close on what would move things**: the specific people, teams or steps that take a goal from where it is to met.

## After writing

1. Add a row for the update in the customer's `overview.md` and refresh "Where things stand".
2. Report in chat: the path, the numbers still to confirm, the questions still open.
3. If this was the second or third update for this customer written with heavy correction from the owner, say so in one line and offer to write those corrections into this skill.
