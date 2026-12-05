// 0.6.0, step 1: the shared notes' check. A summary in meeting-notes/ is written for the manager; a shared note is a
// version written to the other person in the meeting, saved as shared/<the summary's file name>. In this step the app
// learns to read one and check it: `chief-of-staff --check <workspace> --file shared/<name>.md [--json]`, and the hook
// on each save. No skill writes one and the sample holds none. Since step 2 the Meetings pages say whether a summary
// has a shared note (test/shared-pages.test.js); every other page is as it was, which the last tests here hold to.
//
// These tests run the built app on two fixtures. test/fixtures/shared-rules is a small invented workspace with two notes
// that are ready and one that holds each thing the check finds. test/fixtures/shared-sample/shared is the six-note
// measurement: one note written by hand for each of the sample's six summaries, from what a shared note may hold,
// written before the check was run on them and not changed since. The core's own tests (core/src/shared.rs) cover each
// rule's edges.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { everyAnswer } from './helpers/answers.js';
import { changedFiles, SITE_DIR, snapshot, startSite } from './helpers/site.js';

const TARGET_DIR = process.env.CARGO_TARGET_DIR || path.join(SITE_DIR, 'target');
const APP_BIN = path.join(TARGET_DIR, 'debug', 'chief-of-staff');
const FIXTURES = path.join(SITE_DIR, 'test', 'fixtures');
const SAMPLE = path.join(SITE_DIR, 'sample-workspace');
const STARTER = path.join(SITE_DIR, 'starter-workspace');
const RULES = path.join(FIXTURES, 'shared-rules');
const SIX = path.join(FIXTURES, 'shared-sample', 'shared');
const PAYLOADS = fs.readFileSync(path.join(FIXTURES, 'hook', 'step1-payloads.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const toClaude = (line) => `${JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: line } })}\n`;

function run(args, input = '') {
  const res = spawnSync(APP_BIN, args, { input, cwd: os.tmpdir(), encoding: 'utf8', timeout: 30000 });
  if (res.error) throw res.error;
  return { code: res.status, stdout: res.stdout, stderr: res.stderr };
}
const check = (ws, name, ...more) => run(['--check', ws, '--file', `shared/${name}`, ...more]);
function hook(tool, file, cwd) {
  const p = structuredClone(PAYLOADS.find((x) => x.tool_name === tool));
  p.cwd = cwd;
  p.tool_input.file_path = file;
  p.tool_response.filePath = file;
  return run(['--hook'], JSON.stringify(p));
}

let tmp;
let sample;
before(() => {
  const res = spawnSync('cargo', ['build', '--quiet', '-p', 'chief-of-staff-app'], { cwd: SITE_DIR, encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`cargo build failed.\n${res.error?.message || ''}${res.stdout}${res.stderr}`);
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-shared-'));
  // The sample, with the six notes in a shared/ folder of its own.
  sample = path.join(tmp, 'sample');
  fs.cpSync(SAMPLE, sample, { recursive: true });
  fs.cpSync(SIX, path.join(sample, 'shared'), { recursive: true });
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const OTHER_INSIGHTS = 'words in a row that also stand in the source summary\'s Other Insights section';
const ROWS = 'words in a row that also stand in a row of the source summary a shared note may not take';
// What the check finds in each of the six notes, and who each names that was not in its meeting.
const MEASURED = {
  '2026-05-05_kevin-sam_1on1.md': { for: 'Sam Torres', found: [], colleagues: [['Dana Whitfield', 3], ['Praveen Iyer', 2]] },
  '2026-07-28_kevin-praveen_1on1.md': { for: 'Praveen Iyer', found: [], colleagues: [['Dana Whitfield', 2], ['Sam Torres', 5], ['Riley Brooks', 4]] },
  '2026-09-08_kevin-praveen_1on1.md': { for: 'Praveen Iyer', found: [], colleagues: [['Dana Whitfield', 1], ['Sam Torres', 1], ['Riley Brooks', 7]] },
  '2026-09-10_kevin-riley_1on1.md': { for: 'Riley Brooks', found: [], colleagues: [['Praveen Iyer', 6], ['Sam Torres', 1]] },
  '2026-09-15_kevin-sam_1on1.md': { for: 'Sam Torres', found: [], colleagues: [['Dana Whitfield', 1], ['Praveen Iyer', 2]] },
  '2026-09-22_dana-kevin_1on1.md': { for: 'Dana Whitfield', found: [], colleagues: [['Praveen Iyer', 6], ['Sam Torres', 4], ['Riley Brooks', 2]] },
};

describe('the six notes written by hand for the sample\'s summaries', () => {
  test('there is one for each summary of the sample, with the summary\'s own file name, and each has the title, the four lines and the five sections', () => {
    const summaries = fs.readdirSync(path.join(SAMPLE, 'meeting-notes')).filter((f) => f.endsWith('.md')).sort();
    assert.equal(summaries.length, 6);
    assert.deepEqual(fs.readdirSync(SIX).sort(), summaries);
    assert.deepEqual(Object.keys(MEASURED), summaries);
    for (const name of summaries) {
      const lines = fs.readFileSync(path.join(SIX, name), 'utf8').split('\n');
      assert.match(lines[0], /^# \S/, name);
      assert.deepEqual(lines.slice(2, 6).map((l) => l.replace(/\*\* .*/, '**')), ['**For:**', '**From:**', '**Meeting:**', '**Source:**'], name);
      assert.equal(lines[5], `**Source:** meeting-notes/${name}`, name);
      assert.equal(lines[3], '**From:** Kevin Collins', name);
      assert.deepEqual(lines.filter((l) => l.startsWith('## ')), ['## What we covered', '## What we decided', '## Action items', '## Still open from earlier', '## Your goals'], name);
    }
  });

  // The measurement. As rules d and e were first specified, the note for the September 8 meeting had two findings, and
  // both were false alarms: each run is a plain fact of the meeting that the summary also states where a shared note
  // may take it from. "extra shifts are better since Riley started shadowing" stands in the Executive Summary, and the
  // Manager-only note under Other Insights repeats it as reported speech, outside quotation marks. "as secondary, and
  // the weekly review" stands in Praveen's own Goals Review entry, and Riley's entry has the same six words. A run
  // that the summary also states in such a place no longer counts, and all six notes are ready.
  test('as measured: all six are ready to share', () => {
    for (const [name, want] of Object.entries(MEASURED)) {
      const out = check(sample, name, '--json');
      assert.equal(out.stderr, '', name);
      const said = JSON.parse(out.stdout);
      assert.equal(out.code, want.found.length ? 1 : 0, name);
      assert.deepEqual(Object.keys(said), ['file', 'for', 'source', 'ready', 'findings', 'colleagues'], name);
      assert.deepEqual([said.file, said.for, said.source, said.ready], [`shared/${name}`, want.for, `meeting-notes/${name}`, want.found.length === 0], name);
      assert.deepEqual(said.findings.map((f) => [f.line, f.found]), want.found, name);
      assert.deepEqual(said.colleagues.map((c) => [c.name, c.lines]), want.colleagues, name);
      // Each finding names the note and quotes the note's own line.
      const lines = fs.readFileSync(path.join(SIX, name), 'utf8').split('\n');
      for (const f of said.findings) assert.deepEqual([f.file, f.quote], [`shared/${name}`, lines[f.line - 1].trim()], name);
    }
  });

  test('as the check prints it: "Ready to share", with the colleagues listed', () => {
    assert.deepEqual(check(sample, '2026-09-15_kevin-sam_1on1.md'), {
      code: 0,
      stdout: 'Ready to share\nListed, not blocking: it names 2 colleagues who were not in the meeting: Dana Whitfield (1 line) and Praveen Iyer (2 lines).\n',
      stderr: '',
    });
    assert.deepEqual(check(sample, '2026-09-08_kevin-praveen_1on1.md'), {
      code: 0,
      stdout: 'Ready to share\nListed, not blocking: it names 3 colleagues who were not in the meeting: Dana Whitfield (1 line), Sam Torres (1 line) and Riley Brooks (7 lines).\n',
      stderr: '',
    });
  });

  // The Manager-only note of the September 8 summary says two things next to each other: that Praveen has started
  // tuning out repeat alerts, which the summary says nowhere else, and that extra shifts are better since Riley started
  // shadowing, which the Executive Summary says too. A copy of that meeting's note with both: the first is found, and
  // the second, which the hand-written note already holds on its line 14, is not.
  test('in a copy of the September 8 note, words that stand only in the Manager-only note are still found, with the hook saying the same', () => {
    const leaky = path.join(tmp, 'leaky');
    fs.cpSync(sample, leaky, { recursive: true });
    const name = '2026-09-08_kevin-praveen_1on1.md';
    const file = path.join(leaky, 'shared', name);
    const added = '- Praveen has started tuning out repeat alerts. Extra shifts are better since Riley started shadowing.';
    fs.appendFileSync(file, `${added}\n`);
    const line = fs.readFileSync(file, 'utf8').split('\n').length - 1;
    const colleagues = 'Listed, not blocking: it names 3 colleagues who were not in the meeting: Dana Whitfield (1 line), Sam Torres (1 line) and Riley Brooks (8 lines).';
    const finding = [`shared/${name}: line ${line}: 6 ${OTHER_INSIGHTS}: "has started tuning out repeat alerts"`, `  > ${added}`];
    assert.deepEqual(check(leaky, name), { code: 1, stdout: ['Not ready to share: the check found 1 thing', ...finding, colleagues, ''].join('\n'), stderr: '' });
    assert.deepEqual(hook('Edit', file, os.tmpdir()), {
      code: 2,
      stdout: '',
      stderr: [`Chief of Staff for Managers found 1 thing in shared/${name}, so it is not ready to share:`, ...finding, 'Fix these in the note and save it again.', colleagues, ''].join('\n'),
    });
  });

  // Rule i. The September 8 summary has an action item marked "(suggested)" (A-260908-10) and open items from Sam's May
  // meeting, which Praveen was not in (A-260505-4, A-260505-1). A copy of that meeting's note with the words of each,
  // without the mark and without the IDs: each is found, as words from a row a shared note may not take.
  test('in a copy of the September 8 note, a suggested item\'s words without the mark and an open item\'s from a meeting not attended without its ID are found', () => {
    const ws = path.join(tmp, 'rows');
    fs.cpSync(sample, ws, { recursive: true });
    const name = '2026-09-08_kevin-praveen_1on1.md';
    const file = path.join(ws, 'shared', name);
    const added = ['- I will credit your alert-review idea to Dana by name.', '- Still open: log Sam\'s incident-communication win as goal evidence.',
      '- Still open: bring duplicate ACT-110 / ACT-160 to Dana as a postmortem process gap.'];
    const first = fs.readFileSync(file, 'utf8').split('\n').length;
    fs.appendFileSync(file, `${added.join('\n')}\n`);
    const out = check(ws, name, '--json');
    assert.equal(out.code, 1);
    assert.deepEqual(JSON.parse(out.stdout).findings, [
      [`6 ${ROWS}: "alert-review idea to Dana by name"`, added[0]],
      [`7 ${ROWS}: "log Sam's incident-communication win as goal evidence"`, added[1]],
      [`11 ${ROWS}: "bring duplicate ACT-110 / ACT-160 to Dana as a postmortem process gap"`, added[2]],
    ].map(([found, quote], i) => ({ file: `shared/${name}`, line: first + i, found, quote })));
  });

  test('the hook says the same of a save of each', () => {
    for (const [name, want] of Object.entries(MEASURED)) {
      const each = want.colleagues.map(([who, n]) => `${who} (${n} line${n === 1 ? '' : 's'})`);
      const named = `it names ${each.length} colleagues who were not in the meeting: ${each.slice(0, -1).join(', ')} and ${each.at(-1)}.`;
      assert.deepEqual(hook('Write', path.join(sample, 'shared', name), sample),
        { code: 0, stdout: toClaude(`Chief of Staff for Managers checked shared/${name}: ready to share. Listed, not blocking: ${named}`), stderr: '' }, name);
    }
    // The summary of the same name is still a summary.
    const summary = '2026-09-15_kevin-sam_1on1.md';
    assert.deepEqual(hook('Write', path.join(sample, 'meeting-notes', summary), sample),
      { code: 0, stdout: toClaude(`Chief of Staff for Managers checked ${summary}: nothing could not be read.`), stderr: '' });
  });

  test('nothing was written: after every check and every hook, the copy of the sample is as it was', () => {
    const untouched = snapshot(sample);
    for (const name of Object.keys(MEASURED)) {
      check(sample, name);
      check(sample, name, '--json');
      hook('Write', path.join(sample, 'shared', name), sample);
    }
    run(['--check', sample]);
    assert.deepEqual(changedFiles(untouched, snapshot(sample)), []);
    // None of the app's own four files was made.
    for (const rel of ['notes/notes.json', 'library/books.json', 'corrections/corrections.json']) assert.equal(fs.existsSync(path.join(sample, rel)), fs.existsSync(path.join(SAMPLE, rel)), rel);
  });
});

describe('everything the check finds, on the invented workspace', () => {
  const FOUND = [
    [11, '11 words in a row that also stand in the source summary\'s Other Insights section: "Morgan tends to leave requests to other teams open ended, and"'],
    [12, 'the words "Manager-only"'],
    [12, '8 words in a row that also stand in the source summary\'s Other Insights section: "interviewing for a role on the billing team"'],
    [16, '18 words in a row that also stand in another person\'s entry under the source summary\'s Goals Review: "The sweep will take fifteen minutes a day out of the hours he has left for the audit"'],
    // The words of a "(suggested)" action item, next to the mark.
    [17, `8 ${ROWS}: "the escalation rota redesign as a stretch project"`],
    [17, 'the mark "(suggested)"'],
    [24, 'the action item ID A-261105-1: it is defined in a meeting the "For:" person did not attend'],
    [25, 'the action item ID A-261199-1: no summary defines it'],
    [29, '10 words in a row that also stand in a note in notes/notes.json: "worried the sweep will slip once the holiday queue starts"'],
    [30, 'a path under a home folder: ~/Documents/refunds'],
    [30, 'an email address: refunds@fennick.example'],
    // Words Other Insights repeats from a place that exempts nothing: a "(suggested)" action item, an open item marked
    // "(suggested then)", an open item of a meeting the person did not attend, and an open item with no ID. The first
    // three are rows a shared note may not take, and are found for that too.
    [31, `12 ${OTHER_INSIGHTS}: "ask finance whether a second approver can cover the Friday refund queue"`],
    [31, `12 ${ROWS}: "ask finance whether a second approver can cover the Friday refund queue"`],
    [32, `10 ${OTHER_INSIGHTS}: "sit in on one finance approval call before month end"`],
    [32, `10 ${ROWS}: "sit in on one finance approval call before month end"`],
    [33, `10 ${OTHER_INSIGHTS}: "move the audit's export job off the shared reporting server"`],
    [33, `10 ${ROWS}: "move the audit's export job off the shared reporting server"`],
    [34, `10 ${OTHER_INSIGHTS}: "Finance takes more than a week to answer refund questions"`],
    // Rule i alone, on words nothing else in the summary repeats: an action item whose Status is Suggested, an open
    // item marked "(suggested then)", and an open item of a meeting the person did not attend.
    [35, `7 ${ROWS}: "with the billing lead for one afternoon"`],
    [36, `8 ${ROWS}: "draft a one-page guide to refund reason codes"`],
    [37, `8 ${ROWS}: "archive the retired macros before the audit closes"`],
  ];

  test('exit 1, with each finding\'s file, line, wording and the note\'s own line; and the colleague it names is listed', () => {
    const out = check(RULES, 'not-ready.md', '--json');
    assert.equal(out.code, 1);
    const said = JSON.parse(out.stdout);
    const lines = fs.readFileSync(path.join(RULES, 'shared', 'not-ready.md'), 'utf8').split('\n');
    assert.deepEqual(said.findings.map((f) => [f.line, f.found]), FOUND);
    assert.deepEqual(said.findings.map((f) => [f.file, f.quote]), FOUND.map(([line]) => ['shared/not-ready.md', lines[line - 1]]));
    assert.deepEqual([said.for, said.source, said.ready, said.colleagues], ['Priya Nair', 'meeting-notes/2026-11-03_morgan-priya_1on1.md', false, [{ name: 'Tomas Reyes', lines: 2 }]]);
    const text = check(RULES, 'not-ready.md');
    assert.equal(text.code, 1);
    assert.deepEqual(text.stdout.split('\n'), ['Not ready to share: the check found 21 things',
      ...FOUND.flatMap(([line, found]) => [`shared/not-ready.md: line ${line}: ${found}`, `  > ${lines[line - 1]}`]),
      'Listed, not blocking: it names 1 colleague who was not in the meeting: Tomas Reyes (2 lines).', '']);
  });

  test('a finding never quotes the summary, Other Insights or a note: nothing it says stands only there', () => {
    const everything = [check(RULES, 'not-ready.md').stdout, check(RULES, 'not-ready.md', '--json').stdout,
      hook('Write', path.join(RULES, 'shared', 'not-ready.md'), RULES).stderr].join('\n');
    const note = fs.readFileSync(path.join(RULES, 'shared', 'not-ready.md'), 'utf8');
    // Words that stand next to each run where it was taken from, and nowhere in the note.
    for (const theirs of ['Priya noticed', 'Priya mentioned she is', 'Do not raise it', 'Could do better', 'stopped by after standup', 'She is worried', 'December freeze', 'Close the macro audit',
      'Next steps for Morgan', 'has yet to', 'it is a pattern', 'have Priya', 'Repeated concern', 'Not discussed']) {
      assert.equal(note.includes(theirs), false, theirs);
      assert.equal(everything.includes(theirs), false, theirs);
    }
    // And each run it shows is cut from the note.
    const runs = [...check(RULES, 'not-ready.md').stdout.matchAll(/words in a row .*: "(.*)"$/gm)].map((m) => m[1]);
    assert.equal(runs.length, 15);
    for (const r of runs) assert.ok(note.includes(r), r);
  });

  // also-stated.md holds one run from each place of the summary a shared note may take words from, each of them
  // repeated by Other Insights or by another person's goals entry. None counts.
  test('a run the summary also states where a note may take it from does not count: the note that holds one from each such place is ready', () => {
    assert.deepEqual(check(RULES, 'also-stated.md'), { code: 0, stdout: 'Ready to share\n', stderr: '' });
    assert.deepEqual(JSON.parse(check(RULES, 'also-stated.md', '--json').stdout), { file: 'shared/also-stated.md', for: 'Priya Nair',
      source: 'meeting-notes/2026-11-03_morgan-priya_1on1.md', ready: true, findings: [], colleagues: [] });
    assert.deepEqual(hook('Write', path.join(RULES, 'shared', 'also-stated.md'), RULES), { code: 0, stdout: toClaude('Chief of Staff for Managers checked shared/also-stated.md: ready to share.'), stderr: '' });
    // Each of its runs does stand in Other Insights or in Tomas's goals entry: with the summary's other sections gone,
    // every one is found.
    const ws = path.join(tmp, 'bare-summary');
    fs.cpSync(RULES, ws, { recursive: true });
    const summary = path.join(ws, 'meeting-notes', '2026-11-03_morgan-priya_1on1.md');
    const text = fs.readFileSync(summary, 'utf8');
    const cut = (t, from, to) => t.slice(0, t.indexOf(from)) + t.slice(t.indexOf(to));
    fs.writeFileSync(summary, cut(cut(text, '## Executive Summary', '## Goals Review'), '### Priya Nair', '### Tomas Reyes'));
    const said = JSON.parse(check(ws, 'also-stated.md', '--json').stdout);
    assert.deepEqual(said.findings.map((f) => [f.line, f.found.replace(/^\d+ words in a row that also stand in (the source summary's Other Insights section|another person's entry under the source summary's Goals Review): /, (m, where) => (where.startsWith('the') ? 'd: ' : 'e: '))]), [
      [10, 'd: "41 tickets older than ten days, most of them waiting on finance"'],
      [11, 'd: "The sweep starts with the tickets that have waited longest"'],
      [12, 'd: "a short sweep every day beats a long one that gets cancelled"'],
      [16, 'd: "ask finance for a named contact for refund approvals"'],
      [23, 'the action item ID A-261103-2: no summary defines it'],
      [23, 'd: "Ask finance for a named contact for refund approvals"'],
      [27, 'd: "write the refund macro for duplicate card charges"'],
      [31, 'e: "the sweep is the first step that targets the oldest tickets directly"'],
      [32, 'd: "the queue held at three hours last week"'],
    ]);
  });

  test('the note that is ready: exit 0, "Ready to share", and the same from the hook', () => {
    const name = '2026-11-03_morgan-priya_1on1.md';
    const named = 'Listed, not blocking: it names 1 colleague who was not in the meeting: Tomas Reyes (3 lines).';
    assert.deepEqual(check(RULES, name), { code: 0, stdout: `Ready to share\n${named}\n`, stderr: '' });
    assert.deepEqual(JSON.parse(check(RULES, name, '--json').stdout), { file: `shared/${name}`, for: 'Priya Nair', source: `meeting-notes/${name}`, ready: true, findings: [],
      colleagues: [{ name: 'Tomas Reyes', lines: 3 }] });
    assert.deepEqual(hook('Write', path.join(RULES, 'shared', name), RULES), { code: 0, stdout: toClaude(`Chief of Staff for Managers checked shared/${name}: ready to share. ${named}`), stderr: '' });
  });

  test('exit 2, with one line and nothing on stdout, when the folder can\'t be opened or shared/ has no such note', () => {
    for (const [ws, name] of [[path.join(tmp, 'no-such-folder'), 'not-ready.md'], [RULES, 'nope.md'], [RULES, '..'], [SAMPLE, '2026-09-15_kevin-sam_1on1.md'], [STARTER, 'x.md']]) {
      for (const more of [[], ['--json']]) {
        const out = check(ws, name, ...more);
        assert.deepEqual([out.code, out.stdout, out.stderr.split('\n').length], [2, '', 2], `${ws} ${name}: ${out.stderr}`);
      }
    }
    assert.equal(check(RULES, 'nope.md').stderr, `shared/nope.md: there is no such shared note in ${RULES}\n`);
    // A --file that is neither a summary nor a shared note is refused, and --playbook takes no --file.
    for (const args of [['--file', 'shared/sub/x.md'], ['--file', 'shared/'], ['--file', 'people.md'], ['--file', 'shared/not-ready.md', '--playbook']]) {
      const out = run(['--check', RULES, ...args]);
      assert.deepEqual([out.code, out.stdout], [2, ''], args.join(' '));
    }
  });

  test('--help says how to check a shared note', () => {
    const out = run(['--help']);
    assert.equal(out.code, 0);
    assert.match(out.stdout, /--file shared\/<name>\.md/);
    assert.match(out.stdout, /Ready to\s+share/);
  });
});

describe('a file in shared/ is never read as a meeting, and no page but the Meetings pages changes', () => {
  const withShared = (root) => fs.cpSync(SIX, path.join(root, 'shared'), { recursive: true });
  // A note that would be a seventh meeting if shared/ were read as meetings are, with an action item of its own.
  const withOneMore = (root) => {
    withShared(root);
    fs.copyFileSync(path.join(SAMPLE, 'meeting-notes', '2026-09-22_dana-kevin_1on1.md'), path.join(root, 'shared', '2026-09-29_dana-kevin_1on1.md'));
    fs.writeFileSync(path.join(root, 'shared', 'broken.md'), '# Not a summary\n\n| A-2609-1 | An ID no summary would have |\n');
  };
  async function answers(prepare) {
    const site = await startSite({ demo: false, prepare });
    try {
      const untouched = snapshot(site.root);
      const all = await everyAnswer(site);
      await site.api.everyDefaultResponse();
      return { all, changed: changedFiles(untouched, snapshot(site.root)), root: site.root, meetings: (await site.get('/api/meetings')).json.meetings.map((m) => m.file) };
    } finally {
      await site.stop();
    }
  }

  // What the Meetings pages say of shared notes (step 2), taken out of an answer: each summary's line and the notes that
  // name no summary, from /api/meetings; the Shared note block, from /api/meeting.
  const withoutShared = (answer) => {
    const at = answer.indexOf(' ');
    const body = JSON.parse(answer.slice(at + 1));
    delete body.shared;
    delete body.sharedUnmatched;
    for (const m of body.meetings || []) delete m.shared;
    return `${answer.slice(0, at)} ${JSON.stringify(body)}`;
  };
  const isMeetings = (p) => p === '/api/meetings' || p.startsWith('/api/meeting?');

  test('with and without shared/, every answer but the Meetings pages\' is byte-identical, theirs differ only in what they say of shared notes, and reading them writes nothing', async () => {
    // The sample ships a note of its own since step 3: "bare" is the sample without its shared/ folder, and "own" the
    // sample as shipped.
    const noShared = (root) => fs.rmSync(path.join(root, 'shared'), { recursive: true });
    const [bare, own, six, more] = await Promise.all([answers(noShared), answers(), answers(withShared), answers(withOneMore)]);
    assert.ok(Object.keys(bare.all).length > 30);
    for (const other of [own, six, more]) {
      assert.deepEqual(Object.keys(other.all), Object.keys(bare.all));
      for (const p of Object.keys(bare.all)) {
        if (isMeetings(p)) assert.equal(withoutShared(other.all[p]), withoutShared(bare.all[p]), p);
        else assert.equal(other.all[p], bare.all[p], p);
      }
      assert.deepEqual(other.meetings, bare.meetings);
      assert.deepEqual(other.changed, []);
    }
    assert.equal(bare.meetings.length, 6);
    // Today is among the answers that are the same, in both weeks.
    for (const p of ['/api/today', '/api/today?week=this', '/api/today?week=last']) assert.ok(p in bare.all && !isMeetings(p), p);
    // The two files that are no one's note are named in the one notice, and counted on no summary's line.
    assert.deepEqual(JSON.parse(more.all['/api/meetings'].slice(4)).sharedUnmatched, ['2026-09-29_dana-kevin_1on1.md', 'broken.md']);
    assert.deepEqual(JSON.parse(more.all['/api/meetings'].slice(4)).meetings.map((m) => m.shared.text), Array(6).fill('Shared note: ready'));
    // No answer holds a word of a shared note that the summaries don't hold.
    // (Help names a note's sections since step 3, and it is the same answer in every workspace.)
    assert.equal(Object.entries(more.all).some(([p, a]) => p !== '/api/help' && (a.includes('1:1 notes |') || a.includes('What we covered'))), false);
  });

  test('the summaries\' check is the same with shared/ there: nothing in shared/ is reported as a summary that could not be read', () => {
    const ws = path.join(tmp, 'one-more');
    fs.cpSync(SAMPLE, ws, { recursive: true });
    withOneMore(ws);
    assert.deepEqual(run(['--check', ws]), { code: 0, stdout: 'Nothing could not be read\n', stderr: '' });
    assert.deepEqual(run(['--check', ws, '--json']), run(['--check', SAMPLE, '--json']));
    // And a shared note is not a summary to --file: a summary is named under meeting-notes/.
    const out = run(['--check', ws, '--file', 'meeting-notes/broken.md']);
    assert.equal(out.code, 2);
  });

  test('the starter has no shared/ folder, and the sample\'s holds its one note and nothing else', () => {
    assert.equal(fs.existsSync(path.join(STARTER, 'shared')), false);
    assert.deepEqual(fs.readdirSync(path.join(SAMPLE, 'shared')), ['2026-09-08_kevin-praveen_1on1.md']);
  });
});
