---
name: share-notes
description: Write the version of one meeting summary that goes to the other person in the meeting, and save it in shared/. Use whenever the manager asks for shared notes, notes to send, or a summary the other person can read, in plain words or with /share-notes.
---

Purpose: write the version of one meeting summary that the manager can send to the other person in the meeting, and save it in shared/ for the manager to read first.
Sources: meeting-notes/, shared/, people.md, templates/voice.md
Last reviewed: 2026-12-04

A summary in meeting-notes/ is written for the manager. A shared note is written to the other person, as "you",
with the manager as "I". It carries what was said and agreed, and nothing that was written for the manager alone.

This skill takes one summary, given as meeting-notes/<file name>. If the manager doesn't name one, list the summaries
in meeting-notes/ that have no shared note yet, and ask which one. A summary has a shared note when a file in
shared/ names it on its "Source:" line.

## When the manager asks for shared notes
1. Read the summary, people.md, and templates/voice.md if it exists. Never read notes/notes.json.
2. The note is for the other person in the meeting: the attendee who is not the manager, spelled as in people.md. If the summary has more than two attendees, ask the manager who the note is for. If that person is not in people.md, say so and stop.
3. Take only what "What a note may carry" allows, section by section. Leave out everything under "What a note never carries", and count the whole rows, cards, entries and points you leave out as you go.
4. Write to that person as "you", with the manager as "I". Follow templates/voice.md for the wording, "How a note is worded" for who is named and how long each line is, and "The opening and closing lines" for those two lines. If there is no voice page, write plainly, in short sentences, and say so in your reply.
5. Report what was said. Don't add advice, praise or a plan that the summary doesn't state as said in the meeting, and don't say what was left out.
6. Save the note as shared/<the summary's file name>, in the format under "The note".
7. The app checks the note when you save it and tells you the result. If it reports a line, ask where that line's content came from. If it came from a part a note may carry, the fact stays: write the line again, closer to the words of that part, save again, and name the line in your reply. If the check finds that line again after one rewrite, take it out, and say in your reply which fact is missing, so the manager can add it by hand. Otherwise take a line out only when its content came from a part a note never carries, and never reword such a line to get it past the check.
8. Reply in the form under "The reply": what the check found; where the opening and closing lines came from; what you left out, by section and count and never by content; and which colleagues the note names, for the manager to read those lines.
9. Never say a note is safe to send. Say the check found nothing, and that the manager should read the note before sending it. Send nothing yourself.

## The note
- Title: "# <their first name> & <the manager's first name>: <kind of meeting> notes | <the meeting's date in words>",
  such as "# Jordan & Alex: 1:1 notes | March 2, 2026".
- Then four lines, one under the other: "**For:**" and the person's full name; "**From:**" and the manager's full
  name; "**Meeting:**" and the date in words; "**Source:** meeting-notes/<the summary's file name>".
- Then five sections, each a "##" heading, in this order: What we covered, What we decided, Action items,
  Still open from earlier, Your goals.
- Action items is a table: ID, Action item, Owner, Due. Keep each ID as it is in the summary.
- A section with nothing to carry keeps its heading, with the one line "Nothing from this meeting." What we
  decided, when every decision is a row under Action items, has the one line "Nothing beyond the action items."
- One opening line may stand between those four lines and What we covered, and one closing line after Your
  goals. Each is a paragraph of its own, with an empty line before it and after it. "The opening and closing
  lines" says what each may hold. The note has no other greeting and no other sign-off.

## The opening and closing lines
- Opening line: one short paragraph, two sentences at most, written to the person as "you". It may hold two
  things and nothing else: thanks or credit, and one action item.
- Thanks or credit: for something specific, and only when the Executive Summary reports that the manager thanked
  or credited this person for it in this meeting. Use the manager's own words where the Executive Summary quotes
  them. A quote used here is not repeated lower in the note.
- One action item: the one this person owns with the nearest due date. Give its ID, what it is, and the
  date. A row whose Due is "Not set", or names no day or week, has no due date.
- If the summary reports no thanks or credit from the manager, the opening names only that action item. If there
  is neither, there is no opening line.
- Closing line: one sentence, after Your goals. Take it word for word from the Closing part of
  templates/voice.md, when that part holds a phrase that fits the end of a written note, such as "See you
  in two weeks." A recap of who does what, or a question asked in the room, does not fit. A phrase that
  says when the next meeting is fits only when the summary's Type line says the meeting is held that often.
  With no voice page, or no phrase that fits, there is no closing line.
- Neither line adds praise, a promise, a wish or advice that the summary does not report as said in this
  meeting. Why: the manager reads the note before sending it, and anything warmer is for the manager to add.

## How a note is worded
- In the note's text, the manager is "I" or "me" everywhere, the Action item cells included: "Give me a first
  draft", never "Give the manager a first draft". The Owner column keeps full names from people.md, for both
  people.
- What we covered: one line per topic, two sentences at most. No decision and no action item is restated
  there: those stand under What we decided and in Action items.
- What we decided: only decisions that are not already a row under Action items. A decision that is a row
  there is not written again here. If every decision is a row there, the section's one line is "Nothing
  beyond the action items."
- Still open from earlier: one line per item: its ID, whose it is, what it is, and the word Open, Done or
  Dropped that its row starts "Status now" with. Say what was said about it in this meeting, in one sentence
  at most, only when no line above in the note already says it. Otherwise the line ends at Open, Done or
  Dropped.
- Your goals: one line per goal.
- Days: outside quotation marks, no "today", "this morning", "tomorrow", "next week" or "last week". Write
  the date, or words that still read right a week later, such as "that morning" or "the week before". A Due
  cell gives the date, never "Today". Why: the person reads the note days after the meeting.

## What a note may carry
- What we covered: from the Executive Summary, the topics, the facts and the person's own words, and only
  what was said in this meeting. Leave out any sentence that says something did not come up or was not
  discussed, and any sentence that cites another summary or compares this meeting with an earlier one.
- What we decided: from the Executive Summary, what was agreed and who owns it, when it is not a row under
  Action items.
- Action items: each row of Action Items that is not suggested, whoever owns it.
- Still open from earlier: each row of Open Items from Earlier Meetings whose ID comes from a meeting this
  person attended. Give its ID and what it is, and what was said about it in this meeting when no line
  above already says it. For an item nobody raised, say that it was not discussed.
- A row of Open Items with no ID: carry it only when it is about this person's own work and the summary
  says it came up in this meeting. Carry its subject, and what was said about it in this meeting, taken
  from the Executive Summary. Never carry its count of times raised, its list of dates, or the wording of
  its "Status now" cell: the check passes no words from a row with no ID, so a line copied from one is
  found whenever Other Insights says the same.
- Your goals: this person's own entry under Goals Review, and only that entry. For each goal in it, give the
  goal's name and target, then what was said in this meeting that bears on it. Leave out the status label
  in front of the goal (Ahead, Behind, Milestone, On track and the like), any figure that was worked out
  and not said, and any assessment that was not said in the meeting. A goal nothing was said about gets
  "Not discussed in this meeting." Leave out anything else in the entry, such as a check-in follow-through,
  unless it was said in the meeting.

## What a note never carries
- Anything from Other Insights, the Manager-only note included.
- Anything marked "(suggested)", and any row whose Status is Suggested. In a part a note may carry, leave out
  the sentence that carries the mark.
- Another person's entry under Goals Review, the manager's own included.
- An open item whose ID comes from a meeting this person did not attend. The date in an ID is its meeting's
  date: check that summary's Attendees line. If no summary defines the ID, leave the item out.
- Flip Cards and FAQ.
- Anything from notes/notes.json, including anything the summary gives as "the manager noted on <date>".
- The words "Manager-only", the mark "(suggested)", an email address, or a path on the manager's computer.

## The reply
Every reply has these parts, in this order, with the four headings word for word. Each part is a list, never a
table.
- First, with no heading: where the note is saved, and that nothing was sent. If there is no voice page, say
  here that the note is written plainly.
- "What the check found": one line for each save, in order: what the check found and what you did about it,
  or that it found nothing. For each line the check reported, name the line by its section and its topic,
  and say whether you wrote it again or took it out. For a line taken out after a rewrite, say which fact
  is missing.
- "Opening and closing": where each line came from, such as "Opening: your words in the Executive Summary.
  Closing: the voice page", or that a line was left out and why.
- "What I left out": one line for each section of the summary, in the summary's order. Count only whole
  things: Action Items rows, Open Items rows, Flip Cards, FAQ entries, Other Insights points and Goals Review
  entries, as "5 of 11 rows" or "all 7". For part of a section, a row or an entry, say "part of" and
  nothing more: not what it was, not where else it stands, and not how many. Never say what the text was.
- "Colleagues the note names": each colleague the check lists, with the number of lines, for the manager to read
  those lines. If it lists none, say so. Then one line for any name in the note that is not in people.md,
  with the number of lines that hold it: the check does not list those.
- Last, with no heading: the check compares words, so the note is to be read before it is sent.

## What the check can't see
The app's check compares words. It finds a line copied from a part a note never carries, but not the same
thing said in other words. So the rules above are yours to keep, and the manager reads every note before it goes.

The check can also find a line a note may carry. A line rewritten as "I" can match a row that quotes the manager.
The Executive Summary says "the manager took the numbers to the director"; the note says "I took the numbers to
the director"; and a suggested Open Items row quotes the manager's words, "I took the numbers to the director".
The check finds the note's line, though its fact came from the Executive Summary. That fact stays: write
the line again, closer to the Executive Summary's words, as step 7 says.
