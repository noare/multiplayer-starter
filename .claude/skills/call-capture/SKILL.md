---
name: call-capture
description: Turn a customer call transcript or rough notes into a capture in the customer's folder, in the same format every time, and bring the customer's overview up to date. Use for "capture this call", "write up the call with <customer>", "/call-capture", or when the user pastes a transcript.
---

# Call capture

Every call lands in the same shape, whoever ran it, so that the twentieth call is as usable as the first and anyone can ask a question across all of them.

## Input
A transcript, a recording summary, or rough notes. If the customer or the date is unclear, ask. Do not guess.

## Write `customers/<customer>/calls/YYYY-MM-DD-<topic>.md`

```
# <Customer>: <topic> (<date>)

**Who was there:** ours / theirs, with roles
**Why we met:** one line

## What we learned
- Three to six bullets. Facts about how they work, not our impressions.

## In their words
> Verbatim quotes, with the speaker. At least two. These are the most reused part of a capture.

## What they do today
How they handle the job without us or around us.

## What landed / what did not
- Landed:
- Did not:

## Asks and objections
| Ask or objection | Who | How strongly |

## Follow-ups
| What | Owner | Due |
```

Rules:
- Quotes are verbatim or they are not quotes.
- Separate what they said from what we concluded.
- Leave out personal data about their customers (IDs, financial details, documents).
- If the folder does not exist, copy `customers/_template/` first.

## Then update
1. The customer's `overview.md`: "Where things stand", the open items table, the people table if someone new appeared, the calls table, the date.
2. `customers/CLAUDE.md`: last contact date.
3. If the call contradicts `product/features.md` or `company/overview.md` (for example a customer using a feature in a way we do not describe), tell the user. Do not change those files without asking.

## Hand over
Three lines: where the capture is, the follow-ups with owners, and anything that needs a decision.
