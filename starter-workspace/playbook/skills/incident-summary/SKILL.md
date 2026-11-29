---
name: incident-summary
description: Write a post-incident summary from the incident's ticket and timeline. Use when someone asks for an incident summary, a post-incident review or a write-up of an outage.
---

# Incident summary

Purpose: Write a post-incident summary that someone who was not there can follow: what happened, what it cost and what was changed.
Sources: the incident's ticket, its timeline and the notes shared in this session. Nothing else.
Last reviewed: 2026-10-18

When asked for an incident summary:

1. Timeline: what happened, in order. Give each line its time and the time zone.
2. Impact: who was affected, how, and for how long. Give numbers where the sources give them.
3. Cause: what the sources show caused it. If the cause is not known yet, say so. Do not guess.
4. What was changed: each fix or change made, and whether it is temporary or permanent.
5. Open questions: what is still not known, and which role is finding out.
6. Use roles, never names: "the on-call engineer", "the incident commander". Refer to a customer by the
   ticket number.
7. Describe what happened, not who was at fault.
