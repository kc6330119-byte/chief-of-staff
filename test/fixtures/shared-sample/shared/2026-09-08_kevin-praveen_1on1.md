# Praveen & Kevin: 1:1 notes | September 8, 2026

**For:** Praveen Iyer
**From:** Kevin Collins
**Meeting:** September 8, 2026
**Source:** meeting-notes/2026-09-08_kevin-praveen_1on1.md

## What we covered

- On-call noise: 12 pages last week, 9 of them noise, from the same two sources as in July (PingPost flapping on the web login check, and the disk warnings).
- Alert fatigue. Your point: "When you get paged for junk enough times, you start assuming the next one's junk too. That's how you miss the real one."
- Your plan: dedupe the PingPost flaps so a check must fail three times in a row before it pages, and hold a weekly 30-minute alert review where every page from the week gets fixed, tuned, or deleted. You will run it and bring Riley, so it doubles as on-call training.
- The detection pilot. You proposed using its shadow-mode noise labels as a second opinion in the review, and you would still decide. It is not deciding who's on the team: it drafts, you decide.
- Coverage: extra shifts are better since Riley started shadowing. Riley is primary for the first time next week (week of Sep 14), with you as secondary.

## What we decided

- The weekly review is your idea and you own it. I will protect the 30 minutes on the team calendar.
- Any time the pilot saves goes into the review and into Riley.

## Action items

| ID | Action item | Owner | Due |
|---|---|---|---|
| A-260908-1 | Set up and run a weekly 30-minute alert review: every page from the week gets fixed, tuned, or deleted. Bring Riley. | Praveen | Not set |
| A-260908-2 | Dedupe PingPost flaps: require three consecutive failures before paging | Praveen | Not set |
| A-260908-3 | Protect the weekly alert-review slot on the team calendar | Kevin | Not set |
| A-260908-4 | Use the detection pilot's shadow-mode noise labels as a second opinion in the review; you make the final call | Praveen | When shadow mode runs (Q4) |
| A-260908-5 | Riley's first primary on-call week, with you as secondary | Riley | Week of Sep 14 |

## Still open from earlier

- A-260728-1: I said on July 28 that I would ask Dana for a two-week alert-hygiene sprint. We did not talk about it today.
- A-260728-2: evaluating the detection pilot during its shadow period. Progressing: you now propose using its noise labels in the weekly review.
- A-260728-3: mentoring Riley through on-call certification. On track: Riley is shadowing and goes primary next week.
- A-260728-4: scheduler pairing with Sam. Not discussed today.
- A-260728-5: backfill for Marco's role. Not discussed today.
- Your on-call load: 9 of 12 pages were noise (about 75%), against 11 of 14 (about 79%) on July 28, from the same sources.

## Your goals

- **Alert quality (40%, cut non-actionable pages by 50% by end of Q4):** 9 of 12 non-actionable (about 75%), against 11 of 14 on July 28. No real movement yet. The dedupe and the weekly review are now the main path to this goal, and they are yours, so the results count directly toward it.
- **Mentoring and team capability (30%, mentor one engineer through on-call certification):** Riley goes primary next week with you as secondary, and the weekly review adds structured training.
- **Reliability architecture (30%, ACT-111 design review):** not discussed today.
