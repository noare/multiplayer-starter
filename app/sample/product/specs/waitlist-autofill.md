# Waitlist autofill

**Status:** in review. Owner: Priya Nair.

## Problem

When a patient cancels, the slot usually stays empty. The front desk has no time to call down a list. Clinics that use our waitlist fill 22% of cancelled slots; clinics that call by hand fill about 40%, because the person calling knows who can come in at short notice.

## Proposal

When a slot opens, offer it to one waitlisted patient at a time, by text. They have fifteen minutes to accept before it goes to the next person.

The order is not first come, first served. The front desk can mark a patient as flexible, and flexible patients are offered short-notice slots first.

## Evidence

- Bayview Dental, Nov 12: the front desk does not trust the software to pick the right patient. [Capture](/doc/customers/bayview-dental/2026-11-12-call.md)
- Corner Street: a slot at one clinic should be offered to patients waiting at the others. [Overview](/doc/customers/corner-street-dental-group/overview.md)

## Open questions

1. Is fifteen minutes right? Nobody has data.
2. For a group, does the offer cross clinics by default?

<!-- TEAM_OS_COMMENTS
- id: c_wait01
  anchor:
    quote: "They have fifteen minutes to accept before it goes to the next person"
    before: "d patient at a time, by text. "
    after: ".\n\nThe order is not first come"
  author: marco@larkspur.example
  authorName: Marco Silva
  created: '2026-12-02T10:20:00.000Z'
  body: "@priya@larkspur.example @dana@larkspur.example fifteen minutes means a slot cancelled at 8am for 9am reaches four people at most. For same-day slots I would offer to three people at once and take the first yes."
  mentions: 
    - priya@larkspur.example
    - dana@larkspur.example
  thread:
    - id: r_wait010
      author: priya@larkspur.example
      authorName: Priya Nair
      created: '2026-12-02T11:00:00.000Z'
      body: "We decided on Nov 10 to offer to one patient at a time, because two people saying yes to one slot is the worst outcome for the front desk. I would shorten the window for same-day slots before I would break that rule."
      mentions: []
    - id: r_wait011
      author: priya@larkspur.example
      authorName: Priya Nair
      created: '2026-12-02T11:04:00.000Z'
      body: "@dana@larkspur.example can you ask Bayview how quickly their patients answer a text? That tells us how short the window can be."
      mentions:
        - dana@larkspur.example
      assignee: dana@larkspur.example
      assigneeName: Dana Whitfield
  resolved: false
-->
