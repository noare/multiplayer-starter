# Reminders by text

**Status:** decided Nov 24 2026. Text first, email second.

## The question

Reminders go by email today. Reply rate is 31%. Clinics tell us patients do not open email, and two customers have asked for text by name. Should text become the default?

## What we looked at

Text costs money per message and email does not. At current volume, sending every reminder by text adds about $0.04 per appointment. A no-show costs a clinic far more than that.

Some patients must never be texted. A carer manages their appointments, or they have asked the clinic not to. The clinic knows who they are and we do not.

## Decision

Text first, with email as the fallback when there is no mobile number. Each patient record gets a contact preference the front desk can set, and it wins over the default.

## What we are not doing

We are not building two-way chat. A reminder can be answered with confirm, cancel or call me, and nothing else.

<!-- TEAM_OS_COMMENTS
- id: c_cost01
  anchor:
    quote: "adds about $0.04 per appointment"
    before: "ending every reminder by text "
    after: ". A no-show costs a clinic far"
  author: marco@larkspur.example
  authorName: Marco Silva
  created: '2026-11-18T15:10:00.000Z'
  body: "@dana@larkspur.example this number assumes one text per appointment. Clinics send two reminders, and a reply costs us too. Real cost is closer to $0.11."
  mentions: 
    - dana@larkspur.example
  thread:
    - id: r_cost010
      author: dana@larkspur.example
      authorName: Dana Whitfield
      created: '2026-11-18T16:02:00.000Z'
      body: "Then the case has to hold at $0.11. Jonas, what does a no-show cost a clinic?"
      mentions: []
    - id: r_cost011
      author: jonas@larkspur.example
      authorName: Jonas Becker
      created: '2026-11-18T17:20:00.000Z'
      body: "Bayview puts an empty hygiene slot at about $120. Corner Street said $150 to $200 for a dentist slot."
      mentions: []
    - id: r_cost012
      author: marco@larkspur.example
      authorName: Marco Silva
      created: '2026-11-19T09:05:00.000Z'
      body: "At those numbers text pays for itself if it prevents one no-show in a thousand reminders. I withdraw the objection. I will update the figure when billing confirms the rate."
      mentions: []
  resolved: true
  resolvedAt: '2026-11-19T09:30:00.000Z'
  resolvedBy: dana@larkspur.example
  resolvedByName: Dana Whitfield
- id: c_pref02
  anchor:
    quote: "a contact preference the front desk can set"
    before: "ber. Each patient record gets "
    after: ", and it wins over the default"
  author: priya@larkspur.example
  authorName: Priya Nair
  created: '2026-11-20T11:00:00.000Z'
  body: "Should the preference be per patient or per appointment? Renee at Bayview described a patient whose daughter handles everything, which is per patient. But a parent booking for a child is per appointment."
  mentions: []
  thread:
    - id: r_pref020
      author: jonas@larkspur.example
      authorName: Jonas Becker
      created: '2026-11-20T13:15:00.000Z'
      body: "Per patient covers every case I have heard on calls. The child case came up once, at a clinic that is not a customer."
      mentions: []
    - id: r_pref021
      author: dana@larkspur.example
      authorName: Dana Whitfield
      created: '2026-11-24T10:00:00.000Z'
      body: "Per patient for now. If the child case shows up in a real customer call we reopen this."
      mentions: []
  resolved: true
  resolvedAt: '2026-11-24T10:01:00.000Z'
  resolvedBy: dana@larkspur.example
  resolvedByName: Dana Whitfield
- id: c_chat03
  anchor:
    quote: "We are not building two-way chat"
    before: "t.\n\n## What we are not doing\n\n"
    after: ". A reminder can be answered w"
  author: jonas@larkspur.example
  authorName: Jonas Becker
  created: '2026-12-01T14:40:00.000Z'
  body: "@dana@larkspur.example Corner Street asked on Monday whether a patient can text back a question. Is this still a no, or a not yet?"
  mentions: 
    - dana@larkspur.example
  thread:
    - id: r_chat030
      author: priya@larkspur.example
      authorName: Priya Nair
      created: '2026-12-01T15:05:00.000Z'
      body: "If we allow free text, someone at the front desk has to read it. That is a new job for them, not a feature."
      mentions: []
  resolved: false
-->
