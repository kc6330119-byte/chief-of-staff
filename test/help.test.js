// The Help page (0.2.0): help.md at the repository's root, drawn at #/help by the core as a summary is. It is the
// same for every workspace, reads nothing in it, writes nothing and links nowhere outside the app.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openPage } from './helpers/page.js';
import { SITE_DIR, changedFiles, snapshot, startSite } from './helpers/site.js';

// The page's sections, in this order.
const SECTIONS = ['Getting started', 'Make it your own', 'Everyday use', 'FAQ', 'Troubleshooting'];
const SOURCE = fs.readFileSync(path.join(SITE_DIR, 'help.md'), 'utf8');

const decode = (s) => s.replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const headings = (html, level) => [...html.matchAll(new RegExp(`<h${level}>(.*?)</h${level}>`, 'g'))].map((m) => decode(m[1]));

let site;
let page;
let html;
let untouched;
before(async () => {
  site = await startSite();
  untouched = snapshot(site.root);
  page = await openPage(site, '#/help');
  html = page.el('app').innerHTML;
});
after(async () => { await site?.stop(); });

// The FAQ explains the words "could not read", so what is checked is the app's mark for them and its list of problems.
test('the Help page draws, with no "could not read" and no error', () => {
  assert.equal(page.body.dataset.page, 'help');
  assert.match(html, /<article class="prose help" id="help-article">/);
  assert.doesNotMatch(html, /class="cnr"/);
  assert.doesNotMatch(html, /class="notice/);
  assert.doesNotMatch(html, /Something went wrong/);
  assert.doesNotMatch(site.output(), /could not read/i);
});

test('it has the five sections, in order', () => {
  assert.deepEqual(headings(html, 2), SECTIONS);
});

test('every heading in help.md is on the page, in order', () => {
  const written = [...SOURCE.matchAll(/^(#{1,3}) (.+)$/gm)].map((m) => [m[1].length, m[2].replace(/`/g, '')]);
  const drawn = [...html.matchAll(/<h([1-3])>(.*?)<\/h\1>/g)].map((m) => [Number(m[1]), decode(m[2])]);
  assert.ok(written.length > SECTIONS.length);
  assert.deepEqual(drawn, written);
});

test('it links nowhere outside the app', () => {
  assert.doesNotMatch(SOURCE, /https?:\/\//);
  assert.doesNotMatch(html, /href="(?!#)/);
});

test('it is the same for every workspace, and opening it writes nothing', async () => {
  const empty = await startSite({ prepare(root) { for (const f of fs.readdirSync(root)) fs.rmSync(path.join(root, f), { recursive: true, force: true }); } });
  try {
    assert.equal((await empty.get('/api/help')).text, (await site.get('/api/help')).text);
  } finally {
    await empty.stop();
  }
  assert.deepEqual(changedFiles(untouched, snapshot(site.root)), []);
});

test('the Help link is in the sidebar foot', async () => {
  const shell = (await site.get('/')).text;
  const foot = shell.slice(shell.indexOf('class="sidebar-foot"'));
  assert.match(foot, /<a class="help-link" href="#\/help" data-page="help">[^]*?<span>Help<\/span>/);
  // The sidebar's pages are unchanged; Help is not one of them.
  assert.doesNotMatch(shell.slice(shell.indexOf('class="site-nav"'), shell.indexOf('class="sidebar-foot"')), /#\/help/);
});

// 0.6.0: shared notes, the voice page, and a note on recording.
const helpSection = (heading) => {
  const at = SOURCE.indexOf(`\n### ${heading}\n`);
  assert.notEqual(at, -1, heading);
  const rest = SOURCE.slice(at + heading.length + 6);
  const end = rest.search(/^#{2,3} /m);
  return (end === -1 ? rest : rest.slice(0, end)).replace(/\s+/g, ' ');
};

test('Everyday use starts with "Before you record": ask the people, follow your company\'s rules, and know what Claude Code sends', () => {
  const everyday = SOURCE.slice(SOURCE.indexOf('\n## Everyday use\n'));
  assert.deepEqual([...everyday.matchAll(/^### (.+)$/gm)].map((m) => m[1]).slice(0, 2), ['Before you record', 'Review a meeting']);
  const text = helpSection('Before you record');
  assert.ok(text.includes('- Ask the people in the meeting before you record or transcribe it, every time.'), text);
  assert.ok(text.includes('- Follow your company\'s rules on recording, on personnel data and on AI tools.'), text);
  assert.ok(text.includes('The app sends nothing anywhere. Claude Code is a separate program, and it sends what it reads to the model'), text);
  // Short: three points.
  assert.equal(text.split(' - ').length - 1, 3);
});

test('it has a section on shared notes: how to write one, what the skill never carries, and View and Copy', () => {
  const text = helpSection('Shared notes');
  assert.ok(text.includes('click **Write shared notes in Claude Code**, or type `/share-notes meeting-notes/<the summary\'s file name>` in Claude Code'), text);
  for (const never of ['anything from Other Insights, the Manager-only note included', 'anything marked or listed as suggested', 'another person\'s entry under Goals Review, yours included',
    'an open item from a meeting the other person did not attend', 'Flip Cards or the FAQ', 'anything from `notes/notes.json`, which it does not read']) assert.ok(text.includes(`- ${never}`), never);
  assert.ok(text.includes('The copy leaves out the Source line, which names a file in your workspace; View still shows it.'), text);
  assert.ok(text.includes('Copy is off while the check finds anything, and there is no way to skip the check.'), text);
  assert.ok(text.includes('Nothing is sent by the app or by Claude Code.'), text);
  // The opening and closing line, which replaced "no greeting and no sign-off".
  assert.ok(text.includes('It may also have one opening line above the sections and one closing line after them:'), text);
  assert.ok(text.includes('- The opening line is two sentences at most. It thanks or credits the person for something specific, only when the summary\'s Executive Summary reports that you did so in the meeting, in your own words where it quotes them. It also names the one action item of theirs with the nearest due date. With no thanks or credit reported, it names only the action item. With neither, there is no opening line.'), text);
  assert.ok(text.includes('- The closing line is one sentence from the Closing part of your voice page, such as "See you in two weeks.", when a phrase there fits the end of a written note. With no voice page, or no phrase that fits, there is no closing line.'), text);
  assert.ok(text.includes('Neither line adds praise, a promise, a wish or advice that the summary does not report as said in the meeting. You read the note before you send it, and anything warmer is yours to add. The skill\'s reply says where each line came from, or why one was left out.'), text);
  assert.equal(/no greeting|sign-off/i.test(text), false);
  // After the rehearsal: a note written in Terminal shows on the open page, and nothing else on it is drawn again.
  assert.ok(text.includes('- When you come back to the app from Terminal, the page that is open reads its shared notes again: the lines on Meetings, a meeting\'s Shared note block, or the note on View. Nothing else on the page is drawn again, so what you were typing and where you had scrolled stay as they were.'), text);
});

test('it says what the check on a shared note can\'t catch, and never that a note is safe to send', () => {
  const text = helpSection('What the check on a shared note can\'t catch');
  for (const miss of ['the same thing said in other words', 'a short phrase: fewer than six words in a row are not compared', 'something true that this person should not read yet',
    'a mistake in the summary itself, carried into the note', 'tone']) assert.ok(text.includes(`- ${miss}`), miss);
  assert.ok(text.includes('"Ready" means the check found nothing. It does not mean the note is safe to send. Read every note before you send it'), text);
  // "safe to send" stands in Help once, in that denial.
  assert.equal(SOURCE.replace(/\s+/g, ' ').split('safe to send').length - 1, 1);
});

test('it has a section on the voice page: what it is from, what it holds, and that the skill asks before replacing it', () => {
  const text = helpSection('The voice page');
  assert.ok(text.includes('`templates/voice.md` is the voice page: at most fifteen lines, about 250 words, on how you word things, written as "I". Each line is a bullet that starts with its part in bold, such as `- **Opening:**`.'), text);
  assert.ok(text.includes('It writes seven parts, one or two lines each: how you open and close, how long your sentences run, phrases you use often, how you give credit, how you ask questions, and words you don\'t use.'), text);
  assert.ok(text.includes('a quote said in two meetings has both dates in one list, like (Sep 22, 2026; Sep 29, 2026)'), text);
  assert.ok(text.includes('The page has no counts, averages or shares: sentence length is said in words, with examples.'), text);
  assert.ok(text.includes('The skill reads only your own lines in `transcripts/`: you are the person marked "me" in `people.md`.'), text);
  assert.ok(text.includes('no judgment of you or of anyone else, and never a quote from another person\'s lines'), text);
  assert.ok(text.includes('If the page already exists, the skill shows what would change and asks before it replaces it. With fewer than two transcripts it says the page is thin.'), text);
  assert.ok(text.includes('The app does not read or show it.'), text);
});

test('the line about the hook script names shared/ too, and what an older app says of a save there', () => {
  const flatHelp = SOURCE.replace(/\s+/g, ' ');
  assert.ok(flatHelp.includes('For a file outside `meeting-notes/`, `playbook/` and `shared/`, the script stops there.'));
  assert.equal(flatHelp.includes('For a file outside `meeting-notes/` and `playbook/`, the script stops there.'), false);
  assert.ok(flatHelp.includes('For a note in `shared/`, the app runs the shared notes\' check and reports what it found in that note'));
  assert.ok(flatHelp.includes('An app older than 0.5.0 says nothing about a save in `playbook/`, and one older than 0.6.0 says nothing about a save in `shared/`.'));
  // And what the script really does: it passes on a save in each of the three folders, and no other.
  const script = fs.readFileSync(path.join(SITE_DIR, 'sample-workspace', '.claude', 'hooks', 'check-summary.sh'), 'utf8');
  for (const folder of ['meeting-notes', 'playbook', 'shared']) assert.ok(script.includes(`*/${folder}/*`), folder);
});

test('it says how a workspace made before 0.6.0 gets the updated hook and the two skills, as it does for 0.5.0', () => {
  const text = helpSection('Adding the check to an older workspace');
  assert.ok(text.includes('For the check on each save there, replace your `.claude/hooks/check-summary.sh` with the new copy\'s.'), '0.5.0\'s way');
  assert.ok(text.includes('A workspace made before 0.6.0 has no share-notes or learn-my-voice skill, and its hook passes over a save in `shared/`.'), text);
  assert.ok(text.includes('2. Replace your `.claude/hooks/check-summary.sh` with the new copy\'s.'), text);
  assert.ok(text.includes('3. Copy `share-notes/` and `learn-my-voice/` from the new copy\'s `.claude/skills/` into your `.claude/skills/`. In each `SKILL.md`, change Kevin to your name.'), text);
  assert.ok(text.includes('4. In your `CLAUDE.md`, add the new copy\'s standing rule that starts "shared/ holds notes"'), text);
  assert.ok(text.includes('5. Don\'t copy the sample\'s `templates/voice.md` or its `shared/` folder: they are Kevin\'s.'), text);
});

test('what it says the sample and a new workspace hold is what they hold', () => {
  const flatHelp = SOURCE.replace(/\s+/g, ' ');
  assert.ok(flatHelp.includes('The sample has two transcripts that have not been reviewed yet: `Praveen 1-1 - 20260922.txt` and `Riley 1-1 - 20260929.txt`.'));
  assert.deepEqual(fs.readdirSync(path.join(SITE_DIR, 'sample-workspace', 'transcripts')).filter((f) => f.endsWith('.txt') && f !== 'README.txt').sort(), ['Praveen 1-1 - 20260922.txt', 'Riley 1-1 - 20260929.txt']);
  assert.ok(flatHelp.includes('three skills in `.claude/skills/` (review-transcript, share-notes and learn-my-voice)'));
  assert.deepEqual(fs.readdirSync(path.join(SITE_DIR, 'starter-workspace', '.claude', 'skills')).sort(), ['learn-my-voice', 'review-transcript', 'share-notes']);
  assert.ok(flatHelp.includes('It has no voice page and no shared notes yet.'));
});
