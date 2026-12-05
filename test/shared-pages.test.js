// 0.6.0, step 2: shared notes on the Meetings page. A shared note belongs to the summary its "Source:" line names. The
// Meetings page gives each summary one line about it; a meeting's own page has a "Shared note" block with what the
// check found; a note opens on a page of its own (View); and Copy puts it on the clipboard, in the app only, and only
// while the check finds nothing.
//
// These tests ask the core through the test server and draw the pages with the pages' own script. What the app does
// with a click (the clipboard, and starting Claude Code in Terminal) is the app's, with its own tests in
// app/src/copy.rs and app/src/actions.rs; the real window is driven by tools/check-app.mjs. Here: what each page
// shows, that no request a page can make hands over a note's content for copying, that a summary whose file name
// can't be carried into a command gets no way to start one, and that none of it writes anything.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { openPage } from './helpers/page.js';
import { changedFiles, privateNoteTexts, SITE_DIR, snapshot, startSite } from './helpers/site.js';

const SIX = path.join(SITE_DIR, 'test', 'fixtures', 'shared-sample', 'shared');
const SUMMARIES = ['2026-09-22_dana-kevin_1on1.md', '2026-09-15_kevin-sam_1on1.md', '2026-09-10_kevin-riley_1on1.md',
  '2026-09-08_kevin-praveen_1on1.md', '2026-07-28_kevin-praveen_1on1.md', '2026-05-05_kevin-sam_1on1.md'];
const READY = '2026-09-10_kevin-riley_1on1.md';
const NOT_READY = '2026-09-08_kevin-praveen_1on1.md';
const NONE = '2026-05-05_kevin-sam_1on1.md';
const TWO = '2026-09-22_dana-kevin_1on1.md';
const SECOND = 'a second note for dana & kevin.md';
// The lines added to the September 8 note: words that stand only in that summary's Manager-only note, the words of a
// note between meetings, and the words "Manager-only" themselves.
const LEAK = '- Praveen has started tuning out repeat alerts.';
const FROM_MY_NOTE = '- You said the pager rota feels unfair since the spring reshuffle.';
const MARKED = '- Manager-only note: do not send this line.';
const MY_NOTE = 'Kumquat: Praveen said the pager rota feels unfair since the spring reshuffle, and asked me to keep it between us until Friday.';
const OTHER_INSIGHTS = 'words in a row that also stand in the source summary\'s Other Insights section';
const APP = { config: { demo: true, actions: true } };

const meetingUrl = (file, more = '') => `/api/meeting?file=${encodeURIComponent(file)}${more}`;
const noteUrl = (name) => `/api/shared?file=${encodeURIComponent(name)}`;
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
const block = (html) => html.slice(html.indexOf('<section class="shared-block'), html.indexOf('</section>', html.indexOf('<section class="shared-block')));
const hrefs = (html) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&').replace(/&#39;/g, "'"));

function withNotes(root) {
  fs.cpSync(SIX, path.join(root, 'shared'), { recursive: true });
  const shared = path.join(root, 'shared');
  fs.rmSync(path.join(shared, NONE));
  fs.appendFileSync(path.join(shared, NOT_READY), `${LEAK}\n${FROM_MY_NOTE}\n${MARKED}\n`);
  // A second note that names the Dana meeting, under a file name of its own with a space and an ampersand.
  fs.copyFileSync(path.join(shared, TWO), path.join(shared, SECOND));
  // Two notes whose "Source:" names no summary: one names a file that is not there, one has no header at all.
  fs.writeFileSync(path.join(shared, 'names-nothing.md'), fs.readFileSync(path.join(shared, READY), 'utf8')
    .replace('meeting-notes/2026-09-10_kevin-riley_1on1.md', 'meeting-notes/2026-01-01_nobody.md'));
  fs.writeFileSync(path.join(shared, 'no-header.md'), '# Notes for someone\n\nJust a paragraph.\n');
  // A file in shared/ that is not a note.
  fs.writeFileSync(path.join(shared, 'README.txt'), 'Not a note.\n');
  fs.mkdirSync(path.join(root, 'notes'), { recursive: true });
  fs.writeFileSync(path.join(root, 'notes', 'notes.json'), `${JSON.stringify({ version: 1, notes: [
    { id: 'N-0c0ffee1', date: '2026-09-09', person: 'Praveen Iyer', meeting: null, item: null, text: MY_NOTE, created: '2026-09-09T09:00:00.000Z' },
  ] }, null, 2)}\n`);
}

let site;
let untouched;
before(async () => {
  site = await startSite({ prepare: withNotes });
  untouched = snapshot(site.root);
});
after(async () => { await site?.stop(); });

const noteLine = (name, line) => fs.readFileSync(path.join(site.root, 'shared', name), 'utf8').split('\n')[line - 1];

// 0.6.0 step 3: the sample ships one shared note, for September 8, written by following its share-notes skill.
describe('the sample as shipped has one shared note, for September 8, and it is ready', () => {
  const SEP8 = '2026-09-08_kevin-praveen_1on1.md';
  const NAMES = 'Dana Whitfield (1 line), Sam Torres (1 line), Riley Brooks (6 lines)';

  test('its Meetings page shows "Shared note: ready" on the September 8 summary and "No shared note" on the other five, with no notice', async () => {
    const plain = await startSite();
    try {
      const before = snapshot(plain.root);
      assert.deepEqual(fs.readdirSync(path.join(plain.root, 'shared')), [SEP8]);
      const data = (await plain.get('/api/meetings')).json;
      assert.deepEqual(data.meetings.map((m) => m.file), SUMMARIES);
      for (const m of data.meetings) {
        assert.deepEqual(m.shared, m.file === SEP8 ? { state: 'ready', notes: 1, found: 0, text: 'Shared note: ready' } : { state: 'none', notes: 0, found: 0, text: 'No shared note' }, m.file);
      }
      assert.deepEqual(data.sharedUnmatched, []);
      const page = await openPage(plain, '#/meetings', APP);
      const list = page.el('meeting-list').innerHTML;
      const lines = [...list.matchAll(/<span class="meeting-shared is-(\w+)">([^<]+)<\/span>/g)].map((m) => [m[1], m[2]]);
      assert.deepEqual(lines, SUMMARIES.map((f) => (f === SEP8 ? ['ready', 'Shared note: ready'] : ['none', 'No shared note'])));
      assert.equal(list.split('meeting-shared').length - 1, 6);
      assert.doesNotMatch(page.html(), /shared-unmatched|not ready/);
      // Each meeting's own page. September 8: ready, the three colleagues to read for, View and Copy. The others: none.
      for (const file of SUMMARIES) {
        const meeting = (await plain.get(meetingUrl(file))).json;
        const html = block((await openPage(plain, `#/meetings/${encodeURIComponent(file)}`, APP)).html());
        if (file === SEP8) {
          assert.deepEqual(meeting.shared, { canStart: true, notes: [{
            name: SEP8, file: `shared/${SEP8}`, for: 'Praveen Iyer', ready: true, found: 0, findings: [],
            colleagues: [{ name: 'Dana Whitfield', lines: 1 }, { name: 'Sam Torres', lines: 1 }, { name: 'Riley Brooks', lines: 6 }],
          }] });
          assert.equal(text(html), `Shared note Ready to share. The check found nothing in shared/${SEP8} . · for Praveen Iyer Before sending, read the lines that name: ${NAMES}. View Copy`);
          assert.deepEqual(hrefs(html), [`#/meetings/shared/${SEP8}`, `action:copy-shared-note:${SEP8}`]);
        } else {
          assert.deepEqual(meeting.shared, { notes: [], canStart: true }, file);
          assert.match(text(html), /^Shared note No shared note\. A shared note is a version of this summary written to the other person, saved in shared\/ \. Write shared notes in Claude Code$/, file);
          assert.deepEqual(hrefs(html), [`action:share-notes:${file}`], file);
        }
      }
      // View shows the note whole, its Source line included.
      const view = (await plain.get(noteUrl(SEP8))).json;
      assert.equal(view.ready, true);
      assert.match(view.html, /<h1>Praveen &amp; Kevin: 1:1 notes \| September 8, 2026<\/h1>/);
      assert.match(view.html, /<strong>Source:<\/strong> meeting-notes\/2026-09-08_kevin-praveen_1on1\.md/);
      assert.deepEqual(changedFiles(before, snapshot(plain.root)), []);
    } finally {
      await plain.stop();
    }
  });

  test('without its shared/ folder, the Meetings page shows "No shared note" six times, with no notice, and nothing else on the page changes', async () => {
    const plain = await startSite({ prepare(root) { fs.rmSync(path.join(root, 'shared'), { recursive: true }); } });
    try {
      const before = snapshot(plain.root);
      const data = (await plain.get('/api/meetings')).json;
      assert.deepEqual(data.meetings.map((m) => m.file), SUMMARIES);
      for (const m of data.meetings) assert.deepEqual(m.shared, { state: 'none', notes: 0, found: 0, text: 'No shared note' }, m.file);
      assert.deepEqual(data.sharedUnmatched, []);
      const page = await openPage(plain, '#/meetings', APP);
      const list = page.el('meeting-list').innerHTML;
      assert.equal(list.split('<span class="meeting-shared is-none">No shared note</span>').length - 1, 6);
      assert.equal(list.split('meeting-shared').length - 1, 6);
      assert.doesNotMatch(page.html(), /shared-unmatched|Shared note:/);
      // Each meeting's own page: the block says there is none, and offers to write one.
      for (const file of SUMMARIES) {
        const meeting = (await plain.get(meetingUrl(file))).json;
        assert.deepEqual(meeting.shared, { notes: [], canStart: true }, file);
        const html = block((await openPage(plain, `#/meetings/${encodeURIComponent(file)}`, APP)).html());
        assert.match(text(html), /^Shared note No shared note\. A shared note is a version of this summary written to the other person, saved in shared\/ \. Write shared notes in Claude Code$/, file);
        assert.deepEqual(hrefs(html), [`action:share-notes:${file}`], file);
      }
      assert.deepEqual(changedFiles(before, snapshot(plain.root)), []);
    } finally {
      await plain.stop();
    }
  });
});

describe('the Meetings page: one line for each summary', () => {
  test('"No shared note", "Shared note: ready", or "Shared note: not ready" with the number of things the check found', async () => {
    const data = (await site.get('/api/meetings')).json;
    const lines = Object.fromEntries(data.meetings.map((m) => [m.file, m.shared]));
    assert.deepEqual(lines, {
      '2026-09-22_dana-kevin_1on1.md': { state: 'ready', notes: 2, found: 0, text: '2 shared notes: ready' },
      '2026-09-15_kevin-sam_1on1.md': { state: 'ready', notes: 1, found: 0, text: 'Shared note: ready' },
      '2026-09-10_kevin-riley_1on1.md': { state: 'ready', notes: 1, found: 0, text: 'Shared note: ready' },
      '2026-09-08_kevin-praveen_1on1.md': { state: 'not-ready', notes: 1, found: 3, text: 'Shared note: not ready · the check found 3 things' },
      '2026-07-28_kevin-praveen_1on1.md': { state: 'ready', notes: 1, found: 0, text: 'Shared note: ready' },
      '2026-05-05_kevin-sam_1on1.md': { state: 'none', notes: 0, found: 0, text: 'No shared note' },
    });
  });

  test('the page draws each line in its summary\'s row, and the row still opens the meeting', async () => {
    const page = await openPage(site, '#/meetings', APP);
    const rows = page.el('meeting-list').innerHTML.split('<li>').slice(1);
    assert.equal(rows.length, 6);
    const drawn = Object.fromEntries(rows.map((r) => [decodeURIComponent(r.match(/href="#\/meetings\/([^"]+)"/)[1]), r.match(/<span class="meeting-shared is-([a-z-]+)">([^<]*)<\/span>/).slice(1)]));
    assert.deepEqual(drawn[READY], ['ready', 'Shared note: ready']);
    assert.deepEqual(drawn[NOT_READY], ['not-ready', 'Shared note: not ready · the check found 3 things']);
    assert.deepEqual(drawn[NONE], ['none', 'No shared note']);
    assert.deepEqual(drawn[TWO], ['ready', '2 shared notes: ready']);
    // The Attendee filter narrows the rows, and each keeps its line.
    await page.choose('attendee-filter', 'Riley Brooks');
    const riley = page.el('meeting-list').innerHTML;
    assert.equal(riley.split('<li>').length - 1, 1);
    assert.match(riley, /Shared note: ready/);
  });

  test('one finding reads "1 thing"', async () => {
    const one = await startSite({
      prepare(root) {
        fs.cpSync(SIX, path.join(root, 'shared'), { recursive: true });
        fs.appendFileSync(path.join(root, 'shared', NOT_READY), `${LEAK}\n`);
      },
    });
    try {
      const m = (await one.get('/api/meetings')).json.meetings.find((x) => x.file === NOT_READY);
      assert.deepEqual(m.shared, { state: 'not-ready', notes: 1, found: 1, text: 'Shared note: not ready · the check found 1 thing' });
    } finally {
      await one.stop();
    }
  });

  test('notes whose Source names no summary are listed in one notice, by file name, as could not be matched to a meeting', async () => {
    const data = (await site.get('/api/meetings')).json;
    assert.deepEqual(data.sharedUnmatched, ['names-nothing.md', 'no-header.md']);
    const page = await openPage(site, '#/meetings', APP);
    const html = page.html();
    assert.equal(html.split('id="shared-unmatched"').length - 1, 1);
    const notice = html.slice(html.indexOf('<div class="notice" id="shared-unmatched">')).split('</div>')[0];
    assert.equal(text(notice), '2 shared notes could not be matched to a meeting. Each one’s “Source:” line names no summary in meeting-notes/ : names-nothing.md , no-header.md');
    assert.deepEqual(hrefs(notice), ['#/meetings/shared/names-nothing.md', '#/meetings/shared/no-header.md']);
    // A file in shared/ that is not a .md file is no note, and no summary's line counts a note that names none.
    assert.doesNotMatch(html, /README\.txt/);
    assert.equal(data.meetings.reduce((n, m) => n + m.shared.notes, 0), 6);
  });
});

describe('a meeting\'s own page: the Shared note block', () => {
  test('a ready note: the state, the colleagues with their line counts, View and Copy', async () => {
    const shared = (await site.get(meetingUrl(READY))).json.shared;
    assert.deepEqual(shared, { canStart: true, notes: [{
      name: READY, file: `shared/${READY}`, for: 'Riley Brooks', ready: true, found: 0, findings: [],
      colleagues: [{ name: 'Praveen Iyer', lines: 6 }, { name: 'Sam Torres', lines: 1 }],
    }] });
    const html = block((await openPage(site, `#/meetings/${encodeURIComponent(READY)}`, APP)).html());
    assert.match(html, /<section class="shared-block is-ready" id="shared-block"/);
    assert.equal(text(html), `Shared note Ready to share. The check found nothing in shared/${READY} . · for Riley Brooks Before sending, read the lines that name: Praveen Iyer (6 lines), Sam Torres (1 line). View Copy`);
    assert.deepEqual(hrefs(html), [`#/meetings/shared/${READY}`, `action:copy-shared-note:${READY}`]);
    // With a note there, the block has no button to write one.
    assert.doesNotMatch(html, /Write shared notes|share-notes/);
  });

  test('a note that is not ready: each finding with its line number and the note\'s own line, and Copy is off and says why', async () => {
    const shared = (await site.get(meetingUrl(NOT_READY))).json.shared;
    const last = fs.readFileSync(path.join(site.root, 'shared', NOT_READY), 'utf8').split('\n').length - 1;
    assert.deepEqual(shared.notes[0].findings, [
      { file: null, line: last - 2, found: `6 ${OTHER_INSIGHTS}: "has started tuning out repeat alerts"`, quote: LEAK },
      { file: null, line: last - 1, found: '10 words in a row that also stand in a note in notes/notes.json: "said the pager rota feels unfair since the spring reshuffle"', quote: FROM_MY_NOTE },
      { file: null, line: last, found: 'the words "Manager-only"', quote: MARKED },
    ]);
    for (const f of shared.notes[0].findings) assert.equal(noteLine(NOT_READY, f.line), f.quote);
    assert.equal(shared.notes[0].ready, false);
    assert.equal(shared.notes[0].found, 3);
    const html = block((await openPage(site, `#/meetings/${encodeURIComponent(NOT_READY)}`, APP)).html());
    assert.match(html, /<section class="shared-block is-blocked" id="shared-block"/);
    const findings = html.split('<li class="shared-finding">').slice(1).map((li) => text(li.split('</li>')[0]));
    assert.deepEqual(findings, [
      `line ${last - 2}: 6 ${OTHER_INSIGHTS}: "has started tuning out repeat alerts" ${LEAK}`,
      `line ${last - 1}: 10 words in a row that also stand in a note in notes/notes.json: "said the pager rota feels unfair since the spring reshuffle" ${FROM_MY_NOTE}`,
      `line ${last}: the words "Manager-only" ${MARKED}`,
    ]);
    assert.match(text(html), new RegExp(`^Shared note Not ready to share\\. The check found 3 things in shared/${NOT_READY} \\. · for Praveen Iyer line `));
    assert.match(text(html), /Before sending, read the lines that name: Dana Whitfield \(1 line\), Sam Torres \(1 line\), Riley Brooks \(7 lines\)\. View Copy Copy is off while the check finds anything in the note\.$/);
    assert.match(html, /<button type="button" class="btn btn-small is-off" disabled>Copy<\/button>/);
    // View is the one link: nothing on the page asks the app to copy this note.
    assert.deepEqual(hrefs(html), [`#/meetings/shared/${NOT_READY}`]);
    assert.doesNotMatch(html, /action:/);
  });

  test('no note: "No shared note" and the button "Write shared notes in Claude Code", which carries the summary\'s name', async () => {
    assert.deepEqual((await site.get(meetingUrl(NONE))).json.shared, { notes: [], canStart: true });
    const html = block((await openPage(site, `#/meetings/${encodeURIComponent(NONE)}`, APP)).html());
    assert.match(html, /<section class="shared-block is-none" id="shared-block"/);
    assert.match(html, new RegExp(`<a class="btn btn-small claude-action" id="shared-write" href="action:share-notes:${NONE}">Write shared notes in Claude Code</a>`));
    assert.deepEqual(hrefs(html), [`action:share-notes:${NONE}`]);
    assert.doesNotMatch(html, />View<|>Copy</);
  });

  test('two notes that name the same summary are both shown, each with its own View and Copy', async () => {
    const shared = (await site.get(meetingUrl(TWO))).json.shared;
    assert.deepEqual(shared.notes.map((n) => [n.name, n.ready]), [[TWO, true], [SECOND, true]]);
    const html = block((await openPage(site, `#/meetings/${encodeURIComponent(TWO)}`, APP)).html());
    assert.match(html, /<h2 id="shared-h">Shared notes<\/h2>/);
    assert.deepEqual(hrefs(html), [`#/meetings/shared/${TWO}`, `action:copy-shared-note:${TWO}`,
      `#/meetings/shared/${encodeURIComponent(SECOND)}`, `action:copy-shared-note:${encodeURIComponent(SECOND)}`]);
    // The name of a note's file goes into its addresses encoded: a space and an ampersand never stand in one bare.
    assert.equal(encodeURIComponent(SECOND), 'a%20second%20note%20for%20dana%20%26%20kevin.md');
  });

  test('outside the app (the test server) there is no Copy and no button that starts Claude Code; View stays', async () => {
    assert.equal((await site.api.config()).actions, false);
    for (const file of [READY, NOT_READY, NONE, TWO]) {
      const html = block((await openPage(site, `#/meetings/${encodeURIComponent(file)}`)).html());
      assert.doesNotMatch(html, /action:|claude-action|shared-copy/, file);
    }
    const html = block((await openPage(site, `#/meetings/${encodeURIComponent(READY)}`)).html());
    assert.deepEqual(hrefs(html), [`#/meetings/shared/${READY}`]);
  });

  test('the "Show private notes" switch reads the meeting again and the block is still there', async () => {
    const page = await openPage(site, `#/meetings/${encodeURIComponent(NOT_READY)}`, APP);
    const first = page.el('meeting-shared').innerHTML;
    await page.choose('private-switch', true);
    assert.equal(page.el('meeting-shared').innerHTML, first);
    await page.choose('private-switch', false);
    assert.equal(page.el('meeting-shared').innerHTML, first);
  });
});

describe('View: a note on its own page', () => {
  test('a ready note: the state at the top, Copy, the link back to its meeting, and the note drawn as the app draws Markdown', async () => {
    const res = await site.get(noteUrl(READY));
    assert.equal(res.status, 200, res.text);
    const note = res.json;
    assert.deepEqual({ ...note, html: null }, {
      name: READY, file: `shared/${READY}`, for: 'Riley Brooks', ready: true, found: 0, findings: [],
      colleagues: [{ name: 'Praveen Iyer', lines: 6 }, { name: 'Sam Torres', lines: 1 }],
      meeting: { file: READY, title: (await site.get(meetingUrl(READY))).json.title, date: '2026-09-10' }, html: null,
    });
    // Drawn: the title a heading, the four lines with their names in bold, the sections headings, nothing left as marks.
    // The four header lines, each on a line of its own.
    assert.match(note.html, /^<h1>[^<]+<\/h1>\n<p><strong>For:<\/strong> Riley Brooks<br><strong>From:<\/strong> Kevin Collins<br><strong>Meeting:<\/strong> September 10, 2026<br><strong>Source:<\/strong> meeting-notes\/2026-09-10_kevin-riley_1on1\.md<\/p>/);
    for (const h of ['What we covered', 'What we decided', 'Action items', 'Still open from earlier', 'Your goals']) assert.match(note.html, new RegExp(`<h2>${h}</h2>`));
    assert.doesNotMatch(note.html, /\*\*|^## /m);
    assert.match(note.html, /<div class="table-scroll"><table>/);

    const page = await openPage(site, `#/meetings/shared/${encodeURIComponent(READY)}`, APP);
    assert.equal(page.body.dataset.page, 'meetings');
    const html = page.el('app').innerHTML;
    assert.ok(html.indexOf('id="shared-block"') < html.indexOf('id="shared-article"'), 'the state is above the note');
    assert.match(html, /<a class="back" id="shared-back" href="#\/meetings\/2026-09-10_kevin-riley_1on1\.md">← Back to the meeting, Sep 10, 2026<\/a>/);
    assert.equal(text(block(html)), `Shared note Ready to share. The check found nothing in shared/${READY} . · for Riley Brooks Before sending, read the lines that name: Praveen Iyer (6 lines), Sam Torres (1 line). Copy`);
    assert.deepEqual(hrefs(block(html)), [`action:copy-shared-note:${READY}`]);
    assert.ok(html.includes(`<article class="prose shared-article" id="shared-article">${note.html}</article>`));
  });

  // 0.6.0: a note may have an opening line, a paragraph between its four header lines and the first heading, and a
  // closing line, a paragraph after Your goals. The sample's own note has both. Nothing in the check or on these pages
  // has a rule about where a note's text stands; these hold them to it. (What Copy hands over is the app's alone: the
  // core's tests in core/tests/shared_note_lines.rs and the app check cover it.)
  test('a note with an opening line and a closing line: View draws each as a paragraph of its own, the opening above the first heading and the closing last', async () => {
    const SEP8 = '2026-09-08_kevin-praveen_1on1.md';
    const own = await startSite();
    try {
      const note = (await own.get(noteUrl(SEP8))).json;
      assert.deepEqual([note.ready, note.found, note.for], [true, 0, 'Praveen Iyer']);
      const header = '<p><strong>For:</strong> Praveen Iyer<br><strong>From:</strong> Kevin Collins<br><strong>Meeting:</strong> September 8, 2026<br><strong>Source:</strong> meeting-notes/2026-09-08_kevin-praveen_1on1.md</p>';
      const opening = '<p>On the weekly alert review, I said: &quot;That&#39;s your idea, so I want you to own it.&quot;</p>';
      const at = note.html.indexOf(`${header}\n${opening}\n<h2>What we covered</h2>`);
      assert.ok(at > 0 && note.html.slice(0, at).startsWith('<h1>') && !note.html.slice(0, at).includes('<p>'), note.html.slice(0, 700));
      assert.ok(note.html.endsWith('Not discussed in this meeting.</li>\n</ul>\n<p>See you in two weeks.</p>\n'), note.html.slice(-300));
      // The five sections, in order, between the two lines, and nothing left as marks.
      assert.deepEqual([...note.html.matchAll(/<h2>([^<]+)<\/h2>/g)].map((m) => m[1]), ['What we covered', 'What we decided', 'Action items', 'Still open from earlier', 'Your goals']);
      assert.doesNotMatch(note.html, /\*\*|^## /m);
      const page = await openPage(own, `#/meetings/shared/${encodeURIComponent(SEP8)}`, APP);
      assert.ok(page.el('app').innerHTML.includes(`<article class="prose shared-article" id="shared-article">${note.html}</article>`));
      assert.match(block(page.el('app').innerHTML), /copy-shared-note/);
    } finally {
      await own.stop();
    }
  });

  test('what the check finds in an opening line or a closing line is listed with its line number and the note\'s own line, on the meeting\'s page and on View, and Copy goes off', async () => {
    const SEP8 = '2026-09-08_kevin-praveen_1on1.md';
    const own = await startSite();
    try {
      const file = path.join(own.root, 'shared', SEP8);
      const shipped = fs.readFileSync(file, 'utf8');
      const lines = shipped.split('\n');
      assert.deepEqual([lines[7], lines[9], lines.at(-2), lines.at(-1)], ['On the weekly alert review, I said: "That\'s your idea, so I want you to own it."', '## What we covered', 'See you in two weeks.', '']);
      // In the opening line: an action item that was only suggested. In the closing line: words of Other Insights.
      const opening = 'Your next one is A-260908-8, the weekly page counts (suggested).';
      const closing = 'Praveen is more likely to sustain a review he designed than a sprint handed down.';
      fs.writeFileSync(file, shipped.replace(lines[7], opening).replace(/See you in two weeks\.\n$/, `${closing}\n`));
      const found = (await own.get(meetingUrl(SEP8))).json.shared.notes[0];
      assert.equal(found.ready, false);
      const where = found.findings.map((f) => [f.line, f.quote]);
      assert.ok(where.length >= 2 && where.every(([line, quote]) => (line === 8 && quote === opening) || (line === lines.length - 1 && quote === closing)), JSON.stringify(found.findings));
      assert.ok(found.findings.some((f) => f.line === 8 && f.found === 'the mark "(suggested)"'));
      assert.ok(found.findings.some((f) => f.line === lines.length - 1 && /words in a row that also stand in the source summary's Other Insights section/.test(f.found)), JSON.stringify(found.findings));
      const html = (await openPage(own, `#/meetings/shared/${encodeURIComponent(SEP8)}`, APP)).el('app').innerHTML;
      assert.match(html, /Not ready to share\./);
      assert.doesNotMatch(html, /copy-shared-note/);
      // The note is still drawn whole, both lines in their places.
      assert.ok(html.includes('<p>Your next one is A-260908-8, the weekly page counts (suggested).</p>\n<h2>What we covered</h2>'));
      assert.ok(html.includes('</ul>\n<p>Praveen is more likely to sustain a review he designed than a sprint handed down.</p>\n</article>'));
    } finally {
      await own.stop();
    }
  });

  test('a note that is not ready is still shown whole, with what the check found and Copy off', async () => {
    const note = (await site.get(noteUrl(NOT_READY))).json;
    assert.equal(note.ready, false);
    assert.equal(note.findings.length, 3);
    // Whole: the line marked "Manager-only note" is the note's own, and is drawn like any other line of it.
    assert.match(note.html, /<li>Manager-only note: do not send this line\.<\/li>/);
    assert.doesNotMatch(note.html, /private-note/);
    const html = (await openPage(site, `#/meetings/shared/${encodeURIComponent(NOT_READY)}`, APP)).el('app').innerHTML;
    assert.match(block(html), /<section class="shared-block is-blocked"/);
    assert.equal(block(html).split('<li class="shared-finding">').length - 1, 3);
    assert.match(block(html), /<button type="button" class="btn btn-small is-off" disabled>Copy<\/button>/);
    assert.match(text(block(html)), /Copy Copy is off while the check finds anything in the note\.$/);
    assert.doesNotMatch(html, /action:/);
  });

  test('a note that could not be matched to a meeting says so, links back to all meetings and can\'t be copied', async () => {
    for (const [name, found] of [['names-nothing.md', ['line 6: the "Source:" summary is not in meeting-notes/']], ['no-header.md', ['no "For:" line', 'no "Source:" line']]]) {
      const note = (await site.get(noteUrl(name))).json;
      assert.equal(note.meeting, null, name);
      assert.equal(note.ready, false, name);
      assert.deepEqual(note.findings.map((f) => (f.line ? `line ${f.line}: ${f.found}` : f.found)), found, name);
      const html = (await openPage(site, `#/meetings/shared/${encodeURIComponent(name)}`, APP)).el('app').innerHTML;
      assert.match(html, /<a class="back" id="shared-back" href="#\/meetings">← All meetings<\/a>/, name);
      assert.match(text(block(html)), /This note could not be matched to a meeting: its “Source:” line names no summary in meeting-notes\/ \.$/, name);
      assert.doesNotMatch(html, /action:/, name);
    }
  });

  test('a name that is not a note in shared/ shows a plain notice naming it, and nothing is read for it', async () => {
    for (const name of ['nope.md', '', 'README.txt', '../people.md', '../meeting-notes/2026-09-10_kevin-riley_1on1.md', '/etc/hosts', 'shared/no-header.md', '2026-09-10_kevin-riley_1on1']) {
      const res = await site.get(noteUrl(name));
      assert.equal(res.status, 404, name);
      assert.deepEqual(res.json, { error: `There is no shared note named "${name}" in shared/.`, noSharedNote: name });
    }
    const page = await openPage(site, '#/meetings/shared/nope.md', APP);
    const html = page.el('app').innerHTML;
    assert.doesNotMatch(html, /Something went wrong/);
    assert.equal(text(html), '← All meetings There is no shared note named " nope.md " in shared/ .');
    // A summary is not a shared note, and a shared note is not a summary.
    assert.equal((await site.get(meetingUrl('no-header.md'))).status, 404);
    assert.equal((await site.get(meetingUrl(`shared/${READY}`))).status, 404);
  });

  test('a note that is a link, or is not text, is not read: the page says what the check found and shows no text', async () => {
    const odd = await startSite({
      prepare(root) {
        fs.mkdirSync(path.join(root, 'shared'), { recursive: true });
        fs.symlinkSync(path.join(root, 'people.md'), path.join(root, 'shared', 'a-link.md'));
        fs.writeFileSync(path.join(root, 'shared', 'not-text.md'), Buffer.from([0x23, 0x20, 0x00, 0xff, 0xfe]));
      },
    });
    try {
      for (const [name, found] of [['a-link.md', 'is a link, not a file'], ['not-text.md', 'is not text']]) {
        const note = (await odd.get(noteUrl(name))).json;
        assert.deepEqual([note.ready, note.html, note.findings.map((f) => f.found)], [false, null, [found]], name);
        const html = (await openPage(odd, `#/meetings/shared/${name}`, APP)).el('app').innerHTML;
        assert.match(html, /id="shared-unread">This note can’t be shown: it could not be read as text\./, name);
        assert.doesNotMatch(html, /shared-article|action:/, name);
        // Nothing of people.md, which the link points to, is on the page.
        assert.doesNotMatch(html, /Relationship|Also called/, name);
      }
      assert.deepEqual((await odd.get('/api/meetings')).json.sharedUnmatched, ['a-link.md', 'not-text.md']);
    } finally {
      await odd.stop();
    }
  });
});

describe('Copy: the core hands over a note\'s content for copying to the app alone, and only when the check finds nothing', () => {
  test('no request a page can make answers with a note\'s Markdown', async () => {
    const source = fs.readFileSync(path.join(site.root, 'shared', READY), 'utf8');
    assert.match(source, /^\*\*For:\*\* Riley Brooks$/m);
    const tried = [noteUrl(READY), `${noteUrl(READY)}&copy=1`, `${noteUrl(READY)}&format=markdown`, `${noteUrl(READY)}&raw=1`, '/api/meetings', meetingUrl(READY)];
    for (const p of tried) {
      const res = await site.get(p);
      assert.equal(res.status, 200, p);
      assert.doesNotMatch(res.text, /\*\*For:\*\*|## What we covered|"markdown"/, p);
    }
    for (const p of ['/api/shared/copy', `/api/shared/copy?file=${READY}`, `/api/shared/${READY}`, `/api/shared/${READY}/copy`, '/api/copy', `/shared/${READY}`, `/api/shared-copy?file=${READY}`]) {
      const res = await site.get(p);
      assert.equal(res.status, 404, p);
      assert.doesNotMatch(res.text, /Riley/, p);
    }
    for (const [method, p] of [['post', noteUrl(READY)], ['post', '/api/shared/copy'], ['put', noteUrl(READY)], ['del', noteUrl(READY)]]) {
      const res = await site[method](p, method === 'del' ? undefined : { file: READY, force: true });
      assert.ok([404, 405].includes(res.status), `${method} ${p}: ${res.status}`);
    }
  });

  test('while the check finds anything the page has no way to ask for a copy: the button is off, in the block and on the note\'s page', async () => {
    for (const hash of [`#/meetings/${encodeURIComponent(NOT_READY)}`, `#/meetings/shared/${encodeURIComponent(NOT_READY)}`]) {
      const html = (await openPage(site, hash, APP)).el('app').innerHTML + (await openPage(site, hash, APP)).html();
      assert.doesNotMatch(html, /copy-shared-note/, hash);
      assert.match(html, /disabled>Copy<\/button>/, hash);
    }
  });

  test('the app\'s one line after a Copy is shown in the block; when it did not happen the block is read again first', async () => {
    const page = await openPage(site, `#/meetings/shared/${encodeURIComponent(READY)}`, APP);
    await page.say({ ok: true, message: 'Copied. Paste it into a message or a document.' });
    assert.equal(page.el('shared-status').textContent, 'Copied. Paste it into a message or a document.');
    // The note is changed after the page was drawn; the app refuses the copy and says so; the page then shows the
    // note as it is now, not ready, with Copy off.
    const changing = await startSite({ prepare(root) { fs.cpSync(SIX, path.join(root, 'shared'), { recursive: true }); } });
    try {
      const stale = await openPage(changing, `#/meetings/shared/${encodeURIComponent(READY)}`, APP);
      assert.match(stale.el('app').innerHTML, /copy-shared-note/);
      fs.appendFileSync(path.join(changing.root, 'shared', READY), 'Written to riley.brooks@example.com.\n');
      await stale.say({ ok: false, message: 'Nothing was copied. The check found 1 thing in this note: fix it in the note, then copy.' });
      assert.doesNotMatch(stale.el('app').innerHTML, /copy-shared-note/);
      assert.match(stale.el('app').innerHTML, /Not ready to share\./);
      assert.equal(stale.el('shared-status').textContent, 'Nothing was copied. The check found 1 thing in this note: fix it in the note, then copy.');
      // A line that is not the app's own shape is ignored.
      await stale.say({ message: 42 });
      await stale.say(null);
      assert.equal(stale.el('shared-status').textContent, 'Nothing was copied. The check found 1 thing in this note: fix it in the note, then copy.');
    } finally {
      await changing.stop();
    }
  });
});

// 0.6.0, after the rehearsal: a note written in Terminal shows on the page that is open. When the app's window becomes
// active again the app tells the page ('app-active'), and the page reads its shared-note parts again and draws the ones
// that changed: nothing else on the page is drawn, the window is not scrolled, and nothing is written.
describe('when the app\'s window becomes active again, the open page reads its shared-note parts again, and only those', () => {
  const SEP8 = '2026-09-08_kevin-praveen_1on1.md';
  const SEP10 = '2026-09-10_kevin-riley_1on1.md';
  const lineOf = (page, file) => page.el(`query:#meeting-list a.meeting-card[href="#/meetings/${encodeURIComponent(file)}"] .meeting-shared`);
  const fixture = (name) => fs.readFileSync(path.join(SIX, name), 'utf8');
  // The sample as shipped: one note, for September 8, ready. Each test changes shared/ in a copy of its own.
  async function onTheSample(run) {
    const own = await startSite();
    try { await run(own, path.join(own.root, 'shared')); } finally { await own.stop(); }
  }

  test('Meetings: each summary\'s line and the notice are drawn again in place; the list, the tracked table and the page are not', async () => {
    await onTheSample(async (own, shared) => {
      const page = await openPage(own, '#/meetings', APP);
      const list = page.el('meeting-list').innerHTML;
      assert.equal(list.split('No shared note').length - 1, 5);
      assert.equal(page.el('app').innerHTML.includes('<div id="unmatched-notes"></div>'), true);
      const drawn = page.watch('app', 'meeting-list', 'tracked-body', 'unmatched-notes');
      const [asked, scrolled] = [page.requests.length, page.scrolls.length];
      page.scrolledTo(0, 640);

      // Nothing has changed: one read, and nothing is drawn.
      await page.active();
      assert.deepEqual(page.requests.slice(asked), ['GET /api/meetings']);
      assert.deepEqual(drawn, { app: 0, 'meeting-list': 0, 'tracked-body': 0, 'unmatched-notes': 0 });
      assert.equal(lineOf(page, SEP10).textContent, '');

      // As Claude Code would in Terminal: a note for September 10, a line the check finds in September 8's, and a note
      // that names no summary.
      const before = snapshot(own.root);
      fs.writeFileSync(path.join(shared, SEP10), fixture(SEP10));
      fs.appendFileSync(path.join(shared, SEP8), `${MARKED}\n`);
      fs.writeFileSync(path.join(shared, 'names-nothing.md'), fixture(SEP10).replace(`meeting-notes/${SEP10}`, 'meeting-notes/2026-01-01_nobody.md'));
      const written = snapshot(own.root);
      assert.deepEqual(changedFiles(before, written), [`shared/${SEP10}`, `shared/${SEP8}`, 'shared/names-nothing.md'].sort());
      await page.active();
      assert.deepEqual(page.requests.slice(asked), ['GET /api/meetings', 'GET /api/meetings']);
      assert.deepEqual([lineOf(page, SEP10).className, lineOf(page, SEP10).textContent], ['meeting-shared is-ready', 'Shared note: ready']);
      assert.deepEqual([lineOf(page, SEP8).className, lineOf(page, SEP8).textContent], ['meeting-shared is-not-ready', 'Shared note: not ready · the check found 1 thing']);
      // The four other summaries' lines are not touched.
      for (const file of SUMMARIES.filter((f) => f !== SEP8 && f !== SEP10)) assert.equal(lineOf(page, file).textContent, '', file);
      assert.match(text(page.el('unmatched-notes').innerHTML), /^1 shared note could not be matched to a meeting\. Its “Source:” line names no summary in meeting-notes\/ : names-nothing\.md$/);
      // Only the notice's own holder was drawn into. The window was not scrolled, and nothing was written.
      assert.deepEqual(drawn, { app: 0, 'meeting-list': 0, 'tracked-body': 0, 'unmatched-notes': 1 });
      assert.equal(page.el('meeting-list').innerHTML, list);
      assert.deepEqual(page.scrolls.slice(scrolled), []);
      assert.deepEqual(changedFiles(written, snapshot(own.root)), []);

      // The list drawn again later, by the Attendee filter, has the lines as they are now.
      await page.choose('attendee-filter', 'Riley Brooks');
      assert.match(page.el('meeting-list').innerHTML, /<span class="meeting-shared is-ready">Shared note: ready<\/span>/);
      // A second look with nothing new draws nothing.
      const again = page.watch('unmatched-notes', 'meeting-list');
      await page.active();
      assert.deepEqual(again, { 'unmatched-notes': 0, 'meeting-list': 0 });
    });
  });

  test('a meeting\'s page: the Shared note block alone is drawn again; the summary and "Since this meeting" are not, and a half-written note stays', async () => {
    await onTheSample(async (own, shared) => {
      const page = await openPage(own, `#/meetings/${encodeURIComponent(SEP10)}`, APP);
      assert.match(text(page.el('meeting-shared').innerHTML), /^Shared note No shared note\./);
      // A note being typed under "Since this meeting", and the window scrolled down to it.
      page.el('note-text').value = 'Half a note, not saved yet';
      page.scrolledTo(0, 1800);
      const drawn = page.watch('app', 'meeting-article', 'meeting-since', 'meeting-shared', 'private-status');
      const [asked, scrolled] = [page.requests.length, page.scrolls.length];

      await page.active();
      assert.deepEqual(page.requests.slice(asked), [`GET ${meetingUrl(SEP10)}`]);
      assert.deepEqual(drawn, { app: 0, 'meeting-article': 0, 'meeting-since': 0, 'meeting-shared': 0, 'private-status': 0 });

      const before = snapshot(own.root);
      fs.writeFileSync(path.join(shared, SEP10), fixture(SEP10));
      const written = snapshot(own.root);
      await page.active();
      assert.deepEqual(page.requests.slice(asked), [`GET ${meetingUrl(SEP10)}`, `GET ${meetingUrl(SEP10)}`]);
      assert.deepEqual(drawn, { app: 0, 'meeting-article': 0, 'meeting-since': 0, 'meeting-shared': 1, 'private-status': 0 });
      const html = page.el('meeting-shared').innerHTML;
      assert.equal(text(html), `Shared note Ready to share. The check found nothing in shared/${SEP10} . · for Riley Brooks Before sending, read the lines that name: Praveen Iyer (6 lines), Sam Torres (1 line). View Copy`);
      assert.deepEqual(hrefs(html), [`#/meetings/shared/${SEP10}`, `action:copy-shared-note:${SEP10}`]);
      assert.equal(page.el('note-text').value, 'Half a note, not saved yet');
      assert.deepEqual(page.scrolls.slice(scrolled), []);
      assert.deepEqual(changedFiles(before, written), [`shared/${SEP10}`]);
      assert.deepEqual(changedFiles(written, snapshot(own.root)), []);

      // The app's line after a Copy stays while the block is unchanged, and the block is not drawn again.
      await page.say({ ok: true, message: 'Copied. Paste it into a message or a document.' });
      await page.active();
      assert.equal(drawn['meeting-shared'], 1);
      assert.equal(page.el('shared-status').textContent, 'Copied. Paste it into a message or a document.');

      // With "Show private notes" on, the same read is asked for as the page shows it; still only the block is its to draw.
      await page.choose('private-switch', true);
      const since = { ...drawn };
      fs.appendFileSync(path.join(shared, SEP10), `${MARKED}\n`);
      await page.active();
      assert.equal(page.requests.at(-1), `GET ${meetingUrl(SEP10, '&private=1')}`);
      assert.deepEqual([drawn['meeting-shared'] - since['meeting-shared'], drawn['meeting-article'] - since['meeting-article'], drawn['meeting-since'] - since['meeting-since']], [1, 0, 0]);
      assert.match(page.el('meeting-shared').innerHTML, /Not ready to share\./);
    });
  });

  test('View: the note is drawn again where the window was scrolled to; unchanged, nothing is drawn; taken away, the page says so', async () => {
    await onTheSample(async (own, shared) => {
      const page = await openPage(own, `#/meetings/shared/${encodeURIComponent(SEP8)}`, APP);
      assert.match(page.el('app').innerHTML, /Ready to share\./);
      const drawn = page.watch('app');
      const [asked, scrolled] = [page.requests.length, page.scrolls.length];
      page.scrolledTo(0, 420);

      await page.active();
      assert.deepEqual(page.requests.slice(asked), [`GET ${noteUrl(SEP8)}`]);
      assert.deepEqual([drawn.app, page.scrolls.slice(scrolled)], [0, []]);

      fs.appendFileSync(path.join(shared, SEP8), '- A line added in Terminal, with the mark (suggested).\n');
      const written = snapshot(own.root);
      await page.active();
      assert.equal(drawn.app, 1);
      assert.match(page.el('app').innerHTML, /Not ready to share\./);
      assert.match(page.el('app').innerHTML, /<li>A line added in Terminal, with the mark \(suggested\)\.<\/li>/);
      assert.doesNotMatch(page.el('app').innerHTML, /copy-shared-note/);
      // It is put back where it was scrolled to, and never to the top.
      assert.deepEqual(page.scrolls.slice(scrolled), [[0, 420]]);
      assert.deepEqual(changedFiles(written, snapshot(own.root)), []);

      fs.rmSync(path.join(shared, SEP8));
      await page.active();
      assert.match(page.el('app').innerHTML, new RegExp(`There is no shared note named "<code>${SEP8.replace(/\./g, '\\.')}</code>" in <code>shared/</code>\\.`));
      // And then there is nothing left to read again.
      const after = page.requests.length;
      await page.active();
      assert.equal(page.requests.length, after);
    });
  });

  test('a page with no shared-note part reads nothing and draws nothing; nor does a page that has been left', async () => {
    await onTheSample(async (own) => {
      const page = await openPage(own, '#/meetings', APP);
      for (const hash of ['#/today', '#/board', '#/people', '#/people/Praveen%20Iyer', '#/agents', '#/playbook', '#/library', '#/help']) {
        await page.go(hash);
        const drawn = page.watch('app');
        const asked = page.requests.length;
        await page.active();
        assert.deepEqual([page.requests.slice(asked), drawn.app], [[], 0], hash);
      }
      // Back on a page that has one, it reads again.
      await page.go(`#/meetings/${encodeURIComponent(SEP8)}`);
      const asked = page.requests.length;
      await page.active();
      assert.deepEqual(page.requests.slice(asked), [`GET ${meetingUrl(SEP8)}`]);
    });
  });

  test('if the read fails, the page stays as it is drawn', async () => {
    const own = await startSite();
    const page = await openPage(own, `#/meetings/${encodeURIComponent(SEP8)}`, APP);
    const drawn = page.watch('app', 'meeting-shared', 'meeting-article');
    await own.stop();
    await page.active();
    assert.deepEqual(drawn, { app: 0, 'meeting-shared': 0, 'meeting-article': 0 });
  });

  test('the app sends the event when its main window becomes active, and it carries nothing', () => {
    const main = fs.readFileSync(path.join(SITE_DIR, 'app', 'src', 'main.rs'), 'utf8');
    const copy = fs.readFileSync(path.join(SITE_DIR, 'app', 'src', 'copy.rs'), 'utf8');
    assert.match(main, /if let tauri::WindowEvent::Focused\(true\) = event \{\s+if window\.label\(\) == WINDOW \{ copy::active\(window\.app_handle\(\)\); \}/);
    assert.ok(copy.includes('window.eval("window.dispatchEvent(new CustomEvent(\'app-active\'));")'));
    const script = fs.readFileSync(path.join(SITE_DIR, 'public', 'app.js'), 'utf8');
    assert.ok(script.includes("window.addEventListener('app-active', () => { appActive(); });"));
  });
});

describe('"Write shared notes in Claude Code" carries a name into a command, so only some names may start it', () => {
  // Summaries the core lists, each under a name that must never reach Terminal.
  const UNSAFE = ['2026-10-20 kevin sam.md', "2026-10-20_kevin's.md", '2026-10-20_say "hi".md', '2026-10-20_a;touch x.md', '2026-10-20_$(touch x).md',
    '2026-10-20_`touch x`.md', '2026-10-20_a..b.md', '2026-10-20_a&b.md', '2026-10-20_café.md'];
  const SAFE = ['2026-10-21_Kevin-Sam.1on1_v2.md', '2026-09-10_kevin-riley_1on1.md'];
  const summary = (title) => `# ${title} | October 20, 2026\n\n**Date:** October 20, 2026 | **Duration:** 5m\n**Attendees:** Kevin Collins, Sam Torres\n**Company:** Harborline Cloud | **Type:** 1:1\n\n---\n\n## Action Items\n\n| ID | Action Item | Owner | Due | Due date | Status |\n|---|---|---|---|---|---|\n`;
  let odd;
  before(async () => {
    odd = await startSite({
      prepare(root) {
        for (const name of [...UNSAFE, SAFE[0]]) fs.writeFileSync(path.join(root, 'meeting-notes', name), summary('Kevin / Sam: odd name'));
      },
    });
  });
  after(async () => { await odd?.stop(); });

  test('a name with a space, a quote, a semicolon, "$(", a backtick or ".." is listed as a summary but can\'t start Claude Code, and the page says so', async () => {
    const listed = (await odd.get('/api/meetings')).json.meetings.map((m) => m.file);
    for (const name of UNSAFE) {
      assert.ok(listed.includes(name), `${name} is a summary`);
      const meeting = await odd.get(meetingUrl(name));
      assert.equal(meeting.status, 200, name);
      assert.deepEqual(meeting.json.shared, { notes: [], canStart: false }, name);
      const html = block((await openPage(odd, `#/meetings/${encodeURIComponent(name)}`, APP)).html());
      assert.match(html, /<button type="button" class="btn btn-small is-off" disabled>Write shared notes in Claude Code<\/button>/, name);
      assert.match(text(html), /This summary’s file name can’t be passed to Terminal, so Claude Code can’t be started for it from here\. A name made only of letters, digits, “\.”, “-” and “_” can be\.$/, name);
      // No link on the page carries the name to the app, encoded or not.
      assert.deepEqual(hrefs(html), [], name);
      assert.doesNotMatch(html, /action:|share-notes/, name);
    }
  });

  test('a name made of letters, digits, ".", "-" and "_" gets the button, with the name exactly as it is', async () => {
    for (const name of SAFE) {
      assert.deepEqual((await odd.get(meetingUrl(name))).json.shared, { notes: [], canStart: true }, name);
      const html = block((await openPage(odd, `#/meetings/${encodeURIComponent(name)}`, APP)).html());
      assert.deepEqual(hrefs(html), [`action:share-notes:${name}`], name);
    }
  });

  test('when the app says the name can\'t be passed, the page shows that line', async () => {
    const page = await openPage(odd, `#/meetings/${encodeURIComponent(SAFE[0])}`, APP);
    await page.say({ ok: false, message: "This summary's file name can't be passed to Terminal, so nothing was started." });
    assert.equal(page.el('shared-status').textContent, "This summary's file name can't be passed to Terminal, so nothing was started.");
  });
});

describe('what these pages never show, and never write', () => {
  test('a finding shows only the shared note\'s own line: nothing more of the Manager-only note, of Other Insights or of a private note', async () => {
    const answers = [await site.get('/api/meetings'), await site.get(meetingUrl(NOT_READY)), await site.get(noteUrl(NOT_READY))];
    for (const file of SUMMARIES) answers.push(await site.get(meetingUrl(file)));
    for (const name of fs.readdirSync(path.join(site.root, 'shared')).filter((f) => f.endsWith('.md'))) answers.push(await site.get(noteUrl(name)));
    const all = answers.map((a) => a.text).join('\n');
    // The note's own lines are there, as the note has them.
    assert.ok(all.includes(LEAK) && all.includes(FROM_MY_NOTE));
    // The Manager-only notes of the summaries: none is in any answer. The September 8 one is where the leaked words
    // stand; the words around them there are not shown.
    const privateNotes = privateNoteTexts(site.root);
    assert.ok(privateNotes.length >= 6);
    for (const n of privateNotes) assert.ok(!all.includes(n.text.slice(0, 60)), `${n.file}: ${n.text.slice(0, 60)}`);
    const sep8 = privateNotes.find((n) => n.file === NOT_READY).text;
    assert.match(sep8, /has started tuning out repeat alerts/);
    // My note between meetings: its other words are in no answer.
    for (const words of ['Kumquat', 'asked me to keep it between us', 'until Friday']) assert.ok(!all.includes(words), words);
    // Other Insights of the source: a sentence of it that the note does not hold is in none of the shared parts.
    const summary = fs.readFileSync(path.join(site.root, 'meeting-notes', NOT_READY), 'utf8');
    const insights = summary.slice(summary.indexOf('## Other Insights')).split('\n').filter((l) => l.startsWith('- ') && !/manager-only/i.test(l));
    assert.ok(insights.length > 0);
    const sharedParts = [JSON.stringify((await site.get(meetingUrl(NOT_READY))).json.shared), (await site.get(noteUrl(NOT_READY))).text, JSON.stringify((await site.get('/api/meetings')).json.sharedUnmatched)].join('\n');
    for (const line of insights) assert.ok(!sharedParts.includes(line.slice(2, 62)), line.slice(0, 62));
  });

  test('the meeting\'s own page still hides its private notes, with the block there', async () => {
    const page = await openPage(site, `#/meetings/${encodeURIComponent(NOT_READY)}`, APP);
    const html = page.html();
    const sep8 = privateNoteTexts(site.root).find((n) => n.file === NOT_READY).text;
    assert.ok(!html.includes(sep8.slice(0, 60)));
    assert.match(html, /shared-block/);
  });

  test('opening every one of these pages, and View, writes nothing in the workspace', async () => {
    const hashes = ['#/meetings', ...SUMMARIES.map((f) => `#/meetings/${encodeURIComponent(f)}`),
      ...fs.readdirSync(path.join(site.root, 'shared')).map((f) => `#/meetings/shared/${encodeURIComponent(f)}`), '#/meetings/shared/nope.md'];
    for (const hash of hashes) {
      const page = await openPage(site, hash, APP);
      assert.doesNotMatch(page.el('app').innerHTML, /Something went wrong/, hash);
      await page.say({ ok: false, message: 'Nothing was copied.' });
    }
    assert.deepEqual(changedFiles(untouched, snapshot(site.root)), []);
    // Nothing was made beside the files either: no folder, no temporary file.
    assert.deepEqual(fs.readdirSync(path.join(site.root, 'shared')).sort(), [...SUMMARIES.filter((f) => f !== NONE), SECOND, 'README.txt', 'names-nothing.md', 'no-header.md'].sort());
  });

  test('Today, the Board, People and every other page answer the same with shared/ there as without', async () => {
    const bare = await startSite({ prepare(root) { withNotes(root); fs.rmSync(path.join(root, 'shared'), { recursive: true }); } });
    try {
      for (const p of ['/api/today', '/api/today?week=last', '/api/board', '/api/people', '/api/people/Praveen%20Iyer', '/api/agents', '/api/playbook', '/api/library', '/api/corrections', '/api/help']) {
        assert.equal((await site.get(p)).text, (await bare.get(p)).text, p);
      }
    } finally {
      await bare.stop();
    }
  });
});
