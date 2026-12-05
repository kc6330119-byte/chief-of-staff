# Chief of Staff for Managers

A Mac app for a manager's meetings. It shows what is in a workspace: a folder of plain files that Claude Code
keeps for you. Meeting summaries in Markdown, the people you meet, the books you draw on, the assistant's own
instructions and agents, and a log of corrections. The files are the source of truth. The app reads them and
writes only four of them: what you close and re-date, your notes between meetings, your book list and the
corrections log.

A Rust core reads and writes the files and answers every request. The interface is drawn with HTML, CSS and
JavaScript inside a native macOS window (the system's own WebKit, through Tauri). There is no server, no
browser and no network port.

Version 0.6.0, built from Mission Control Native 0.1.1.

## Download

Download `Chief-of-Staff-for-Managers-0.6.0-universal.dmg` from [the latest release][latest]. It runs on
macOS 13 or later, on Apple silicon and Intel Macs.

1. Open the `.dmg`. A window shows the app and a shortcut to Applications.
2. Drag "Chief of Staff for Managers" onto Applications.
3. Eject the disk image, then open the app from Applications.

The app and the `.dmg` are signed with a Developer ID and notarized by Apple, and the notarization ticket is
stapled to both. The first time you open the app, macOS asks you to confirm, and says that Apple checked it
for malicious software and found none. The stapled ticket lets it open on a Mac that is offline.

[latest]: https://github.com/kc6330119-byte/chief-of-staff/releases/latest

## Opening a workspace

On first launch the app asks for your workspace folder. You can:

- **Choose Folder…** to open your own workspace.
- **New Workspace…** to start your own workspace in a folder you name: see "Start your own workspace"
  below.
- **Open Sample…** to save a copy of the sample workspace to a folder you name, and open it. The sample is
  fictional: an invented company and team, and one real name, the manager's. Its three book-notes files are
  placeholders. Its `actions/ledger.json` has four items already closed, on Sep 16 and Sep 22, so Today's
  Completed tile and activity chart have something to show. While it is open, the sidebar shows "Recreated
  demo data". The sample never replaces a file or folder that already exists.
- **Quit.**

The app remembers the folder. To switch, use File ▸ Choose Workspace… (⌘O), File ▸ New Workspace… or
File ▸ Open Sample Workspace…, and the window title shows which folder is open.

If a folder has no `meeting-notes`, `CLAUDE.md`, `library` or `corrections`, the app warns that it may not be
a workspace before it opens it.

## Start your own workspace

1. Choose File ▸ New Workspace…, or click **New Workspace…** on the welcome window, and name the folder. The
   app makes it and opens it. It holds the coach, the five agents, three skills (review-transcript,
   share-notes and learn-my-voice), the hook that checks each summary, the summary template, the placeholder book notes, an empty corrections log, a starter
   team playbook in `playbook/` and a `people.md` with one row for you, and nothing from the sample.
2. In Terminal, go to the new folder, start `claude` and type `Set up my workspace`. The coach asks for your
   name, role, company and the people you meet with, then writes `people.md`, puts your name and company
   in the coach, the agents, the skills and the template, and sets the playbook's dates to today. In one line,
   with the new folder's path:

   ```sh
   cd "<folder>" && claude "Set up my workspace"
   ```

Then start a new Claude Code session in the folder.

The app can start step 2 for you: click **Set up in Claude Code** once the new workspace is open, or the link
in the app's Help.

## The pages

The sidebar holds seven pages. The app opens on Today. Below them, **Help** opens the Help page: getting
started, everyday use, an FAQ and troubleshooting. `help.md` in this repository is the same text.

- **Today**: a briefing, counted to the as-of date (today, or the sample's newest meeting). Five tiles: Due
  today, Overdue and Due this week, each of which filters the list, then Completed and Team alerts. "Needs you
  now" lists your items and those owed to you that are past due, due within a week or open more than 30
  days, then the items a later summary disagrees with your Board about: Close, Re-date, Keep open, Keep
  closed and Reopen work here. Team health shows heavy loads, overdue items owed to you, reports with no 1:1
  in 30+ days, and how many items await your input. A Week picker, This week or Last week, starts on This
  week each time and changes Completed, the reflections (the Coach's own bold headlines from that week's
  summaries, word for word) and the week in numbers; Your overdue items and 1:1 coverage stay as of
  the as-of date, and say so. A chart shows six weeks of items created, completed and overdue. Search, at
  the top, finds action items, meetings and people, and never searches a note's text or a Manager-only
  note. If `people.md` has no single person marked "me", the list holds those items whoever owns them, and
  Team health says why it can't be shown. The sidebar's Today item shows how many rows need you.
- **Meetings**: every summary, newest first, and "Tracked items across all meetings": each action item with its
  ID, owner, first-seen date, age and latest status, word for word. Filters: Hide closed (closed on the
  Board, or reported done or dropped in a summary), Hide suggested, and owner. The list of summaries has its own filter, Attendee, which shows only the meetings that
  person attended. Each summary has one line about its shared note: "No shared note", "Shared note: ready", or
  "Shared note: not ready" with the number of things the check found. A meeting's own page has a Shared note
  block: see "Shared notes on the Meetings page" below.
- **Board**: To do, Doing, Done. Every action item with a usable ID is a card, in To do until you move it.
  Moving a card into Done closes it; moving it out reopens it. Drag cards, or use the arrows and the Close and
  Reopen buttons. An action item opens in place for your own due date and a note; "Use the summary's date"
  drops yours. Add, edit and delete your own cards. Suggested items are hidden until "Show suggested", and
  have one action, Accept. What a summary reports never moves a card; it shows as a tag.
- **People**: you at the top, then reports, your manager, peers and others, in `people.md` order. Each row
  shows the last meeting with you, what they owe you and what you owe them, how many of your notes about
  them are dated since that meeting and, for reports, two flags: no 1:1 for more than 30 days (or none yet),
  and a busy week (three or more of their open items past due or due within seven days). Names in the summaries that are not
  in `people.md` are listed below. One person's page has what they owe you, what you owe them (with Close and
  Re-date), "Notes between meetings" and the meetings they attended.
- **Agents**: the coach (`CLAUDE.md`), each agent in `.claude/agents/` and each skill in `.claude/skills/`
  (marked "Skill", with its command, such as `/review-transcript`), read-only, with a "Review due" mark
  after 30 days. The rules on each card are collapsed until you open them: click "Rules (N)", or use the
  keyboard. Each card opens on its own, and all are closed again when the page loads. Below them, "Rules learned": the corrections log, where you add a correction.
- **Playbook**: the team playbook, read-only, from a `playbook/` folder in the workspace: the version and date
  of the newest entry in `playbook/CHANGELOG.md` (`## <version> · <date>`), then one card each for
  `playbook/rules.md`, each skill in `playbook/skills/`, each agent in `playbook/agents/` and each guardrail in
  `playbook/hooks/` (a `.sh` script whose header comment lines give its Purpose, what it Blocks, the Tool it
  applies to and its Last reviewed date), with the Agents page's "Review due" mark. Today's review-due count
  stays the agents' own. A link in `playbook/` is never read or followed. A workspace with no `playbook/` shows
  a short notice. Claude Code does not use the folder by itself. See "The team playbook" below.
- **Library**: your books, your ratings and your own notes. The sample contains no text from any book, and
  the Library shows only what is in your own notes files.

Anything marked "Manager-only note" in a summary, and the text of your notes between meetings, stays hidden
until you turn on "Show private notes". The switch is off each time the app starts or a page is reloaded.

When a table, field or date can't be read reliably, the app shows "could not read" and lists the problem.
It never guesses.

### Notes between meetings

On a person's page, or on a meeting's page under "Since this meeting", you can add a short note: a date (today
by default, never later; see "Ages and dates"), one person from `people.md`, the text (up to 2,000 characters), and optionally a
meeting that person attended and one action item. Edit and Delete need the text shown. Without `people.md`,
notes can't be added and the box says why. Board cards and Today rows show "1 note" (or more), linking to the
person.

The notes are yours. The coach reads them before it writes a summary, never presents one as something said
in the meeting, and never puts one in Action Items. A work fact from a note, such as an item that is done or a
date that has moved, may go in that item's row under Open Items from Earlier Meetings as "Kevin noted on
<date>: …". Anything else goes only in the Manager-only note.

### Ages and dates

Ages count to today. In the sample, which holds the file `.sample-workspace`, they count to the newest
meeting's date instead, so the sample reads the same on any day.

## Using it with Claude Code

The summaries and the coaching come from Claude Code, run in the same folder. You need Claude Code installed
and signed in.

1. In Terminal, go to your workspace folder and start `claude`. The app's window title shows which folder
   that is.
2. `CLAUDE.md` is the coach. It is active as soon as the session opens. The agents are the files in
   `.claude/agents/`; the sample has five, described in "The agents" below. To see which ones a
   session has, ask `Which agents in .claude/agents can you use in this project?`
3. To review a meeting, type `/review-transcript transcripts/<file name>`, or ask in plain words. Both use
   the review-transcript skill in `.claude/skills/`. As Claude saves the summary, the app checks it, and
   Claude fixes anything the app reports. The check needs the app at 0.4.0 or later.
4. For the version of a summary that you can send to the other person, type
   `/share-notes meeting-notes/<file name>`: see "Shared notes" below. `/learn-my-voice` writes
   `templates/voice.md`, the voice page that share-notes follows.

### The check on each summary

The workspace's `.claude/settings.json` holds a hook that Claude Code runs after each Edit or Write. It runs
`.claude/hooks/check-summary.sh`, which passes over any file outside `meeting-notes/`, `playbook/` and `shared/`, and for
a summary runs `chief-of-staff --hook` from the app in /Applications or ~/Applications: the same check as
Meetings, on that one summary. A save in `playbook/` gets the team playbook's export check instead (0.5.0 or
later): see "The team playbook" below. A save of `shared/<name>.md` gets the shared notes' check (0.6.0 or
later): see "The check on a shared note" below. What it could not read goes back to Claude, which fixes the summary. The script and the app
only read; they write, change and delete nothing. If the app isn't installed, or is older than 0.4.0, the
script doesn't start it and the summary is saved unchecked.

Claude Code runs a workspace's hooks without asking: once you trust a folder (it asks the first time you
start it there, and `claude -p` never asks), it runs whatever hooks the folder's `.claude/settings.json`
holds. Read `.claude/settings.json` in any workspace someone gives you before you start Claude Code in it;
`/hooks` lists a folder's hooks. To turn ours off, delete the hook from `.claude/settings.json`.

To add the check to a workspace made before 0.4.0, copy `.claude/settings.json`, `.claude/hooks/` and
`.claude/skills/` from a new copy of the sample, adding the hook to your `settings.json` if you already have
one rather than replacing it, and change Kevin to your name in each skill. Your `CLAUDE.md`'s own review
steps can stay or go: both work, but the skill is the one kept up to date.

A workspace made before 0.6.0 has no share-notes or learn-my-voice skill, and its hook passes over a save in
`shared/`. From a new copy of the sample, replace your `.claude/hooks/check-summary.sh`, copy
`.claude/skills/share-notes/` and `.claude/skills/learn-my-voice/` (changing Kevin to your name in each), and
add the standing rule about `shared/` to your `CLAUDE.md`. Don't copy the sample's `templates/voice.md` or
its `shared/`: they are Kevin's. Help has the steps.

From Terminal, `"/Applications/Chief of Staff for Managers.app/Contents/MacOS/chief-of-staff" --check <folder>`
runs the same check on a whole workspace without opening a window (`--file meeting-notes/<name>.md` for one
summary). It prints "Nothing could not be read", or the count and one line for each, and exits 0, 1 when
something could not be read, or 2 when the folder can't be read as a workspace. With `--playbook` it runs the
team playbook's export check instead.

### The check on a shared note

A summary in `meeting-notes/` is written for the manager. A shared note is a version written to the other person in the meeting, saved as
`shared/<the summary's file name>`: a title, then `**For:**`, `**From:**`, `**Meeting:**` and
`**Source:** meeting-notes/<file name>` lines, then five sections (What we covered, What we decided, Action
items, Still open from earlier, Your goals). A note may also have one opening line, a paragraph between the
four lines and the first section, and one closing line, a paragraph after the last section; the check reads
both as it reads every other line. `--check <folder> --file shared/<name>.md` checks one note and
prints "Ready to share" (exit 0), or what it found (exit 1); exit 2 when the folder can't be opened or `shared/`
has no such note. Add `--json` for the same as JSON. A note is not ready to share while the check finds any of:

- no `For:` or `Source:` line, a `For:` person who isn't in `people.md` or is the manager, a source that isn't a
  summary in `meeting-notes/`, or a `For:` person who is not an attendee of the source;
- the words "Manager-only", or the mark "(suggested)";
- six or more words in a row that also stand in the source summary's Other Insights section (outside quotation
  marks there), in another person's entry under its Goals Review, or in a note in `notes/notes.json`;
- an action item ID that no summary defines, or one defined in a meeting the `For:` person did not attend;
- a path under a home folder, or an email address;
- six or more words in a row that also stand in a row of the source summary that a shared note may not take: an
  Action Items row marked "(suggested)" or whose Status is Suggested, an Open Items from Earlier Meetings row
  marked "(suggested…)", or an Open Items row whose ID is defined in a meeting the `For:` person did not attend.
  An Open Items row with no ID is not such a row.

For words in a row from Other Insights, from another person's Goals Review entry and from a row a shared note may
not take, a run of words does not count when the same run, whole, also stands in a place of the source summary that
a shared note may take it from: the Executive Summary; an Action Items row that is not marked "(suggested)"; an
Open Items from Earlier Meetings row whose ID is defined in a meeting the `For:` person attended (not a row with
no ID, nor one marked "(suggested…)"); Flip Cards or FAQ; and the `For:` person's own entry under Goals Review. No
other part of the summary exempts a run, and nothing exempts words from a note in `notes/notes.json`. Table rows
are compared cell by cell.

Each finding names the file and the line and shows the shared note's own line; it never shows the summary's
text or a note's. Listed with the result, and never blocking: each person in `people.md` who was not in the
meeting and is named in the note, with the number of lines that name them. The check reads only: a file in
`shared/` is never read as a meeting, and nothing is written.

What the check can't catch: it compares words and does not understand them. The same thing said in other
words, a phrase shorter than six words, something true that this person should not read yet, a mistake in the
summary itself, and tone all pass. "Ready" means the check found nothing, not that a note is safe to send. Read
every note before sending it.

### Shared notes

The share-notes skill (`/share-notes meeting-notes/<file name>`, in `.claude/skills/share-notes/`) writes a
shared note from one summary. With no summary named, it lists the summaries that have no shared note and asks
which. It writes to the other person as "you", in the format above, and follows `templates/voice.md` when
there is one; without it, it writes plainly and says so. It never carries anything from Other Insights (the
Manager-only note included), anything marked or listed as suggested, another person's Goals Review entry (the
manager's included), an open item from a meeting this person did not attend, Flip Cards or FAQ, or anything
from `notes/notes.json`, which it does not read. From the Executive Summary it takes only what was said in
this meeting: not a sentence that says something did not come up, and not one that cites another summary. An
Open Items row with no ID gives its subject, with what the Executive Summary says was said about it, and
never its count of times raised, its dates or its "Status now" wording. Your goals gives each goal's name and
target, then what was said in the meeting that bears on it, with no status label and no figure or assessment
that was not said. The manager is "I" or "me" throughout, the Action item cells included; What we covered
has one line per topic and Still open from earlier one line per item. What we decided holds only decisions
that are not already a row under Action items, and reads "Nothing beyond the action items." when every
decision is a row there. A line under Still open from earlier says what was said about its item only when
no line above already says it; otherwise it ends at Open, Done or Dropped. Outside quotation marks a note
has no "today", "this morning", "tomorrow", "next week" or "last week": it gives the date, or words that
still read right a week later, and a Due cell gives the date. A note may open with one line, two
sentences at most: thanks or credit the Executive Summary reports the manager gave in the meeting, in the
manager's words where it quotes them, and the person's action item with the nearest due date. It may close
with one sentence from the Closing part of the voice page, when a phrase there fits a written note. Neither
line adds praise, a promise, a wish or advice that the summary does not report as said: the manager reads
the note before sending it, and anything warmer is the manager's to add. The app checks the note on each save
and tells Claude the result. A line the check finds whose content came from a part a note may carry is
written again, closer to that part's words, and saved again; found again after one rewrite, it is taken out
and the reply says which fact is missing, for the manager to add by hand. Otherwise a line is taken out only
when its content came from a part a note never carries. (A line rewritten as "I" can match a row that quotes the manager.) Its
reply has the same headings every time: what the check found, naming each line it found, where the opening
and closing lines came from, what it left out by section and count, never by content, and which colleagues
the note names, with any name in the note that is not in `people.md`. It counts only whole rows, cards,
entries and points, and of a part says "part of" and nothing more. It never says a note is safe
to send, and it sends nothing.

So that a shared note can draw on it, the review-transcript skill keeps the Executive Summary to what was
said in the meeting. A comparison with an earlier meeting, anything from another meeting's summary and
anything that did not come up go in Other Insights, or in an Open Items row's "Status now". It holds no
assessment of a person either, such as how they seemed or sounded: that goes in Other Insights, and anything
about wellbeing in the Manager-only note. Its first sentence may describe the meeting itself: its length
and its topics. All six of the sample's summaries follow this.

The learn-my-voice skill (`/learn-my-voice`) writes `templates/voice.md`, the voice page: at most fifteen
lines, about 250 words, from the manager's own lines in `transcripts/` and nothing else. The manager is the
person marked "me" in `people.md`. Each line is a bullet that starts with its part in bold, one or two lines
a part: how they open and close, how long their sentences run, phrases they use often (each quoted with its
meeting date, two meetings in one date list), how they give credit and ask questions, and words they don't
use. The page has no counts, averages or shares. It is about wording only: no judgment of anyone, and never
a quote from another person's lines. If the page exists, the
skill shows what would change and asks before replacing it; with fewer than two transcripts it says the page
is thin. The app does not read the voice page.

The sample has both skills, a voice page made from its two transcripts, and one shared note,
`shared/2026-09-08_kevin-praveen_1on1.md`, written by following the share-notes skill. A new workspace has both
skills, and no voice page and no shared notes.

### Shared notes on the Meetings page

A shared note belongs to the summary its `**Source:**` line names, whatever the note's own file is called.

- On the Meetings page each summary has one line: "No shared note", "Shared note: ready", or "Shared note: not
  ready" with the number of things the check found. Notes whose Source names no summary are listed in one
  notice, by file name, as could not be matched to a meeting.
- A meeting's own page has a Shared note block: the state; for a note that is not ready, each finding with its
  line number and the note's own line; and "Before sending, read the lines that name:" with the colleagues
  the check lists and their line counts. A finding shows only the shared note's own line, never the
  summary's Other Insights, a Manager-only note or one of your notes between meetings.
- **View** opens the note on a page of its own, formatted like a summary, with its state at the top, Copy and
  a link back to the meeting. The note is shown whole: it is what would be sent.
- When the app's window becomes active again, say on coming back from Terminal, the open page reads its
  shared-note parts again and redraws only those: the Meetings list's per-summary lines and its notice, a
  meeting's Shared note block, or the View page. When nothing has changed, nothing is drawn. Nothing else on
  the page is drawn again, the scroll position stays, and nothing is written.
- **Copy** puts the note on the clipboard as formatted text, with the note's Markdown as the plain-text form,
  so it pastes with its headings, lists and tables into mail or a document, and as Markdown into a plain-text
  field. The copy leaves out the note's `**Source:**` line in both forms, since the person receiving the note
  has no use for a file name from the manager's workspace; View still shows it, and the file is not changed.
  It replaces what the clipboard held. The app checks the note again at that moment: while the check
  finds anything, Copy is off and says why, the core refuses to hand over the note's content for copying, and
  there is no way to skip the check in the app.
- With no note, the block has one button, **Write shared notes in Claude Code**, which opens Terminal in the
  workspace with `/share-notes meeting-notes/<the summary's file name>`. This is the one button that carries a file name into a command, so it starts only for a
  summary the app lists whose name is made of letters (A to Z), digits, ".", "-" and "_", and never one with
  ".." in it. For any other name it is off, nothing is copied or run, and the page says the name can't be
  passed to Terminal: rename the summary, or type the command yourself.

Opening these pages, View and Copy write nothing in the workspace. Copy and the button are in the app only.

### The team playbook

`playbook/` holds what a team wants every assistant to follow: standing rules (`rules.md`), skills
(`skills/<name>/SKILL.md`), agents (`agents/<name>.md`), guardrails (`hooks/<name>.sh`) and a changelog whose
newest entry gives the version. The Playbook page shows it, read-only.

The sample and a new workspace come with a starter playbook, version 1.0.0, that names no person and no
company:

- `rules.md`: three standing rules. Never put a customer's name, email address or account number in anything
  you write, use the ticket number; say what you changed and what you left alone; ask before deleting or
  overwriting anything you did not create in this session.
- `skills/handover-note/`: a shift handover note. What is finished, what is in flight with its next step, what
  is waiting on someone, by role.
- `skills/incident-summary/`: a post-incident summary. Timeline, impact, cause, what was changed, open
  questions. Roles, never names.
- `hooks/block-destructive.sh`: a guardrail on the Bash tool, in plain `sh`. It blocks `rm -rf` on `/` or a
  home folder, `git push --force`, `git reset --hard`, and `DROP DATABASE` or `DROP TABLE`. It matches the text
  of a command and follows no variable, alias or script, so it stops a slip, not someone set on getting past
  it; a command that only mentions one of these is blocked too. It does nothing in the workspace itself, only
  in a project the kit is installed in.
- `CHANGELOG.md`: one entry, 1.0.0.

**The export.** Under the version, the Playbook page says "Ready to export" or lists what the export check
found, grouped by file. **File > Export Team Playbook…**, or **Export…** on the page, runs the check and, only
if it finds nothing, writes a kit to a new folder outside the workspace, `team-playbook-<version>`: the
playbook's files byte for byte, a Claude Code plugin manifest, the guardrails as hooks, and a README with both
ways to install it. The check finds anything that could not be read, a link, a file that is not text, a
missing version, a name from `people.md`, a path under a home folder, an email address and the words
"Manager-only". It can't be skipped.

**The check, from Terminal and on each save.**
`"/Applications/Chief of Staff for Managers.app/Contents/MacOS/chief-of-staff" --check <folder> --playbook`
runs the export check on the whole playbook without opening a window. It prints "Ready to export", or the
count and one line for each finding (the file, the line and what was found), and exits 0, 1 when it found
something, or 2 when the folder can't be opened or has no `playbook/`. `--json` gives the same as JSON. The
workspace's hook runs the same check each time Claude Code saves a file in `playbook/`: what it finds in that
file goes back to Claude to fix, and with nothing found the app tells Claude the file is ready to export. The
coach's `CLAUDE.md` has a standing rule to match: `playbook/` is shared with the team, so nothing from a
meeting or a note goes in it, and no name from `people.md`. The check on each save needs the app at 0.5.0 or
later.

**Installing a kit.** The kit's own README has the steps. In brief, in the project that is to use it:

- Route 1, as a plugin: `claude plugin marketplace add "<the kit's folder>" --scope project`, then
  `claude plugin install team-playbook@team-playbook-kit --scope project`. Skills and agents are then prefixed
  `team-playbook:`. The install writes the kit folder's path into the project's `.claude/settings.json`, so
  for a project shared in a repository, use Route 2, or keep the kit in a git repository and give that address
  in place of the folder's path.
- Route 2, by copying: the skills, agents and scripts go into the project's `.claude/` folder, and the
  entries in the kit's `settings-hooks.json` into its `.claude/settings.json`.

Either way, `rules.md` is copied into the project as `team-rules.md` and linked from its `CLAUDE.md` with one
line, `@team-rules.md`. Use one route, not both.

### Prompts to try

| To do this | Type this |
|---|---|
| Turn a transcript into a meeting summary | `/review-transcript transcripts/Riley 1-1 - 20260929.txt`, or `Review the transcript transcripts/Riley 1-1 - 20260929.txt` |
| Write the version of a summary to send to the other person | `/share-notes meeting-notes/2026-09-15_kevin-sam_1on1.md` |
| Describe how you word things, for shared notes to follow | `/learn-my-voice` |
| Prepare before you ask someone for something | `Use the negotiation-prep agent. I want to ask Praveen to run pairing sessions with Riley.` |
| Check a plan against your own coaching points | `Use the blind-spot-check agent on this plan: <your plan or draft message>` |

After a review, click Meetings in the app to see the new summary. If the page is already showing, reload it
with View ▸ Reload (⌘R). Its action items are on Today and the Board straight away.

### The summary format

The template is `templates/meeting-summary-template.md`. The coach gives every new action item an ID,
A-YYMMDD-n (the meeting date and its row number), and never changes or reuses one. When another summary
already uses IDs for that date, it adds the next letter after the date: A-YYMMDDb-n, then A-YYMMDDc-n. Each
item has one owner, spelled as in `people.md`, the words said about when it is due, and a due date only when
those words fix a day. An earlier item is never listed again as new: it goes under Open Items from Earlier
Meetings with its ID, and its "Status now" starts with Open, Done or Dropped. The coach reports; only you
close an item, in the app.

The app follows an item by its ID. A row with no ID is shown on Meetings as "no ID" and can't be on the
Board. Keep shared or exported copies of a summary outside `meeting-notes/`, for example in `shared/`: every
file in `meeting-notes/` is read as its own meeting, so a copy there repeats its IDs.

The app reads a date in a summary written Aug 13, 2026, 13 August 2026 or 2026-08-13, but never as 03/08/2026,
which could mean two different days. When an earlier item's From can't be read, the date in its ID is the day it
was first seen: A-260813-4 was first seen on Aug 13, 2026.

The app also reads summaries written a little differently:

- Header fields in any capitals, written `**Attendees:**` or `**Attendees**:` anywhere in the summary, or
  `Attendees:` at the start of a line above the first `##` heading or `---` line. Participants is read as
  Attendees, and Meeting type as Type.
- The headings "Action Items" and "Open Items from Earlier Meetings" in any capitals, with or without a colon
  at the end. "Next steps" is still not "Action Items".
- A "Status now" that starts, in any capitals, with Open, In progress, Ongoing, Pending, Still open, Not
  started, Blocked or Partially (open); Done, Closed, Completed, Complete, Resolved or Finished (done); or
  Dropped, Cancelled, Canceled or Abandoned (dropped). Any other word counts as open and is listed as a
  problem.

An earlier item whose ID is dated before your oldest summary in `meeting-notes/` is not a problem: its meeting
isn't saved there. Meetings lists it once, with its latest status and the note "from before your first saved
summary", and it is not on the Board or Today. On Meetings, the things that could not be read are grouped by
kind, the most common first, with a count for each; open a group to see its files.

### Before you start

- The sample has two transcripts to try, `transcripts/Praveen 1-1 - 20260922.txt` and
  `transcripts/Riley 1-1 - 20260929.txt`. A new workspace has an empty `transcripts/` folder: put your
  transcripts in it.
- Before you record a meeting: ask the people in it, follow your company's rules, and know that Claude Code
  sends what it reads to the model. Help says more, under "Before you record".
- The coach reads the meeting date from inside the transcript, in whatever form it is written, and saves the
  summary as YYYY-MM-DD_<transcript name>.md. The app reads the meeting's date from the start of that name. If
  the date is unclear, the coach asks.
- `people.md` lists everyone in your meetings: Name, Role, Relationship (me, report, manager, peer or
  other) and Also called. Mark yourself "me". The coach asks about any name it can't find there. Today and
  People need it to tell what you owe from what is owed to you.
- The sample's book notes are placeholders. Expect the coach to say so until you write your own notes in
  `library/`.
- The sample is written for a fictional team. To make it yours, follow "Changing the coach and the agents"
  and "Your own goals" below, put your own people in `people.md`, and remove the sample's summaries from
  `meeting-notes/`. The coach and the agents read the summaries there.
- The sidebar shows "Recreated demo data" while the workspace holds a file named `.sample-workspace`. Delete
  that file, then reload with View ▸ Reload (⌘R), to remove the badge. It is hidden: in Finder, press
  Command-Shift-period to show it.
- For real work, a new workspace is cleaner than converting the sample: see "Start your own workspace"
  above.

### Changing the coach and the agents

The coach is `CLAUDE.md`. Each agent is a file in `.claude/agents/`. Change them in a Claude Code session or
in any text editor. No special wording is needed: name the one you mean and say what should change, for
example `Change the negotiation-prep agent so it asks me for a deadline first.`

The Agents page reads these files each time it loads. A change shows when you click to another page and
back, or reload with View ▸ Reload (⌘R). Each card is built from set parts of the file:

| On the card | Comes from |
|---|---|
| Name | the `name:` line at the top of an agent file, with hyphens shown as spaces: `negotiation-prep` shows as "Negotiation prep". Without that line, the file name. The coach is always named "Coach". |
| Tools | the `tools:` line at the top of an agent file. Without it, the card has no Tools line. |
| Purpose, Sources it may read, Last reviewed | the lines that start with `Purpose:`, `Sources:` and `Last reviewed:` |
| Rules | the first numbered list in the file, with the line just above it as a caption. Collapsed behind "Rules (N)" until you open it. |

If Purpose, Sources, Last reviewed or the rules are missing, the card says "could not read" in that place
and the page lists the problem at the top. The coach or agent still works in Claude Code. To keep the card
whole, add this to your request:

`Keep the Purpose, Sources and Last reviewed lines and the numbered rules. Set Last reviewed to today's date
as YYYY-MM-DD.`

- "Review due" shows when the Last reviewed date is more than 30 days old. If the date is missing or can't
  be read, the card shows "Review date unknown" instead. The date changes only when someone edits it.
- Claude Code decides when to use an agent from the `description:` line at the top of its file. If you
  change what an agent is for, change that line too, and say when to use it.
- A new `.md` file in `.claude/agents/` gets its own card. Remove a file and its card goes.
- The Library page uses the same names and Sources lines. If you rename an agent, a book whose "Used by"
  still has the old name shows it with a "?". If a book's "Used by" and an agent's Sources line disagree
  about the book's notes file, the book gets a ⚑ check mark. Edit the book or the Sources line to match.
- Start a new Claude Code session after a change. Claude Code reads `CLAUDE.md` when a session starts.
- The sample's `CLAUDE.md` opens by naming its manager, Kevin, and a fictional company, Harborline Cloud.
  Kevin's name is also in later rules of `CLAUDE.md`, in the weekly-brief section, in each agent's
  `description:` line, in each skill and in the summary template. Change these to your own name, role and company first.
  The sample's `templates/voice.md` describes Kevin's wording, and its `shared/` holds a note of his: delete both.

### Your own goals

The app does not show goals. Claude Code reads them: the coach when it reviews a transcript, and the
negotiation-prep and one-on-one-prep agents.

- Put goals in `goals/` as text (`.md`) files, one per person or one for the team. The sample has one file
  for a whole team. Copy its layout, then remove it once your own files are in place, so fictional goals
  are not mixed with yours.
- If your goals are PDFs, convert them once. Put the PDFs in a folder of their own in the workspace, such
  as `goals-source/`, and ask for each one: `Read goals-source/<name>.pdf and write goals/<name>.md in the
  layout of the sample goals file. Copy the goals, weights, measures and dated check-ins exactly. Add
  nothing.` Then check each file against its PDF. Tables are where a conversion goes wrong.
- Text files matter for two reasons. Claude Code's search works on text and does not look inside a PDF.
  And the coach uses only check-ins dated on or before the meeting, so it has to be able to read the dates.
- With one file per person, change step 1 of `CLAUDE.md` from "the goals file" to "the goals files for the
  people in the meeting".
- Goals, meeting notes and your notes between meetings about real people are personnel data. Check your
  employer's rules before you put them through any AI tool, and keep them out of anything you share.

### The agents

The sample's `.claude/agents/` holds five agents. Each one only reads files and answers in the chat.

| Agent | What it does |
|---|---|
| `negotiation-prep` | Prepares you before you make a request or negotiate with someone. |
| `blind-spot-check` | Checks a plan or a draft message against your own recurring coaching points. |
| `commitment-tracker` | Lists what you have committed to in your meetings and have not closed. |
| `one-on-one-prep` | Briefs you before a one-on-one: what's open, what you owe them, what they owe you, and what to ask. |
| `risk-radar` | Lists the work risks stated in your meetings and how each one has changed. |

The weekly brief is not an agent but the last section of `CLAUDE.md`, "When Kevin asks for the weekly brief",
so it has no card of its own: it runs the agents and writes one page of priorities, decisions needed,
collisions and a draft escalation. The Coach card doesn't show its rules either, because a card shows only
the first numbered list in its file and the weekly-brief rules are a bulleted list further down.

#### What they read

commitment-tracker, one-on-one-prep, risk-radar and the weekly brief work from the action items:

- Every action item has an ID, such as A-260505-1. They follow an item from meeting to meeting by its ID,
  never by its wording.
- Whether an item is open or closed comes from `actions/ledger.json`, the file the app writes when you close
  an item on Today, the Board or a person's page. An item is closed only when the ledger has it in Done. With
  no entry, or no ledger, it is open. When a summary and the ledger disagree, they show both.
- commitment-tracker and one-on-one-prep read `people.md` to know who is who. You are the person marked "me"
  there.
- one-on-one-prep also reads `notes/notes.json`, the notes you write in the app between meetings. Under "My
  notes since then" it prints your notes about that person, dated after your last meeting, word for word in
  the chat.
- The weekly brief never copies a note's text. It says only that a note exists, and its date.
- None of them repeats anything from a Manager-only note.
- None of them reads a book's notes in `library/`.

#### Prompts to try

With the sample, give an "as of" date. The sample's newest meeting is Sep 22, 2026, and without a date the
agents count ages to today.

    Use the commitment-tracker agent. What do I owe, as of Sep 22, 2026?
    Use the risk-radar agent. What are the risks, as of Sep 22, 2026?
    Use the one-on-one-prep agent. I'm meeting Sam. As of Sep 22, 2026.
    Give me the weekly brief as of Sep 22, 2026. I'm meeting Sam and Riley this week.

#### Adding them to a workspace you already have

A workspace made from an earlier sample has only `negotiation-prep` and `blind-spot-check`. To add the
others, make a copy of the sample with File ▸ Open Sample Workspace… (or use `sample-workspace/` in this
repository), then:

1. Copy `commitment-tracker.md`, `one-on-one-prep.md` and `risk-radar.md` from the sample's
   `.claude/agents/` into your workspace's `.claude/agents/`. `.claude/` is hidden: in Finder, press
   Command-Shift-period to show it.
2. For the weekly brief, copy the section "When Kevin asks for the weekly brief", from its heading to the
   end of the sample's `CLAUDE.md`, to the end of your `CLAUDE.md`. It refers to the two rules in the section
   "When Kevin asks for one of his agents", so keep that section above it, and copy it too if yours doesn't
   have it.
3. Start a new Claude Code session in the workspace. To check that it has the new agents, ask
   `Which agents in .claude/agents can you use in this project?`

The Agents page shows a card for each new agent when you click to another page and back, or reload with
View ▸ Reload (⌘R).

#### What was tested

In October 2026 with Claude Code 2.1.293, on a copy of the sample with a small test ledger and one test
note, two answers from commitment-tracker, one from one-on-one-prep and two weekly briefs were checked
against the six summaries and the ledger. Each brief runs the agents itself.

What the tests found, and what was changed:

- The tracker ended one answer with full file paths. A rule was added: name a file by its file name only, and
  don't end with a list of the files used.
- The first brief used "his" for a person the summaries call "they". A rule was added: use "he", "she" or
  "they" only where the agents' answers do.
- It asked again about a decision already made. A rule was added: an item you have already kept open is not
  a decision.
- It treated a due date set in the app as a conflict. A rule was added: a due date you set in the app is your
  choice, not a conflict.
- It listed suggestions that had not been accepted. A rule was added: leave them out of "Decisions needed".

After the last run, one more rule was added to the brief: the source tags go after the draft message, never
inside it. That rule has not been run again.

#### What to know

- The weekly brief is a draft. Read it before you use it, and check any message it drafts before you send it.
- The agents name Kevin, as the sample does: in each `description:` line and in the weekly-brief section.
  Change these to your own name. The agents find you in `people.md` as the person marked "me".
- Items marked "(suggested)" are kept apart from what you agreed to, unless the ledger shows you accepted
  them on the Board.
- risk-radar lists work risks only. It is told never to list a risk about a person.
- Meeting notes and goals about real people are personnel data. Check your employer's rules before you put
  them through any AI tool.

## What it reads and writes

It reads `meeting-notes/*.md`, `people.md`, `CLAUDE.md`, `.claude/agents/*.md`, `.claude/skills/*/SKILL.md`,
`library/books.json` and the
notes files it lists, `corrections/corrections.json`, `actions/ledger.json` and `notes/notes.json`, for the
shared notes on the Meetings page `shared/*.md`, and, for the
Playbook page, `playbook/rules.md`, `playbook/skills/*/SKILL.md`, `playbook/agents/*.md`, `playbook/hooks/*.sh`
and `playbook/CHANGELOG.md`, and for its export check the other files in each skill's folder. It does not
read `transcripts/`, `goals/` or `templates/`, the voice page included: Claude Code does.

It writes only four files in the workspace:

- `actions/ledger.json`: what you close, reopen, re-date, accept and keep, and the order of the Board's
  columns. In a new workspace it is created on the first change; the sample comes with one. Opening a page
  writes nothing.
- `notes/notes.json`: your notes between meetings. Created on the first note.
- `library/books.json`
- `corrections/corrections.json`

It never writes a summary, `people.md`, `CLAUDE.md`, an agent, a skill or anything in `playbook/`,
`shared/` or `templates/`, and `--check` and `--hook` write nothing at all. Copy on a shared note writes no file: it puts the
note on the clipboard, and only when you click it. An export of the team playbook writes one new folder outside the
workspace, where you choose, and only when you ask for it: it never replaces a file or folder, and it refuses
a place inside the workspace. Each save goes to a temporary file that is
then renamed over the old one, and fields the app doesn't use are kept as they were. If one of these files
can't be read, the app says so and refuses to save it rather than overwrite it.

`board/board.json`, from Mission Control, is no longer read or written. If a workspace has one, the Board
says so once.

Outside the workspace it writes one small file, holding the workspace folder's path and nothing else:
`~/Library/Application Support/com.practicalaishift.chiefofstaff/settings.json`.

## Privacy and the network

The app opens no network port and makes no network calls. Its pages can load nothing from outside the app,
and links to websites open in your default browser, not in the app. Manager-only notes and the text of your
notes between meetings are removed by the core before a page receives them, unless you turn the switch on.
The pages have no way to the clipboard: Copy on a shared note is done by the app, which is handed the note
only when its check finds nothing.

## Build from source

You need macOS 13 or later, [Rust](https://rustup.rs) and Node.js 22 (for the Tauri command-line tool and
the tests). A universal build also needs the Intel target: `rustup target add x86_64-apple-darwin`.

```sh
npm install
npm test              # the test suite (see below)
npm run app           # run the app while developing
npm run build:app     # the release app, universal, in target/universal-apple-darwin/release/bundle/macos/
npm run check:app     # builds the app and checks it in a real window (takes a few minutes)
```

`npm run check:app` opens the app window several times and takes screenshots of it. Leave the screen
uncovered, with nothing over the window, until it finishes.

`npm run build:app` signs the app with a "Developer ID Application" identity if one is in your keychain, and
otherwise signs it ad-hoc and says so; an ad-hoc build runs on the Mac that built it. `npm run package` makes
the `.dmg` in `target/dist/`, and with a Developer ID also notarizes and staples it, using a notarytool
keychain profile named `mc-notary`. `npm run check:release` checks the result. The app runs on macOS 13 or
later.

### Tests

`npm test` runs the test suite against the Rust core, using the sample workspace in `sample-workspace/` as
its data (set `MC_TEST_DATA` to use another folder). The tests reach the core through a small test server
that listens on 127.0.0.1 while they run; it is never part of the app. Each test server is given "today" in
`MC_TODAY` (2026-10-24 unless a test picks another), so no test depends on the real date. Only the test
server reads it; the app always counts from the real date.

`SPEC.md` is the spec of Mission Control Native 0.1.1, kept as it was, with every decision made while
building it. The decisions made for shared notes in 0.6.0 are added at its end.

## Known limits

- In a folder with no `library/books.json` or `corrections/corrections.json`, the Library page or "Rules
  learned" shows a notice naming the missing file. Adding a book or a correction there is refused, and the
  app does not create those files. A copy of the sample and a new workspace both provide them.
- A page does not update by itself when a file changes on disk. Click another page and back, or use View ▸
  Reload (⌘R).
- The Meetings page lists only files in `meeting-notes/` whose names end in `.md`.
- A notes file in `library/` is listed only if its name uses letters, digits, `.`, `-` and `_`. A notes file
  whose name has a space or an accented letter is not shown.

## As is

This app is shared as it is, with no support and no warranty. Questions, issues and pull requests may go
unanswered.
