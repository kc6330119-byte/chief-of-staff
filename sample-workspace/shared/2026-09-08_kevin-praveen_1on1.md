# Praveen & Kevin: 1:1 notes | September 8, 2026

**For:** Praveen Iyer
**From:** Kevin Collins
**Meeting:** September 8, 2026
**Source:** meeting-notes/2026-09-08_kevin-praveen_1on1.md

On the weekly alert review, I said: "That's your idea, so I want you to own it."

## What we covered

- On-call noise: You had 12 pages the week before, and 9 of them were noise. The sources are PingPost flapping on the web login check, and the disk warnings.
- Alert fatigue: "When you get paged for junk enough times, you start assuming the next one's junk too. That's how you miss the real one."
- The fix: I asked for your fix, and you had a plan ready.
- The detection pilot: You checked that it isn't "deciding who's on the team", and I said it isn't.
- Coverage: You said the extra shifts are better since Riley started shadowing. You called mentoring "the best part of the week."

## What we decided

- Any time the pilot saves goes into the review and into Riley.

## Action items

| ID | Action item | Owner | Due |
|---|---|---|---|
| A-260908-1 | Set up and run a weekly 30-minute alert review: every page from the week gets fixed, tuned, or deleted. Bring Riley. | Praveen Iyer | Not set |
| A-260908-2 | Dedupe PingPost flaps: require three consecutive failures before paging. Who builds it and the date were not set. | Praveen Iyer | Not set |
| A-260908-3 | Protect the weekly alert-review slot on the team calendar | Kevin Collins | Not set |
| A-260908-4 | Use the detection pilot's shadow-mode noise labels as a second opinion in the review. You make the final call. | Praveen Iyer | When shadow mode runs |
| A-260908-5 | Riley's first primary on-call week, with you as secondary | Riley Brooks | Week of Sep 14 |

## Still open from earlier

- A-260728-1, mine: ask Dana for a two-week alert-hygiene sprint. Open. We did not discuss it.
- A-260728-2, yours: evaluate the detection pilot during its shadow period. Open.
- A-260728-3, yours: mentor Riley through on-call certification. Open.
- A-260728-4, yours and Sam's: continue the scheduler pairing. Open. We did not discuss it.
- A-260728-5, mine: the backfill for Marco's role. Open. We did not discuss it.
- No ID, mine: your on-call load, and pages that aren't actionable. Open.

## Your goals

- **Alert quality** (cut non-actionable pages by 50% by end of Q4): You had 12 pages the week before, and 9 of them were noise. You proposed the dedupe and the weekly review.
- **Mentoring and team capability** (mentor one engineer through on-call certification): Riley goes primary the week of Sep 14 with you as secondary, and you bring Riley to the weekly review.
- **Reliability architecture** (ACT-111 design review): Not discussed in this meeting.

See you in two weeks.
