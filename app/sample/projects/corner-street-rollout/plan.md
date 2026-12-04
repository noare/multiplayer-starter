---
slug: corner-street-rollout
order: 1
name: Corner Street roll-out
type: customer
stage: "Rolling out"
summary: "Two of six clinics live · remaining four by Jan 30"
lead: Jonas Becker
team: [Jonas Becker, Marco Silva, Priya Nair]
dates: { kickoff: 2026-10-19, review: 2027-01-30 }
sources:
  slack: []
  jira_jql: 'project = LKS AND labels = corner-street'
  keywords: [Corner Street, cornerstreet.example]
links:
  - { label: Customer overview, path: customers/corner-street-dental-group/overview.md }
  - { label: Waitlist spec, path: product/specs/waitlist-autofill.md }
---

The plan for bringing Corner Street's remaining four clinics live. People rank the items; the state of each one is worked out from the tracker and the team's chat, or set by hand below when no system can see it.

## Product

| Rank | Item | Owner | ETA | Links | Note |
|---|---|---|---|---|---|
| P1 | Shared waitlist across clinics | Marco Silva | 2026-12-18 | LKS-212, product/specs/waitlist-autofill.md | The four remaining clinics wait on this |
| P3 | Text reminders with a contact preference | Marco Silva | 2027-01-15 | LKS-198, product/decisions/reminders-by-text.md | |
| P5 | One weekly report across clinics | Priya Nair | 2027-01-22 | LKS-230 | Asked for by their operations lead |

## Roll-out

| Rank | Item | Owner | ETA | Links | Note |
|---|---|---|---|---|---|
| P2 | Connect the second practice system | Jonas Becker | 2026-12-04 | LKS-221 | Two clinics are on a different system |
| P4 | Train the shared front desk on the waitlist | Jonas Becker | 2027-01-08 | | After P1 ships |
| P6 | Clinics three and four live | Jonas Becker | 2027-01-16 | | |

## Overrides

Hand-set states for what no system can see. A row wins until a linked ticket moves after its date. The state menu on the project page writes rows here.

| Rank | State | Since | By | Note |
|---|---|---|---|---|

## Comms log

| Date | Direction | Who | Topic | Link |
|---|---|---|---|---|
| 2026-11-30 | received | Operations lead | Asked whether patients can text back a question | |
| 2026-12-02 | sent | Jonas Becker | Asked who can authorize the second practice system | |

## Decisions

| Raised | Question | Owner | By |
|---|---|---|---|
| 2026-12-02 | Does a waitlist offer cross clinics by default? | Dana Whitfield | 2026-12-11 |
