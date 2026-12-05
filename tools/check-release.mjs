// npm run check:release: proves the .dmg made by `npm run package` and the app inside it (SPEC.md, decision 69).
// One line per check; the exit code is 1 if any fails. The app checked is the copy inside the .dmg, which is
// what people download. Gatekeeper and the staple checks may ask Apple's servers; nothing is uploaded.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { DMG } from './package.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONF = JSON.parse(fs.readFileSync(path.join(REPO, 'app', 'tauri.conf.json'), 'utf8'));
const sh = (cmd, args) => spawnSync(cmd, args, { encoding: 'utf8' });
const both = (r) => `${r.stdout}${r.stderr}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PKG = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8'));

// window-id (as in the app check) tells whether a process has a window on screen.
const windowId = path.join(REPO, 'target', 'probe', 'window-id');
fs.mkdirSync(path.dirname(windowId), { recursive: true });
if (sh('swiftc', ['-O', '-o', windowId, path.join(REPO, 'tools', 'window-id.swift')]).status !== 0) { console.error('could not build window-id'); process.exit(1); }
// How many CoreServicesUIAgent processes, which show Gatekeeper's prompts, have a window on screen.
const promptWindows = () => (sh('pgrep', ['-x', 'CoreServicesUIAgent']).stdout.trim().split('\n').filter(Boolean)
  .filter((pid) => sh(windowId, [pid, '--bounds']).status === 0).length);

/// Runs `exe` with `args`, looking for a window of its own and for a new Gatekeeper prompt every 20 ms until it
/// exits. A run still going after `limit` ms is stopped: a prompt waits for an answer, so the run would never end.
/// `env`, when given, is the run's whole environment.
async function watched(exe, args, limit = 20000, env = undefined) {
  const child = spawn(exe, args, { stdio: ['ignore', 'pipe', 'pipe'], env });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (d) => { stdout += d; });
  child.stderr.on('data', (d) => { stderr += d; });
  let code = null;
  const exited = new Promise((r) => child.on('close', (c, signal) => { code = c ?? signal; r(); }));
  let done = false;
  exited.then(() => { done = true; });
  const prompts = promptWindows();
  const out = { samples: 0, windows: 0, prompts: 0, timedOut: false };
  const start = Date.now();
  while (!done && Date.now() - start < limit) {
    out.samples++;
    if (sh(windowId, [String(child.pid)]).status === 0) out.windows++;
    if (promptWindows() > prompts) out.prompts++;
    await sleep(20);
  }
  if (!done) { out.timedOut = true; child.kill(); }
  await exited;
  // A prompt shown as the run ended.
  await sleep(500);
  if (promptWindows() > prompts) out.prompts++;
  return { ...out, code, stdout, stderr, ms: Date.now() - start };
}

if (!fs.existsSync(DMG)) { console.error(`No .dmg at ${path.relative(REPO, DMG)}. Run: npm run package`); process.exit(1); }

const mount = path.join(REPO, 'target', 'dist', 'check-mount');
fs.mkdirSync(mount, { recursive: true });
const attach = sh('hdiutil', ['attach', '-nobrowse', '-readonly', '-mountpoint', mount, DMG]);
if (attach.status !== 0) { console.error(`The .dmg could not be opened:\n${both(attach)}`); process.exit(1); }

const results = [];
// Details show paths from the repository, never a home folder. A check given as a function returns ok, or
// [ok, detail]; if it throws, it fails with the error, and the checks after it still run and print.
const check = (label, ok, detail = '') => {
  if (typeof ok === 'function') {
    try { [ok, detail = ''] = [ok()].flat(); } catch (e) { [ok, detail] = [false, e.message]; }
  }
  results.push({ label, ok: Boolean(ok), detail: String(detail).replaceAll(`${REPO}/`, '') });
};
try {
  const app = path.join(mount, `${CONF.productName}.app`);
  const exe = path.join(app, 'Contents', 'MacOS', 'chief-of-staff');
  check('the .dmg holds the app and a shortcut to Applications',
    fs.existsSync(exe) && fs.lstatSync(path.join(mount, 'Applications')).isSymbolicLink() && fs.readlinkSync(path.join(mount, 'Applications')) === '/Applications');

  // 1. Signatures, strictly.
  const appSig = sh('codesign', ['--verify', '--deep', '--strict', '--verbose=2', app]);
  check('the app\'s signature verifies (codesign --verify --deep --strict)', appSig.status === 0, appSig.status ? both(appSig).trim().split('\n').pop() : '');
  const dmgSig = sh('codesign', ['--verify', '--strict', '--verbose=2', DMG]);
  check('the .dmg\'s signature verifies (codesign --verify --strict)', dmgSig.status === 0, dmgSig.status ? both(dmgSig).trim().split('\n').pop() : '');

  // 2. Gatekeeper.
  const gkApp = both(sh('spctl', ['--assess', '--type', 'execute', '--verbose=4', app]));
  check('Gatekeeper accepts the app as "Notarized Developer ID"', /accepted/.test(gkApp) && /source=Notarized Developer ID/.test(gkApp), gkApp.trim().split('\n').slice(-1)[0]);
  const gkDmg = both(sh('spctl', ['--assess', '--type', 'open', '--context', 'context:primary-signature', '--verbose=4', DMG]));
  check('Gatekeeper accepts the .dmg as "Notarized Developer ID"', /accepted/.test(gkDmg) && /source=Notarized Developer ID/.test(gkDmg), gkDmg.trim().split('\n').slice(-1)[0]);

  // 3. Staples.
  const stApp = sh('xcrun', ['stapler', 'validate', app]);
  check('the app\'s stapled ticket validates', stApp.status === 0, stApp.status ? both(stApp).trim().split('\n').pop() : '');
  const stDmg = sh('xcrun', ['stapler', 'validate', DMG]);
  check('the .dmg\'s stapled ticket validates', stDmg.status === 0, stDmg.status ? both(stDmg).trim().split('\n').pop() : '');

  // 4. Both chip types.
  const archs = sh('lipo', ['-archs', exe]).stdout.trim().split(/\s+/).sort();
  check('the app holds Apple silicon and Intel code (lipo: arm64, x86_64)', archs.join() === 'arm64,x86_64', archs.join(' '));

  // 5. No home path, no probe and no fixed "today", in any file of the app or the .dmg's contents.
  const files = [];
  const walk = (p) => { const st = fs.lstatSync(p); if (st.isDirectory()) for (const e of fs.readdirSync(p)) walk(path.join(p, e)); else if (st.isFile()) files.push(p); };
  walk(mount);
  const holding = (needle) => files.filter((f) => fs.readFileSync(f).includes(needle)).map((f) => path.relative(mount, f));
  // The folder that holds home folders ("/Users" on a Mac), worked out here so this file doesn't spell it out.
  const homes = `${path.dirname(os.homedir())}/`;
  const home = holding(homes);
  check(`nothing in the app or the .dmg holds "${homes}"`, home.length === 0, home.join(', '));
  const probe = [...holding('MC_PROBE'), ...holding('/__probe/')];
  check('nothing in the app or the .dmg holds the probe', probe.length === 0, probe.join(', '));
  // 0.4.2: "today" can be fixed only by the test server; the app always counts from the real date.
  const fixedToday = holding('MC_TODAY');
  check('nothing in the app or the .dmg holds MC_TODAY, the test server\'s fixed "today"', fixedToday.length === 0, fixedToday.join(', '));

  // 6. Bundle id and minimum macOS, as decided in app/tauri.conf.json.
  const plist = path.join(app, 'Contents', 'Info.plist');
  const read = (key) => sh('/usr/libexec/PlistBuddy', ['-c', `Print :${key}`, plist]).stdout.trim();
  const id = read('CFBundleIdentifier');
  check(`the bundle id is ${CONF.identifier}`, id === CONF.identifier, id);
  const minOs = read('LSMinimumSystemVersion');
  check(`the minimum macOS version is ${CONF.bundle.macOS.minimumSystemVersion}`, minOs === CONF.bundle.macOS.minimumSystemVersion, minOs);
  const version = read('CFBundleShortVersionString');
  check(`Info.plist's version is 0.6.0 (CFBundleShortVersionString), as in tauri.conf.json and package.json`,
    version === '0.6.0' && CONF.version === '0.6.0' && PKG.version === '0.6.0', `${version}; tauri.conf.json ${CONF.version}; package.json ${PKG.version}`);

  // 7. The sample inside: the three book-notes files are placeholders, there is no board.json or notes file, and its
  //    ledger is the repository's (0.3.0).
  const sample = path.join(app, 'Contents', 'Resources', 'sample-workspace');
  check('the sample has the three book-notes files as placeholders', () => {
    const books = JSON.parse(fs.readFileSync(path.join(sample, 'library', 'books.json'), 'utf8'));
    const notes = [...new Set(books.map((b) => b.notes).filter((n) => typeof n === 'string'))];
    const placeholders = notes.filter((n) => fs.existsSync(path.join(sample, n)) && /^# My notes on .*\n\nPlaceholder\./.test(fs.readFileSync(path.join(sample, n), 'utf8')));
    return [notes.length === 3 && placeholders.length === 3, `${placeholders.length} of ${notes.length}`];
  });
  check('the sample has no board.json', !fs.existsSync(path.join(sample, 'board', 'board.json')));
  check('the sample has actions/ledger.json, the same as the repository\'s', () => {
    const shipped = path.join(sample, 'actions', 'ledger.json');
    return fs.existsSync(shipped) && fs.readFileSync(shipped, 'utf8') === fs.readFileSync(path.join(REPO, 'sample-workspace', 'actions', 'ledger.json'), 'utf8');
  });
  check('the sample has no notes/notes.json', !fs.existsSync(path.join(sample, 'notes', 'notes.json')));
  // 8. The sample's coach and five agents, and the weekly brief as the last section of its CLAUDE.md (step 10).
  const AGENTS = ['blind-spot-check.md', 'commitment-tracker.md', 'negotiation-prep.md', 'one-on-one-prep.md', 'risk-radar.md'];
  const agentsDir = path.join(sample, '.claude', 'agents');
  const agents = fs.existsSync(agentsDir) ? fs.readdirSync(agentsDir).filter((f) => f.endsWith('.md')).sort() : [];
  check('the sample has the coach (CLAUDE.md) and five agents in .claude/agents/', fs.existsSync(path.join(sample, 'CLAUDE.md')) && agents.join() === AGENTS.join(), agents.join(', '));
  const coach = fs.existsSync(path.join(sample, 'CLAUDE.md')) ? fs.readFileSync(path.join(sample, 'CLAUDE.md'), 'utf8') : '';
  const heads = [...coach.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
  check('the sample\'s CLAUDE.md ends with the weekly brief, after "When Kevin asks for one of his agents"',
    heads.slice(-2).join('|') === 'When Kevin asks for one of his agents|When Kevin asks for the weekly brief', heads.slice(-2).join(' | '));
  // 9. The sample's transcript to try (0.2.0).
  const TRANSCRIPT = 'transcripts/Riley 1-1 - 20260929.txt';
  check(`the sample has ${TRANSCRIPT}, as in the repository`,
    () => fs.readFileSync(path.join(sample, TRANSCRIPT), 'utf8') === fs.readFileSync(path.join(REPO, 'sample-workspace', TRANSCRIPT), 'utf8'));

  // 10. The starter workspace that File ▸ New Workspace… copies (0.2.0).
  const starter = path.join(app, 'Contents', 'Resources', 'starter-workspace');
  const starterAgentsDir = path.join(starter, '.claude', 'agents');
  check('the starter has the coach (CLAUDE.md), five agents in .claude/agents/ and people.md', () => {
    const found = fs.readdirSync(starterAgentsDir).filter((f) => f.endsWith('.md')).sort();
    return [fs.existsSync(path.join(starter, 'CLAUDE.md')) && fs.existsSync(path.join(starter, 'people.md')) && found.join() === AGENTS.join(), found.join(', ')];
  });
  check('the starter has a README.txt in goals/, meeting-notes/ and transcripts/, and nothing else there', () => {
    const wrong = ['goals', 'meeting-notes', 'transcripts'].filter((d) => fs.readdirSync(path.join(starter, d)).join() !== 'README.txt');
    return [wrong.length === 0, wrong.join(', ')];
  });
  check('the starter has corrections/corrections.json with no entries and no note', () => {
    const text = fs.readFileSync(path.join(starter, 'corrections', 'corrections.json'), 'utf8');
    const log = JSON.parse(text);
    return [Object.keys(log).join() === 'entries' && Array.isArray(log.entries) && log.entries.length === 0, text.trim()];
  });
  check('the starter has no .sample-workspace file', () => fs.existsSync(starter) && !fs.existsSync(path.join(starter, '.sample-workspace')));
  // The sample's people, from its people.md (full names, first names and "Also called"), and its company, from its
  // template (in full and its first word). A surname alone is not looked for: the library names Jim Collins.
  check('the starter names no person or company from the sample, in any file or file name', () => {
    const cells = fs.readFileSync(path.join(sample, 'people.md'), 'utf8').split('\n')
      .filter((l) => l.startsWith('|') && !/^\|\s*(Name|-)/.test(l))
      .flatMap((l) => { const c = l.split('|').map((x) => x.trim()); return [c[1], ...c[4].split(',')]; });
    const company = fs.readFileSync(path.join(sample, 'templates', 'meeting-summary-template.md'), 'utf8').match(/^\*\*Company:\*\* (.+?) \|/m)[1];
    const names = [...new Set([...cells, company].flatMap((n) => [n, n.trim().split(/\s+/)[0]]).map((n) => n.trim()).filter(Boolean))];
    if (names.length < 10) return [false, `only ${names.length} names found in the sample: ${names.join(', ')}`];
    const esc = (n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const hits = [];
    const walkStarter = (d) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const abs = path.join(d, e.name);
        const rel = path.relative(starter, abs);
        const text = e.isDirectory() ? '' : fs.readFileSync(abs, 'utf8');
        for (const n of names) if (new RegExp(`\\b${esc(n)}\\b`, 'i').test(`${rel}\n${text}`)) hits.push(`${rel}: ${n}`);
        if (e.isDirectory()) walkStarter(abs);
      }
    };
    walkStarter(starter);
    return [hits.length === 0, hits.join('; ')];
  });

  // 11. The Help page's text (0.2.0).
  check('the app has help.md, the same as the repository\'s',
    () => fs.readFileSync(path.join(app, 'Contents', 'Resources', 'help.md'), 'utf8') === fs.readFileSync(path.join(REPO, 'help.md'), 'utf8'));

  // 12. The check hook and the review-transcript skill (0.4.0): .claude/settings.json with the one PostToolUse hook,
  //     .claude/hooks/check-summary.sh, and the skill's files, each as in the repository.
  const HOOK_FILES = ['.claude/settings.json', '.claude/hooks/check-summary.sh'];
  for (const [name, shipped] of [['sample', sample], ['starter', starter]]) {
    const source = path.join(REPO, `${name}-workspace`);
    const skill = '.claude/skills/review-transcript';
    check(`the ${name} has .claude/settings.json with the hook, .claude/hooks/check-summary.sh and the review-transcript skill's files, as in the repository`, () => {
      const settings = JSON.parse(fs.readFileSync(path.join(shipped, '.claude', 'settings.json'), 'utf8'));
      const hook = JSON.stringify(settings) === JSON.stringify({ hooks: { PostToolUse: [{ matcher: 'Edit|Write', hooks: [{ type: 'command', command: 'sh "$CLAUDE_PROJECT_DIR/.claude/hooks/check-summary.sh"' }] }] } });
      const skillFiles = fs.readdirSync(path.join(source, skill)).sort();
      const files = [...HOOK_FILES, ...skillFiles.map((f) => `${skill}/${f}`)];
      const differ = files.filter((rel) => !fs.existsSync(path.join(shipped, rel)) || !fs.readFileSync(path.join(shipped, rel)).equals(fs.readFileSync(path.join(source, rel))));
      const extra = [['.claude/hooks', ['check-summary.sh']], [skill, skillFiles]]
        .filter(([d, want]) => fs.readdirSync(path.join(shipped, d)).sort().join() !== want.join()).map(([d]) => `${d}/`);
      return [hook && differ.length === 0 && extra.length === 0 && skillFiles.join() === 'SKILL.md,example.md',
        [hook ? '' : 'settings.json has a different hook', ...differ, ...extra].filter(Boolean).join(', ')];
    });
  }

  // 12b. The starter playbook (0.5.0): the bundled sample and starter each have playbook/ with its five files, as in the
  //      repository, and the check-summary.sh that hands a save under playbook/ (and, 0.6.0, shared/) to the app.
  const PLAYBOOK_FILES = ['CHANGELOG.md', 'hooks/block-destructive.sh', 'rules.md', 'skills/handover-note/SKILL.md', 'skills/incident-summary/SKILL.md'];
  for (const [name, shipped] of [['sample', sample], ['starter', starter]]) {
    check(`the ${name} has the starter playbook: playbook/ with its rules, two skills, one guardrail and changelog, as in the repository, and nothing else there`, () => {
      const found = [];
      const walkPlaybook = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const a = path.join(d, e.name); if (e.isDirectory()) walkPlaybook(a); else found.push(path.relative(path.join(shipped, 'playbook'), a)); } };
      walkPlaybook(path.join(shipped, 'playbook'));
      const differ = PLAYBOOK_FILES.filter((rel) => !fs.existsSync(path.join(shipped, 'playbook', rel))
        || !fs.readFileSync(path.join(shipped, 'playbook', rel)).equals(fs.readFileSync(path.join(REPO, `${name}-workspace`, 'playbook', rel))));
      return [found.sort().join() === PLAYBOOK_FILES.join() && differ.length === 0, `found ${found.sort().join(', ')}${differ.length ? `; differ: ${differ.join(', ')}` : ''}`];
    });
    check(`the ${name}'s check-summary.sh is the updated one: a save under playbook/ or shared/ goes to the app as one under meeting-notes/ does`, () => {
      const text = fs.readFileSync(path.join(shipped, '.claude', 'hooks', 'check-summary.sh'), 'utf8');
      return [text.includes('\n  */meeting-notes/* | */playbook/* | */shared/*) ;;\n') && text === fs.readFileSync(path.join(REPO, `${name}-workspace`, '.claude', 'hooks', 'check-summary.sh'), 'utf8')];
    });
  }

  // 12c. Shared notes (0.6.0): the share-notes and learn-my-voice skills in the bundled sample and starter, as in the
  //      repository; the sample's second transcript, its voice page and its one shared note; and a starter with no
  //      voice page and no shared notes.
  const NEW_SKILLS = ['learn-my-voice', 'share-notes'];
  for (const [name, shipped] of [['sample', sample], ['starter', starter]]) {
    const source = path.join(REPO, `${name}-workspace`);
    check(`the ${name} has three skills: learn-my-voice, review-transcript and share-notes, the two new ones as in the repository`, () => {
      const found = fs.readdirSync(path.join(shipped, '.claude', 'skills')).sort();
      const differ = NEW_SKILLS.filter((s) => fs.readdirSync(path.join(shipped, '.claude', 'skills', s)).join() !== 'SKILL.md'
        || !fs.readFileSync(path.join(shipped, '.claude', 'skills', s, 'SKILL.md')).equals(fs.readFileSync(path.join(source, '.claude', 'skills', s, 'SKILL.md'))));
      return [found.join() === 'learn-my-voice,review-transcript,share-notes' && differ.length === 0, `${found.join(', ')}${differ.length ? `; differ: ${differ.join(', ')}` : ''}`];
    });
    check(`the ${name}'s CLAUDE.md has the standing rule about shared/, as in the repository`, () => {
      const text = fs.readFileSync(path.join(shipped, 'CLAUDE.md'), 'utf8');
      return [/^\d\. shared\/ holds notes written to the other person in a meeting\./m.test(text) && text === fs.readFileSync(path.join(source, 'CLAUDE.md'), 'utf8')];
    });
  }
  const SAMPLE_NOTE = 'shared/2026-09-08_kevin-praveen_1on1.md';
  const SECOND_TRANSCRIPT = 'transcripts/Praveen 1-1 - 20260922.txt';
  check(`the sample has ${SECOND_TRANSCRIPT}, templates/voice.md and ${SAMPLE_NOTE}, each as in the repository, and nothing else in shared/`, () => {
    const differ = [SECOND_TRANSCRIPT, 'templates/voice.md', SAMPLE_NOTE]
      .filter((rel) => !fs.existsSync(path.join(sample, rel)) || !fs.readFileSync(path.join(sample, rel)).equals(fs.readFileSync(path.join(REPO, 'sample-workspace', rel))));
    const inShared = fs.readdirSync(path.join(sample, 'shared')).join();
    return [differ.length === 0 && inShared === path.basename(SAMPLE_NOTE) && fs.readdirSync(path.join(sample, 'transcripts')).length === 2, [...differ, `shared/: ${inShared}`].join(', ')];
  });
  check('the starter has no shared/ folder and no templates/voice.md',
    () => !fs.existsSync(path.join(starter, 'shared')) && fs.readdirSync(path.join(starter, 'templates')).join() === 'meeting-summary-template.md');

  // 13. The notarized app's check (0.4.0 step 1's check, on the release build): a copy of the app quarantined as a
  //     download is, run with --check on its own bundled sample. It must print "Nothing could not be read" and exit 0,
  //     with no window and no Gatekeeper prompt, and leave the sample as it was.
  const quarantined = path.join(REPO, 'target', 'dist', 'check-quarantine');
  fs.rmSync(quarantined, { recursive: true, force: true });
  fs.mkdirSync(quarantined, { recursive: true });
  try {
    const copy = path.join(quarantined, path.basename(app));
    const copied = sh('ditto', [app, copy]);
    const flag = `0083;${Math.floor(Date.now() / 1000).toString(16)};Safari;`;
    const marked = copied.status === 0 && sh('xattr', ['-r', '-w', 'com.apple.quarantine', flag, copy]).status === 0;
    const copyExe = path.join(copy, 'Contents', 'MacOS', 'chief-of-staff');
    const isQuarantined = marked && sh('xattr', ['-p', 'com.apple.quarantine', copyExe]).stdout.trim() === flag;
    const copySample = path.join(copy, 'Contents', 'Resources', 'sample-workspace');
    const sampleFiles = (dir) => { const out = {}; const w = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const a = path.join(d, e.name); if (e.isDirectory()) w(a); else out[path.relative(dir, a)] = fs.readFileSync(a).toString('base64'); } }; w(dir); return out; };
    const before = isQuarantined ? sampleFiles(copySample) : null;
    const run = isQuarantined ? await watched(copyExe, ['--check', copySample]) : null;
    const unchanged = isQuarantined && JSON.stringify(sampleFiles(copySample)) === JSON.stringify(before);
    check('the quarantined release app, run with --check on its bundled sample, exits 0 and prints "Nothing could not be read"',
      isQuarantined && run.code === 0 && run.stdout === 'Nothing could not be read\n' && run.stderr === '',
      isQuarantined ? `exit ${run.code}, stdout ${JSON.stringify(run.stdout.slice(0, 200))}, stderr ${JSON.stringify(run.stderr.slice(0, 200))}` : `the copy could not be quarantined: ${both(copied).trim()}`);
    check('…opens no window, shows no Gatekeeper prompt, ends by itself and changes nothing in the sample',
      isQuarantined && run.windows === 0 && run.prompts === 0 && !run.timedOut && unchanged,
      isQuarantined ? `${run.ms} ms, ${run.samples} samples, ${run.windows} with a window, ${run.prompts} with a prompt${run.timedOut ? ', stopped after 20 s' : ''}${unchanged ? '' : ', the sample changed'}` : 'not run');
  } finally {
    fs.rmSync(quarantined, { recursive: true, force: true });
  }

  // 14. Apple events (0.4.1): the app starts Claude Code in Terminal through osascript, so its Info.plist says why, and
  //     its signature carries the entitlement that lets the hardened runtime send them.
  const appleEvents = read('NSAppleEventsUsageDescription');
  check('Info.plist has NSAppleEventsUsageDescription: "Chief of Staff for Managers opens Terminal in your workspace and starts Claude Code there."',
    appleEvents === 'Chief of Staff for Managers opens Terminal in your workspace and starts Claude Code there.', appleEvents);
  const ent = sh('codesign', ['-d', '--entitlements', '-', '--xml', app]);
  check('codesign shows the com.apple.security.automation.apple-events entitlement, set to true',
    ent.status === 0 && /<key>com\.apple\.security\.automation\.apple-events<\/key>\s*<true\/>/.test(ent.stdout), ent.status ? both(ent).trim() : '');

  // 15. The command line (0.4.1) on the release app: --help and --version print and exit 0, --bogus prints the help on
  //     stderr and exits 2. Each ends by itself with no window and no Gatekeeper prompt, and writes nothing in an
  //     empty home folder.
  const VERSION_LINE = `${CONF.productName} 0.6.0\n`;
  const cliHome = path.join(REPO, 'target', 'dist', 'check-cli-home');
  const cli = async (args) => {
    fs.rmSync(cliHome, { recursive: true, force: true });
    fs.mkdirSync(cliHome, { recursive: true });
    const r = await watched(exe, args, 20000, { PATH: '/usr/bin:/bin', HOME: cliHome });
    r.homeWritten = fs.readdirSync(cliHome).length > 0;
    return r;
  };
  const quiet = (r) => r.windows === 0 && r.prompts === 0 && !r.timedOut && !r.homeWritten;
  const about = (r) => `exit ${r.code}, stdout ${JSON.stringify(r.stdout.slice(0, 80))}, stderr ${JSON.stringify(r.stderr.slice(0, 80))}, ${r.ms} ms, ${r.samples} samples, ${r.windows} with a window, ${r.prompts} with a prompt${r.timedOut ? ', stopped after 20 s' : ''}${r.homeWritten ? ', wrote to its home folder' : ''}`;
  try {
    const help = await cli(['--help']);
    check('the release app with --help exits 0 and prints the help, opening no window',
      help.code === 0 && help.stdout.startsWith(VERSION_LINE) && ['--check', '--file', '--playbook', '--json', '--hook', '--help, -h', '--version'].every((o) => help.stdout.includes(`\n  ${o}`))
      && help.stderr === '' && quiet(help), about(help));
    const version = await cli(['--version']);
    check(`the release app with --version exits 0 and prints "${VERSION_LINE.trim()}", opening no window`,
      version.code === 0 && version.stdout === VERSION_LINE && version.stderr === '' && quiet(version), about(version));
    const bogus = await cli(['--bogus']);
    check('the release app with --bogus exits 2 and prints "Unknown option: --bogus" and the help, opening no window',
      bogus.code === 2 && bogus.stdout === '' && bogus.stderr === `Unknown option: --bogus\n\n${help.stdout}` && quiet(bogus), about(bogus));
    // 17b. The shared notes' check from the command line (0.6.0), on the bundled sample's one note.
    const sharedCheck = await cli(['--check', sample, '--file', SAMPLE_NOTE]);
    check(`the release app with --check <its sample> --file ${SAMPLE_NOTE} exits 0 and prints "Ready to share" and the colleagues the note names, opening no window`,
      sharedCheck.code === 0 && /^Ready to share\nListed, not blocking: it names 3 colleagues who were not in the meeting: [^\n]+\n$/.test(sharedCheck.stdout) && sharedCheck.stderr === '' && quiet(sharedCheck), about(sharedCheck));
    // 18. The team playbook's export check from the command line (0.5.0), on the app's own bundled workspaces.
    const playbookCheck = await cli(['--check', sample, '--playbook']);
    check('the release app with --check <bundled sample> --playbook exits 0 and prints "Ready to export", opening no window',
      playbookCheck.code === 0 && playbookCheck.stdout === 'Ready to export\n' && playbookCheck.stderr === '' && quiet(playbookCheck), about(playbookCheck));
    const starterCheck = await cli(['--check', starter, '--playbook']);
    check('…and the same on its bundled starter',
      starterCheck.code === 0 && starterCheck.stdout === 'Ready to export\n' && starterCheck.stderr === '' && quiet(starterCheck), about(starterCheck));
  } finally {
    fs.rmSync(cliHome, { recursive: true, force: true });
  }

  // 16. The bundled sample's and starter's check-summary.sh is 0.4.1's: it looks in /Applications and ~/Applications for
  //     the first app that is 0.4.0 or later, and with none tells Claude through PostToolUse's additionalContext, exit 0.
  //     A copy of each, with /Applications pointed at an empty folder and HOME at another, is run on a summary's save.
  const hookDir = path.join(REPO, 'target', 'dist', 'check-hook');
  try {
    for (const [name, shipped] of [['sample', sample], ['starter', starter]]) {
      check(`the ${name}'s check-summary.sh is the new one: the first 0.4.0 or later app in /Applications or ~/Applications, and with none a line for Claude on stdout, exit 0`, () => {
        const text = fs.readFileSync(path.join(shipped, '.claude', 'hooks', 'check-summary.sh'), 'utf8');
        const loop = text.includes('for app in "/Applications/Chief of Staff for Managers.app" "$HOME/Applications/Chief of Staff for Managers.app"; do');
        const json = text.includes('{"hookSpecificOutput":{"hookEventName":"PostToolUse","additionalContext":"%s"}}') && !text.includes('>&2');
        fs.rmSync(hookDir, { recursive: true, force: true });
        for (const d of ['system', 'home']) fs.mkdirSync(path.join(hookDir, d), { recursive: true });
        const copy = path.join(hookDir, 'check-summary.sh');
        fs.writeFileSync(copy, text.replace('"/Applications/Chief of Staff for Managers.app"', JSON.stringify(path.join(hookDir, 'system', `${CONF.productName}.app`))));
        const payload = JSON.stringify({ hook_event_name: 'PostToolUse', tool_name: 'Write', tool_input: { file_path: '/ws/meeting-notes/x.md' } });
        const r = spawnSync('/bin/sh', [copy], { input: payload, env: { PATH: '/usr/bin:/bin', HOME: path.join(hookDir, 'home') }, encoding: 'utf8', timeout: 20000 });
        const notInstalled = `${JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: 'Chief of Staff for Managers isn\'t installed, so this summary wasn\'t checked.' } })}\n`;
        const told = r.status === 0 && r.stderr === '' && r.stdout === notInstalled;
        // 0.5.0: a save under playbook/ is passed on too, so with no app it gets the same line; any other save gets none.
        const save = (file) => spawnSync('/bin/sh', [copy], { input: JSON.stringify({ hook_event_name: 'PostToolUse', tool_name: 'Write', tool_input: { file_path: file } }), env: { PATH: '/usr/bin:/bin', HOME: path.join(hookDir, 'home') }, encoding: 'utf8', timeout: 20000 });
        const inPlaybook = save('/ws/playbook/rules.md');
        const elsewhere = save('/ws/people.md');
        const passedOn = inPlaybook.status === 0 && inPlaybook.stdout === notInstalled && elsewhere.status === 0 && elsewhere.stdout === '' && elsewhere.stderr === '';
        return [loop && json && told && passedOn, [loop ? '' : 'no loop over both folders', json ? '' : 'no PostToolUse JSON', told ? '' : `with no app: exit ${r.status}, stdout ${JSON.stringify(r.stdout)}, stderr ${JSON.stringify(r.stderr)}`,
          passedOn ? '' : `a save under playbook/: exit ${inPlaybook.status}, stdout ${JSON.stringify(inPlaybook.stdout)}; elsewhere: exit ${elsewhere.status}, stdout ${JSON.stringify(elsewhere.stdout)}`].filter(Boolean).join('; ')];
      });
    }
    // 17. A pass is said to Claude (0.4.3): the release app, started by the sample's check-summary.sh on a summary in
    //     its bundled sample, exits 0 and prints PostToolUse JSON whose additionalContext says the summary was checked.
    check('the release app, started by the sample\'s check-summary.sh on a summary in its bundled sample, exits 0 and tells Claude it passed: PostToolUse JSON on stdout, nothing on stderr, nothing written', () => {
      const SUMMARY = '2026-09-15_kevin-sam_1on1.md';
      const text = fs.readFileSync(path.join(sample, '.claude', 'hooks', 'check-summary.sh'), 'utf8');
      fs.rmSync(hookDir, { recursive: true, force: true });
      for (const d of ['system', 'home']) fs.mkdirSync(path.join(hookDir, d), { recursive: true });
      fs.symlinkSync(app, path.join(hookDir, 'system', `${CONF.productName}.app`));
      const copy = path.join(hookDir, 'check-summary.sh');
      fs.writeFileSync(copy, text.replace('"/Applications/Chief of Staff for Managers.app"', JSON.stringify(path.join(hookDir, 'system', `${CONF.productName}.app`))));
      const payload = JSON.stringify({ hook_event_name: 'PostToolUse', tool_name: 'Write', cwd: sample, tool_input: { file_path: path.join(sample, 'meeting-notes', SUMMARY) } });
      const r = spawnSync('/bin/sh', [copy], { input: payload, env: { PATH: '/usr/bin:/bin', HOME: path.join(hookDir, 'home') }, encoding: 'utf8', timeout: 20000 });
      const want = `${JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: `${CONF.productName} checked ${SUMMARY}: nothing could not be read.` } })}\n`;
      const wrote = fs.readdirSync(path.join(hookDir, 'home')).length > 0;
      return [r.status === 0 && r.stdout === want && r.stderr === '' && !wrote, `exit ${r.status}, stdout ${JSON.stringify(r.stdout)}, stderr ${JSON.stringify((r.stderr || '').slice(0, 200))}${wrote ? ', wrote to its home folder' : ''}`];
    });
    // 19. The check on a playbook save (0.5.0): the same script hands a save under playbook/ to the release app, which
    //     runs the export check and tells Claude the file is ready to export. With no app, the script says so.
    check('the release app, started by the sample\'s check-summary.sh on a file in its bundled sample\'s playbook/, exits 0 and tells Claude it is ready to export: PostToolUse JSON on stdout, nothing on stderr, nothing written', () => {
      const text = fs.readFileSync(path.join(sample, '.claude', 'hooks', 'check-summary.sh'), 'utf8');
      const said = [];
      let ok = true;
      for (const rel of ['playbook/rules.md', 'playbook/hooks/block-destructive.sh']) {
        fs.rmSync(hookDir, { recursive: true, force: true });
        for (const d of ['system', 'home']) fs.mkdirSync(path.join(hookDir, d), { recursive: true });
        fs.symlinkSync(app, path.join(hookDir, 'system', `${CONF.productName}.app`));
        const copy = path.join(hookDir, 'check-summary.sh');
        fs.writeFileSync(copy, text.replace('"/Applications/Chief of Staff for Managers.app"', JSON.stringify(path.join(hookDir, 'system', `${CONF.productName}.app`))));
        const payload = JSON.stringify({ hook_event_name: 'PostToolUse', tool_name: 'Edit', cwd: sample, tool_input: { file_path: path.join(sample, rel) } });
        const r = spawnSync('/bin/sh', [copy], { input: payload, env: { PATH: '/usr/bin:/bin', HOME: path.join(hookDir, 'home') }, encoding: 'utf8', timeout: 20000 });
        const want = `${JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: `${CONF.productName} checked ${rel}: ready to export.` } })}\n`;
        const wrote = fs.readdirSync(path.join(hookDir, 'home')).length > 0;
        if (!(r.status === 0 && r.stdout === want && r.stderr === '' && !wrote)) ok = false;
        said.push(`${rel}: exit ${r.status}, stdout ${JSON.stringify(r.stdout)}, stderr ${JSON.stringify((r.stderr || '').slice(0, 200))}${wrote ? ', wrote to its home folder' : ''}`);
      }
      return [ok, said.join('; ')];
    });
  } finally {
    fs.rmSync(hookDir, { recursive: true, force: true });
  }

} finally {
  sh('hdiutil', ['detach', mount]);
  fs.rmSync(mount, { recursive: true, force: true });
}

console.log(`check:release: ${path.relative(REPO, DMG)}`);
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.label}${!r.ok && r.detail ? `  (${r.detail})` : ''}`);
const failed = results.filter((r) => !r.ok).length;
console.log(failed ? `${failed} of ${results.length} checks failed.` : `All ${results.length} checks passed.`);
process.exit(failed ? 1 : 0);
