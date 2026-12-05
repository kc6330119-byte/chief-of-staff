# Riley & Kevin: 1:1 notes | September 10, 2026

**For:** Riley Brooks
**From:** Kevin Collins
**Meeting:** September 10, 2026
**Source:** meeting-notes/2026-09-10_kevin-riley_1on1.md

## What we covered

- Your first primary on-call week starts Monday, Sep 14, with Praveen as secondary all week. Calling your secondary isn't failing, it's the process working.
- April. Nobody missed a page, because there was no page: the alert wasn't routed to anyone. That's a system problem, and Sam is fixing it.
- My own first on-call: I restarted the wrong production database and took down order entry for 20 minutes.
- The Keller & Moss ticket was reopened last week because it was closed when the job completed, not when the customer confirmed.
- The automation goal: you picked the replica rebuild runbook. It is still manual, cost 38 minutes in the February incident, and its action item, ACT-121, has been open since last year.
- The AI pilot. You asked whether it's worth learning all this if AI does on-call in a couple of years. The pilot can say "this looks like April," but it can't decide whether to wake Praveen or keep Norrland's payroll admin calm at 3 a.m. That's judgment and relationships, and that's the job.
- Praveen's new weekly alert review: a 30-minute review of every page from the week. You are invited.

## What we decided

- Close a ticket when the customer confirms it's fixed, not when we think it's fixed. You will add "customer confirmed" to the close checklist.
- Replica rebuild (ACT-121) is your runbook for the automation goal.
- You will join Praveen's weekly alert review.
- I will check in midweek, Wednesday (Sep 16), not to supervise.

## Action items

| ID | Action item | Owner | Due |
|---|---|---|---|
| A-260910-1 | Add "customer confirmed" to the ticket close checklist | Riley | Not set |
| A-260910-2 | Automate the replica rebuild runbook (ACT-121) for the automation goal | Riley | Not set |
| A-260910-3 | Join Praveen's weekly 30-minute alert review | Riley | When the review starts |
| A-260910-4 | Midweek check-in with you during the on-call week | Kevin | Wed, Sep 16 |

## Still open from earlier

- Nerves about being primary: you raised it in your June 30 check-in and again today, now tied to April. Support in place: Praveen as secondary, the midweek check-in and the alert review.
- ACT-121, automating the replica rebuild, has been open since last year. You picked it up today.

## Your goals

- **On-call certification (40%, shadowing plus a first primary week by end of Q3):** the first primary week starts Sep 14 and finishes before Q3 ends on Sep 30.
- **Automation (30%, automate one manual runbook end to end):** you chose the replica rebuild (ACT-121). It is a strong pick because it has a baseline (38 minutes in the February incident) and closes a stale action item.
- **Customer communication (30%, close tickets only with confirmed customer resolution):** the Keller & Moss ticket was closed before customer confirmation and reopened. You owned it and have a concrete fix.
