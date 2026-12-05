# Praveen & Kevin: 1:1 notes | July 28, 2026

**For:** Praveen Iyer
**From:** Kevin Collins
**Meeting:** July 28, 2026
**Source:** meeting-notes/2026-07-28_kevin-praveen_1on1.md

## What we covered

- Your primary on-call week: 14 pages, 11 of them non-actionable. The causes were PingPost flapping on the web login health check and Core Platform disk warnings that clear themselves in about five minutes. You were up at 3 a.m. three nights in a row for alerts that fixed themselves.
- You are also covering some of Marco's shifts since Marco moved teams. Backfill is in progress, and Riley will be in the rotation by September.
- The detection pilot. You expect it to page us more, not less, because every new tool we've added has added pages. It runs in shadow mode and pages no one at first; the shadow period is there to answer whether it works.
- Pairing with Sam on scheduler internals is already happening: you two have done two sessions, at Sam's request.
- We were cut short by my hard stop for the ops review.

## What we decided

- I will ask Dana for a two-week alert-hygiene sprint: PingPost thresholds, the disk warnings, the whole list. No date was set.
- You agreed to evaluate the detection pilot during its shadow period, because you know which alerts are junk better than anyone.
- You agreed to mentor Riley through on-call certification.
- You will keep pairing with Sam on scheduler internals.

## Action items

| ID | Action item | Owner | Due |
|---|---|---|---|
| A-260728-1 | Ask Dana for a two-week alert-hygiene sprint: PingPost thresholds, Core Platform disk warnings, the full noisy-alert list | Kevin | Not set |
| A-260728-2 | Evaluate the incident-detection pilot during its shadow period (judge which alerts it rates as noise vs. real) | Praveen | Shadow period (Q4) |
| A-260728-3 | Mentor Riley through on-call certification | Praveen | Riley in rotation by September |
| A-260728-4 | Continue scheduler-internals pairing with Sam (two sessions done) | Praveen | Ongoing |
| A-260728-5 | Continue work on backfill for Marco's role | Kevin | Not set |

## Still open from earlier

- Your on-call load. You raised it in your June 30 check-in and again today: the load is too high and most pages aren't actionable. One step taken: the hygiene sprint request. The load from Marco's shifts is not resolved yet.
- My May promise to ask you about pairing with Sam is closed. Sam had already asked you himself, and you've done two sessions.

## Your goals

- **Alert quality (40%, cut non-actionable pages by 50% by end of Q4):** last week 11 of 14 pages (about 79%) were non-actionable. That is the baseline, with the two main sources: the PingPost login check and the Core Platform disk warnings. The hygiene sprint is the most direct route to this goal.
- **Mentoring and team capability (30%, mentor one engineer through on-call certification):** you agreed to mentor Riley through certification, which is exactly this measure.
- The two scheduler-internals sessions with Sam also count as supporting evidence for that goal.
- **Reliability architecture (30%, design review for ACT-111):** we did not get to it today.
