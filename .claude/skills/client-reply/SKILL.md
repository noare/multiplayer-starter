---
name: client-reply
description: Draft a customer-facing message (email, chat reply, announcement) in the company voice, grounded in what we know about that customer and what the product really does. Use for "reply to this", "draft an answer to <customer>", "write the update for <customer>", or when the user pastes an inbound customer message. Drafts only; never sends.
---

# Client reply

## Read first, in this order
1. `company/voice.md`, all of it.
2. `customers/<customer>/overview.md`. If the message refers to an earlier conversation, open that call capture too. If the customer has no folder, say so and ask two questions: who they are and what they use us for.
3. `product/features.md` for anything the message asks about.
4. `comms/CLAUDE.md`, then the two examples closest to this situation.
5. `company/decisions.md` only if the message touches pricing, policy or an exception.

## Draft
- Answer what they asked in the first two sentences.
- Match the length of the closest example. Short is the default.
- Use the customer's own words for their problem, taken from their folder.
- Only **live** features are described as available. No dates for planned work unless `features.md` carries the date.
- If the honest answer is "no" or "not yet", say it plainly and offer the nearest thing that is true.
- No personal data beyond the names of the people in the thread.

## Hand over
Give the draft, then a short list under **Check before sending**:
- anything you assumed that is not in the repo
- anything you could not find and left out
- any promise in the draft (a date, a price, an action with an owner)

## Learn from the edit
When the user changes the draft, ask once: "is that a rule, or just this case?"
- A rule goes into `company/voice.md` (or `features.md` if it was a product fact).
- If the final message is a good one, offer to save it to `comms/examples/` and update that index.
- If the message created a commitment, add it to the customer's open items.
