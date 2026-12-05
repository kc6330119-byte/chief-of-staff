// 0.6.0, step 3: the two skills, and what the sample ships with them.
//
// /share-notes writes the version of one summary that can be sent to the other person in the meeting, into shared/.
// /learn-my-voice writes templates/voice.md, the voice page that share-notes follows, from the manager's own lines in
// transcripts/. Both are in the sample and the starter, in the shape of review-transcript, so the Agents page shows
// them. The sample also ships one shared note, written by following its share-notes skill, a voice page written by
// following learn-my-voice on its two transcripts, and a second transcript to review. The starter ships the skills
// and nothing else.
//
// A skill is instructions for Claude Code: no test here runs one. What is tested is what the files say, and that what
// the sample ships is what following them gives: the note is ready by the app's own check and holds nothing a note
// never carries, and every claim on the voice page is true of the manager's own lines.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import { openPage } from './helpers/page.js';
import { SITE_DIR, startSite } from './helpers/site.js';

const TARGET_DIR = process.env.CARGO_TARGET_DIR || path.join(SITE_DIR, 'target');
const APP_BIN = path.join(TARGET_DIR, 'debug', 'chief-of-staff');
const SAMPLE = path.join(SITE_DIR, 'sample-workspace');
const STARTER = path.join(SITE_DIR, 'starter-workspace');
const WORKSPACES = [['sample', SAMPLE, 'Kevin'], ['starter', STARTER, 'the manager']];
const SKILLS = ['learn-my-voice', 'review-transcript', 'share-notes'];
// 0.6.0 shipped them reviewed on 2026-12-03; the fixes from the rehearsal moved the date.
const REVIEWED = '2026-12-04';
const SEP8 = '2026-09-08_kevin-praveen_1on1.md';
// Everyone in the sample's people.md, by full name and by the name they go by, and its company.
const SAMPLE_NAMES = ['Kevin', 'Collins', 'Dana', 'Whitfield', 'Praveen', 'Iyer', 'Sam', 'Torres', 'Riley', 'Brooks', 'Harborline'];

const read = (...parts) => fs.readFileSync(path.join(...parts), 'utf8');
const skill = (dir, name) => read(dir, '.claude', 'skills', name, 'SKILL.md');
const flat = (s) => s.replace(/\s+/g, ' ');
const sha = (data) => crypto.createHash('sha256').update(data).digest('hex');
// A "## heading" section, up to the next heading or the end.
const section = (text, heading) => {
  const at = text.indexOf(`\n## ${heading}\n`);
  assert.notEqual(at, -1, heading);
  const rest = text.slice(at + heading.length + 5);
  const end = rest.search(/^## /m);
  return end === -1 ? rest : rest.slice(0, end);
};
// The numbered steps of a section, each without its number.
const steps = (text) => text.split('\n').filter((l) => /^\d+\. /.test(l)).map((l) => l.replace(/^\d+\. /, ''));
const bullets = (text) => flat(text).split(/(?:^| )- /).map((b) => b.trim()).filter(Boolean);
const words = (s) => s.toLowerCase().replace(/[’']/g, '').match(/[a-z0-9]+/g) || [];
const runs = (s, n = 6) => { const w = words(s); return new Set(w.slice(0, Math.max(0, w.length - n + 1)).map((_, i) => w.slice(i, i + n).join(' '))); };

describe('both skills, in the sample and the starter, in the shape of review-transcript', () => {
  for (const [name, dir, manager] of WORKSPACES) {
    test(`${name}: .claude/skills/ holds the three skills, and each new one is a single SKILL.md`, () => {
      assert.deepEqual(fs.readdirSync(path.join(dir, '.claude', 'skills')).sort(), SKILLS);
      for (const s of ['share-notes', 'learn-my-voice']) assert.deepEqual(fs.readdirSync(path.join(dir, '.claude', 'skills', s)), ['SKILL.md'], s);
    });

    for (const s of ['share-notes', 'learn-my-voice']) {
      test(`${name}: ${s} has its name and description, then Purpose, Sources and Last reviewed lines, and nine numbered steps`, () => {
        const text = skill(dir, s);
        const front = text.match(/^---\nname: (.+)\ndescription: (.+)\n---\n\nPurpose: (.+)\nSources: (.+)\nLast reviewed: (.+)\n\n/);
        assert.ok(front, text.slice(0, 300));
        assert.equal(front[1], s);
        assert.ok(front[2].endsWith(`in plain words or with /${s}.`), front[2]);
        assert.ok(front[2].includes(`Use whenever ${manager} asks`), front[2]);
        assert.equal(front[5], REVIEWED);
        // The first numbered list is what the Agents page shows as the card's rules.
        const first = text.split('\n').findIndex((l) => /^\d+\. /.test(l));
        assert.match(text.split('\n')[first - 1], new RegExp(`^## When ${manager} asks`));
        assert.deepEqual(text.split('\n').filter((l) => /^\d+\. /.test(l)).map((l) => Number(l.split('.')[0])), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
      });
    }
  }

  test('the starter\'s skills are the sample\'s with "the manager" for Kevin and an invented pair in the one example, and name no one from the sample', () => {
    for (const s of ['share-notes', 'learn-my-voice']) {
      const expected = skill(SAMPLE, s).split('Kevin').join('the manager')
        .replace('such as "# Sam & the manager: 1:1 notes | September 15, 2026".', 'such as "# Jordan & Alex: 1:1 notes | March 2, 2026".');
      assert.equal(skill(STARTER, s), expected, s);
      for (const n of SAMPLE_NAMES) assert.doesNotMatch(skill(STARTER, s), new RegExp(`\\b${n}\\b`), `${s}: ${n}`);
    }
  });
});

describe('the share-notes skill', () => {
  for (const [name, dir, manager] of WORKSPACES) {
    const text = skill(dir, 'share-notes');
    const all = flat(text);
    const rules = steps(text);

    test(`${name}: it takes one summary, and with none named it lists the summaries with no shared note and asks which`, () => {
      assert.match(text, /^Purpose: write the version of one meeting summary that .+ can send to the other person in the meeting, and save it in shared\/ for .+ to read first\.$/m);
      assert.match(text, /^Sources: meeting-notes\/, shared\/, people\.md, templates\/voice\.md$/m);
      assert.ok(all.includes(`This skill takes one summary, given as meeting-notes/<file name>. If ${manager} doesn't name one, list the summaries in meeting-notes/ that have no shared note yet, and ask which one. A summary has a shared note when a file in shared/ names it on its "Source:" line.`));
    });

    test(`${name}: it writes shared/<the summary's file name>: a title, the For, From, Meeting and Source lines, then the five sections`, () => {
      assert.equal(rules[5], 'Save the note as shared/<the summary\'s file name>, in the format under "The note".');
      const note = flat(section(text, 'The note'));
      assert.ok(note.includes('- Title: "# <their first name> & <'), note);
      assert.ok(note.includes('- Then four lines, one under the other: "**For:**" and the person\'s full name; "**From:**" and '), note);
      assert.ok(note.includes('"**Meeting:**" and the date in words; "**Source:** meeting-notes/<the summary\'s file name>".'), note);
      assert.ok(note.includes('- Then five sections, each a "##" heading, in this order: What we covered, What we decided, Action items, Still open from earlier, Your goals.'), note);
    });

    test(`${name}: it is written to the other person as "you", and follows templates/voice.md; without it, it writes plainly and says so`, () => {
      assert.equal(rules[0], 'Read the summary, people.md, and templates/voice.md if it exists. Never read notes/notes.json.');
      assert.equal(rules[3], `Write to that person as "you", with ${manager} as "I". Follow templates/voice.md for the wording, "How a note is worded" for who is named and how long each line is, and "The opening and closing lines" for those two lines. If there is no voice page, write plainly, in short sentences, and say so in your reply.`);
    });

    // 0.6.0, before packaging: a note read colder than the manager writes. It gets one opening line and one closing
    // line, in place of the rule "No greeting and no sign-off".
    test(`${name}: a note may have one opening line under its four lines and one closing line after Your goals, and no other greeting or sign-off`, () => {
      assert.equal(text.includes('No greeting and no sign-off'), false);
      assert.equal(text.includes('ends with Your goals'), false);
      assert.equal(bullets(section(text, 'The note')).at(-1), 'One opening line may stand between those four lines and What we covered, and one closing line after Your goals. Each is a paragraph of its own, with an empty line before it and after it. "The opening and closing lines" says what each may hold. The note has no other greeting and no other sign-off.');
    });

    test(`${name}: the opening line holds thanks or credit the Executive Summary reports and the person's action item with the nearest due date, and nothing else`, () => {
      const [opening, thanks, item, neither] = bullets(section(text, 'The opening and closing lines'));
      assert.equal(opening, 'Opening line: one short paragraph, two sentences at most, written to the person as "you". It may hold two things and nothing else: thanks or credit, and one action item.');
      assert.equal(thanks, `Thanks or credit: for something specific, and only when the Executive Summary reports that ${manager} thanked or credited this person for it in this meeting. Use ${manager}'s own words where the Executive Summary quotes them. A quote used here is not repeated lower in the note.`);
      assert.equal(item, 'One action item: the one this person owns with the nearest due date. Give its ID, what it is, and the date. A row whose Due is "Not set", or names no day or week, has no due date.');
      assert.equal(neither, `If the summary reports no thanks or credit from ${manager}, the opening names only that action item. If there is neither, there is no opening line.`);
    });

    test(`${name}: the closing line is one sentence from the voice page's Closing part, when a phrase there fits the end of a written note; otherwise there is none`, () => {
      const closing = bullets(section(text, 'The opening and closing lines'))[4];
      assert.equal(closing, 'Closing line: one sentence, after Your goals. Take it word for word from the Closing part of templates/voice.md, when that part holds a phrase that fits the end of a written note, such as "See you in two weeks." A recap of who does what, or a question asked in the room, does not fit. A phrase that says when the next meeting is fits only when the summary\'s Type line says the meeting is held that often. With no voice page, or no phrase that fits, there is no closing line.');
    });

    test(`${name}: neither line adds praise, a promise, a wish or advice the summary does not report as said, and the skill says why`, () => {
      const all = bullets(section(text, 'The opening and closing lines'));
      assert.equal(all.length, 6);
      assert.equal(all[5], `Neither line adds praise, a promise, a wish or advice that the summary does not report as said in this meeting. Why: ${manager} reads the note before sending it, and anything warmer is for ${manager} to add.`);
    });

    // The fixes from the rehearsal (0.6.0). Both rehearsal notes had their first save rejected over the open item with
    // no ID, carried a summary's "did not come up" paragraph, and gave goals with labels and worked-out figures.
    test(`${name}: from the Executive Summary it takes only what was said in this meeting`, () => {
      const [covered] = bullets(section(text, 'What a note may carry'));
      assert.equal(covered, 'What we covered: from the Executive Summary, the topics, the facts and the person\'s own words, and only what was said in this meeting. Leave out any sentence that says something did not come up or was not discussed, and any sentence that cites another summary or compares this meeting with an earlier one.');
    });

    test(`${name}: an open item with no ID gives its subject and what the Executive Summary says was said, never the row's count, dates or "Status now" wording`, () => {
      const may = bullets(section(text, 'What a note may carry'));
      assert.equal(may.length, 6);
      assert.equal(may[4], 'A row of Open Items with no ID: carry it only when it is about this person\'s own work and the summary says it came up in this meeting. Carry its subject, and what was said about it in this meeting, taken from the Executive Summary. Never carry its count of times raised, its list of dates, or the wording of its "Status now" cell: the check passes no words from a row with no ID, so a line copied from one is found whenever Other Insights says the same.');
    });

    test(`${name}: Your goals gives each goal's name and target and what was said, with no status label, no worked-out figure and no assessment`, () => {
      const goals = bullets(section(text, 'What a note may carry'))[5];
      assert.equal(goals, 'Your goals: this person\'s own entry under Goals Review, and only that entry. For each goal in it, give the goal\'s name and target, then what was said in this meeting that bears on it. Leave out the status label in front of the goal (Ahead, Behind, Milestone, On track and the like), any figure that was worked out and not said, and any assessment that was not said in the meeting. A goal nothing was said about gets "Not discussed in this meeting." Leave out anything else in the entry, such as a check-in follow-through, unless it was said in the meeting.');
    });

    test(`${name}: how a note is worded: the manager is "I" or "me" everywhere, and each line has its length`, () => {
      const [me, covered, decided, open, goals, days] = bullets(section(text, 'How a note is worded'));
      assert.equal(me, `In the note's text, ${manager} is "I" or "me" everywhere, the Action item cells included: "Give me a first draft", never "Give ${manager} a first draft". The Owner column keeps full names from people.md, for both people.`);
      assert.equal(covered, 'What we covered: one line per topic, two sentences at most. No decision and no action item is restated there: those stand under What we decided and in Action items.');
      // From the second rehearsal (0.6.0): decisions are not written twice, an open item's line does not repeat what a
      // line above says, and no word counts from the day of the meeting.
      assert.equal(decided, 'What we decided: only decisions that are not already a row under Action items. A decision that is a row there is not written again here. If every decision is a row there, the section\'s one line is "Nothing beyond the action items."');
      assert.equal(open, 'Still open from earlier: one line per item: its ID, whose it is, what it is, and the word Open, Done or Dropped that its row starts "Status now" with. Say what was said about it in this meeting, in one sentence at most, only when no line above in the note already says it. Otherwise the line ends at Open, Done or Dropped.');
      assert.equal(goals, 'Your goals: one line per goal.');
      assert.equal(days, 'Days: outside quotation marks, no "today", "this morning", "tomorrow", "next week" or "last week". Write the date, or words that still read right a week later, such as "that morning" or "the week before". A Due cell gives the date, never "Today". Why: the person reads the note days after the meeting.');
      assert.equal(bullets(section(text, 'How a note is worded')).length, 6);
    });

    test(`${name}: What we decided and Still open from earlier take only what the lines above do not already say`, () => {
      const may = bullets(section(text, 'What a note may carry'));
      assert.equal(may[1], 'What we decided: from the Executive Summary, what was agreed and who owns it, when it is not a row under Action items.');
      assert.equal(may[3], 'Still open from earlier: each row of Open Items from Earlier Meetings whose ID comes from a meeting this person attended. Give its ID and what it is, and what was said about it in this meeting when no line above already says it. For an item nobody raised, say that it was not discussed.');
      assert.equal(bullets(section(text, 'The note'))[4], 'A section with nothing to carry keeps its heading, with the one line "Nothing from this meeting." What we decided, when every decision is a row under Action items, has the one line "Nothing beyond the action items."');
    });

    test(`${name}: the sections are in one order: the steps, the note, its opening and closing lines, its wording, what it may and never carries, the reply, and what the check can't see`, () => {
      assert.deepEqual([...text.matchAll(/^## (.+)$/gm)].map((m) => m[1]),
        [`When ${manager} asks for shared notes`, 'The note', 'The opening and closing lines', 'How a note is worded', 'What a note may carry', 'What a note never carries', 'The reply', 'What the check can\'t see']);
    });

    test(`${name}: what a note never carries, item by item`, () => {
      const never = bullets(section(text, 'What a note never carries'));
      assert.equal(never.length, 7);
      const [insights, suggested, goals, open, cards, notes, marks] = never;
      assert.equal(insights, 'Anything from Other Insights, the Manager-only note included.');
      assert.match(suggested, /^Anything marked "\(suggested\)", and any row whose Status is Suggested\./);
      assert.equal(goals, `Another person's entry under Goals Review, ${manager}'s own included.`);
      assert.match(open, /^An open item whose ID comes from a meeting this person did not attend\./);
      assert.equal(cards, 'Flip Cards and FAQ.');
      assert.match(notes, /^Anything from notes\/notes\.json, including anything the summary gives as ".+ noted on <date>"\.$/);
      assert.match(marks, /^The words "Manager-only", the mark "\(suggested\)", an email address, or a path on .+ computer\.$/);
      // And the one thing it may take from Goals Review is the person's own entry.
      assert.ok(flat(section(text, 'What a note may carry')).includes('- Your goals: this person\'s own entry under Goals Review, and only that entry.'));
    });

    // From the second rehearsal: a note lost a fact that stood in the Executive Summary, because the check found its
    // line. A fact from a part a note may carry stays.
    // And if the rewritten line is found again, it comes out and the reply says which fact is missing.
    test(`${name}: the app checks the note on save; a found line whose content a note may carry is written again, closer to that part, and named in the reply; found again, it is taken out and the reply says which fact is missing; otherwise only what a note never carries is taken out`, () => {
      assert.equal(rules[6], `The app checks the note when you save it and tells you the result. If it reports a line, ask where that line\'s content came from. If it came from a part a note may carry, the fact stays: write the line again, closer to the words of that part, save again, and name the line in your reply. If the check finds that line again after one rewrite, take it out, and say in your reply which fact is missing, so ${manager} can add it by hand. Otherwise take a line out only when its content came from a part a note never carries, and never reword such a line to get it past the check.`);
    });

    test(`${name}: its reply says what the check found, what it left out by section and count and never by content, and the colleagues named; it never says a note is safe to send, and it sends nothing`, () => {
      assert.equal(rules[7], `Reply in the form under "The reply": what the check found; where the opening and closing lines came from; what you left out, by section and count and never by content; and which colleagues the note names, for ${manager} to read those lines.`);
      assert.equal(rules[8], `Never say a note is safe to send. Say the check found nothing, and that ${manager} should read the note before sending it. Send nothing yourself.`);
      // The words "safe to send" stand in the skill once, in that rule.
      assert.equal(all.split('safe to send').length - 1, 1);
      assert.doesNotMatch(all, /\b(email it|send it to|post it)\b/i);
    });

    // The two rehearsal replies counted sentences, and differently; one used a table and the other a list.
    test(`${name}: the reply has the same four headings every time, says where the opening and closing lines came from, counts only whole things, and says "part of" for anything smaller`, () => {
      const reply = section(text, 'The reply');
      assert.ok(flat(reply).startsWith('Every reply has these parts, in this order, with the four headings word for word. Each part is a list, never a table.'));
      const parts = bullets(reply.slice(reply.indexOf('\n- ')));
      assert.equal(parts.length, 6);
      assert.deepEqual(parts.map((p) => p.match(/^"([^"]+)":/)?.[1] ?? null), [null, 'What the check found', 'Opening and closing', 'What I left out', 'Colleagues the note names', null]);
      assert.equal(parts[2], '"Opening and closing": where each line came from, such as "Opening: your words in the Executive Summary. Closing: the voice page", or that a line was left out and why.');
      assert.equal(parts[0], 'First, with no heading: where the note is saved, and that nothing was sent. If there is no voice page, say here that the note is written plainly.');
      assert.equal(parts[1], '"What the check found": one line for each save, in order: what the check found and what you did about it, or that it found nothing. For each line the check reported, name the line by its section and its topic, and say whether you wrote it again or took it out. For a line taken out after a rewrite, say which fact is missing.');
      // From the second rehearsal: both replies said more of a part than "part of", and one name was not in people.md.
      assert.equal(parts[3], '"What I left out": one line for each section of the summary, in the summary\'s order. Count only whole things: Action Items rows, Open Items rows, Flip Cards, FAQ entries, Other Insights points and Goals Review entries, as "5 of 11 rows" or "all 7". For part of a section, a row or an entry, say "part of" and nothing more: not what it was, not where else it stands, and not how many. Never say what the text was.');
      assert.equal(parts[4], `"Colleagues the note names": each colleague the check lists, with the number of lines, for ${manager} to read those lines. If it lists none, say so. Then one line for any name in the note that is not in people.md, with the number of lines that hold it: the check does not list those.`);
      assert.equal(parts[5], 'Last, with no heading: the check compares words, so the note is to be read before it is sent.');
    });

    test(`${name}: it says what the check can't see`, () => {
      assert.ok(flat(section(text, 'What the check can\'t see')).includes('The app\'s check compares words. It finds a line copied from a part a note never carries, but not the same thing said in other words.'));
    });

    test(`${name}: it says the check can find a line a note may carry: one rewritten as "I" can match a row that quotes the manager`, () => {
      const [, second] = section(text, 'What the check can\'t see').trim().split('\n\n').map(flat);
      assert.equal(second, `The check can also find a line a note may carry. A line rewritten as "I" can match a row that quotes ${manager}. The Executive Summary says "${manager} took the numbers to the director"; the note says "I took the numbers to the director"; and a suggested Open Items row quotes ${manager}'s words, "I took the numbers to the director". The check finds the note's line, though its fact came from the Executive Summary. That fact stays: write the line again, closer to the Executive Summary's words, as step 7 says.`);
    });
  }
});

describe('the learn-my-voice skill', () => {
  for (const [name, dir, manager] of WORKSPACES) {
    const text = skill(dir, 'learn-my-voice');
    const rules = steps(text);

    test(`${name}: it reads only the manager's own lines in transcripts/, and the manager is the person marked "me" in people.md`, () => {
      assert.match(text, /^Sources: transcripts\/, people\.md, templates\/voice\.md$/m);
      assert.equal(rules[0], `Find ${manager} in people.md: the row marked "me" under Relationship. That name, and any name under Also called, are the speaker labels to look for.`);
      assert.equal(rules[1], `Read every file in transcripts/. Use only the lines ${manager} spoke, which are the lines under one of those labels. Take each meeting's date from the transcript's own header, not its file name.`);
      assert.equal(rules[2], `Never use another person's lines. Don't quote them, describe them or count them, and don't say what ${manager} was answering.`);
      assert.ok(flat(section(text, 'What stays out')).includes('anything from meeting-notes/, goals/ or notes/notes.json, which this skill does not read.'));
    });

    test(`${name}: it writes templates/voice.md: bullets, one or two a part, fifteen at most and about 250 words, with the seven parts in order`, () => {
      assert.match(text, /^Purpose: describe how .+ words things, from .+ own lines in transcripts\/, and save it as templates\/voice\.md, the voice page the share-notes skill follows\.$/m);
      const page = section(text, 'The page');
      assert.deepEqual([...page.matchAll(/^- \*\*(.+?):\*\*/gm)].map((m) => m[1]), ['Opening', 'Closing', 'Sentence length', 'Phrases', 'Credit', 'Questions', 'Words I don\'t use']);
      assert.ok(text.includes('The voice page is templates/voice.md: a title, one line that says what it is from, then at most fifteen lines\nwritten as "I", about 250 words. It is about wording only.'));
      assert.equal(rules[3], 'Write the parts listed under "The page", in that order. Each line of the page is a bullet that starts with its part\'s name in bold, "- **Opening:** ...", and each part has one or two lines.');
      assert.ok(flat(page).includes('- Then the seven parts below, in this order. Every line is a bullet with its part\'s name in bold. One or two lines per part, fifteen lines at most, about 250 words in all. Fewer is fine when there is less to say.'));
      assert.equal(flat(page).includes('About fifteen lines'), false);
      assert.ok(flat(page).includes('At most eight, each quoted with the date of every meeting it was said in.'));
      // The first line gives the meetings' dates, not how many transcripts there are.
      assert.ok(flat(page).includes('- First line: the meeting dates of the transcripts the page is from, then "Wording only.", such as "From my own lines in the transcripts of Sep 22, 2026 and Sep 29, 2026. Wording only."'));
      assert.ok(flat(page).includes('Search my lines for each one before you list it.'));
    });

    // The rehearsal's page gave "My 86 sentences average about seven words; 46 of them are five words or fewer",
    // counted by hand, and a date in its own brackets for each meeting a quote was said in.
    test(`${name}: no counts, averages or shares on the page: sentence length is said in words, with examples; two meetings share one date list`, () => {
      const page = flat(section(text, 'The page'));
      assert.ok(page.includes('- **Sentence length:** how long my sentences run, said in words such as "short" or "one word", with a quoted example of each, and which ones run long.'));
      assert.ok(page.includes('- No counts, averages or shares anywhere on the page: not how many sentences or lines there are, not how many times something was said, and not what part of them is short. Say it in words, and show it with a quote.'));
      assert.ok(rules[5].includes('A quote said in two meetings gets one date list, like (Sep 22, 2026; Sep 29, 2026).'));
    });

    // Why the rehearsal's page was saved twice: its "Words I don't use" listed "just", and its own Closing line began
    // "Just before it I ask". Nothing told it to hold the page to its own list, so it saved, saw it, and saved again.
    test(`${name}: the page keeps its own "Words I don't use", and it is read whole before it is saved, once`, () => {
      assert.ok(flat(section(text, 'The page')).includes('- The page is written as "I", so it keeps its own rule: none of the words under "Words I don\'t use" stands in its sentences.'));
      assert.equal(rules[8], `Before you save, read the whole page against "The page" and "What stays out", and take out of its own sentences any word it lists under "Words I don't use". Then save templates/voice.md once: don't save a draft and correct it. In your reply, say how many transcripts and how many of ${manager}'s lines the page is from, and name any transcript you left out and why. Send nothing.`);
    });

    test(`${name}: wording only: no judgment of the manager or anyone else, and a quote is always the manager's own words`, () => {
      assert.equal(rules[4], `Wording only. Say what the words are, never what they show about a person: no judgment of ${manager} or of anyone else, such as "warm", "direct" or "a good listener".`);
      assert.equal(rules[5], `Quote exactly, in double quotation marks, and put the meeting's date after each quote, written like (Sep 22, 2026). A quote said in two meetings gets one date list, like (Sep 22, 2026; Sep 29, 2026). A quote is always ${manager}'s own words.`);
    });

    test(`${name}: an existing page is shown changed and replaced only on a yes; fewer than two transcripts is a thin page`, () => {
      assert.equal(rules[6], `If fewer than two transcripts have lines of ${manager}'s, the page is thin. Say so in the page's first line and in your reply. If none has, write nothing and say why.`);
      assert.equal(rules[7], `If templates/voice.md already exists, don't save yet. Show ${manager} what would change, line by line: each line that would go and each line that would come. Ask whether to replace it, and save only on a yes.`);
      assert.ok(rules[8].endsWith('Send nothing.'));
    });
  }
});

describe('the two skills on the Agents page', () => {
  const EXPECTED = {
    sample: {
      'learn-my-voice': ['Learn my voice', 'describe how Kevin words things, from Kevin&#39;s own lines in transcripts/, and save it as templates/voice.md, the voice page the share-notes skill follows.', 'transcripts/, people.md, templates/voice.md', 'When Kevin asks you to learn the voice'],
      'share-notes': ['Share notes', 'write the version of one meeting summary that Kevin can send to the other person in the meeting, and save it in shared/ for Kevin to read first.', 'meeting-notes/, shared/, people.md, templates/voice.md', 'When Kevin asks for shared notes'],
    },
    starter: {
      'learn-my-voice': ['Learn my voice', 'describe how the manager words things, from the manager&#39;s own lines in transcripts/, and save it as templates/voice.md, the voice page the share-notes skill follows.', 'transcripts/, people.md, templates/voice.md', 'When the manager asks you to learn the voice'],
      'share-notes': ['Share notes', 'write the version of one meeting summary that the manager can send to the other person in the meeting, and save it in shared/ for the manager to read first.', 'meeting-notes/, shared/, people.md, templates/voice.md', 'When the manager asks for shared notes'],
    },
  };
  const useStarter = (root) => {
    for (const f of fs.readdirSync(root)) fs.rmSync(path.join(root, f), { recursive: true, force: true });
    fs.cpSync(STARTER, root, { recursive: true });
  };

  for (const [name, options] of [['sample', {}], ['starter', { demo: false, prepare: useStarter }]]) {
    test(`${name}: a card for each, with its command, Purpose, Sources, review date and nine rules, and nothing it could not read`, async () => {
      const site = await startSite(options);
      try {
        const { cards, warnings } = await site.api.agents();
        assert.deepEqual(warnings, []);
        assert.deepEqual(cards.filter((c) => c.role === 'skill').map((c) => c.id), SKILLS);
        for (const [id, [title, purpose, sources, caption]] of Object.entries(EXPECTED[name])) {
          const card = cards.find((c) => c.id === id);
          assert.deepEqual([card.name, card.command, card.file, card.purposeHtml, card.sources, card.lastReviewed, card.rulesCaption, card.rulesHtml.length, card.warnings],
            [title, `/${id}`, `.claude/skills/${id}/SKILL.md`, purpose, sources, REVIEWED, caption, 9, []], id);
        }
        // The page: "Skill · /<name>" on each, and neither has a button. share-notes is started from a meeting's
        // page, where the summary is known.
        const html = (await openPage(site, '#/agents', { config: { demo: name === 'sample', actions: true } })).html();
        const drawn = html.split(/<article class="agent-card\b/).slice(1).map((c) => c.split('</article>')[0]);
        for (const [id, [title]] of Object.entries(EXPECTED[name])) {
          const card = drawn.find((c) => c.includes(`<code>.claude/skills/${id}/SKILL.md</code>`));
          assert.ok(card.includes(`<h3 class="agent-name">${title}</h3>`), id);
          assert.ok(card.includes(`<p class="agent-kind">Skill · /${id}</p>`), id);
          assert.match(card, /<summary>Rules \(9\)<\/summary>/, id);
          assert.doesNotMatch(card, /action:/, id);
        }
        assert.equal(html.split('href="action:review"').length - 1, 1);
      } finally {
        await site.stop();
      }
    });
  }
});

describe('the sample\'s shared note, written by following the share-notes skill', () => {
  const note = read(SAMPLE, 'shared', SEP8);
  const summary = read(SAMPLE, 'meeting-notes', SEP8);
  const part = (heading) => section(`\n${summary}`, heading);

  test('the app\'s check says it is ready, and lists the three colleagues it names', () => {
    const res = spawnSync(APP_BIN, ['--check', SAMPLE, '--file', `shared/${SEP8}`], { cwd: os.tmpdir(), encoding: 'utf8', timeout: 30000 });
    assert.deepEqual([res.status, res.stderr], [0, '']);
    assert.equal(res.stdout, 'Ready to share\nListed, not blocking: it names 3 colleagues who were not in the meeting: Dana Whitfield (1 line), Sam Torres (1 line) and Riley Brooks (6 lines).\n');
  });

  test('it is the only file in shared/, named after its summary', () => {
    assert.deepEqual(fs.readdirSync(path.join(SAMPLE, 'shared')), [SEP8]);
    assert.ok(fs.existsSync(path.join(SAMPLE, 'meeting-notes', SEP8)));
  });

  const OPENING = 'On the weekly alert review, I said: "That\'s your idea, so I want you to own it."';
  const CLOSING = 'See you in two weeks.';

  test('a title, the For, From, Meeting and Source lines, the opening line, the five sections, then the closing line, and no other greeting or sign-off', () => {
    assert.ok(note.startsWith(`# Praveen & Kevin: 1:1 notes | September 8, 2026\n\n**For:** Praveen Iyer\n**From:** Kevin Collins\n**Meeting:** September 8, 2026\n**Source:** meeting-notes/${SEP8}\n\n${OPENING}\n\n## What we covered\n`));
    assert.deepEqual([...note.matchAll(/^## (.+)$/gm)].map((m) => m[1]), ['What we covered', 'What we decided', 'Action items', 'Still open from earlier', 'Your goals']);
    assert.ok(note.endsWith(`(ACT-111 design review): Not discussed in this meeting.\n\n${CLOSING}\n`));
    assert.match(summary, /^\*\*Attendees:\*\* .*Praveen Iyer/m);
    assert.doesNotMatch(note, /^(Hi|Hey|Hello|Thanks|Best|Regards|Cheers)\b/m);
    // Outside the title, the header, the sections' own lines and the table, the note has those two lines and no other.
    const loose = note.split('\n').filter((l) => l.trim() && !/^(#|\*\*(For|From|Meeting|Source):\*\*|- |\|)/.test(l));
    assert.deepEqual(loose, [OPENING, CLOSING]);
  });

  // The opening line: credit the Executive Summary reports, in Kevin's own words as it quotes them. None of Praveen's
  // action items has a due date, so the opening names no action item.
  test('the opening line is Kevin\'s credit to Praveen as the Executive Summary quotes it, in one sentence, and names no action item because none of Praveen\'s has a due date', () => {
    assert.equal(sentences(OPENING), 1);
    const quote = OPENING.match(/"([^"]+)"/)[1];
    // The same words; the note ends the sentence inside the quotation marks.
    assert.ok(quote.endsWith('.') && part('Executive Summary').includes(`Kevin gave Praveen ownership ("${quote.slice(0, -1)}")`));
    // Nothing of its own but who said it and about what: "the weekly alert review" is the Executive Summary's name for it.
    assert.equal(OPENING.replace(`"${quote}"`, '""'), 'On the weekly alert review, I said: ""');
    assert.match(part('Executive Summary'), /A \*\*weekly 30-minute alert review\*\*/);
    // The quote stands once in the note.
    assert.equal(note.split(quote).length - 1, 1);
    // What the quote decided is a row under Action items (A-260908-1), so What we decided does not say it again.
    assert.doesNotMatch(listed('What we decided').join('\n'), /alert review is yours/);
    // Praveen's rows that are not suggested: no day or week in Due, and no Due date.
    const mine = part('Action Items').split('\n').filter((l) => /^\| A-/.test(l)).map((r) => r.split('|').slice(1, -1).map((c) => c.trim())).filter((c) => c[2] === 'Praveen Iyer' && c[5] !== 'Suggested');
    assert.deepEqual(mine.map((c) => [c[0], c[3], c[4]]), [['A-260908-1', 'Not set', ''], ['A-260908-2', 'Not set', ''], ['A-260908-4', 'When shadow mode runs (Q4 per goals)', '']]);
    assert.doesNotMatch(OPENING, /A-\d/);
  });

  test('the closing line is one sentence, word for word from the Closing part of the voice page, and the summary says the meeting is held that often', () => {
    assert.equal(sentences(CLOSING), 1);
    const voice = read(SAMPLE, 'templates/voice.md').split('\n').filter((l) => l.startsWith('- **Closing:**'));
    assert.ok(voice.some((l) => l.includes(`"${CLOSING}"`)), voice.join('\n'));
    assert.match(summary, /\*\*Type:\*\* Bi-weekly 1:1$/m);
    // It is not in a section: an empty line parts it from the last goal.
    assert.equal(listed('Your goals').some((l) => l.includes(CLOSING)), false);
  });

  test('neither line adds praise, a promise, a wish or advice', () => {
    for (const line of [OPENING.replace(/"[^"]+"/, '""'), CLOSING]) {
      assert.doesNotMatch(line, /\b(great|good|well done|nice|excellent|proud|impress|appreciate|thank|hope|wish|look forward|will|promise|should|try|keep|best|luck)/i, line);
    }
  });

  test('it is written to Praveen as "you", with Kevin as "I"', () => {
    const body = note.slice(note.indexOf('## What we covered'));
    assert.match(body, /\bYou had 12 pages the week before\b/);
    assert.match(body, /\bI asked for your fix\b/);
    // Neither is named in the third person, outside the Owner column of the action items.
    const prose = body.split('\n').filter((l) => !l.startsWith('|')).join('\n');
    assert.doesNotMatch(prose, /\b(Praveen|Kevin|Iyer|Collins)\b/);
  });

  // The fixes from the rehearsal (0.6.0): the note as the changed skill gives it.
  const listed = (heading) => section(`\n${note}`, heading).split('\n').filter((l) => l.startsWith('- '));
  // The sentences of a line: each ends with a full stop, a question mark or an exclamation mark, a closing quotation
  // mark after it or not, before a space or the line's end.
  const sentences = (s) => (s.match(/[.?!]["”]?(?=\s|$)/g) || []).length;

  test('What we covered: one line per topic, two sentences at most, only what was said in this meeting, and no decision or action item restated', () => {
    const covered = listed('What we covered');
    assert.equal(section(`\n${note}`, 'What we covered').split('\n').filter((l) => l.trim()).length, covered.length, 'nothing but the lines');
    assert.deepEqual(covered.map((l) => l.slice(2, l.indexOf(': '))), ['On-call noise', 'Alert fatigue', 'The fix', 'The detection pilot', 'Coverage']);
    for (const l of covered) assert.ok([1, 2].includes(sentences(l.slice(l.indexOf(': ') + 2))), l);
    // The summary's Executive Summary no longer compares with July or lists what was not discussed (it was brought to
    // the review-transcript rule after this note was written), and the note has neither.
    assert.doesNotMatch(part('Executive Summary'), /July|Not discussed/);
    assert.doesNotMatch(covered.join('\n'), /July|Jul 28|better 1:1|not discuss|did not come up|sprint|backfill|pairing|ACT-111/i);
    // What was agreed stands under What we decided and in Action items, not here.
    assert.doesNotMatch(covered.join('\n'), /three times|in a row|30-minute|calendar|second opinion|primary|own it/i);
    assert.match(section(`\n${note}`, 'Action items'), /require three consecutive failures before paging/);
  });

  // From the second rehearsal (0.6.0): only a decision that is not a row under Action items.
  test('What we decided: the one decision that is not a row under Action items', () => {
    assert.deepEqual(listed('What we decided'), ['- Any time the pilot saves goes into the review and into Riley.']);
    assert.ok(part('Executive Summary').includes('said any time the pilot saves should go into this review and into Riley.'));
    // No row under Action items says it, and nothing a row says is said again here.
    const rows = section(`\n${note}`, 'Action items').split('\n').filter((l) => /^\| A-/.test(l));
    assert.equal(rows.length, 5);
    assert.doesNotMatch(rows.join('\n'), /time the pilot saves/);
    assert.doesNotMatch(listed('What we decided').join('\n'), /alert review is yours|bring Riley|three times|calendar|second opinion|primary|secondary/);
  });

  test('no "today", "this morning", "tomorrow", "next week" or "last week" outside quotation marks, and no Due cell says "Today"', () => {
    const outside = note.replace(/"[^"\n]*"/g, '""');
    assert.doesNotMatch(outside, /\b(today|this morning|tomorrow|next week|last week)\b/i);
    assert.match(note, /^- On-call noise: You had 12 pages the week before, and 9 of them were noise\./m);
    assert.match(note, /Riley goes primary the week of Sep 14 with you as secondary/);
    const due = section(`\n${note}`, 'Action items').split('\n').filter((l) => /^\| A-/.test(l)).map((r) => r.split('|').at(-2).trim());
    assert.deepEqual(due, ['Not set', 'Not set', 'Not set', 'When shadow mode runs', 'Week of Sep 14']);
  });

  test('Kevin is "I" or "me" in the Action item cells too, and the Owner column keeps full names from people.md', () => {
    const cells = section(`\n${note}`, 'Action items').split('\n').filter((l) => /^\| A-/.test(l)).map((r) => r.split('|').slice(1, -1).map((c) => c.trim()));
    assert.deepEqual(cells.map((c) => c[2]), ['Praveen Iyer', 'Praveen Iyer', 'Kevin Collins', 'Praveen Iyer', 'Riley Brooks']);
    for (const c of cells) assert.doesNotMatch(`${c[1]} ${c[3]}`, /\b(Kevin|Praveen|Collins|Iyer)\b/, c[0]);
    assert.equal(cells[3][1], 'Use the detection pilot\'s shadow-mode noise labels as a second opinion in the review. You make the final call.');
    assert.equal(cells[4][1], 'Riley\'s first primary on-call week, with you as secondary');
  });

  test('Still open from earlier: one line per item with its ID, whose it is, what it is and Open or Done; what was said only when no line above says it', () => {
    const open = listed('Still open from earlier');
    assert.equal(open.length, 6);
    for (const l of open.slice(0, 5)) {
      const m = l.match(/^- (A-260728-\d), (mine|yours|yours and Sam's): ([^.]+)\. (Open|Done|Dropped)\.(?: (.+))?$/);
      assert.ok(m, l);
      if (m[5]) assert.equal(sentences(m[5]), 1, l);
    }
    // Three were not raised: no line above says so, so each says it.
    assert.deepEqual(open.filter((l) => l.endsWith(' Open. We did not discuss it.')).map((l) => l.slice(2, 12)), ['A-260728-1', 'A-260728-4', 'A-260728-5']);
    // The other three end at Open: what was said about each stands above, under What we covered or in Action items.
    assert.deepEqual(open.filter((l) => l.endsWith(' Open.')), [
      '- A-260728-2, yours: evaluate the detection pilot during its shadow period. Open.',
      '- A-260728-3, yours: mentor Riley through on-call certification. Open.',
      '- No ID, mine: your on-call load, and pages that aren\'t actionable. Open.',
    ]);
    const above = note.slice(0, note.indexOf('## Still open from earlier'));
    assert.match(above, /\| A-260908-4 \| Use the detection pilot's shadow-mode noise labels as a second opinion in the review\./);
    assert.match(above, /since Riley started shadowing/);
    assert.match(above, /\| A-260908-5 \| Riley's first primary on-call week, with you as secondary \| Riley Brooks \| Week of Sep 14 \|/);
    assert.match(above, /^- On-call noise: You had 12 pages the week before, and 9 of them were noise\./m);
  });

  test('the open item with no ID gives its subject and what the Executive Summary says was said: none of its row\'s count, dates or "Status now" wording', () => {
    const row = part('Open Items from Earlier Meetings').split('\n').find((l) => /^\|\s+\|/.test(l));
    assert.match(row, /\*\*Repeated concern\*\* \(Sam 1:1 May 5; Praveen Q2 check-in Jun 30; Praveen 1:1 Jul 28\)/);
    assert.match(row, /Open\. \*\*Raised a 4th time\.\*\* 9 of 12 pages were noise \(~75%\), vs\. 11 of 14 \(~79%\) on Jul 28, from the same sources\./);
    const line = listed('Still open from earlier').at(-1);
    // What was said about it stands under What we covered, so the line ends at Open.
    assert.equal(line, '- No ID, mine: your on-call load, and pages that aren\'t actionable. Open.');
    assert.match(note, /^- On-call noise: You had 12 pages the week before, and 9 of them were noise\./m);
    assert.match(part('Executive Summary'), /\*\*12 pages last week, 9 of them noise\*\*/);
    // Nowhere in the note: the count of times raised, the dates it was raised on, or that cell's figures and words.
    assert.doesNotMatch(note, /4th|fourth time|May 5|Jun 30|Jul 28|18 weeks|~|75%|79%|11 of 14|9 of 12|same sources|shifts are easing/);
    // No six words in a row of the row's "Status now" cell.
    assert.deepEqual([...runs(line)].filter((r) => runs(row.split('|').at(-2)).has(r)), []);
  });

  test('Your goals: each goal\'s name and target, then what was said; no status label, no worked-out figure, no assessment; a goal not raised says so', () => {
    const goals = listed('Your goals');
    assert.deepEqual(goals.map((l) => l.match(/^- \*\*(.+?)\*\* \((.+?)\): /)?.slice(1, 3)), [
      ['Alert quality', 'cut non-actionable pages by 50% by end of Q4'],
      ['Mentoring and team capability', 'mentor one engineer through on-call certification'],
      ['Reliability architecture', 'ACT-111 design review'],
    ]);
    assert.deepEqual(section(`\n${note}`, 'Your goals').split('\n').filter((l) => l.trim()).slice(3), [CLOSING], 'one line per goal, and nothing after them but the closing line');
    assert.equal(goals[2], '- **Reliability architecture** (ACT-111 design review): Not discussed in this meeting.');
    // The summary's entry has a label in front of each goal, figures it worked out, and its own assessments.
    const entry = part('Goals Review').split(/^### /m)[1];
    for (const inEntry of ['**Data point to log, Alert quality (40%', '**Milestone near, Mentoring', '**Not discussed (second meeting in a row), Reliability', '(~75%)', 'No real movement yet', 'about 16 weeks left in Q4', 'At risk of slipping', 'Q2 check-in follow-through']) {
      assert.ok(entry.includes(inEntry), inEntry);
    }
    assert.doesNotMatch(goals.join('\n'), /Data point|Milestone|Ahead|Behind|On track|At risk|second meeting in a row|No real movement|main path|count directly|16 weeks|\b[34]0%|~|75%|11 of 14|Q2|check-in|Log the date/i);
  });

  test('Action items carries the five rows that are not suggested, with their IDs, and none of the five suggested ones', () => {
    const rows = section(`\n${note}`, 'Action items').split('\n').filter((l) => /^\| A-/.test(l));
    assert.deepEqual(rows.map((r) => r.split('|')[1].trim()), [1, 2, 3, 4, 5].map((n) => `A-260908-${n}`));
    const suggested = part('Action Items').split('\n').filter((l) => /^\| A-/.test(l) && /suggested/i.test(l)).map((l) => l.split('|')[1].trim());
    assert.deepEqual(suggested, [6, 7, 8, 9, 10].map((n) => `A-260908-${n}`));
    for (const id of suggested) assert.equal(note.includes(id), false, id);
  });

  test('Still open from earlier carries only items from the July 28 meeting, which Praveen attended', () => {
    const ids = [...new Set(section(`\n${note}`, 'Still open from earlier').match(/A-\d{6}-\d+/g))];
    assert.deepEqual(ids, [1, 2, 3, 4, 5].map((n) => `A-260728-${n}`));
    assert.match(read(SAMPLE, 'meeting-notes', '2026-07-28_kevin-praveen_1on1.md'), /^\*\*Attendees:\*\* .*Praveen Iyer/m);
    // The summary's open items also hold two from May 5, a meeting he was not in, and one suggested: none is here.
    assert.doesNotMatch(read(SAMPLE, 'meeting-notes', '2026-05-05_kevin-sam_1on1.md').match(/^\*\*Attendees:\*\* .*$/m)[0], /Praveen/);
    const open = part('Open Items from Earlier Meetings');
    for (const id of ['A-260505-1', 'A-260505-4', 'A-260728-6']) {
      assert.ok(open.includes(id), id);
      assert.equal(note.includes(id), false, id);
    }
    assert.doesNotMatch(note, /A-2605/);
  });

  test('every ID in the note is one of those ten', () => {
    assert.deepEqual([...new Set(note.match(/A-\d{6}-\d+/g))].sort(), [...[1, 2, 3, 4, 5].map((n) => `A-260728-${n}`), ...[1, 2, 3, 4, 5].map((n) => `A-260908-${n}`)]);
  });

  test('Your goals is Praveen\'s own entry: nothing of Riley\'s or Kevin\'s', () => {
    const goals = part('Goals Review');
    const mine = section(`\n${note}`, 'Your goals');
    // The other two entries in the summary's Goals Review, each from its "###" heading to the next.
    const entries = goals.split(/^### /m).slice(1);
    assert.deepEqual(entries.map((e) => e.split('\n')[0].replace(/\s*\*?\(.*$/, '')), ['Praveen Iyer', 'Riley Brooks', 'Kevin Collins']);
    for (const other of entries.slice(1)) {
      const shared = [...runs(other)].filter((r) => runs(mine).has(r) && !runs(entries[0]).has(r));
      assert.deepEqual(shared, [], other.split('\n')[0]);
    }
  });

  test('nothing from Other Insights, the Manager-only note included: no six words in a row that stand only there', () => {
    const insights = part('Other Insights');
    assert.match(insights, /Manager-only note/);
    // A run that the summary also states in a part a note may take it from is not Other Insights' alone.
    const allowed = new Set([...runs(part('Executive Summary')), ...runs(part('Action Items')), ...runs(part('Open Items from Earlier Meetings')), ...runs(part('Goals Review').split(/^### /m)[1])]);
    // Words in a row are counted inside one line of the note, as the check counts them inside one block: the end of
    // the opening line and the heading under it are not a run.
    assert.deepEqual(note.split('\n').flatMap((l) => [...runs(l)]).filter((r) => runs(insights).has(r) && !allowed.has(r)), []);
  });

  test('none of the words and marks a note never carries, and no Flip Cards or FAQ', () => {
    assert.doesNotMatch(note, /manager-only/i);
    assert.doesNotMatch(note, /suggested/i);
    assert.doesNotMatch(note, /flip card|^## FAQ/im);
    assert.doesNotMatch(note, /[\w.+-]+@[\w-]+\.\w+/);
    assert.doesNotMatch(note, /(^|[\s"'(`])(~|\/(Users|home))\//m);
    assert.doesNotMatch(note, /noted on/i);
    // The summary has six cards and nine questions. The note has no card, no question and no "A:" line. (A card's
    // title can be a fact the Executive Summary also states, such as who is on call next week, so titles are not
    // compared: what a card may not lend the note is its shape.)
    const cards = part('Flip Cards').split('\n').filter((l) => l.startsWith('### Card '));
    const questions = part('FAQ').split('\n').filter((l) => l.startsWith('**Q: ')).map((l) => l.slice(6).replace(/\*\*$/, ''));
    assert.deepEqual([cards.length, questions.length], [6, 9]);
    for (const q of questions) assert.equal(note.includes(q), false, q);
    assert.doesNotMatch(note, /^###|^\*\*Q:|^A: |\bCard \d/m);
  });

  test('the sample has no notes/notes.json, and the skill would not read one', () => {
    assert.equal(fs.existsSync(path.join(SAMPLE, 'notes', 'notes.json')), false);
  });
});

describe('the sample\'s voice page, written by following learn-my-voice on its two transcripts', () => {
  const page = read(SAMPLE, 'templates', 'voice.md');
  const lines = page.split('\n');
  const points = lines.filter((l) => l.startsWith('- '));
  const MONTHS = { January: 'Jan', February: 'Feb', March: 'Mar', April: 'Apr', May: 'May', June: 'Jun', July: 'Jul', August: 'Aug', September: 'Sep', October: 'Oct', November: 'Nov', December: 'Dec' };
  // Each transcript: its meeting date from its own header, and the manager's lines, which are the lines under the label
  // of the person marked "me" in people.md.
  const me = read(SAMPLE, 'people.md').split('\n').map((l) => l.split('|').map((c) => c.trim())).find((c) => c[3] === 'me')[1];
  const transcripts = fs.readdirSync(path.join(SAMPLE, 'transcripts')).filter((f) => f.endsWith('.txt') && f !== 'README.txt').sort().map((file) => {
    const text = read(SAMPLE, 'transcripts', file);
    const [, day, month, year] = text.split('\n')[0].match(/· (\d{1,2}) (\w+) (\d{4}),/);
    const spoken = text.split('\n').map((l) => l.match(/^\[\d\d:\d\d\] ([^:]+): (.*)$/)).filter(Boolean);
    return { file, date: `${MONTHS[month]} ${Number(day)}, ${year}`, mine: spoken.filter((m) => m[1] === me).map((m) => m[2]), others: spoken.filter((m) => m[1] !== me).map((m) => m[2]) };
  });
  const byDate = Object.fromEntries(transcripts.map((t) => [t.date, t]));
  const mine = transcripts.flatMap((t) => t.mine);
  const sentences = mine.flatMap((l) => l.match(/[^.?!]+[.?!]+/g) || [l]).map((s) => s.trim()).filter(Boolean);
  const count = (s) => (s.match(/[A-Za-z0-9’'-]+/g) || []).length;

  test('the manager is Kevin Collins, and the page is from his lines in the two transcripts', () => {
    assert.equal(me, 'Kevin Collins');
    assert.deepEqual(transcripts.map((t) => [t.file, t.date]), [['Praveen 1-1 - 20260922.txt', 'Sep 22, 2026'], ['Riley 1-1 - 20260929.txt', 'Sep 29, 2026']]);
    for (const t of transcripts) assert.ok(t.mine.length > 10 && t.others.length > 10, t.file);
    // The first line gives the meetings' dates and no count of transcripts.
    assert.deepEqual(lines.slice(0, 4), ['# How I write', '', 'From my own lines in the transcripts of Sep 22, 2026 and Sep 29, 2026. Wording only.', '']);
  });

  test('every line is a bullet under one of the seven parts, in the skill\'s order: one or two a part, fifteen at most, about 250 words', () => {
    assert.ok(points.length <= 15, String(points.length));
    assert.equal(lines.filter((l) => l.trim()).length, points.length + 2, 'a title, the first line and the points, and nothing else');
    const parts = points.map((p) => p.match(/^- \*\*(.+?):\*\* \S/)?.[1]);
    const order = ['Opening', 'Closing', 'Sentence length', 'Phrases', 'Credit', 'Questions', 'Words I don\'t use'];
    assert.deepEqual([...new Set(parts)], order);
    assert.deepEqual(parts, [...parts].sort((a, b) => order.indexOf(a) - order.indexOf(b)), 'each part\'s lines together');
    for (const part of order) assert.ok([1, 2].includes(parts.filter((p) => p === part).length), part);
    const wordCount = page.split(/\s+/).filter(Boolean).length;
    assert.ok(wordCount >= 210 && wordCount <= 290, String(wordCount));
    // At most eight phrases, each quoted.
    const phrases = points.filter((p) => p.startsWith('- **Phrases:**')).join(' ').match(/"[^"]+"/g);
    assert.ok(phrases.length >= 3 && phrases.length <= 8, String(phrases.length));
  });

  test('no counts, averages or shares anywhere on the page, and a quote said in both meetings has one date list', () => {
    // What the page says in its own words: without its quotes and its dates.
    const own = page.replace(/"[^"]*"/g, '""').replace(/\((?:[A-Z][a-z]{2} \d{1,2}, \d{4}(?:; )?)+\)/g, '()').split('\n').slice(4).join('\n');
    assert.doesNotMatch(own, /\d/);
    assert.doesNotMatch(own, /\b(average|averages|percent|half|twice|once|times|share|majority|most of|in ten|of my sentences|of them)\b|%/i);
    assert.doesNotMatch(page.split('\n')[2], /\b(\d+|one|two|three|both) transcripts?\b/);
    // One list, "(Sep 22, 2026; Sep 29, 2026)", never a pair of brackets side by side.
    assert.doesNotMatch(page, /\)\s*\((?:[A-Z][a-z]{2}) \d/);
    assert.ok(page.split('(Sep 22, 2026; Sep 29, 2026)').length - 1 >= 3);
    assert.equal(page.includes('(Sep 29, 2026; Sep 22, 2026)'), false);
  });

  test('every quote with a date is in Kevin\'s own lines in the transcript of that date, word for word', () => {
    let quotes = 0;
    for (const p of points.filter((x) => !x.startsWith('- **Words I don\'t use:**'))) {
      for (const [, quote, dates] of p.matchAll(/"([^"]+)"[^"(]*\(((?:[A-Z][a-z]{2} \d{1,2}, \d{4}(?:; )?)+)\)/g)) {
        for (const date of dates.split('; ')) {
          assert.ok(byDate[date], `${date}: ${p}`);
          assert.ok(byDate[date].mine.some((l) => l.includes(quote)), `"${quote}" (${date})`);
          quotes += 1;
        }
      }
    }
    assert.ok(quotes >= 14, String(quotes));
    // Every date on the page is one of the two meetings'.
    for (const d of page.match(/[A-Z][a-z]{2} \d{1,2}, \d{4}/g)) assert.ok(byDate[d], d);
  });

  test('every quote, dated or not, is Kevin\'s words: none stands only in another person\'s lines', () => {
    const quoted = points.filter((x) => !x.startsWith('- **Words I don\'t use:**')).flatMap((p) => [...p.matchAll(/"([^"]+)"/g)].map((m) => m[1]));
    assert.ok(quoted.length >= 12, String(quoted.length));
    for (const q of quoted) assert.ok(mine.some((l) => l.includes(q)), `"${q}"`);
  });

  test('the words it says Kevin doesn\'t use are nowhere in his lines, and there is no exclamation mark', () => {
    const line = points.find((p) => p.startsWith('- **Words I don\'t use:**'));
    const listed = line.slice(line.indexOf(':** ') + 4, line.indexOf('. Where')).split(', ').map((w) => w.replace(/"/g, ''));
    assert.deepEqual(listed, ['just', 'very', 'maybe', 'but', 'I think', 'you should', 'you need to']);
    assert.ok(listed.length <= 8);
    const said = mine.join('\n');
    for (const w of listed) assert.doesNotMatch(said, new RegExp(`\\b${w}\\b`, 'i'), w);
    assert.equal(said.includes('!'), false);
    // Where "but" would go, a sentence starts with "And".
    assert.ok(sentences.filter((s) => /^And\b/.test(s)).length >= 3);
  });

  test('what it says of sentence length, of his last words and of what he says in both meetings is true of his lines', () => {
    const lengths = sentences.map(count);
    const share = (n) => lengths.filter((x) => x <= n).length / lengths.length;
    assert.ok(sentences.length > 60, String(sentences.length));
    // "Short. Many are a few words, and some are one word": said in words on the page, and counted here.
    assert.ok(points.includes('- **Sentence length:** Short. Many are a few words, and some are one word: "Done." (Sep 22, 2026).'));
    assert.ok(share(5) >= 0.45, String(share(5)));
    assert.ok(lengths.filter((x) => x === 1).length >= 5);
    assert.ok(byDate['Sep 22, 2026'].mine.some((l) => /(^|[.?] )Done\./.test(l)));
    // "A long one is a list": his longest sentence lists who does what.
    const longest = sentences.reduce((a, b) => (count(b) > count(a) ? b : a));
    assert.ok(longest.split(',').length >= 4, longest);
    // His last words in both meetings; "Good." as a whole sentence and "Anything you need from me", in both.
    for (const t of transcripts) assert.ok(t.mine.at(-1).endsWith('See you in two weeks.'), t.file);
    for (const t of transcripts) assert.ok(t.mine.some((l) => /(^|[.?] )Good\./.test(l)), t.file);
    for (const t of transcripts) assert.ok(t.mine.some((l) => l.includes('Anything you need from me')), t.file);
  });

  // Why the rehearsal's page was saved twice: its own sentences used a word it listed under "Words I don't use".
  test('the page keeps its own rule: none of the words it says Kevin doesn\'t use stands in its own sentences', () => {
    const line = points.find((p) => p.startsWith('- **Words I don\'t use:**'));
    const listed = line.slice(line.indexOf(':** ') + 4, line.indexOf('. Where')).split(', ').map((w) => w.replace(/"/g, ''));
    const own = [lines[2], ...points.filter((p) => p !== line)].join('\n').replace(/"[^"]*"/g, '""');
    for (const w of listed) assert.doesNotMatch(own, new RegExp(`\\b${w}\\b`, 'i'), w);
    assert.equal(page.includes('!'), false);
  });

  test('wording only: it names no one, no company and no project, and judges no one', () => {
    for (const n of SAMPLE_NAMES) assert.doesNotMatch(page, new RegExp(`\\b${n}\\b`), n);
    assert.doesNotMatch(page, /PingPost|ACT-\d|A-\d{6}|runbook|replica|on-call|pager/i);
    assert.doesNotMatch(page, /\b(warm|direct|blunt|kind|empathetic|supportive|good listener|confident|caring|honest|respectful)\b/i);
    // It is written as "I".
    assert.match(page, /\bI start with\b/);
    assert.doesNotMatch(page, /\b(he|she|they) (opens|closes|says|asks)\b/i);
  });
});

describe('what else the sample and the starter ship', () => {
  test('the sample has a second transcript to review, byte for byte as it was given, and no summary of it', () => {
    const file = path.join(SAMPLE, 'transcripts', 'Praveen 1-1 - 20260922.txt');
    assert.equal(sha(fs.readFileSync(file)), 'd81ea7bf8a2fe95b78947f74c87a4ef965da49b5805193cc4c348ce226049ebb');
    assert.deepEqual(fs.readdirSync(path.join(SAMPLE, 'transcripts')).filter((f) => f.endsWith('.txt') && f !== 'README.txt').sort(), ['Praveen 1-1 - 20260922.txt', 'Riley 1-1 - 20260929.txt']);
    // Six summaries, as before: reviewing the two transcripts is left to whoever opens the sample.
    const summaries = fs.readdirSync(path.join(SAMPLE, 'meeting-notes')).filter((f) => f.endsWith('.md'));
    assert.equal(summaries.length, 6);
    assert.deepEqual(summaries.filter((f) => /Praveen 1-1|Riley 1-1|2026-09-29/.test(f)), []);
    // It is fictional, and says so in its second line, as the other one does.
    assert.match(read(file).split('\n')[1], /^Fictional sample for a public YouTube video\./);
  });

  test('the starter has both skills, and no voice page and no shared notes', () => {
    assert.equal(fs.existsSync(path.join(STARTER, 'shared')), false);
    assert.deepEqual(fs.readdirSync(path.join(STARTER, 'templates')), ['meeting-summary-template.md']);
    assert.deepEqual(fs.readdirSync(path.join(SAMPLE, 'templates')).sort(), ['meeting-summary-template.md', 'voice.md']);
  });

  test('CLAUDE.md in both has one standing rule about shared/, last, in the style of the rule about playbook/', () => {
    for (const [name, dir] of WORKSPACES) {
      const rules = section(read(dir, 'CLAUDE.md'), 'Standing rules');
      const numbered = flat(rules).trim().split(/ (?=\d+\. )/);
      assert.equal(numbered.length, name === 'sample' ? 8 : 7, name);
      assert.equal(numbered.at(-2).replace(/^\d+\. /, ''), 'playbook/ is shared with the team. Put nothing from a meeting or a note in it, and no name from people.md. The app checks each file there when you save it.', name);
      assert.equal(numbered.at(-1).replace(/^\d+\. /, ''), 'shared/ holds notes written to the other person in a meeting. Write one only with the share-notes skill, and put nothing in it from Other Insights, a Manager-only note or notes/notes.json. The app checks each note there when you save it.', name);
      assert.equal(read(dir, 'CLAUDE.md').split('shared/ holds notes').length - 1, 1, name);
    }
  });

  test('the hook that checks a save in shared/ is the same script in both', () => {
    const hook = (dir) => read(dir, '.claude', 'hooks', 'check-summary.sh');
    assert.equal(hook(SAMPLE), hook(STARTER));
    assert.match(hook(SAMPLE), /\*\/shared\/\*/);
  });
});
