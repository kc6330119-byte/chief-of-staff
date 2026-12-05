// 0.4.0, step 2: the check hook and the review-transcript skill. `chief-of-staff --hook` reads a Claude Code
// PostToolUse payload on stdin and checks the summary just saved, as `--check --file` does; each workspace's
// .claude/settings.json runs it after every Edit or Write. The transcript review moved, word for word, from CLAUDE.md to
// .claude/skills/review-transcript/, CLAUDE.md keeps five Standing rules, and the Agents page shows the skill as a card.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { claudeAsInStep1, EXECUTIVE_SUMMARY, LAST_STEP, PLACEHOLDER_RULE, playbookRule, SAMPLE_DATE_RULE, SHA_STEP1, sharedRule, SKILL, STANDING_RULES } from './helpers/coach.js';
import { openPage } from './helpers/page.js';
import { SITE_DIR, snapshot, startSite } from './helpers/site.js';

const TARGET_DIR = process.env.CARGO_TARGET_DIR || path.join(SITE_DIR, 'target');
const APP_BIN = path.join(TARGET_DIR, 'debug', 'chief-of-staff');
const SAMPLE = path.join(SITE_DIR, 'sample-workspace');
const STARTER = path.join(SITE_DIR, 'starter-workspace');
const SUMMARY = '2026-09-15_kevin-sam_1on1.md';
// The Write and the Edit payloads Claude Code sent in step 1, with the paths in them made general.
const PAYLOADS = fs.readFileSync(path.join(SITE_DIR, 'test', 'fixtures', 'hook', 'step1-payloads.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map((l) => JSON.parse(l));

const read = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');

let built = false;
function buildApp() {
  if (built) return;
  const res = spawnSync('cargo', ['build', '--quiet', '-p', 'chief-of-staff-app'], { cwd: SITE_DIR, encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`cargo build failed.\n${res.error?.message || ''}${res.stdout}${res.stderr}`);
  built = true;
}

function run(cmd, args, input, { env = process.env, cwd = SITE_DIR } = {}) {
  const res = spawnSync(cmd, args, { input, cwd, env, encoding: 'utf8', timeout: 30000 });
  if (res.error) throw res.error;
  return { code: res.status, stdout: res.stdout, stderr: res.stderr };
}
const hook = (input, opts) => run(APP_BIN, ['--hook'], input, opts);

// A step 1 payload for this tool, pointed at `file` with `cwd` as the session's folder.
function payload(tool, file, cwd) {
  const p = structuredClone(PAYLOADS.find((x) => x.tool_name === tool));
  p.cwd = cwd;
  p.tool_input.file_path = file;
  p.tool_response.filePath = file;
  return JSON.stringify(p);
}

function scratchCopy(source, name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `mc-hook-${name}-`));
  fs.cpSync(source, dir, { recursive: true });
  return dir;
}

// The sample with one action item's ID written wrong in one summary.
function withBadId() {
  const dir = scratchCopy(SAMPLE, 'bad-id');
  const file = path.join(dir, 'meeting-notes', SUMMARY);
  const text = fs.readFileSync(file, 'utf8');
  assert.ok(text.includes('\n| A-260915-1 |'));
  fs.writeFileSync(file, text.replace('\n| A-260915-1 |', '\n| A-2609-1 |'));
  return { dir, file };
}
// What the hook prints when it checked a summary and nothing could not be read (0.4.3).
const PASSED = `${JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: `Chief of Staff for Managers checked ${SUMMARY}: nothing could not be read.` } })}\n`;
const BAD_ID_MESSAGE = `Chief of Staff for Managers could not read 1 thing in ${SUMMARY}:
${SUMMARY}: ID "A-2609-1" is not in the form A-YYMMDD-n
Fix these in the summary and save it again.
`;

before(buildApp);

describe('--hook', () => {
  test('the step 1 payloads are a Write and an Edit, each with an absolute file_path and a cwd', () => {
    assert.deepEqual(PAYLOADS.map((p) => [p.hook_event_name, p.tool_name]), [['PostToolUse', 'Write'], ['PostToolUse', 'Edit']]);
    for (const p of PAYLOADS) {
      assert.ok(path.isAbsolute(p.tool_input.file_path));
      assert.ok(path.isAbsolute(p.cwd));
    }
  });

  test('the step 1 payloads as sent, for a file outside meeting-notes/: exit 0, nothing said', () => {
    for (const p of PAYLOADS) assert.deepEqual(hook(JSON.stringify(p)), { code: 0, stdout: '', stderr: '' }, p.tool_name);
  });

  // 0.4.3: a pass is said to Claude, as PostToolUse JSON on stdout. Before, a pass said nothing.
  test('a summary with nothing wrong, after a Write or an Edit: exit 0, and PostToolUse JSON on stdout that tells Claude it passed', () => {
    for (const tool of ['Write', 'Edit']) {
      assert.deepEqual(hook(payload(tool, path.join(SAMPLE, 'meeting-notes', SUMMARY), SAMPLE)), { code: 0, stdout: PASSED, stderr: '' }, tool);
      // From a session started elsewhere: the workspace is the folder that holds meeting-notes/, not cwd.
      assert.deepEqual(hook(payload(tool, path.join(SAMPLE, 'meeting-notes', SUMMARY), os.tmpdir())), { code: 0, stdout: PASSED, stderr: '' }, tool);
    }
    assert.equal(PASSED, '{"hookSpecificOutput":{"hookEventName":"PostToolUse","additionalContext":"Chief of Staff for Managers checked 2026-09-15_kevin-sam_1on1.md: nothing could not be read."}}\n');
  });

  test('--check is as it was: the same summary prints "Nothing could not be read" and exits 0', () => {
    assert.deepEqual(run(APP_BIN, ['--check', SAMPLE, '--file', `meeting-notes/${SUMMARY}`], ''), { code: 0, stdout: 'Nothing could not be read\n', stderr: '' });
    assert.deepEqual(run(APP_BIN, ['--check', SAMPLE], ''), { code: 0, stdout: 'Nothing could not be read\n', stderr: '' });
  });

  test('other files in the workspace, and a .md not directly in meeting-notes/: exit 0, nothing said', () => {
    for (const rel of ['CLAUDE.md', 'people.md', SKILL, '.claude/skills/review-transcript/example.md', 'templates/meeting-summary-template.md',
      'meeting-notes/README.txt', 'meeting-notes/old/2026-09-15_x.md', 'shared/notes.txt', 'shared/old/2026-09-15_kevin-sam_1on1.md', 'actions/ledger.json']) {
      for (const tool of ['Write', 'Edit']) assert.deepEqual(hook(payload(tool, path.join(SAMPLE, rel), SAMPLE)), { code: 0, stdout: '', stderr: '' }, rel);
    }
  });

  test('a summary with something that could not be read: exit 2, and the message for Claude on stderr', () => {
    const { dir, file } = withBadId();
    for (const tool of ['Write', 'Edit']) assert.deepEqual(hook(payload(tool, file, dir)), { code: 2, stdout: '', stderr: BAD_ID_MESSAGE }, tool);
    // The same lines as the check for that summary.
    const checked = run(APP_BIN, ['--check', dir, '--file', file], '');
    assert.equal(checked.code, 1);
    assert.deepEqual(checked.stdout.trimEnd().split('\n').slice(1), BAD_ID_MESSAGE.trimEnd().split('\n').slice(1, -1));
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('several things: counted, one line each, grouped as the check groups them', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-hook-several-'));
    fs.mkdirSync(path.join(dir, 'meeting-notes'));
    const file = path.join(dir, 'meeting-notes', '2026-10-02_b.md');
    fs.writeFileSync(file, '# B\n');
    const out = hook(payload('Write', file, dir));
    const checked = run(APP_BIN, ['--check', dir, '--file', 'meeting-notes/2026-10-02_b.md'], '');
    const lines = checked.stdout.trimEnd().split('\n').slice(1);
    assert.ok(lines.length > 1);
    assert.deepEqual(out, {
      code: 2,
      stdout: '',
      stderr: `Chief of Staff for Managers could not read ${lines.length} things in 2026-10-02_b.md:\n${lines.join('\n')}\nFix these in the summary and save it again.\n`,
    });
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('input it cannot read, or a summary it cannot open: exit 0, one line on stderr', () => {
    for (const input of ['', 'not json', '{"tool_input":', '[]', '{}', '{"tool_input":{"file_path":null}}',
      payload('Write', path.join(SAMPLE, 'meeting-notes', '2026-09-16_nobody.md'), SAMPLE),
      payload('Write', '/nowhere/at/all/meeting-notes/2026-09-15_x.md', SAMPLE)]) {
      const out = hook(input);
      assert.equal(out.code, 0, input);
      assert.equal(out.stdout, '');
      assert.equal(out.stderr.split('\n').filter(Boolean).length, 1, `${input}: ${out.stderr}`);
      assert.ok(out.stderr.endsWith('\n'));
    }
  });

  test('writes nothing anywhere: the workspace stays byte-identical, and a fresh home, temp folder and working folder stay empty', () => {
    const settings = path.join(os.homedir(), 'Library', 'Application Support', 'com.practicalaishift.chiefofstaff', 'settings.json');
    const state = (p) => (fs.existsSync(p) ? { bytes: fs.readFileSync(p, 'utf8'), mtime: fs.statSync(p).mtimeMs } : null);
    const { dir, file } = withBadId();
    const dirs = ['home', 'tmp', 'cwd'].map((d) => fs.mkdtempSync(path.join(os.tmpdir(), `mc-hook-${d}-`)));
    const [home, tmp, cwd] = dirs;
    const env = { PATH: process.env.PATH, HOME: home, TMPDIR: tmp + path.sep };
    const before = snapshot(dir);
    const beforeSettings = state(settings);
    for (const input of [payload('Write', file, dir), payload('Edit', file, dir), payload('Write', path.join(dir, 'meeting-notes', '2026-09-08_kevin-praveen_1on1.md'), dir),
      payload('Edit', path.join(dir, 'people.md'), dir), 'not json']) {
      hook(input, { env, cwd });
      hook(input);
    }
    assert.deepEqual(snapshot(dir), before);
    for (const d of dirs) assert.deepEqual(fs.readdirSync(d), [], d);
    assert.deepEqual(state(settings), beforeSettings);
    for (const d of [dir, ...dirs]) fs.rmSync(d, { recursive: true, force: true });
  });
});

// The hook in .claude/settings.json, and the script it runs, are tested in hook-script.test.js (0.4.0 step 3).

describe('the review-transcript skill in both workspaces', () => {
  for (const [name, dir, manager] of [['sample', SAMPLE, 'Kevin'], ['starter', STARTER, 'the manager']]) {
    const skill = read(dir, SKILL);

    test(`${name}: name and a description that asks for it in plain words and as /review-transcript`, () => {
      const fm = skill.match(/^---\n([^]*?)\n---\n/)[1];
      assert.match(fm, /^name: review-transcript$/m);
      const description = fm.match(/^description: (.+)$/m)[1];
      assert.match(description, new RegExp(`Use whenever ${manager} asks you to review, summarise or write up a transcript`));
      assert.match(description, /\/review-transcript/);
    });

    test(`${name}: Purpose, Sources and Last reviewed lines, and the template and example it points to`, () => {
      for (const label of ['Purpose', 'Sources', 'Last reviewed']) assert.match(skill, new RegExp(`^${label}: \\S`, 'm'), label);
      // 0.4.1 moved it from 2026-10-18 with the lines below; 0.4.3 from 2026-10-22 with step 9; 0.6.0 from 2026-11-21
      // with the Executive Summary section.
      assert.match(skill, /^Last reviewed: 2026-12-04$/m);
      assert.ok(skill.includes('The summary format is templates/meeting-summary-template.md. example.md, next to this file, is one complete\nsummary to copy the shape of.'));
      // 0.4.1: with no transcript named (as "Run in Claude Code" on the Agents page starts it), it lists the ones not yet
      // reviewed and asks. Before the steps, so they and the sections moved from CLAUDE.md are as they were.
      assert.ok(skill.includes(`summary to copy the shape of.\n\nIf ${manager} doesn't name a transcript, list the files in transcripts/ that have no summary in meeting-notes/ yet\n(a summary is named after its transcript, as under Dates), and ask which one to review.\n\n## When ${manager} asks you to review a transcript\n`));
      assert.ok(fs.existsSync(path.join(dir, 'templates', 'meeting-summary-template.md')));
      assert.ok(fs.existsSync(path.join(dir, '.claude', 'skills', 'review-transcript', 'example.md')));
      // 0.6.0: two more skills beside it, learn-my-voice and share-notes (test/share-skills.test.js).
      assert.deepEqual(fs.readdirSync(path.join(dir, '.claude', 'skills')).sort(), ['learn-my-voice', 'review-transcript', 'share-notes']);
      assert.deepEqual(fs.readdirSync(path.join(dir, '.claude', 'skills', 'review-transcript')).sort(), ['SKILL.md', 'example.md']);
    });

    test(`${name}: the review steps are the first numbered list, ending with the app's check; then Executive Summary, Dates and Action items`, () => {
      const heads = [...skill.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
      assert.deepEqual(heads, [`When ${manager} asks you to review a transcript`, 'Executive Summary', 'Dates', 'Action items']);
      const steps = skill.split(/^## /m)[1];
      assert.deepEqual([...steps.matchAll(/^(\d+)\. /gm)].map((m) => m[1]), ['1', '2', '3', '4', '5', '6', '7', '8', '9']);
      assert.ok(steps.endsWith(`${LAST_STEP}\n`));
      assert.equal(skill.indexOf('\n1. '), skill.indexOf(`## When ${manager} asks you to review a transcript\n1. `) + `## When ${manager} asks you to review a transcript`.length);
    });

    // 0.6.0, after the rehearsal: a summary's Executive Summary ended with what did not come up, naming a decision
    // from another person's meeting, and a shared note may take its words from there.
    test(`${name}: the Executive Summary holds only what was said in this meeting, and the skill says where the rest goes and why`, () => {
      assert.ok(skill.includes(`${LAST_STEP}\n${EXECUTIVE_SUMMARY}## Dates\n`));
      const section = skill.split(/^## Executive Summary\n/m)[1].split(/^## /m)[0].replace(/\s+/g, ' ');
      assert.ok(section.includes('- The Executive Summary holds only what was said in this meeting.'));
      assert.ok(section.includes('- A comparison with an earlier meeting, anything taken from another meeting\'s summary, and anything that did not come up go in Other Insights. When it is about a tracked item, put it in that item\'s row under Open Items from Earlier Meetings, in "Status now".'));
      assert.ok(section.includes('- Why: a shared note may draw from the Executive Summary, and the app\'s check passes those words.'));
      // Added when the sample's summaries were brought to the rule: no assessment of a person there.
      assert.ok(section.includes('- No assessment of a person there, such as how they seemed or sounded ("tired", "didn\'t sound bought in", "answers got shorter"). That goes in Other Insights, and anything about wellbeing in the Manager-only note. The first sentence may describe the meeting itself: its length and its topics.'));
      assert.equal(section.split(' - ').length + (section.startsWith('- ') ? 0 : -1), 4, 'four points');
      // It names no one, so it is the same in both workspaces.
      assert.equal(read(SAMPLE, SKILL).includes(EXECUTIVE_SUMMARY), true);
      assert.equal(read(STARTER, SKILL).includes(EXECUTIVE_SUMMARY), true);
    });

    test(`${name}: Action items has the same-day letter, shared copies and no placeholder rows`, () => {
      const actions = skill.split(/^## Action items\n/m)[1];
      assert.ok(actions.includes('add the next\n  letter after the date: A-YYMMDDb-n'));
      assert.ok(actions.includes(PLACEHOLDER_RULE));
      assert.ok(actions.endsWith('Every file in meeting-notes/ is read as its own meeting.\n'));
    });

    test(`${name}: put back into CLAUDE.md, the moved sections give step 1's CLAUDE.md byte for byte`, () => {
      assert.equal(sha(claudeAsInStep1(dir)), SHA_STEP1[name]);
    });

    test(`${name}: CLAUDE.md keeps its sections, adds the Standing rules, and no longer has the review, Dates or Action items`, () => {
      const claude = read(dir, 'CLAUDE.md');
      const heads = [...claude.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
      const setup = name === 'starter' ? ['Setting up this workspace'] : [];
      const own = name === 'starter' ? 'their' : 'his';
      assert.deepEqual(heads, ['Standing rules', 'Folder', ...setup, 'Notes between meetings', `When ${manager} asks for one of ${own} agents`, `When ${manager} asks for the weekly brief`]);
      // 0.4.3: the sample has a sixth rule, that "today" is its newest summary's date; the starter does not.
      // 0.5.0: then the playbook's rule, the sample's seventh and the starter's sixth.
      // 0.6.0: both end with the rule about shared/, the sample's eighth and the starter's seventh.
      const rules = name === 'sample' ? STANDING_RULES.replace(/\n\n$/, `\n${SAMPLE_DATE_RULE}${playbookRule(7)}${sharedRule(8)}\n`) : STANDING_RULES.replace(/\n\n$/, `\n${playbookRule(6)}${sharedRule(7)}\n`);
      assert.ok(claude.includes(`\nLast reviewed: 2026-10-18\n\n${rules}## Folder\n`));
      assert.equal(claude.includes(SAMPLE_DATE_RULE), name === 'sample');
      assert.equal(/newest summary|real date/.test(claude), name === 'sample');
      assert.match(claude, /^Sources: transcripts\/, goals\/, meeting-notes\/, templates\/, \.claude\/skills\/, library\//m);
      // 0.5.0: Sources ends with playbook/.
      assert.match(claude, /^Sources: .*, people\.md, notes\/notes\.json, playbook\/$/m);
      for (const gone of ['Never change or reuse an ID', 'Name the saved summary', 'Flip Cards']) assert.equal(claude.includes(gone), false, gone);
    });
  }

  // The example is a copy of the Sep 15 summary. After the rehearsal (0.6.0) its Executive Summary was brought to the
  // skill's new rule while the summary in meeting-notes/ was left as written; the summary then got the same changes,
  // so the two are a byte copy again.
  test('the sample\'s example is a copy of the Sep 15 summary', () => {
    assert.equal(read(SAMPLE, '.claude/skills/review-transcript/example.md'), read(SAMPLE, `meeting-notes/${SUMMARY}`));
  });

  // What an Executive Summary may not hold, as words to look for: something that did not come up, another meeting or
  // a comparison with one, and an assessment of a person.
  const NOT_SAID = /wasn['’]t raised|not raised|did(n['’]t| not) come up|not discussed|wasn['’]t (discussed|mentioned)|not mentioned|went unmentioned/i;
  const EARLIER = /\b(In|On|Since) (January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b|\b(than|as in|since) (July|May|June|Jul|Jun|Sep)\b|\bthe \w+ \d+ summary\b|\b1:1 on\b|\bThis time\b|\b(third|fourth|4th|5th) time\b|\bopen \d+ weeks\b|\bstill on\b/;
  const ASSESSED = /\btired\b|bought in|got shorter|high-energy|well-run|noticeably|\bseemed\b|\bsounded\b|didn['’]t sound|\benergy\b|\bmood\b|learning to owning|confidence-building|\bnerves\b|\bgently\b|\blanded\b|did a lot of work|where it belongs|most important|piece of relief|went the other way|owned it|owning the miss|reframed|was quiet/i;
  const executive = (text) => text.split(/^## Executive Summary\n/m)[1].split(/^---$/m)[0];

  test('neither example\'s Executive Summary says what did not come up, cites another meeting, compares with one or assesses a person', () => {
    for (const dir of [SAMPLE, STARTER]) {
      const summary = executive(read(dir, '.claude/skills/review-transcript/example.md'));
      assert.ok(summary.trim().length > 200, dir);
      for (const re of [NOT_SAID, EARLIER, ASSESSED]) assert.doesNotMatch(summary, re, dir);
    }
    // The sample's first sentence gives the meeting's length and its topics, as the rule allows.
    assert.ok(executive(read(SAMPLE, '.claude/skills/review-transcript/example.md')).trim().startsWith('A short 1:1 about the scheduler pairing, the fix behind the April 21 incident, a goal metric and a post-incident review. '));
  });

  // 0.6.0, before packaging: the sample summaries were brought to the rule, four of them first and May 5 and
  // September 10 after, with three more phrases in July 28 and September 8. A sentence that was
  // moved stands in Other Insights; one whose content already stood in the summary was taken out as a copy. No table
  // row changed (test/playbook.test.js holds every other answer to 0.4.3's).
  describe('the sample\'s summaries keep to the Executive Summary rule', () => {
    const summaryOf = (file) => read(SAMPLE, `meeting-notes/${file}`);
    const insights = (text) => text.split(/^## Other Insights\n/m)[1];
    const FILES = fs.readdirSync(path.join(SAMPLE, 'meeting-notes')).filter((f) => f.endsWith('.md')).sort();

    test('no Executive Summary in the sample says what did not come up, cites or compares with an earlier meeting, or assesses a person or the meeting', () => {
      assert.equal(FILES.length, 6);
      for (const file of FILES) {
        const summary = executive(summaryOf(file));
        assert.ok(summary.trim().length > 400, file);
        for (const re of [NOT_SAID, EARLIER, ASSESSED]) assert.doesNotMatch(summary, re, file);
      }
    });

    test('each first sentence describes the meeting itself', () => {
      const first = (file) => executive(summaryOf(file)).trim().split(/(?<=\.) /)[0];
      assert.equal(first('2026-05-05_kevin-sam_1on1.md'), 'A short 1:1, two weeks after the April 21 scheduler incident.');
      assert.equal(first('2026-09-10_kevin-riley_1on1.md'), 'A short 1:1 four days before Riley\'s **first primary on-call week (starts Monday, Sep 14)**.');
      assert.equal(first('2026-07-28_kevin-praveen_1on1.md'), 'A very short 1:1 (2m 21s, cut off by Kevin\'s hard stop for the ops review).');
      assert.equal(first('2026-09-08_kevin-praveen_1on1.md'), 'A short 1:1 about on-call noise, Praveen\'s plan to cut it, the detection pilot and coverage.');
      assert.equal(first(SUMMARY), 'A short 1:1 about the scheduler pairing, the fix behind the April 21 incident, a goal metric and a post-incident review.');
      assert.equal(first('2026-09-22_dana-kevin_1on1.md'), 'A short upward 1:1.');
    });

    test('July 28: the comparison and the read of Praveen moved to Other Insights; the rest already stood in the summary', () => {
      const text = summaryOf('2026-07-28_kevin-praveen_1on1.md');
      // Moved, word for word.
      assert.ok(insights(text).includes('- **Compared with earlier meetings:** This is the **third time Praveen\'s workload has come up**: Sam called him "slammed" on May 5, Praveen said on-call load was too high and most pages weren\'t actionable in his June 30 Q2 check-in, and he said it again today.\n'));
      assert.ok(insights(text).includes('- **How Praveen came across:** Praveen\'s answers got shorter as the meeting went on. He agreed to everything but didn\'t sound bought in.\n'));
      assert.ok(insights(text).includes('- **How the meeting read:** Kevin offered one real piece of relief. The rest of the meeting went the other way.\n'));
      // What was said stays in the Executive Summary, as said.
      assert.ok(executive(text).includes('Praveen\'s replies included "Sure. Okay.", "I can do that." and "No. It\'s fine."'));
      assert.ok(executive(text).includes('Kevin said he\'ll **ask Dana for a two-week alert-hygiene sprint** (PingPost thresholds, disk warnings, the whole list). Praveen called that "good." Kevin pitched the detection pilot while Praveen was still describing the pain.'));
      // Already stood, so only the copy went: tired (the Manager-only note), the May 5 action closed (its own row), and
      // nothing taken off his plate (Other Insights).
      assert.ok(insights(text).includes('- **Manager-only note:** Praveen said he was tired after three consecutive 3 a.m. wake-ups'));
      assert.match(text, /^\| A-260505-2 \| May 5, 2026 \(Sam 1:1\) \|.*\| 12 weeks \(84 days\) \| Dropped\. \*\*Closed \/ overtaken\.\*\* Kevin appears to have asked for the first time today\./m);
      assert.ok(insights(text).includes('- **Could do better: three asks to an overloaded person, with nothing removed.**'));
      assert.ok(insights(text).includes('- **Could do better: the short answers were a signal.** "Sure. Okay." / "I can do that." / "No. It\'s fine."'));
    });

    test('September 8: every sentence taken out already stood in the summary, so nothing was added', () => {
      const text = summaryOf('2026-09-08_kevin-praveen_1on1.md');
      assert.equal(insights(text).includes('Compared with earlier meetings'), false);
      // Better than July 28; the same sources as in July; asked for the fix this time; the change of mind on the pilot.
      assert.ok(insights(text).includes('a clear improvement on July, when the pilot pitch came before any listening.'));
      assert.ok(insights(text).includes('His energy and engagement were noticeably higher than on July 28.'));
      assert.match(text, /\| Open\. \*\*Raised a 4th time\.\*\* 9 of 12 pages were noise \(~75%\), vs\. 11 of 14 \(~79%\) on Jul 28, from the same sources\./);
      assert.ok(text.includes('The sources are the same as in July: PingPost flapping on web login and the disk warnings.'));
      assert.ok(insights(text).includes('this is the exact coaching point from July 28, acted on.'));
      assert.ok(text.includes('In July: "The pilot is going to page us more." Today: use its shadow-mode noise labels as "a second opinion. I\'d still decide."'));
      // What was not discussed: each in its own row, or in the goal's entry.
      assert.match(text, /^\| A-260728-1 \|.*\| 6 weeks \(42 days\) \| Open\. \*\*Not mentioned\.\*\* No evidence it happened; the same alerts are still firing\. \|$/m);
      assert.match(text, /^\| A-260728-5 \|.*\| Open\. Not discussed\./m);
      assert.match(text, /^\| A-260728-4 \|.*\| Open\. Not discussed\. \|$/m);
      assert.ok(text.includes('**Not discussed (second meeting in a row), Reliability architecture (30%, ACT-111 design review):**'));
      // That alert fatigue was his main point: Other Insights calls it "the alert-fatigue insight", and Kevin's goals entry "the link".
      assert.ok(insights(text).includes('"Say more about that" got the alert-fatigue insight.'));
      assert.ok(text.includes('Praveen\'s alert-fatigue point is the link: less noise means real alerts get noticed.'));
      assert.ok(executive(text).includes('On alert fatigue, he said: *"When you get paged for junk enough times, you start assuming the next one\'s junk too.'));
      // What was said stays.
      assert.ok(executive(text).includes('Kevin asked Praveen for the fix, and Praveen had a plan ready:'));
      assert.ok(executive(text).includes('On the detection pilot, Praveen proposed using its **shadow-mode noise labels as a second opinion in the review** ("I\'d still decide")'));
    });

    test('September 15: the read of the meeting moved to Other Insights; the rest already stood in the summary', () => {
      const text = summaryOf(SUMMARY);
      assert.ok(insights(text).includes('- **How the meeting read:** A short, high-energy 1:1 in which Sam moved from learning to owning.\n'));
      assert.ok(executive(text).includes('Kevin said, "That\'s a big change from \'reading runbooks like a tourist.\'" Sam: "Ha. You remember that."'));
      assert.ok(insights(text).includes('- **What went well: Kevin remembered Sam\'s own words.** "That\'s a big change from \'reading runbooks like a tourist.\'" Sam: "Ha. You remember that." Recalling a phrase from four months earlier'));
      assert.ok(insights(text).includes('- **Could do better: Riley is on call right now with the same gap.** Five days earlier, Kevin told Riley the April gap is "a system problem, and Sam\'s fixing it."'));
      assert.match(text, /^\| A-260910-5 \|.*Riley's primary week runs with the gap\. Riley and Praveen weren't mentioned today\. \|$/m);
    });

    test('September 22: the read of the meeting moved to Other Insights; the rest already stood in the summary', () => {
      const text = summaryOf('2026-09-22_dana-kevin_1on1.md');
      assert.ok(insights(text).includes('- **How the meeting read:** A tight, well-run upward 1:1.\n'));
      // The miss is given in Kevin's words, which Other Insights quotes; the July promise and the notes that caught it
      // stand in Other Insights and in the item's row, as does the item's age. From the second rehearsal: "Kevin
      // opened by owning the miss:" became "Kevin opened with:"; that he owned it stands in the item's row.
      assert.ok(executive(text).includes('Kevin opened with: "I should have asked you this in July… my action item was still open." **Dana approved**'));
      assert.doesNotMatch(executive(text), /owning the miss/);
      assert.ok(insights(text).includes('- **What went well: Kevin admitted the July miss before Dana could notice it.** "I should have asked you this in July… my action item was still open."'));
      assert.ok(insights(text).includes('this is the answer to the Sep 8 and Sep 10 notes that the sprint had gone without status.'));
      assert.ok(insights(text).includes('The notes caught the July sprint ask and Kevin acted on it'));
      assert.match(text, /^\| A-260728-1 \| Jul 28, 2026 \(Praveen 1:1\) \| Ask Dana for a two-week alert-hygiene sprint \| Kevin Collins \| 8 weeks \(56 days\) \| Done\. \*\*Closed today\. Approved\.\*\* Kevin owned the delay himself\./m);
    });

    test('May 5: the read of the meeting moved to Other Insights, and the Executive Summary gives the words as said', () => {
      const text = summaryOf('2026-05-05_kevin-sam_1on1.md');
      assert.ok(insights(text).includes('- **How the meeting read:** A short 1:1 that did a lot of work. Kevin put the miss where it belongs, on alert routing and the team rather than on Sam. Sam brought the most important finding of the meeting, and Sam\'s point on the pilot landed.\n'));
      // Kevin's words are the ones Flip Card 1 quotes; that the praise was specific already stood in Other Insights.
      assert.ok(executive(text).includes('Kevin said: "That\'s not a you problem. That\'s a routing problem." He then praised Sam\'s handling of the bridge: **customer updates every 15 minutes**'));
      assert.ok(text.includes('Kevin framed it clearly: "That\'s not a you problem. That\'s a routing problem."'));
      assert.ok(insights(text).includes('- **The praise was specific enough to use as evidence.**'));
      assert.ok(executive(text).includes('Sam reported a finding: the failure repeats **RCA-2025-012** from last May.'));
      assert.ok(executive(text).trim().endsWith('and Sam said: *"We had the answer written down."*'));
    });

    test('September 10: the read of the meeting moved to Other Insights; the rest already stood in the summary; Riley\'s words stay', () => {
      const text = summaryOf('2026-09-10_kevin-riley_1on1.md');
      assert.ok(insights(text).includes('- **How the meeting read:** A short confidence-building 1:1.\n'));
      assert.ok(executive(text).includes('Riley said: *"I keep thinking about April. What if something like that happens and I miss it?"* Kevin\'s answer: in April **nobody missed a page, because there was no page**.'));
      // Nerves: Other Insights, the row with no ID and the Manager-only note. The reframe: the same row.
      assert.ok(insights(text).includes('"How are you feeling about it?" got an honest "Nervous, honestly,"'));
      assert.match(text, /\| Riley is nervous about being primary on call \| Kevin Collins \|.*\| Open\. \*\*Raised again today by Riley,\*\* now tied to April\. Kevin addressed it directly \(April reframe, Praveen as secondary, his own story\)\./);
      assert.ok(insights(text).includes('- **Manager-only note:** Riley said they\'re nervous about the first primary week'));
      // Gently, and that the story led into it: Other Insights. Owned it: Riley's own goals entry.
      assert.ok(executive(text).includes('then raised one piece of feedback: the **Keller & Moss ticket was reopened last week**'));
      assert.ok(insights(text).includes('The wrong-database story came first, then "on that theme" led into Keller & Moss. Riley apologized, but the feedback landed without sting.'));
      assert.ok(executive(text).includes('Riley apologized; Kevin said "that\'s how everybody learns that one"'));
      assert.ok(text.includes('Riley owned it and has a concrete fix.'));
      // Quiet: Kevin's words as said, which Other Insights quotes.
      assert.ok(executive(text).includes('Kevin said, "You seem quiet about the AI pilot." Riley said they wonder'));
      assert.ok(insights(text).includes('- **What went well: Kevin noticed the quiet and asked about it.** "You seem quiet about the AI pilot" drew out a worry'));
      // The opening the app's own check writes into a note for this meeting still quotes the Executive Summary.
      assert.ok(executive(text).includes('Kevin called it "a great pick."'));
    });

    test('a point moved to Other Insights is not one of Today\'s reflections, and stands above the Manager-only note', () => {
      for (const file of FILES) {
        const points = insights(summaryOf(file)).split('\n').filter((l) => l.startsWith('- **'));
        const moved = points.filter((l) => /^- \*\*(Compared with earlier meetings|How \w+ came across|How the meeting read):\*\*/.test(l));
        assert.equal(moved.length, { '2026-05-05_kevin-sam_1on1.md': 1, '2026-07-28_kevin-praveen_1on1.md': 3, '2026-09-10_kevin-riley_1on1.md': 1, [SUMMARY]: 1, '2026-09-22_dana-kevin_1on1.md': 1 }[file] ?? 0, file);
        for (const l of moved) assert.ok(points.indexOf(l) < points.findIndex((x) => x.startsWith('- **Manager-only note:**')), l);
        for (const l of moved) assert.doesNotMatch(l, /What went well:|Could do better:/);
      }
    });
  });

  test('the starter\'s example says so at the top, and reads with nothing that could not be read', () => {
    const example = read(STARTER, '.claude/skills/review-transcript/example.md');
    assert.match(example.split('\n')[0], /^> \*\*Example only\.\*\* A made-up meeting/);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-hook-example-'));
    fs.mkdirSync(path.join(dir, 'meeting-notes'));
    fs.writeFileSync(path.join(dir, 'people.md'), '# People\n\n| Name | Role | Relationship | Also called |\n|---|---|---|---|\n| Alex Morgan | Engineering Manager | me | Alex |\n| Jordan Lee | Software Engineer | report | Jordan |\n');
    fs.writeFileSync(path.join(dir, 'meeting-notes', '2026-03-02_alex-jordan_1on1.md'), example);
    assert.deepEqual(run(APP_BIN, ['--check', dir], ''), { code: 0, stdout: 'Nothing could not be read\n', stderr: '' });
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('the skill on the Agents page', () => {
  let site;
  before(async () => { site = await startSite(); });
  after(async () => { await site?.stop(); });

  test('a card like an agent\'s: name, Purpose, Sources, Last reviewed and the review steps as Rules', async () => {
    const { cards, skillsFolder } = await site.api.agents();
    assert.equal(skillsFolder, '.claude/skills');
    // 0.6.0: three skills, in name order; this one is between the other two.
    assert.deepEqual(cards.filter((c) => c.role === 'skill').map((c) => c.id), ['learn-my-voice', 'review-transcript', 'share-notes']);
    assert.deepEqual(cards.slice(-3).map((c) => c.role), ['skill', 'skill', 'skill']);
    const card = cards.at(-2);
    assert.equal(card.role, 'skill');
    assert.equal(card.file, SKILL);
    assert.equal(card.name, 'Review transcript');
    assert.equal(card.command, '/review-transcript');
    assert.equal(card.purposeHtml, 'review one meeting transcript, save its summary in meeting-notes/, and coach Kevin on the meeting.');
    assert.match(card.sourcesHtml, /^transcripts\/, goals\//);
    assert.equal(card.lastReviewed, '2026-12-04');
    assert.equal(card.rulesHtml.length, 9);
    assert.equal(card.rulesHtml.at(-1), LAST_STEP.slice(3, -1));
    assert.deepEqual(card.warnings, []);
  });

  test('the page labels it "Skill · /review-transcript", with its rules closed like the others', async () => {
    const html = (await openPage(site, '#/agents')).html();
    const card = html.split(/<article class="agent-card\b/).slice(1).map((c) => c.split('</article>')[0]).at(-2);
    assert.match(card, /<h3 class="agent-name">Review transcript<\/h3>/);
    assert.match(card, /<p class="agent-kind">Skill · \/review-transcript<\/p>/);
    assert.match(card, /<code>\.claude\/skills\/review-transcript\/SKILL\.md<\/code>/);
    assert.match(card, /<summary>Rules \(9\)<\/summary>/);
    assert.match(html, /From <code>CLAUDE\.md<\/code>, <code>\.claude\/agents\/<\/code> and <code>\.claude\/skills\/<\/code>\./);
  });

  test('the Library\'s readers are still the coach and the five agents', async () => {
    assert.deepEqual((await site.api.library()).agents, ['Coach', 'Blind spot check', 'Commitment tracker', 'Negotiation prep', 'One on one prep', 'Risk radar']);
  });
});

describe('the skill card\'s fields', () => {
  let site;
  before(async () => {
    site = await startSite({
      prepare(root) {
        const dir = path.join(root, '.claude', 'skills', 'old-skill');
        fs.mkdirSync(dir);
        fs.writeFileSync(path.join(dir, 'SKILL.md'), '---\nname: old-skill\ndescription: Does an old thing.\n---\n\nSources: people.md\nLast reviewed: 2026-08-01\n\n1. One rule.\n');
        // A folder with no SKILL.md is not a skill.
        fs.mkdirSync(path.join(root, '.claude', 'skills', 'not-a-skill'));
      },
    });
  });
  after(async () => { await site?.stop(); });

  test('with no Purpose line, the description is shown; "Review due" after 30 days; skills in name order', async () => {
    const { cards, warnings } = await site.api.agents();
    const skills = cards.filter((c) => c.role === 'skill');
    assert.deepEqual(skills.map((c) => c.name), ['Learn my voice', 'Old skill', 'Review transcript', 'Share notes']);
    assert.equal(skills[1].purposeHtml, 'Does an old thing.');
    assert.equal(skills[1].reviewDue, true);
    assert.equal(skills[1].command, '/old-skill');
    assert.deepEqual(warnings, []);
  });
});

describe('the sample\'s answers from every API are step 1\'s, but the Agents page\'s', () => {
  // Step 1's sample: its CLAUDE.md, and no skills folder or settings.json.
  const asStep1 = (root) => {
    fs.writeFileSync(path.join(root, 'CLAUDE.md'), claudeAsInStep1(SAMPLE));
    fs.rmSync(path.join(root, '.claude', 'skills'), { recursive: true });
    fs.rmSync(path.join(root, '.claude', 'settings.json'));
  };
  async function everyAnswer(site) {
    const paths = ['/api/config', '/api/today', '/api/today?week=this', '/api/today?week=last', '/api/meetings', '/api/board',
      '/api/library', '/api/corrections', '/api/agents', '/api/people', '/api/people?private=1', '/api/help'];
    for (const m of (await site.get('/api/meetings')).json.meetings) {
      paths.push(`/api/meeting?file=${encodeURIComponent(m.file)}`, `/api/meeting?file=${encodeURIComponent(m.file)}&private=1`);
    }
    for (const p of (await site.get('/api/people')).json.groups.flatMap((g) => g.people)) {
      paths.push(`/api/people/${encodeURIComponent(p.name)}`, `/api/people/${encodeURIComponent(p.name)}?private=1`);
    }
    for (const f of fs.readdirSync(path.join(site.root, 'library')).filter((x) => x.endsWith('.md')).sort()) paths.push(`/api/library/notes?file=${encodeURIComponent(f)}`);
    const root = path.basename(site.root);
    const out = {};
    for (const p of paths) {
      const res = await site.get(p);
      out[p] = `${res.status} ${res.text.split(root).join('<root>')}`;
    }
    return out;
  }
  let now;
  let step1;
  before(async () => {
    const sites = [await startSite(), await startSite({ prepare: asStep1 })];
    try {
      [now, step1] = await Promise.all(sites.map(everyAnswer));
    } finally {
      await Promise.all(sites.map((s) => s.stop()));
    }
  });

  test('every answer but /api/agents is byte-identical', () => {
    assert.deepEqual(Object.keys(now), Object.keys(step1));
    assert.ok(Object.keys(now).length > 30);
    for (const p of Object.keys(now).filter((x) => x !== '/api/agents')) assert.equal(now[p], step1[p], p);
  });

  test('on the Agents page, only the coach\'s card differs, and the skills\' cards are added after the agents', () => {
    const a = JSON.parse(now['/api/agents'].slice(4));
    const b = JSON.parse(step1['/api/agents'].slice(4));
    // One skill in 0.4.0, three since 0.6.0.
    assert.equal(a.cards.length, b.cards.length + 3);
    assert.deepEqual(a.cards.slice(-3).map((c) => c.role), ['skill', 'skill', 'skill']);
    assert.notDeepEqual(a.cards[0], b.cards[0]);
    assert.deepEqual(a.cards.slice(1, -3), b.cards.slice(1));
    assert.deepEqual({ ...a, cards: null }, { ...b, cards: null });
  });
});
