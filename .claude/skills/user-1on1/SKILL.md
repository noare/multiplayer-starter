---
name: user-1on1
description: Capture a hands-on 1:1 with one user at a customer (their own real job, their hands on the keyboard) into the customer's folder, in the same format every time, and bring the customer's overview up to date. Use right after a working session, a training 1:1 or a small hands-on group session, for "/user-1on1", "capture the 1:1 with <name>", "write up the session", or when someone points at a transcript or notes from one. Not for ordinary customer calls (use call-capture).
---

# User 1:1 capture

A 1:1 with a user is the most useful hour we spend with a customer and the most expensive, so each one is captured the same day. The value is what this named person did on a real job, what they said in their own words, and what got in their way.

## Input

A transcript, a recording summary or rough notes, with the date and who was there. If the customer, the person or the date is unclear, ask. Do not guess.

Read first: the customer's `overview.md` (the People table tells you who this person is) and the most recent file in `customers/<customer>/sessions/`, so this capture matches the last one.

## Write `customers/<customer>/sessions/YYYY-MM-DD-1on1-<first>-<last>.md`

```
# <Customer>: 1:1 with <Name>, <role> (<date>)

**Who was there:** ours / theirs, with roles
**Result:** what the person did on a real job in the session, and what happens next.

## Why this session
One or two lines: why this person, and where they stood before.

## What we saw and heard
- The job: what it was, and what was stuck.
- What they did in the product themselves.
- Every number they gave, with before and after where they gave both (minutes, days, money).
- What went wrong, as they described it.
- Their answer to "what would stop you using this tomorrow", word for word.

## What it means
Our read. Product gaps named as gaps. Three or four bullets.

## Asks and commitments
| Who | What | By |
```

Rules:
- A quote is word for word, with the speaker, or it is not in quotation marks.
- Keep what they said apart from what we concluded.
- Nothing that grades the person. No "resistant", no "not technical". The whole team reads these, and sometimes the customer does. Skepticism is recorded as what they said.
- A weekday named in the session becomes a date, counted from the session's date. `No owner` and `No date` when the session did not settle one.
- Leave out personal data about their customers.
- Skimmable in two minutes: six to eight bullets in "What we saw and heard".
- If the folder does not exist, create `sessions/` under the customer, and copy `customers/_template/` first if the customer is new.

**Group sessions** (a workshop, a hands-on session with several users): the same capture, with a `## Per person` table (`| Who | What they did | What they said |`) after "What we saw and heard", and commitments made to the customer in the room listed first. File name `YYYY-MM-DD-<session-name>.md`.

## Then update

1. The customer's `overview.md`: the People table (add the person, or what you learned about how they work), "Where things stand", the open items table, a row for this session, the date.
2. `customers/CLAUDE.md`: last contact date.
3. If what the person did contradicts `product/features.md` (a feature used in a way we do not describe, or one that did not work as described), tell the user. Do not change that file without asking.
4. If the session showed a gap in something the team has written (a spec, a help article, a plan in this repo), add one line under that document's open questions, or tell its owner, with the path to this capture. One line, not a rewrite.

## Hand over

Three lines: where the capture is, the commitments with owners, and whether this session is worth citing in the next client update (the `client-update` skill reads `sessions/`).
