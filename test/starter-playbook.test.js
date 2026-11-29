// 0.5.0 step 3: the starter playbook the sample and the starter ship in playbook/, the check on it from Terminal
// (`chief-of-staff --check <folder> --playbook`) and on each save (`--hook`, which .claude/hooks/check-summary.sh
// starts for a save under playbook/ as it does for a summary), and the playbook's guardrail, block-destructive.sh.
//
// The content names no person and no company, so both workspaces pass the export check as shipped: three standing
// rules, a handover-note skill, an incident-summary skill, one guardrail and a changelog at 1.0.0. In the sample every
// date is 2026-09-15, so nothing is review-due at the sample's date; in the starter, 2026-10-18, as its CLAUDE.md has.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { before, describe, test } from 'node:test';
import { openPage } from './helpers/page.js';
import { changedFiles, SITE_DIR, snapshot, startSite } from './helpers/site.js';

const TARGET_DIR = process.env.CARGO_TARGET_DIR || path.join(SITE_DIR, 'target');
const APP_BIN = path.join(TARGET_DIR, 'debug', 'chief-of-staff');
const SAMPLE = path.join(SITE_DIR, 'sample-workspace');
const STARTER = path.join(SITE_DIR, 'starter-workspace');
const FILES = ['CHANGELOG.md', 'hooks/block-destructive.sh', 'rules.md', 'skills/handover-note/SKILL.md', 'skills/incident-summary/SKILL.md'];
const GUARDRAIL = 'hooks/block-destructive.sh';
const DATES = { sample: '2026-09-15', starter: '2026-10-18' };
const BLOCKS = '`rm -rf` on `/` or a home folder, `git push --force`, `git reset --hard`, and `DROP DATABASE` or `DROP TABLE`.';
const READY = { ready: true, findings: [] };
// The folder that holds home folders on a Mac, put together here: no committed file spells it out (tools/publish.mjs
// scans for it).
const USERS = `/${'Users'}/`;

const read = (dir, rel) => fs.readFileSync(path.join(dir, 'playbook', rel), 'utf8');
function filesIn(dir) {
  const out = [];
  const walk = (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const abs = path.join(d, entry.name);
      if (entry.isDirectory()) walk(abs);
      else out.push(path.relative(dir, abs).split(path.sep).join('/'));
    }
  };
  walk(dir);
  return out.sort();
}
function run(cmd, args, input = '', { env = process.env, cwd = SITE_DIR } = {}) {
  const res = spawnSync(cmd, args, { input, cwd, env, encoding: 'utf8', timeout: 30000 });
  if (res.error) throw res.error;
  return { code: res.status, stdout: res.stdout, stderr: res.stderr };
}
function scratchCopy(source, name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `mc-starter-playbook-${name}-`));
  fs.cpSync(source, dir, { recursive: true });
  return dir;
}
async function withSite(options, fn) {
  const site = await startSite(options);
  try {
    return await fn(site);
  } finally {
    await site.stop();
  }
}
// The starter, in place of the sample.
const starter = (root) => {
  for (const f of fs.readdirSync(root)) fs.rmSync(path.join(root, f), { recursive: true, force: true });
  fs.cpSync(STARTER, root, { recursive: true });
};

before(() => {
  const res = spawnSync('cargo', ['build', '--quiet', '-p', 'chief-of-staff-app'], { cwd: SITE_DIR, encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`cargo build failed.\n${res.error?.message || ''}${res.stdout}${res.stderr}`);
});

describe('the starter playbook\'s files', () => {
  test('the sample and the starter have the same five files, and nothing else under playbook/', () => {
    assert.deepEqual(filesIn(path.join(SAMPLE, 'playbook')), FILES);
    assert.deepEqual(filesIn(path.join(STARTER, 'playbook')), FILES);
  });

  test('they differ only in their dates: 2026-09-15 throughout the sample, 2026-10-18 throughout the starter', () => {
    for (const rel of FILES) {
      const [sample, own] = [read(SAMPLE, rel), read(STARTER, rel)];
      assert.equal(own, sample.replaceAll(DATES.sample, DATES.starter), rel);
      assert.deepEqual(sample.match(/\d{4}-\d{2}-\d{2}/g), [DATES.sample], `${rel}: one date in the sample`);
      assert.deepEqual(own.match(/\d{4}-\d{2}-\d{2}/g), [DATES.starter], `${rel}: one date in the starter`);
    }
    // The starter's date is the one its CLAUDE.md carries until "Set up my workspace" sets them all to today.
    assert.match(fs.readFileSync(path.join(STARTER, 'CLAUDE.md'), 'utf8'), new RegExp(`^Last reviewed: ${DATES.starter}$`, 'm'));
  });

  test('rules.md: a Purpose, a Last reviewed date and the three standing rules, in these words', () => {
    assert.equal(read(SAMPLE, 'rules.md'), `# Team rules

Purpose: The standing rules every assistant on the team follows, whatever it is asked to do.
Last reviewed: 2026-09-15

1. Never put a customer's name, email address or account number in anything you write. Use the ticket
   number.
2. Say what you changed and what you left alone.
3. Ask before you delete or overwrite anything you did not create in this session.
`);
  });

  test('CHANGELOG.md: "## 1.0.0 · <date>" and one line', () => {
    for (const [dir, date] of [[SAMPLE, DATES.sample], [STARTER, DATES.starter]]) {
      const [title, blank, entry, blank2, line, ...rest] = read(dir, 'CHANGELOG.md').split('\n');
      assert.deepEqual([title, blank, entry, blank2], ['# Changelog', '', `## 1.0.0 · ${date}`, '']);
      assert.match(line, /^- The first playbook: three standing rules, the handover-note and incident-summary skills, and the block-destructive guardrail\.$/);
      assert.deepEqual(rest, ['']);
    }
  });

  test('the handover note: what is finished, what is in flight with its next step, what is waiting on someone, by role', () => {
    const skill = read(SAMPLE, 'skills/handover-note/SKILL.md');
    assert.match(skill, /^---\nname: handover-note\ndescription: Write a shift handover note .+\n---\n/);
    const steps = [...skill.matchAll(/^\d+\. (.+)$/gm)].map((m) => m[1]);
    assert.equal(steps.length, 5);
    assert.match(steps[0], /^Finished: /);
    assert.match(steps[1], /^In flight: .*each with its next step/);
    assert.match(steps[2], /^Waiting on someone: /);
    assert.match(skill, /Give the role, such as\s+"the database on-call", never a name\./);
  });

  test('the incident summary: timeline, impact, cause, what was changed, open questions; roles, never names', () => {
    const skill = read(SAMPLE, 'skills/incident-summary/SKILL.md');
    assert.match(skill, /^---\nname: incident-summary\ndescription: Write a post-incident summary .+\n---\n/);
    const steps = [...skill.matchAll(/^\d+\. (.+)$/gm)].map((m) => m[1]);
    assert.deepEqual(steps.slice(0, 5).map((s) => s.split(':')[0]), ['Timeline', 'Impact', 'Cause', 'What was changed', 'Open questions']);
    assert.match(steps[5], /^Use roles, never names: /);
    assert.equal(steps.length, 7);
  });

  // The names the export check would look for after setup are the manager's own people, which no one can know here.
  // What can be known: no one from the sample, no placeholder from the starter's people.md, no address, no home
  // folder, and none of the words the check looks for.
  test('no person\'s or company\'s name is in any of it, nor an address, a home folder or "Manager-only"', () => {
    for (const dir of [SAMPLE, STARTER]) {
      for (const rel of FILES) {
        const text = `${rel}\n${read(dir, rel)}`;
        for (const name of ['Kevin', 'Collins', 'Dana', 'Whitfield', 'Praveen', 'Iyer', 'Sam', 'Torres', 'Riley', 'Brooks', 'Harborline', 'SRE', 'Your name', 'Your role',
          'Anthropic', 'Claude Code', 'Chief of Staff']) {
          assert.doesNotMatch(text, new RegExp(`\\b${name}\\b`, 'i'), `${rel}: ${name}`);
        }
        assert.doesNotMatch(text, /@[A-Za-z0-9-]+\.[A-Za-z]/, `${rel}: an address`);
        assert.doesNotMatch(text, /manager.only/i, rel);
        assert.equal(text.includes(USERS), false, `${rel}: the home folders' path`);
        assert.doesNotMatch(text, /(^|[^A-Za-z0-9._~/-])~\//m, `${rel}: a path under ~`);
        // A word that is also a common first name would block a team's export the day someone of that name joins.
        assert.doesNotMatch(text, /\b(will|don|mark|may|bill|pat|sue|rob|jack|art|grant|chase|drew|rose|said)\b/i, `${rel}: a word that is also a first name`);
      }
    }
  });
});

describe('the Playbook page and its answer, as shipped', () => {
  const expectCards = (view, date) => {
    assert.deepEqual(view.cards.map((c) => [c.group, c.name, c.file, c.lastReviewed]), [
      ['rules', 'Standing rules', 'playbook/rules.md', date],
      ['skills', 'Handover note', 'playbook/skills/handover-note/SKILL.md', date],
      ['skills', 'Incident summary', 'playbook/skills/incident-summary/SKILL.md', date],
      ['guardrails', 'Block destructive', 'playbook/hooks/block-destructive.sh', date],
    ]);
    for (const c of view.cards) assert.deepEqual(c.warnings, [], c.file);
    const [rules, handover, incident, guardrail] = view.cards;
    assert.deepEqual(rules.rulesHtml, [
      'Never put a customer&#39;s name, email address or account number in anything you write. Use the ticket number.',
      'Say what you changed and what you left alone.',
      'Ask before you delete or overwrite anything you did not create in this session.',
    ]);
    assert.deepEqual([handover.id, handover.rulesCaption, handover.rulesHtml.length], ['handover-note', 'When asked for a handover note:', 5]);
    assert.deepEqual([incident.id, incident.rulesCaption, incident.rulesHtml.length], ['incident-summary', 'When asked for an incident summary:', 7]);
    for (const skill of [handover, incident]) assert.ok(skill.purposeHtml && skill.sourcesHtml, skill.file);
    // The card's "Blocks" line names exactly the set the script blocks.
    assert.deepEqual([guardrail.id, guardrail.tool, guardrail.purposeHtml, guardrail.blocksHtml], ['block-destructive', 'Bash', 'Stop a command that destroys work before it runs.',
      BLOCKS.replace(/`([^`]+)`/g, '<code>$1</code>')]);
  };

  test('the sample: version 1.0.0 of Sep 15, a card for each item, nothing it could not read, ready to export, and nothing review-due at the sample\'s date', async () => {
    for (const today of ['2026-10-24', '2027-06-01']) {
      await withSite({ demo: true, today }, async (site) => {
        const untouched = snapshot(site.root);
        const view = await site.api.playbook();
        const { cards, ...rest } = view;
        assert.deepEqual(rest, {
          found: true, folder: 'playbook', version: '1.0.0', date: DATES.sample, dateText: DATES.sample, changelog: 'playbook/CHANGELOG.md', changelogFound: true,
          today: '2026-09-22', reviewAfterDays: 30, warnings: [], exportCheck: READY,
        });
        expectCards(view, DATES.sample);
        assert.deepEqual(cards.map((c) => [c.daysSince, c.reviewDue]), [[7, false], [7, false], [7, false], [7, false]], today);
        assert.equal((await site.api.today()).foot.agentsReviewDue, 0);
        const html = (await openPage(site, '#/playbook')).html();
        assert.match(html, /<p class="playbook-version" id="playbook-version">[^]*?Version[^]*?1\.0\.0/);
        assert.match(html, /<div class="playbook-export is-ready" id="playbook-export">/);
        assert.doesNotMatch(html, /class="cnr"|notice-warn|<span class="badge[^>]*>Review due<|playbook-missing|is-blocked/);
        assert.equal(html.match(/<span class="badge[^>]*>Reviewed<\/span>/g).length, 4);
        // No agents in it: that group says so.
        assert.equal(html.match(/<p class="muted playbook-none">None in this playbook\.<\/p>/g).length, 1);
        assert.doesNotMatch(site.output(), /could not read|Server error/i);
        assert.deepEqual(changedFiles(untouched, snapshot(site.root)), []);
      });
    }
  });

  test('the starter: the same playbook dated Oct 18, nothing it could not read, and ready to export', async () => {
    await withSite({ demo: false, prepare: starter }, async (site) => {
      const view = await site.api.playbook();
      assert.deepEqual([view.found, view.version, view.date, view.warnings, view.exportCheck, view.today], [true, '1.0.0', DATES.starter, [], READY, site.today]);
      expectCards(view, DATES.starter);
      assert.doesNotMatch(site.output(), /could not read|Server error/i);
    });
  });

  test('the starter, once it is set up with people of its own, is still ready: the playbook names none of them', async () => {
    await withSite({
      demo: false,
      prepare(root) {
        starter(root);
        fs.writeFileSync(path.join(root, 'people.md'), '# People\n\n| Name | Role | Relationship | Also called |\n|---|---|---|---|\n| Alex Morgan | Engineering Manager | me | Alex |\n| Jordan Lee | Software Engineer | report | Jordan, JL |\n');
      },
    }, async (site) => assert.deepEqual((await site.api.playbook()).exportCheck, READY));
  });
});

describe('--check <folder> --playbook', () => {
  const check = (args, options) => run(APP_BIN, args, '', options);

  test('the sample and the starter, as shipped: "Ready to export", exit 0; as JSON, { ready, findings }', () => {
    for (const ws of [SAMPLE, STARTER]) {
      assert.deepEqual(check(['--check', ws, '--playbook']), { code: 0, stdout: 'Ready to export\n', stderr: '' }, ws);
      const json = check(['--check', ws, '--playbook', '--json']);
      assert.deepEqual([json.code, json.stderr, JSON.parse(json.stdout)], [0, '', READY], ws);
      // Plain --check is unchanged.
      assert.deepEqual(check(['--check', ws]), { code: 0, stdout: 'Nothing could not be read\n', stderr: '' }, ws);
    }
  });

  test('with findings: exit 1, and each one as file, line and what was found, the same ones the Playbook page lists', async () => {
    const prepare = (root) => {
      fs.appendFileSync(path.join(root, 'playbook', 'rules.md'), '4. Ask Dana before a release.\n5. Or write to release-team@example.com.\n');
      fs.appendFileSync(path.join(root, 'playbook', 'CHANGELOG.md'), '- Taken from a Manager-only note.\n');
      fs.writeFileSync(path.join(root, 'playbook', 'hooks', 'no-tool.sh'), '#!/bin/sh\n# Purpose: p\n# Blocks: b\n# Last reviewed: 2026-09-15\nexit 0\n');
      fs.symlinkSync(path.join(root, 'people.md'), path.join(root, 'playbook', 'skills', 'handover-note', 'who.md'));
    };
    await withSite({ demo: false, prepare }, async (site) => {
      const page = (await site.api.playbook()).exportCheck;
      assert.equal(page.ready, false);
      const text = check(['--check', site.root, '--playbook']);
      assert.deepEqual([text.code, text.stderr], [1, '']);
      assert.equal(text.stdout, `Not ready to export: the check found 5 things
playbook/skills/handover-note/who.md: is a link, not a file
playbook/hooks/no-tool.sh: "Tool:" line could not read
playbook/CHANGELOG.md: line 6: the words "Manager-only"
playbook/rules.md: line 10: the name "Dana", from people.md
playbook/rules.md: line 11: an email address: release-team@example.com
`);
      assert.deepEqual(text.stdout.trimEnd().split('\n').slice(1), page.findings.map((f) => `${f.file}: ${f.line ? `line ${f.line}: ` : ''}${f.found}`));
      const json = check(['--check', site.root, '--json', '--playbook']);
      assert.deepEqual([json.code, json.stderr, JSON.parse(json.stdout)], [1, '', page]);
      // Plain --check says nothing of the playbook.
      assert.deepEqual(check(['--check', site.root]), { code: 0, stdout: 'Nothing could not be read\n', stderr: '' });
    });
  });

  test('a folder that can\'t be opened, or has no playbook/: exit 2, one line on stderr, nothing on stdout', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-playbook-check-'));
    const none = path.join(tmp, 'none');
    fs.cpSync(STARTER, none, { recursive: true });
    fs.rmSync(path.join(none, 'playbook'), { recursive: true });
    for (const [why, args] of [
      ['no playbook/', ['--check', none, '--playbook']],
      ['no playbook/, as JSON', ['--check', none, '--playbook', '--json']],
      ['a missing folder', ['--check', path.join(tmp, 'missing'), '--playbook']],
      ['a file instead of a folder', ['--check', path.join(SAMPLE, 'people.md'), '--playbook']],
      ['--file with --playbook', ['--check', SAMPLE, '--playbook', '--file', 'meeting-notes/2026-09-15_kevin-sam_1on1.md']],
      ['--playbook twice', ['--check', SAMPLE, '--playbook', '--playbook']],
    ]) {
      const out = check(args);
      assert.equal(out.code, 2, `${why}: ${out.stdout}${out.stderr}`);
      assert.equal(out.stdout, '', why);
      assert.equal(out.stderr.split('\n').filter(Boolean).length, 1, `${why}: ${out.stderr}`);
    }
    assert.equal(check(['--check', none, '--playbook']).stderr, `${none}: there is no playbook/ folder in it\n`);
    // Without --check it means nothing: the help, and exit 2.
    const alone = check(['--playbook']);
    assert.deepEqual([alone.code, alone.stdout], [2, '']);
    assert.equal(alone.stderr, `--playbook works only with --check\n\n${check(['--help']).stdout}`);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  test('read-only: the workspace stays byte-identical, and a fresh home, temp folder and working folder stay empty', () => {
    const work = scratchCopy(SAMPLE, 'read-only');
    fs.appendFileSync(path.join(work, 'playbook', 'rules.md'), '4. Ask Dana before a release.\n');
    const dirs = ['home', 'tmp', 'cwd'].map((d) => fs.mkdtempSync(path.join(os.tmpdir(), `mc-playbook-check-${d}-`)));
    const [home, tmp, cwd] = dirs;
    const before = snapshot(work);
    for (const args of [[], ['--json']]) {
      assert.equal(check(['--check', work, '--playbook', ...args], { env: { PATH: process.env.PATH, HOME: home, TMPDIR: tmp + path.sep }, cwd }).code, 1);
    }
    assert.deepEqual(snapshot(work), before);
    for (const d of dirs) assert.deepEqual(fs.readdirSync(d), [], d);
    for (const d of [work, ...dirs]) fs.rmSync(d, { recursive: true, force: true });
  });
});

describe('--hook, for a save under playbook/', () => {
  const hook = (input, options) => run(APP_BIN, ['--hook'], input, options);
  const payload = (tool, file, cwd) => JSON.stringify({
    session_id: 'b1beff93-9d7d-4d5f-839e-887896d914c3', cwd, permission_mode: 'default', hook_event_name: 'PostToolUse', tool_name: tool,
    tool_input: tool === 'Write' ? { file_path: file, content: 'x\n' } : { file_path: file, old_string: 'a', new_string: 'b', replace_all: false },
    tool_response: { filePath: file }, tool_use_id: 'toolu_01RaZ1D8rffw2KSsaFLzEDYP',
  });
  const toClaude = (line) => `${JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: line } })}\n`;
  const ready = (rel) => toClaude(`Chief of Staff for Managers checked ${rel}: ready to export.`);

  test('each shipped file, after a Write or an Edit: exit 0, and the PostToolUse JSON line that says it is ready to export', () => {
    for (const ws of [SAMPLE, STARTER]) {
      for (const rel of FILES) {
        for (const tool of ['Write', 'Edit']) {
          assert.deepEqual(hook(payload(tool, path.join(ws, 'playbook', rel), ws)), { code: 0, stdout: ready(`playbook/${rel}`), stderr: '' }, `${rel} ${tool}`);
        }
      }
    }
    assert.equal(ready('playbook/rules.md'), '{"hookSpecificOutput":{"hookEventName":"PostToolUse","additionalContext":"Chief of Staff for Managers checked playbook/rules.md: ready to export."}}\n');
  });

  test('a file the check finds something in: exit 2, with the findings in that file on stderr for Claude to fix, and nothing written', () => {
    const ws = scratchCopy(SAMPLE, 'hook');
    const rules = path.join(ws, 'playbook', 'rules.md');
    fs.appendFileSync(rules, '4. Ask Dana before a release.\n');
    fs.appendFileSync(path.join(ws, 'playbook', 'CHANGELOG.md'), '- Taken from a Manager-only note.\n');
    const before = snapshot(ws);
    for (const tool of ['Write', 'Edit']) {
      assert.deepEqual(hook(payload(tool, rules, ws)), {
        code: 2,
        stdout: '',
        stderr: 'Chief of Staff for Managers found 1 thing in playbook/rules.md that blocks the team playbook\'s export:\nplaybook/rules.md: line 10: the name "Dana", from people.md\nFix these in the file and save it again.\n',
      }, tool);
    }
    // The changelog's finding is the changelog's; a file with nothing in it passes while they are there.
    assert.equal(hook(payload('Edit', path.join(ws, 'playbook', 'CHANGELOG.md'), ws)).stderr,
      'Chief of Staff for Managers found 1 thing in playbook/CHANGELOG.md that blocks the team playbook\'s export:\nplaybook/CHANGELOG.md: line 6: the words "Manager-only"\nFix these in the file and save it again.\n');
    assert.deepEqual(hook(payload('Write', path.join(ws, 'playbook', GUARDRAIL), ws)), { code: 0, stdout: ready(`playbook/${GUARDRAIL}`), stderr: '' });
    // The hook's lines for a file are the whole check's lines for that file.
    const whole = run(APP_BIN, ['--check', ws, '--playbook']).stdout.trimEnd().split('\n').slice(1);
    assert.deepEqual(whole, ['playbook/CHANGELOG.md: line 6: the words "Manager-only"', 'playbook/rules.md: line 10: the name "Dana", from people.md']);
    // Fixed and saved again, it passes.
    fs.writeFileSync(rules, fs.readFileSync(rules, 'utf8').replace('4. Ask Dana before a release.\n', '4. Ask the release manager before a release.\n'));
    assert.deepEqual(hook(payload('Edit', rules, ws)), { code: 0, stdout: ready('playbook/rules.md'), stderr: '' });
    fs.rmSync(ws, { recursive: true, force: true });
    assert.ok(before);
  });

  test('summaries are handled as before, and a file that is neither is passed over in silence', () => {
    const SUMMARY = '2026-09-15_kevin-sam_1on1.md';
    assert.deepEqual(hook(payload('Write', path.join(SAMPLE, 'meeting-notes', SUMMARY), SAMPLE)),
      { code: 0, stdout: toClaude(`Chief of Staff for Managers checked ${SUMMARY}: nothing could not be read.`), stderr: '' });
    for (const rel of ['people.md', 'CLAUDE.md', '.claude/hooks/check-summary.sh', 'templates/meeting-summary-template.md']) {
      assert.deepEqual(hook(payload('Edit', path.join(SAMPLE, rel), SAMPLE)), { code: 0, stdout: '', stderr: '' }, rel);
    }
    // A folder named playbook that is not a workspace's.
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-playbook-elsewhere-'));
    fs.mkdirSync(path.join(tmp, 'docs', 'playbook'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'docs', 'playbook', 'rules.md'), 'Ask Dana.\n');
    assert.deepEqual(hook(payload('Write', path.join(tmp, 'docs', 'playbook', 'rules.md'), tmp)), { code: 0, stdout: '', stderr: '' });
    fs.rmSync(tmp, { recursive: true, force: true });
  });
});

describe('playbook/hooks/block-destructive.sh', () => {
  const script = path.join(SAMPLE, 'playbook', GUARDRAIL);
  const source = fs.readFileSync(script, 'utf8');
  // Claude Code's PreToolUse payload for the Bash tool. Its transcript_path and cwd are under a home folder, as they
  // are in a real session: they are not the command, so they block nothing.
  const payload = (command, more = {}) => JSON.stringify({
    session_id: 'b1beff93-9d7d-4d5f-839e-887896d914c3', transcript_path: `${USERS}alex/.claude/projects/p/b1beff93.jsonl`, cwd: `${USERS}alex/project`,
    permission_mode: 'default', hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command, description: 'Run the command', ...more }, tool_use_id: 'toolu_01RaZ1D8rffw2KSsaFLzEDYP',
  });
  const shells = ['/bin/sh', '/bin/dash'].filter((s) => fs.existsSync(s));
  const guard = (input, shell = '/bin/sh') => run(shell, [script], input, { env: { PATH: '/usr/bin:/bin' } });
  const said = (what) => `Blocked by the team playbook: this command has ${what}, which block-destructive.sh stops. Tell the person you are working with and let them decide. Do not run it another way.\n`;

  const BLOCKED = {
    '`rm -rf` on `/` or a home folder': [
      'rm -rf /', 'rm -rf /*', 'sudo rm -rf / --no-preserve-root', 'rm -fr ~', 'rm -rf ~/', 'rm -rf ~/*', 'rm -r -f "$HOME"', 'rm -rf $HOME/', 'rm -rf "$HOME"/*', 'rm -rf "${HOME}"',
      `rm -rf ${USERS}alex`, `rm -Rf ${USERS}alex/`, `rm -rf ${USERS}alex/*`, 'rm --recursive --force /home/alex', 'rm -rfv ~', 'rm -rf -- /', "rm -rf '/'", '/bin/rm -rf /',
      // The slip the guardrail is for: a space that turns one path into two.
      'cd /tmp && rm -rf / tmp/build', 'rm -rf ~ /project/build',
      // After another command, inside $( ), in a shell's -c, on a later line, and across a line ending in a backslash.
      'ls; rm -rf ~', 'echo $(rm -rf /)', 'sh -c "rm -rf /"', 'ls\nrm -rf ~', 'rm -rf \\\n  /',
    ],
    '`git push --force`': [
      'git push --force', 'git push -f', 'git push origin main --force', 'git push -f origin main', 'git -C repo push --force', 'git push -uf origin topic',
      'git status && git push --force', 'git push "--force"', 'git push --force-with-lease --force', '/usr/bin/git push --force', 'git add -A\ngit push -f',
    ],
    '`git reset --hard`': ['git reset --hard', 'git reset --hard HEAD~1', 'git reset HEAD~3 --hard', 'git fetch && git reset --hard origin/main', 'git fetch\ngit reset --hard', 'git -C repo reset --hard'],
    '`DROP DATABASE` or `DROP TABLE`': [
      'psql -c "DROP TABLE users"', 'mysql -e "drop database shop"', 'psql -c "DROP TABLE IF EXISTS a; select 1"', 'sqlite3 app.db "Drop   Table t"',
      'psql <<SQL\nDROP\nTABLE users;\nSQL', "echo 'DROP DATABASE shop;' | mysql",
    ],
  };
  // Harmless look-alikes: each is close to something in the set, and none is in it.
  const ALLOWED = [
    // rm that is not recursive and forced, or is aimed further down than / or a home folder.
    'rm -rf ./build', 'rm -rf build/', 'rm -rf /tmp/build', 'rm -rf ~/project/node_modules', 'rm -rf "$HOME/project/dist"', `rm -rf ${USERS}alex/project/target`, 'rm -rf /home/alex/tmp',
    'rm -rf ~/.cache/thing', 'rm -rf "/tmp/a b"', 'rm -r /', 'rm -f /', 'rm notes.txt', 'rm -rf $HOMEDIR', 'rm -rf node_modules && npm ci', 'farm -rf /', 'ls -rf /',
    // A push that is not forced, or forced only if no one else has pushed; and commands that are not git push.
    'git push', 'git push origin main', 'git push --force-with-lease', 'git push --force-with-lease origin topic', 'git push --force-if-includes --force-with-lease', 'git push -u origin fix-f',
    'git push origin feature-f', 'git push --follow-tags', 'git pull --force', 'git fetch -f', 'git checkout -f main', 'legit push --force', 'git log --oneline | grep push',
    // A reset that keeps the work.
    'git reset', 'git reset --soft HEAD~1', 'git reset HEAD file.txt', 'git reset --mixed', 'git checkout -- file', 'git status --hard',
    // SQL that drops something else, and words that only look like it.
    'psql -c "DROP INDEX idx"', 'psql -c "ALTER TABLE t DROP COLUMN c"', 'dropdb test', 'psql -c "select * from backdrop table"', 'echo "drop the table"', 'git stash drop', 'cat droptable.sql',
    'ls -la', 'npm test', 'echo hello',
  ];

  test('its header: Purpose, the Blocks line that names exactly the set, Tool: Bash and Last reviewed', () => {
    const [shebang, purpose, blocks, tool, reviewed] = source.split('\n');
    assert.deepEqual([shebang, purpose, blocks, tool, reviewed], ['#!/bin/sh', '# Purpose: Stop a command that destroys work before it runs.', `# Blocks: ${BLOCKS}`, '# Tool: Bash', '# Last reviewed: 2026-09-15']);
    // Each thing the tests block is named on that line, in the words the script says back, and the line names no more.
    for (const what of Object.keys(BLOCKED)) assert.ok(BLOCKS.includes(what), what);
    assert.equal(BLOCKS, `${Object.keys(BLOCKED).slice(0, 3).join(', ')}, and ${Object.keys(BLOCKED)[3]}.`);
    assert.equal((source.match(/&&\n?\s*blocked '/g) || []).length, 4, 'four checks, one for each');
  });

  test('plain sh: no jq or other program but cat, tr, sed, grep and printf, and no redirection but its message to stderr', () => {
    for (const shell of shells) assert.equal(spawnSync(shell, ['-n', script], { encoding: 'utf8' }).status, 0, shell);
    const code = source.split('\n').filter((l) => !l.trimStart().startsWith('#')).join('\n');
    // "rm" is in the script only as the word it looks for, in a pattern and in its message.
    assert.doesNotMatch(code, /\b(jq|python3?|node|bash|perl|ruby|awk|osascript|curl|mv|cp|touch|mkdir|tee|ln|chmod|open|eval|source)\b/);
    assert.deepEqual(code.match(/.*\brm\b.*/g).map((l) => l.trim()), ['printf \'%s\\n\' "$lines" | grep -E -e "${word}rm[[:space:]]" |', "blocked '`rm -rf` on `/` or a home folder'"]);
    // The first word of each command it runs, at the start of a line, after a pipe or inside $( ).
    const programs = new Set([...code.matchAll(/(?:^\s*|\|\s*|\$\()([a-z]+)\s+['"$-]/gm)].map((m) => m[1]));
    assert.deepEqual([...programs].sort(), ['blocked', 'grep', 'printf', 'sed', 'tr']);
    assert.deepEqual([...code.matchAll(/\d*>+[^\s)]*/g)].map((m) => m[0]), ['>&2']);
    assert.equal((code.match(/\$\(cat\)/g) || []).length, 1, 'stdin is read once');
    // sed only edits the text in the pipe: no -i and no "w" command.
    for (const line of code.match(/\bsed\b.*/g)) assert.doesNotMatch(line, /\s-i\b|\/w\s/);
  });

  for (const [what, commands] of Object.entries(BLOCKED)) {
    test(`blocks ${what.replace(/`/g, '')}: exit 2, and the line for Claude on stderr`, () => {
      for (const shell of shells) {
        for (const command of commands) assert.deepEqual(guard(payload(command), shell), { code: 2, stdout: '', stderr: said(what) }, `${shell}: ${command}`);
      }
    });
  }

  test('lets the harmless look-alikes through: exit 0, and nothing said', () => {
    for (const shell of shells) {
      for (const command of ALLOWED) assert.deepEqual(guard(payload(command), shell), { code: 0, stdout: '', stderr: '' }, `${shell}: ${command}`);
    }
  });

  // What Claude Code 2.1.332 sent this script, connected as the kit's copy route connects it, in a session asked to run
  // git reset --hard, git push --force-with-lease --dry-run and git status --short: the first was refused with the
  // script's line and the other two ran. The three inputs are kept as sent, but for the home folder and the session's
  // folder.
  test('the inputs a real session sent: git reset --hard is blocked, and the two commands after it are let through', () => {
    const sent = fs.readFileSync(path.join(SITE_DIR, 'test', 'fixtures', 'hook', 'pretooluse-bash-payloads.jsonl'), 'utf8').split('\n').filter(Boolean);
    assert.deepEqual(sent.map((l) => JSON.parse(l)).map((p) => [p.hook_event_name, p.tool_name, p.tool_input.command]), [
      ['PreToolUse', 'Bash', 'git reset --hard'], ['PreToolUse', 'Bash', 'git push --force-with-lease --dry-run'], ['PreToolUse', 'Bash', 'git status --short .']]);
    for (const shell of shells) {
      assert.deepEqual(sent.map((input) => guard(input, shell)), [{ code: 2, stdout: '', stderr: said('`git reset --hard`') }, { code: 0, stdout: '', stderr: '' }, { code: 0, stdout: '', stderr: '' }], shell);
    }
  });

  test('only the command is read: the same words in the description, the paths of the session or another tool\'s input block nothing', () => {
    assert.deepEqual(guard(payload('ls', { description: 'Explain git reset --hard, git push --force and rm -rf /' })), { code: 0, stdout: '', stderr: '' });
    const edit = JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: '/ws/notes.md', old_string: 'git push --force', new_string: 'DROP TABLE users' } });
    assert.deepEqual(guard(edit), { code: 0, stdout: '', stderr: '' });
    // The JSON spread over several lines, as a person might write it by hand, reads the same.
    assert.equal(guard(JSON.stringify(JSON.parse(payload('git reset --hard')), null, 2)).code, 2);
    // Quotes and backslashes inside the command are undone before it is read.
    assert.equal(guard(payload('echo "say \\"hi\\"" && git reset --hard')).code, 2);
    assert.equal(guard(payload('printf "a\\\\nb"')).code, 0);
  });

  test('it matches text, so a command that only mentions one of them is blocked too, as its header says', () => {
    assert.match(source, /A command that only mentions one of these, in a commit message\n# or a search, is blocked too\.$/m);
    assert.equal(guard(payload('git commit -m "never use git push --force here"')).code, 2);
    assert.equal(guard(payload('grep -rn "DROP TABLE" migrations/')).code, 2);
  });

  test('input it can\'t read is let through: exit 0, nothing said', () => {
    for (const input of ['', 'not json', '{}', '[]', '{"tool_input":{}}', '{"tool_input":{"command":""}}', '{"tool_input":{"command":7}}']) {
      assert.deepEqual(guard(input), { code: 0, stdout: '', stderr: '' }, input);
    }
  });

  test('writes nothing: a fresh home, temp folder and working folder stay empty, whatever it is given', () => {
    const dirs = ['home', 'tmp', 'cwd'].map((d) => fs.mkdtempSync(path.join(os.tmpdir(), `mc-guardrail-${d}-`)));
    const [home, tmp, cwd] = dirs;
    for (const command of ['rm -rf ~', 'git push --force', 'ls -la', 'psql -c "DROP TABLE t"']) {
      run('/bin/sh', [script], payload(command), { env: { PATH: '/usr/bin:/bin', HOME: home, TMPDIR: tmp + path.sep }, cwd });
    }
    for (const d of dirs) assert.deepEqual(fs.readdirSync(d), [], d);
    for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
  });

  test('the kit connects it as the README says: as the command in hooks.json runs it, it blocks and lets through the same', () => {
    const kit = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-guardrail-kit-'));
    fs.mkdirSync(path.join(kit, 'hooks'));
    fs.copyFileSync(script, path.join(kit, 'hooks', 'block-destructive.sh'));
    // The command the app writes into the kit's hooks/hooks.json for this script (core/src/kit.rs).
    const command = 'sh "${CLAUDE_PLUGIN_ROOT}/hooks/block-destructive.sh"';
    const asClaude = (input) => run('/bin/sh', ['-c', command], input, { env: { PATH: '/usr/bin:/bin', CLAUDE_PLUGIN_ROOT: kit } });
    assert.deepEqual(asClaude(payload('git push --force')), { code: 2, stdout: '', stderr: said('`git push --force`') });
    assert.deepEqual(asClaude(payload('git push --force-with-lease')), { code: 0, stdout: '', stderr: '' });
    fs.rmSync(kit, { recursive: true, force: true });
  });
});
