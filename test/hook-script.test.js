// 0.4.0, step 3: the hook as a script. Each workspace's .claude/settings.json runs
// sh "$CLAUDE_PROJECT_DIR/.claude/hooks/check-summary.sh" after every Edit or Write. The script passes over a save
// outside meeting-notes/ without starting the app, never starts an app older than 0.4.0 (which has no --hook and would
// open its window), and otherwise hands the payload to the app's --hook and returns its exit code. 0.4.1: it uses the
// first app, in /Applications then ~/Applications, that is 0.4.0 or later, and with none it tells Claude so through
// PostToolUse's additionalContext, with exit 0. These tests run it with sh and stand-in apps in a temporary folder: the
// script with /Applications moved there, and HOME set to it. 0.4.3: the app says on stdout when a summary passed, and
// the script passes the app's stdout through as it is. 0.5.0: a save under playbook/ goes to the app too, which runs the
// team playbook's export check on it; nothing else about the script changed. 0.6.0: a save under shared/ goes to the
// app as well, which runs the shared notes' check on it; again nothing else about the script changed.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { SITE_DIR, snapshot } from './helpers/site.js';

const TARGET_DIR = process.env.CARGO_TARGET_DIR || path.join(SITE_DIR, 'target');
const APP_BIN = path.join(TARGET_DIR, 'debug', 'chief-of-staff');
const SAMPLE = path.join(SITE_DIR, 'sample-workspace');
const STARTER = path.join(SITE_DIR, 'starter-workspace');
const SCRIPT = '.claude/hooks/check-summary.sh';
const COMMAND = 'sh "$CLAUDE_PROJECT_DIR/.claude/hooks/check-summary.sh"';
const APP = 'Chief of Staff for Managers.app';
const SUMMARY = '2026-09-15_kevin-sam_1on1.md';
const NOT_INSTALLED_LINE = 'Chief of Staff for Managers isn\'t installed, so this summary wasn\'t checked.';
const TOO_OLD_LINE = 'This version of Chief of Staff for Managers can\'t check summaries; update to 0.4.0 or later.';
// What Claude Code reads from a PostToolUse hook that exits 0: the line goes to Claude, next to the tool's result.
const toClaude = (line) => `${JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: line } })}\n`;
const NOT_INSTALLED = { code: 0, stdout: toClaude(NOT_INSTALLED_LINE), stderr: '' };
const TOO_OLD = { code: 0, stdout: toClaude(TOO_OLD_LINE), stderr: '' };
const PAYLOADS = fs.readFileSync(path.join(SITE_DIR, 'test', 'fixtures', 'hook', 'step1-payloads.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map((l) => JSON.parse(l));

const read = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
const script = read(SAMPLE, SCRIPT);

let built = false;
function buildApp() {
  if (built) return;
  const res = spawnSync('cargo', ['build', '--quiet', '-p', 'chief-of-staff-app'], { cwd: SITE_DIR, encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`cargo build failed.\n${res.error?.message || ''}${res.stdout}${res.stderr}`);
  built = true;
}

function run(cmd, args, input, { env, cwd = SITE_DIR }) {
  const res = spawnSync(cmd, args, { input, cwd, env, encoding: 'utf8', timeout: 30000 });
  if (res.error) throw res.error;
  return { code: res.status, stdout: res.stdout, stderr: res.stderr };
}

// A step 1 payload for this tool, pointed at `file` with `cwd` as the session's folder.
function payload(tool, file, cwd) {
  const p = structuredClone(PAYLOADS.find((x) => x.tool_name === tool));
  p.cwd = cwd;
  p.tool_input.file_path = file;
  p.tool_response.filePath = file;
  return JSON.stringify(p);
}

const plist = (version) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleIdentifier</key>
  <string>com.practicalaishift.chiefofstaff</string>${version === undefined ? '' : `
  <key>CFBundleShortVersionString</key>
  <string>${version}</string>`}
</dict>
</plist>
`;

let tmp;
let n = 0;
before(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-hook-script-')); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// A folder for one test: system/ stands for /Applications, home/ for the home folder, log for what the stand-in apps
// were run with.
function place() {
  const dir = path.join(tmp, `t${++n}`);
  for (const d of ['system', 'home', 'cwd', 'tmp']) fs.mkdirSync(path.join(dir, d), { recursive: true });
  const copy = path.join(dir, 'check-summary.sh');
  const from = '"/Applications/Chief of Staff for Managers.app"';
  assert.equal(script.split(from).length, 2, 'the script names /Applications once');
  fs.writeFileSync(copy, script.replace(from, JSON.stringify(path.join(dir, 'system', APP))));
  return { dir, system: path.join(dir, 'system'), home: path.join(dir, 'home'), log: path.join(dir, 'log'), copy };
}

// A stand-in app in `apps` (a folder standing for /Applications or ~/Applications): its Info.plist gives `version`
// (none when undefined, no Info.plist at all when null). When started it adds a line to `log`, says how it was run on
// stderr and exits with `code`.
function fakeApp(apps, version, { log, code = 2, says } = {}) {
  const contents = path.join(apps, APP, 'Contents');
  fs.mkdirSync(path.join(contents, 'MacOS'), { recursive: true });
  if (version !== null) fs.writeFileSync(path.join(contents, 'Info.plist'), plist(version));
  const exe = path.join(contents, 'MacOS', 'chief-of-staff');
  fs.writeFileSync(exe, `#!/bin/sh\nin=$(cat)\nprintf '%s\\n' "${version} $*" >> "${log}"\nprintf '%s\\n' "${version} $*: $in" >&2\n${says === undefined ? '' : `cat <<'SAYS'\n${says}\nSAYS\n`}exit ${code}\n`, { mode: 0o755 });
  return exe;
}

// Runs the script copy as Claude Code's sh would, with only PATH, HOME and TMPDIR set.
const hook = (p, input) => run('/bin/sh', [p.copy], input, { env: { PATH: '/usr/bin:/bin', HOME: p.home, TMPDIR: path.join(p.dir, 'tmp') + path.sep }, cwd: path.join(p.dir, 'cwd') });
const started = (p) => (fs.existsSync(p.log) ? fs.readFileSync(p.log, 'utf8').split('\n').filter(Boolean) : []);
const summaryPayload = (tool = 'Write') => payload(tool, path.join(SAMPLE, 'meeting-notes', SUMMARY), SAMPLE);

describe('the hook in .claude/settings.json', () => {
  const settingsOf = (dir) => JSON.parse(read(dir, '.claude/settings.json'));

  test('the sample and the starter have the same settings: one PostToolUse hook on Edit|Write that runs the script with sh', () => {
    assert.deepEqual(settingsOf(STARTER), settingsOf(SAMPLE));
    assert.deepEqual(settingsOf(SAMPLE), { hooks: { PostToolUse: [{ matcher: 'Edit|Write', hooks: [{ type: 'command', command: COMMAND }] }] } });
  });

  test('the sample and the starter have the same script, in plain sh, with nothing that writes a file', () => {
    assert.equal(read(STARTER, SCRIPT), script);
    assert.deepEqual(fs.readdirSync(path.join(SAMPLE, '.claude', 'hooks')), ['check-summary.sh']);
    assert.deepEqual(fs.readdirSync(path.join(STARTER, '.claude', 'hooks')), ['check-summary.sh']);
    const code = script.split('\n').filter((l) => !l.trimStart().startsWith('#')).join('\n');
    assert.doesNotMatch(code, /\b(jq|python3?|node|bash|perl|ruby|osascript|defaults|rm|mv|cp|touch|mkdir|tee|ln|chmod|open)\b/);
    // The only redirection: PlistBuddy's own errors to /dev/null. Messages for Claude go to stdout, as JSON.
    assert.deepEqual([...code.matchAll(/\d*>+[^\s)]*/g)].map((m) => m[0]).sort(), ['2>/dev/null']);
    // sed only escapes the line, reading from the pipe: no -i, no w.
    assert.deepEqual(code.match(/\bsed\b.*/g), ['sed \'s/[\\\\"]/\\\\&/g\')']);
    assert.equal((code.match(/\$\(cat\)/g) || []).length, 1, 'stdin is read once');
    const syntax = spawnSync('/bin/sh', ['-n', path.join(SAMPLE, SCRIPT)], { encoding: 'utf8' });
    assert.equal(syntax.status, 0, syntax.stderr);
  });

  // 0.5.0 and 0.6.0: the one change is which saves go to the app. With that line as it was, the script's code is 0.4.3's.
  test('a save under playbook/ or shared/ is passed on as one under meeting-notes/ is, and nothing else in the script\'s code changed', () => {
    const code = script.split('\n').filter((l) => !l.trimStart().startsWith('#')).join('\n');
    const now = '  */meeting-notes/* | */playbook/* | */shared/*) ;;';
    assert.equal(code.split(now).length, 2, 'the case line, once');
    const before = code.replace(now, '  */meeting-notes/*) ;;');
    assert.equal(crypto.createHash('sha256').update(before).digest('hex'), '33cb9f2ffc58e0f6d22a6238ce4c4a20bf0146ed679bea3691ab640512d5a21d');
  });

  test('the command, as Claude Code runs it with CLAUDE_PROJECT_DIR, runs the workspace\'s script', () => {
    const p = place();
    fakeApp(p.system, '0.4.0', { log: p.log, code: 2 });
    const project = path.join(p.dir, 'project');
    fs.mkdirSync(path.join(project, '.claude', 'hooks'), { recursive: true });
    fs.copyFileSync(p.copy, path.join(project, SCRIPT));
    const out = run('/bin/sh', ['-c', COMMAND], summaryPayload(), { env: { PATH: '/usr/bin:/bin', HOME: p.home, CLAUDE_PROJECT_DIR: project }, cwd: path.join(p.dir, 'cwd') });
    assert.deepEqual(out, { code: 2, stdout: '', stderr: `0.4.0 --hook: ${summaryPayload()}\n` });
  });
});

describe('check-summary.sh', () => {
  test('a save outside meeting-notes/, playbook/ and shared/: exit 0, nothing said, and the app is not started', () => {
    const p = place();
    fakeApp(p.system, '0.4.0', { log: p.log });
    for (const input of [...PAYLOADS.map((x) => JSON.stringify(x)), payload('Write', path.join(SAMPLE, 'people.md'), SAMPLE),
      payload('Edit', path.join(SAMPLE, '.claude', 'skills', 'review-transcript', 'SKILL.md'), SAMPLE), '', 'not json', '{}']) {
      assert.deepEqual(hook(p, input), { code: 0, stdout: '', stderr: '' }, input);
    }
    assert.deepEqual(started(p), []);
  });

  test('a save under playbook/ (0.5.0): the app is started with --hook and the payload on stdin, and its answer is the script\'s', () => {
    for (const rel of ['playbook/rules.md', 'playbook/CHANGELOG.md', 'playbook/skills/handover-note/SKILL.md', 'playbook/hooks/block-destructive.sh']) {
      for (const [tool, code] of [['Write', 2], ['Edit', 0]]) {
        const p = place();
        const says = code ? undefined : toClaude(`Chief of Staff for Managers checked ${rel}: ready to export.`).trimEnd();
        fakeApp(p.system, '0.5.0', { log: p.log, code, says });
        const input = payload(tool, path.join(SAMPLE, rel), SAMPLE);
        assert.deepEqual(hook(p, input), { code, stdout: says === undefined ? '' : `${says}\n`, stderr: `0.5.0 --hook: ${input}\n` }, rel);
        assert.deepEqual(started(p), ['0.5.0 --hook'], rel);
      }
    }
    // With no app, or one too old to have --hook, it is as for a summary: exit 0 and the script's own line.
    const none = place();
    assert.deepEqual(hook(none, payload('Write', path.join(SAMPLE, 'playbook', 'rules.md'), SAMPLE)), NOT_INSTALLED);
    const old = place();
    fakeApp(old.system, '0.3.3', { log: old.log });
    assert.deepEqual(hook(old, payload('Write', path.join(SAMPLE, 'playbook', 'rules.md'), SAMPLE)), TOO_OLD);
    assert.deepEqual(started(old), []);
  });

  test('a save under shared/ (0.6.0): the app is started with --hook and the payload on stdin, and its answer is the script\'s', () => {
    const rel = `shared/${SUMMARY}`;
    for (const [tool, code] of [['Write', 2], ['Edit', 0]]) {
      const p = place();
      const says = code ? undefined : toClaude(`Chief of Staff for Managers checked ${rel}: ready to share.`).trimEnd();
      fakeApp(p.system, '0.6.0', { log: p.log, code, says });
      const input = payload(tool, path.join(SAMPLE, rel), SAMPLE);
      assert.deepEqual(hook(p, input), { code, stdout: says === undefined ? '' : `${says}\n`, stderr: `0.6.0 --hook: ${input}\n` }, tool);
      assert.deepEqual(started(p), ['0.6.0 --hook'], tool);
    }
    // With no app, or one too old to have --hook, it is as for a summary: exit 0 and the script's own line.
    const none = place();
    assert.deepEqual(hook(none, payload('Write', path.join(SAMPLE, rel), SAMPLE)), NOT_INSTALLED);
    const old = place();
    fakeApp(old.system, '0.3.3', { log: old.log });
    assert.deepEqual(hook(old, payload('Write', path.join(SAMPLE, rel), SAMPLE)), TOO_OLD);
    assert.deepEqual(started(old), []);
  });

  test('no app in /Applications or ~/Applications: exit 0, and the line for Claude as PostToolUse JSON on stdout', () => {
    const p = place();
    for (const tool of ['Write', 'Edit']) assert.deepEqual(hook(p, summaryPayload(tool)), NOT_INSTALLED, tool);
    assert.deepEqual(JSON.parse(hook(p, summaryPayload()).stdout), { hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: NOT_INSTALLED_LINE } });
  });

  test('an app reporting 0.3.3: exit 0 and the line for Claude, and the app is not started', () => {
    const p = place();
    fakeApp(p.system, '0.3.3', { log: p.log });
    assert.deepEqual(hook(p, summaryPayload()), TOO_OLD);
    assert.deepEqual(started(p), []);
  });

  test('the line is escaped for JSON: a double quote and a backslash in it come through as they are', () => {
    const p = place();
    const line = 'A "quoted" word, a back\\slash, \\" and \'its\' $HOME `x`.';
    const text = fs.readFileSync(p.copy, 'utf8');
    assert.equal(text.split(`tell "${NOT_INSTALLED_LINE}"`).length, 2);
    // The line as the script would write it in double quotes: \, ", $ and ` escaped for sh.
    fs.writeFileSync(p.copy, text.replace(`tell "${NOT_INSTALLED_LINE}"`, `tell "${line.replace(/[\\"$`]/g, '\\$&')}"`));
    const out = hook(p, summaryPayload());
    assert.deepEqual(out, { code: 0, stdout: toClaude(line), stderr: '' });
    assert.equal(JSON.parse(out.stdout).hookSpecificOutput.additionalContext, line);
  });

  test('an older app, or one whose version can\'t be read, is never started', () => {
    for (const version of ['0.2.0', '0.3.9', '0.0.1', '0', '', 'abc', '0.4.0-beta', '.4.0', undefined, null]) {
      const p = place();
      fakeApp(path.join(p.home, 'Applications'), version, { log: p.log });
      assert.deepEqual(hook(p, summaryPayload()), TOO_OLD, String(version));
      assert.deepEqual(started(p), [], String(version));
    }
  });

  test('a 0.4.0 app is started with --hook and the payload on stdin, and its exit code is the script\'s', () => {
    for (const code of [2, 0, 1]) {
      const p = place();
      fakeApp(p.system, '0.4.0', { log: p.log, code });
      const input = summaryPayload();
      assert.deepEqual(hook(p, input), { code, stdout: '', stderr: `0.4.0 --hook: ${input}\n` }, String(code));
      assert.deepEqual(started(p), ['0.4.0 --hook']);
    }
  });

  test('what the app prints on stdout comes through as it is, with its exit code and its stderr (0.4.3)', () => {
    const lines = [toClaude(`Chief of Staff for Managers checked ${SUMMARY}: nothing could not be read.`).trimEnd(),
      '{"a":"a \\"quote\\", a back\\\\slash, $HOME `x` %s \\n"}', 'two\nlines  with   spaces'];
    for (const says of lines) {
      for (const code of [0, 2]) {
        const p = place();
        fakeApp(p.system, '0.4.3', { log: p.log, code, says });
        const input = summaryPayload();
        assert.deepEqual(hook(p, input), { code, stdout: `${says}\n`, stderr: `0.4.3 --hook: ${input}\n` }, says);
      }
    }
  });

  test('later versions are started too', () => {
    for (const version of ['0.4', '0.4.1', '0.10.0', '1', '1.0.0', '2.3']) {
      const p = place();
      fakeApp(p.system, version, { log: p.log, code: 2 });
      assert.equal(hook(p, summaryPayload()).code, 2, version);
      assert.deepEqual(started(p), [`${version} --hook`], version);
    }
  });

  test('the first app that is 0.4.0 or later is used: /Applications, else ~/Applications', () => {
    const both = place();
    fakeApp(both.system, '0.4.0', { log: both.log });
    fakeApp(path.join(both.home, 'Applications'), '0.4.1', { log: both.log });
    hook(both, summaryPayload());
    assert.deepEqual(started(both), ['0.4.0 --hook']);

    const homeOnly = place();
    fakeApp(path.join(homeOnly.home, 'Applications'), '0.4.1', { log: homeOnly.log });
    hook(homeOnly, summaryPayload());
    assert.deepEqual(started(homeOnly), ['0.4.1 --hook']);
  });

  test('an old app in /Applications never hides a new one in ~/Applications: the new one runs', () => {
    for (const old of ['0.3.3', '0.2.0', 'abc', undefined, null]) {
      const p = place();
      fakeApp(p.system, old, { log: p.log });
      fakeApp(path.join(p.home, 'Applications'), '0.4.1', { log: p.log, code: 2 });
      const input = summaryPayload();
      assert.deepEqual(hook(p, input), { code: 2, stdout: '', stderr: `0.4.1 --hook: ${input}\n` }, String(old));
      assert.deepEqual(started(p), ['0.4.1 --hook'], String(old));
    }
  });

  test('both old: exit 0, the line for Claude that says to update, and neither is started', () => {
    const p = place();
    fakeApp(p.system, '0.3.3', { log: p.log });
    fakeApp(path.join(p.home, 'Applications'), '0.3.9', { log: p.log });
    assert.deepEqual(hook(p, summaryPayload()), TOO_OLD);
    assert.deepEqual(started(p), []);
  });

  test('neither: exit 0 and the line for Claude that says it isn\'t installed; an app folder with no program is not one', () => {
    const p = place();
    fs.mkdirSync(path.join(p.system, APP, 'Contents', 'MacOS'), { recursive: true });
    fs.mkdirSync(path.join(p.home, 'Applications', APP), { recursive: true });
    assert.deepEqual(hook(p, summaryPayload()), NOT_INSTALLED);
  });

  test('with the real app (0.4.0): a summary with a malformed ID comes back to Claude with exit 2', () => {
    buildApp();
    const p = place();
    const contents = path.join(p.system, APP, 'Contents');
    fs.mkdirSync(path.join(contents, 'MacOS'), { recursive: true });
    fs.writeFileSync(path.join(contents, 'Info.plist'), plist('0.4.0'));
    fs.symlinkSync(APP_BIN, path.join(contents, 'MacOS', 'chief-of-staff'));
    const ws = path.join(p.dir, 'ws');
    fs.cpSync(SAMPLE, ws, { recursive: true });
    const file = path.join(ws, 'meeting-notes', SUMMARY);
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('\n| A-260915-1 |', '\n| A-2609-1 |'));
    const before = snapshot(ws);
    assert.deepEqual(hook(p, payload('Write', file, ws)), {
      code: 2,
      stdout: '',
      stderr: `Chief of Staff for Managers could not read 1 thing in ${SUMMARY}:\n${SUMMARY}: ID "A-2609-1" is not in the form A-YYMMDD-n\nFix these in the summary and save it again.\n`,
    });
    // 0.4.3: a summary with nothing wrong comes back through the script as the app's line for Claude, exit 0.
    const passed = hook(p, payload('Edit', path.join(SAMPLE, 'meeting-notes', SUMMARY), SAMPLE));
    assert.deepEqual(passed, { code: 0, stdout: toClaude(`Chief of Staff for Managers checked ${SUMMARY}: nothing could not be read.`), stderr: '' });
    assert.deepEqual(JSON.parse(passed.stdout), { hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: `Chief of Staff for Managers checked ${SUMMARY}: nothing could not be read.` } });
    assert.deepEqual(snapshot(ws), before);
  });

  test('with the real app (0.5.0): a playbook file with a name from people.md comes back to Claude with exit 2, and one with nothing in it as ready to export', () => {
    buildApp();
    const p = place();
    const contents = path.join(p.system, APP, 'Contents');
    fs.mkdirSync(path.join(contents, 'MacOS'), { recursive: true });
    fs.writeFileSync(path.join(contents, 'Info.plist'), plist('0.5.0'));
    fs.symlinkSync(APP_BIN, path.join(contents, 'MacOS', 'chief-of-staff'));
    const ws = path.join(p.dir, 'ws');
    fs.cpSync(SAMPLE, ws, { recursive: true });
    const rules = path.join(ws, 'playbook', 'rules.md');
    fs.appendFileSync(rules, '4. Ask Dana before a release.\n');
    const before = snapshot(ws);
    assert.deepEqual(hook(p, payload('Edit', rules, ws)), {
      code: 2,
      stdout: '',
      stderr: 'Chief of Staff for Managers found 1 thing in playbook/rules.md that blocks the team playbook\'s export:\nplaybook/rules.md: line 10: the name "Dana", from people.md\nFix these in the file and save it again.\n',
    });
    // Another file of the same playbook has nothing in it, so its save passes: the finding is not that file's.
    const skill = path.join(ws, 'playbook', 'skills', 'handover-note', 'SKILL.md');
    assert.deepEqual(hook(p, payload('Write', skill, ws)), { code: 0, stdout: toClaude('Chief of Staff for Managers checked playbook/skills/handover-note/SKILL.md: ready to export.'), stderr: '' });
    assert.deepEqual(snapshot(ws), before);
  });

  test('with the real app (0.6.0): a shared note with something found comes back to Claude with exit 2, and one with nothing found as ready to share', () => {
    buildApp();
    const p = place();
    const contents = path.join(p.system, APP, 'Contents');
    fs.mkdirSync(path.join(contents, 'MacOS'), { recursive: true });
    fs.writeFileSync(path.join(contents, 'Info.plist'), plist('0.6.0'));
    fs.symlinkSync(APP_BIN, path.join(contents, 'MacOS', 'chief-of-staff'));
    const ws = path.join(p.dir, 'ws');
    fs.cpSync(path.join(SITE_DIR, 'test', 'fixtures', 'shared-rules'), ws, { recursive: true });
    const before = snapshot(ws);
    const named = 'Listed, not blocking: it names 1 colleague who was not in the meeting: Tomas Reyes';
    const found = hook(p, payload('Edit', path.join(ws, 'shared', 'not-ready.md'), ws));
    assert.equal(found.code, 2);
    assert.equal(found.stdout, '');
    const lines = found.stderr.split('\n');
    assert.equal(lines[0], 'Chief of Staff for Managers found 21 things in shared/not-ready.md, so it is not ready to share:');
    assert.deepEqual(lines.slice(3, 5), ['shared/not-ready.md: line 12: the words "Manager-only"', '  > - Manager-only: you are interviewing for a role on the billing team.']);
    assert.deepEqual(lines.slice(43), ['Fix these in the note and save it again.', `${named} (2 lines).`, '']);
    const ready = 'shared/2026-11-03_morgan-priya_1on1.md';
    assert.deepEqual(hook(p, payload('Write', path.join(ws, ready), ws)), { code: 0, stdout: toClaude(`Chief of Staff for Managers checked ${ready}: ready to share. ${named} (3 lines).`), stderr: '' });
    // A summary in the same workspace is still checked as a summary.
    const summary = '2026-11-03_morgan-priya_1on1.md';
    assert.deepEqual(hook(p, payload('Write', path.join(ws, 'meeting-notes', summary), ws)), { code: 0, stdout: toClaude(`Chief of Staff for Managers checked ${summary}: nothing could not be read.`), stderr: '' });
    assert.deepEqual(snapshot(ws), before);
  });

  test('writes nothing: its folders, home, temp folder and working folder are unchanged after every kind of run', () => {
    const cases = [[null, summaryPayload()], ['0.3.3', summaryPayload()], ['0.4.0', summaryPayload()], ['0.4.0', payload('Write', path.join(SAMPLE, 'people.md'), SAMPLE)],
      [null, payload('Write', path.join(SAMPLE, 'playbook', 'rules.md'), SAMPLE)], ['0.4.0', payload('Edit', path.join(SAMPLE, 'playbook', 'rules.md'), SAMPLE)],
      [null, payload('Write', path.join(SAMPLE, 'shared', SUMMARY), SAMPLE)], ['0.4.0', payload('Edit', path.join(SAMPLE, 'shared', SUMMARY), SAMPLE)]];
    for (const [version, input] of cases) {
      const p = place();
      if (version) fakeApp(p.system, version, { log: p.log });
      const watched = ['system', 'home', 'cwd', 'tmp'].map((d) => path.join(p.dir, d));
      const before = watched.map(snapshot);
      const script = snapshot(path.dirname(p.copy));
      hook(p, input);
      assert.deepEqual(watched.map(snapshot), before, String(version));
      const after = snapshot(path.dirname(p.copy));
      // Only the stand-in app's own log, when it was started.
      assert.deepEqual(Object.keys(after).filter((k) => after[k] !== script[k]), version === '0.4.0' && /\/(meeting-notes|playbook|shared)\//.test(input) ? ['log'] : [], String(version));
    }
  });
});
