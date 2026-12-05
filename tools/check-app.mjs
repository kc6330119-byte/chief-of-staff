// The app check (SPEC.md, decision 53). Builds the app twice (a probe build that a script can drive, and the
// normal release build), runs a session of reads and saves in the real window, restarts it, and checks:
//   - what changed outside the workspace: only the settings file, holding the folder path and nothing else
//   - what changed inside the workspace: only actions/ledger.json, notes/notes.json, books.json and corrections.json
//   - the app opens on Today; at 1440 and 1100 px Today draws its five tiles and every panel with nothing overflowing and
//     nothing cut off, Team health beside the list at 1440 px and below it at 1100 px; Close on Today closes the item and
//     the row updates in place
//   - Today on the sample as shipped (0.3.0): the five tiles show the sample's values, a filter tile filters the list and
//     a second click clears it, the Week picker changes Completed, the numbers' heading and the reflections, and Your
//     overdue items and 1:1 coverage say "as of" the as-of date with Last week picked, a meeting link's date never
//     breaks at 1440 or 1100 px, the chart
//     draws 6 weeks and 18 points, Search finds Riley among the action items, meetings and people, no private note text
//     or Manager-only note is on the page, and nothing is written; the starter's Today has no errors; screenshots of
//     Today at 1440 and 1100 px and with Last week picked
//   - the sidebar is Today, Meetings, Board, People, Agents, Playbook, Library; at 1440 and 1100 px People, one person's page
//     and Agents (with "Rules learned") are drawn with nothing overflowing and nothing cut off, and People's columns
//     line up whether or not a row has a flag; #/corrections opens
//     Agents at "Rules learned"
//   - Agents shows the coach, every agent file (five in the sample) and every skill; each card's rules start closed behind
//     "Rules (N)", a click opens one card and leaves the others closed, and all are closed again after a page load;
//     screenshots of the page with every card closed and with one open
//   - Export (0.5.0 step 2): on the full playbook the page says "Ready to export" and "Export…" writes the kit to a new
//     folder (the probe build is told where, in place of the save panel) and leaves the workspace as it was; on a
//     playbook the check finds things in, the page lists them by file and "Export…" writes nothing; the File menu
//     has Export Team Playbook…
//   - Playbook (0.5.0): in the sample and in the starter, the page opens on the starter playbook they ship (step 3):
//     version 1.0.0, "Ready to export", the rules, two skills and one guardrail, nothing it could not read; on a copy
//     of the sample with playbook/ taken out it shows the empty state, with its link to Help; on a copy of the sample
//     with the tests' full playbook, at 1440 and 1100 px, it shows
//     the version and its date and the four groups' cards, a guardrail's card says what it blocks, nothing can be pressed
//     or typed in, nothing overflows, and no run writes anything; screenshots of each
//   - Shared notes (0.6.0): on the sample as shipped the September 8 summary says "Shared note: ready", for the one
//     note the sample ships (step 3), and the other five say "No shared note"; on a copy
//     of the sample with the six hand-written notes, at 1440 and 1100 px, each summary has its line, one notice names
//     the note that could not be matched to a meeting, and a meeting's page has its Shared note block: ready with the
//     colleagues to read for, not ready with each finding's line number and the note's own line (the same the command
//     line check prints) and Copy off, none with "Write shared notes in Claude Code", and that button off for a
//     summary whose file name can't be passed to Terminal; View opens the note on its own page with its state, Copy
//     and the link back; Copy hands the app both forms, the formatted text and the note's Markdown byte for byte (the
//     probe build puts them on a pasteboard of its own, never the clipboard, and prints what it held); a copy asked
//     for a note that is not ready, or a start asked for a name the app may not carry, does nothing and the page says
//     so; no private text is on any of these pages and the run writes nothing; screenshots of each. The ready note
//     has an opening line under its four header lines and a closing line after Your goals: View draws each as a
//     paragraph of its own, and Copy hands over both, in both forms
//   - Shared notes, when the window becomes active again (0.6.0, the fixes from the rehearsal): on a copy of the sample,
//     this script writes notes in shared/ the way Claude Code would in Terminal, brings Finder to the front and comes
//     back to the app's window. Each time the app tells the page, and the page reads once: the Meetings list's lines
//     and its notice, a meeting's Shared note block, or the note on View. Every other part of the page is the very
//     same nodes as before, a note half typed under "Since this meeting" keeps its text, the keyboard's focus and its
//     caret, what was on screen stays where it was, a page with no shared-note part reads nothing, every request is
//     a read, and the workspace holds only the changes this script made. This run takes the front of the screen
//     for a few seconds, seven times
//   - Meetings (0.3.2): the warnings are grouped by kind, most first, each with its count, and each group opens to its
//     files; the counts add up to the total in the first line, which is the core's count and Today's last line;
//     a screenshot with every group open
//   - Meetings (0.4.2): the tracked table starts hidden with more than 15 rows and shown otherwise; its Show/Hide button
//     hides and shows the filters, the table and the legend, the count reads "<n> tracked items" while hidden, a filter
//     still works when it is shown, and the choice is kept on coming back at 1100 px; a screenshot with it hidden
//   - the edit button is a pencil in the text colour, a meeting's tables fill their block, and a date in the Meetings
//     table never wraps
//   - no listening port or socket for the app's process, every page loads, the Board shows the action items with
//     no import and opening it writes nothing, moves, Close and Reopen land in the ledger, saves land in the
//     files, an age or an ID in the Meetings table never wraps, at 1440 and 1100 px no card's ID or title is cut off
//     and nothing overflows its column, Close and Reopen put a card at the top, an action item opens in place, the private-notes switch is off after a reload and a restart, web links leave the window, the
//     content security policy blocks anything from elsewhere, and no page shows "Invalid Date"
//   - a summary named with spaces, an apostrophe, an ampersand and an accented letter opens from the Meetings
//     page and from its Board card, and a name that is not a summary shows a plain notice
//   - the Help link in the sidebar foot opens the Help page with its five sections, nothing marked "could not read" and
//     no link out of the app; the File menu has New Workspace… just above Open Sample Workspace… (the Save panel itself is
//     not driven); screenshots of the Help page, the welcome window and the File menu
//   - notes between meetings: a note added on a person's page and one on a meeting's page (with the meeting and its one
//     other attendee filled in) land in notes/notes.json; with the switch off they show as "private note", the switch
//     shows the text and hides it again; the Board card and the Today row of the note's item carry the "1 note" marker
//     and the People row the count, never the text; at 1440 and 1100 px nothing in the notes sections overflows; after
//     a restart the notes are there with the switch off
//
//   - Claude Code actions (0.4.1): Help's two action links and the Agents page's buttons (one per agent, one on the skill,
//     none on the coach) are drawn, and a click on each goes to the app, which would open Terminal in the workspace with
//     its command (the setup only says "already set up" in the sample, which has no "Setting up this workspace");
//     addresses not in the app's list are refused; New Workspace… offers "Set up in Claude Code", which would run the
//     setup in the new folder; the normal build's Info.plist and entitlement for Apple events. The probe
//     build's actions only record what they would do: nothing here runs osascript, opens Terminal or uses the clipboard
//
//   node tools/check-app.mjs            build both, then check
//   node tools/check-app.mjs --no-build check the bundles already built
//
// It touches only this folder and the app's own settings folder, which it puts back as it found it.
// Screenshots and the report go to target/app-check/.
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appBundle, buildApp } from './build-app.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONF = JSON.parse(fs.readFileSync(path.join(REPO, 'app', 'tauri.conf.json'), 'utf8'));
const NAME = CONF.productName;
const ID = CONF.identifier;
const EXE = 'chief-of-staff';
const DATA = path.resolve(REPO, process.env.MC_TEST_DATA || 'sample-workspace');
const OUT = path.join(REPO, 'target', 'app-check');
const WS = path.join(OUT, 'workspace');
const SHOTS = path.join(OUT, 'shots');
const HOME = os.homedir();
const SETTINGS_DIR = path.join(HOME, 'Library', 'Application Support', ID);
const SETTINGS = path.join(SETTINGS_DIR, 'settings.json');
const WRITABLE = ['actions/ledger.json', 'notes/notes.json', 'library/books.json', 'corrections/corrections.json'];
// The two notes between meetings the session adds, each with a word found nowhere else in the workspace.
const NOTE_TEXT = 'Tamarind: checked in the app window.\nA second line, kept as written.';
const MEETING_NOTE = 'Tangelo: added from a meeting page in the app window.';
const appPath = (profile) => appBundle(profile);
const exePath = (profile) => path.join(appPath(profile), 'Contents', 'MacOS', EXE);

const sh = (cmd, args, opts = {}) => spawnSync(cmd, args, { encoding: 'utf8', ...opts });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- build ----------
const timings = {};
function build(label, args) {
  const t = Date.now();
  const res = buildApp(args, { stdio: ['ignore', 'pipe', 'pipe'], identity: null });
  timings[label] = `${((Date.now() - t) / 1000).toFixed(1)} s`;
  if (res.status !== 0) { console.error(res.stdout, res.stderr); process.exit(1); }
}
if (!process.argv.includes('--no-build')) {
  build('probe build (debug)', ['--debug', '--features', 'probe']);
  build('release build', []);
}
const windowId = path.join(REPO, 'target', 'probe', 'window-id');
fs.mkdirSync(path.dirname(windowId), { recursive: true });
if (sh('swiftc', ['-O', '-o', windowId, path.join(REPO, 'tools', 'window-id.swift')]).status !== 0) throw new Error('could not build window-id');

// ---------- the workspace: demo data, the stress cases, and dates that don't exist ----------
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(SHOTS, { recursive: true });
fs.cpSync(DATA, WS, { recursive: true });
fs.rmSync(path.join(WS, 'actions'), { recursive: true, force: true });
fs.rmSync(path.join(WS, 'board'), { recursive: true, force: true });
fs.cpSync(path.join(REPO, 'tools', 'compare-stress'), WS, { recursive: true });
fs.writeFileSync(path.join(WS, '.sample-workspace'), 'Marks this copy as the sample, so the demo badge shows.\n');
const header = (title, date) => `# ${title} | ${date}\n\n**Date:** ${date} | **Duration:** 1m\n**Attendees:** Kevin Collins, Sam Ortiz\n**Company:** Harborline Cloud | **Type:** 1:1\n\n---\n\n`;
fs.writeFileSync(path.join(WS, 'meeting-notes', '2026-10-12_check_1on1.md'), header('Check', 'October 12, 2026')
  + '## Action Items\n\n| # | Action Item | Owner | Status |\n|---|---|---|---|\n\n## Open Items from Earlier Meetings\n\n| From | Item | Owner | Status now |\n|---|---|---|---|\n| Feb 30 | First seen on a date that does not exist | Sam Ortiz | Open |\n');
fs.writeFileSync(path.join(WS, 'meeting-notes', '2026-02-30_check_1on1.md'), header('Check C', 'February 30, 2026') + '## Action Items\n');
// A summary whose file name has spaces, an apostrophe, an ampersand and an accented letter (decision 76). It is the
// newest meeting with a private note, so the private-notes switch checks below run on it too.
const ODD_NAME = "2026-10-13_kevin & sam's café check.md";
const ODD_NOTE = 'Sam asked to keep the café plan quiet until Friday.';
fs.writeFileSync(path.join(WS, 'meeting-notes', ODD_NAME), header('Kevin & Sam: Café check', 'October 13, 2026')
  + '## Action Items\n\n| ID | Action Item | Owner | Due | Due date | Status |\n|---|---|---|---|---|---|\n| A-261013-1 | Book the café for the team lunch | Sam Ortiz | Not set |  | Agreed |\n\n'
  + `## Notes\n\n- **Manager-only note:** ${ODD_NOTE}\n`);
const claude = path.join(WS, 'CLAUDE.md');
fs.writeFileSync(claude, fs.readFileSync(claude, 'utf8').replace(/^Last reviewed:.*$/m, 'Last reviewed: 2026-02-30'));

// ---------- snapshots ----------
function hashTree(root, { skip = [] } = {}) {
  const out = {};
  const walk = (p) => {
    let st;
    try { st = fs.lstatSync(p); } catch { return; }
    const rel = path.relative(root, p) || '.';
    if (skip.some((s) => rel === s || rel.startsWith(`${s}/`))) return;
    if (st.isDirectory()) { out[`${rel}/`] = 'dir'; for (const e of fs.readdirSync(p)) walk(path.join(p, e)); }
    else out[rel] = crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
  };
  walk(root);
  return out;
}
const changed = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).sort();

// Everywhere an app, WebKit or macOS keeps per-app files, under the bundle id, the program name and the app name.
const getconf = (k) => sh('getconf', [k]).stdout.trim();
const L = path.join(HOME, 'Library');
const outsidePlaces = [ID, EXE, NAME].flatMap((n) => [
  `${L}/Application Support/${n}`, `${L}/Caches/${n}`, `${L}/WebKit/${n}`, `${L}/HTTPStorages/${n}`,
  `${L}/HTTPStorages/${n}.binarycookies`, `${L}/Cookies/${n}.binarycookies`, `${L}/Preferences/${n}.plist`,
  `${L}/Saved Application State/${n}.savedState`, `${L}/Logs/${n}`, `${L}/Application Scripts/${n}`, `${L}/Containers/${n}`,
  path.join(getconf('DARWIN_USER_CACHE_DIR'), n), path.join(getconf('DARWIN_USER_TEMP_DIR'), n),
]);
const snapOutside = () => Object.assign({}, ...outsidePlaces.map((p) => Object.fromEntries(Object.entries(hashTree(p)).map(([k, v]) => [path.join(p, k), v]))));
const snapRepo = () => ({ ...hashTree(REPO, { skip: ['target', 'node_modules', '.git'] }), ...Object.fromEntries(Object.entries(hashTree(DATA)).map(([k, v]) => [`demo:${k}`, v])) });

// The settings folder is put back as it was found.
const savedSettings = fs.existsSync(SETTINGS_DIR) ? hashTreeContents(SETTINGS_DIR) : null;
function hashTreeContents(dir) {
  return Object.fromEntries(fs.readdirSync(dir).map((f) => [f, fs.readFileSync(path.join(dir, f))]));
}
fs.rmSync(SETTINGS_DIR, { recursive: true, force: true });

// ---------- run the app ----------
const events = [];
const lsofs = {};
const meetingRequests = [];
const timeline = [];
async function run(profile, label, env, { timeout = 180000, untilWindow = false, onStep = null } = {}) {
  const child = spawn(exePath(profile), [], { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  const lsof = (when) => {
    const all = sh('lsof', ['-nP', '-a', '-p', String(child.pid), '-i']).stdout.trim();
    const listen = sh('lsof', ['-nP', '-a', '-p', String(child.pid), '-iTCP', '-sTCP:LISTEN']).stdout.trim();
    lsofs[`${label} (${when})`] = { sockets: all || 'none', listening: listen || 'none' };
  };
  const screenshot = (name) => {
    const id = sh(windowId, [String(child.pid)]).stdout.trim();
    if (id) sh('screencapture', ['-x', '-o', '-l', id, path.join(SHOTS, `${label}-${name}.png`)]);
  };
  const onLine = (line) => {
    // The File menu's items, as the app built them.
    const menu = line.match(/^\[probe\] file-menu (\[.*\])$/);
    if (menu) events.push({ run: label, what: 'file-menu', data: JSON.parse(menu[1]) });
    // The File menu is open over the window: the open menu's own window, and the screen around the app's windows,
    // then the app is ended.
    if (line === '[probe] file-menu-shown') {
      setTimeout(() => {
        const menuId = sh(windowId, [String(child.pid), '--menu']).stdout.trim();
        if (menuId) sh('screencapture', ['-x', '-o', '-l', menuId, path.join(SHOTS, 'file-menu.png')]);
        const bounds = sh(windowId, [String(child.pid), '--bounds']).stdout.trim();
        if (bounds) sh('screencapture', ['-x', '-R', bounds, path.join(SHOTS, 'file-menu-in-window.png')]);
        child.kill('SIGTERM');
      }, 1500);
    }
    // What the core received for each meeting, exactly as the window sent it.
    // What an action would do (0.4.1), as the probe build's recording runner prints it; an address it refused; and the
    // message after New Workspace…, which the probe build prints instead of showing.
    const action = line.match(/^\[probe\] action (\{.*\})$/);
    if (action) events.push({ run: label, what: 'action', data: JSON.parse(action[1]) });
    const refused = line.match(/^\[probe\] action refused (".*")$/);
    if (refused) events.push({ run: label, what: 'action-refused', data: JSON.parse(refused[1]) });
    const dialog = line.match(/^\[probe\] dialog (\{.*\})$/);
    if (dialog) events.push({ run: label, what: 'dialog', data: JSON.parse(dialog[1]) });
    // An export (0.5.0 step 2): the save panel it would have shown, what it would have said, and how it ended.
    // A copy of a shared note (0.6.0 step 2): what the pasteboard of its own then held, how it ended, and each line
    // the app told the page.
    const put = line.match(/^\[probe\] copy put (\{.*\})$/);
    if (put) events.push({ run: label, what: 'copy-put', data: JSON.parse(put[1]) });
    const copied = line.match(/^\[probe\] copy outcome (".*")$/);
    if (copied) events.push({ run: label, what: 'copy-outcome', data: JSON.parse(copied[1]) });
    const said = line.match(/^\[probe\] said (\{.*\})$/);
    if (said) events.push({ run: label, what: 'said', data: JSON.parse(said[1]) });
    const exported = line.match(/^\[probe\] export (panel|told|warned|outcome) (".*")$/);
    if (exported) events.push({ run: label, what: `export-${exported[1]}`, data: JSON.parse(exported[2]) });
    // The order of things in a run: each time the app said its window became active, each request the core received
    // from the window, and each thing the probe script reported.
    if (line === '[probe] active') timeline.push({ run: label, what: 'active' });
    const req = line.match(/^\[probe\] ([A-Z]+) (\/\S*) -> (\d+)/);
    if (req) timeline.push(req[2].startsWith('/__probe/') ? { run: label, what: 'report', name: req[2].match(/^\/__probe\/([\w-]+)/)?.[1] } : { run: label, what: 'request', method: req[1], target: req[2], status: Number(req[3]) });
    const asked = line.match(/^\[probe\] GET (\/api\/meeting\?\S*) -> (\d+)/);
    if (asked) meetingRequests.push({ run: label, target: asked[1], status: Number(asked[2]) });
    const m = line.match(/^\[probe\] GET \/__probe\/([\w-]+)\?(\S*) -> /);
    if (!m) return;
    const data = JSON.parse(decodeURIComponent(m[2]) || 'null');
    events.push({ run: label, what: m[1], data });
    if (m[1] === 'shot') screenshot(data);
    if (m[1] === 'refresh-step' && onStep) onStep(data, child);
    if (m[1] === 'ready') lsof('pages loaded');
  };
  let buf = '';
  const feed = (d) => { log += d; buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { onLine(buf.slice(0, i)); buf = buf.slice(i + 1); } };
  child.stdout.on('data', feed);
  child.stderr.on('data', feed);
  const exited = new Promise((r) => child.once('exit', r));
  if (untilWindow) {
    for (let i = 0; i < 100 && !sh(windowId, [String(child.pid)]).stdout.trim(); i++) await sleep(150);
    await sleep(2500);
    lsof('window open');
    screenshot('window');
    child.kill('SIGTERM');
  }
  const timer = setTimeout(() => child.kill('SIGKILL'), timeout);
  await exited;
  clearTimeout(timer);
  fs.writeFileSync(path.join(OUT, `${label}.log`), log);
  return log;
}

const probeScript = (mode, privateTexts = []) => {
  const p = path.join(OUT, `probe-${mode}.js`);
  fs.writeFileSync(p, fs.readFileSync(path.join(REPO, 'tools', 'check-app-probe.js'), 'utf8').replace('__MODE__', mode)
    .replace("'__PRIVATE_TEXTS__'", JSON.stringify(privateTexts))
    .replace("'__ODD_NAME__'", JSON.stringify(ODD_NAME))
    .replace("'__NOTE_TEXT__'", JSON.stringify(NOTE_TEXT)).replace("'__MEETING_NOTE__'", JSON.stringify(MEETING_NOTE)));
  return p;
};

const repoBefore = snapRepo();
const wsBefore = hashTree(WS);
const outsideBefore = snapOutside();
// First launch: no settings file, so the welcome window; Choose Folder… "picks" the workspace.
await run('debug', 'welcome', { MC_PROBE: probeScript('welcome'), MC_PROBE_PICK: WS }, { timeout: 60000 });
// The session opens the workspace through the same code as the folder picker, which writes the settings file.
await run('debug', 'session', { MC_PROBE_WORKSPACE: WS, MC_PROBE: probeScript('session') });
// The restart opens the remembered folder from the settings file.
await run('debug', 'restart', { MC_PROBE: probeScript('restart') });
const outsideAfter = snapOutside();
const wsAfter = hashTree(WS);
const settingsText = fs.existsSync(SETTINGS) ? fs.readFileSync(SETTINGS, 'utf8') : null;

// A remembered folder that is gone: the welcome window names it, and Quit ends the app.
const gone = `${WS}-moved-away`;
// The welcome window shows a folder as the window title does: the home folder as "~".
const shownPath = (p) => (p.startsWith(`${HOME}/`) ? `~/${p.slice(HOME.length + 1)}` : p);
const goneSettings = `${JSON.stringify({ workspace: gone }, null, 2)}\n`;
fs.writeFileSync(SETTINGS, goneSettings);
const missingStart = Date.now();
await run('debug', 'missing', { MC_PROBE: probeScript('missing') }, { timeout: 60000 });
const missingResult = { exitedWithin: `${((Date.now() - missingStart) / 1000).toFixed(1)} s`, folderCreated: fs.existsSync(gone), settingsUnchanged: fs.readFileSync(SETTINGS, 'utf8') === goneSettings };
fs.writeFileSync(SETTINGS, settingsText);

// A workspace without books.json and corrections.json, and one where both can't be read.
const wsMissing = `${WS}-without-files`;
const wsUnreadable = `${WS}-unreadable-files`;
for (const [dir, write] of [[wsMissing, null], [wsUnreadable, '{ this is not JSON']]) {
  fs.cpSync(WS, dir, { recursive: true });
  // No ledger, so the visit to the Board in that run shows whether opening it writes one.
  fs.rmSync(path.join(dir, 'actions'), { recursive: true, force: true });
  for (const f of ['library/books.json', 'corrections/corrections.json']) {
    fs.rmSync(path.join(dir, f), { force: true });
    if (write) fs.writeFileSync(path.join(dir, f), write);
  }
}
await run('debug', 'missing-files', { MC_PROBE_WORKSPACE: wsMissing, MC_PROBE: probeScript('missing-files') }, { timeout: 60000 });
await run('debug', 'unreadable-files', { MC_PROBE_WORKSPACE: wsUnreadable, MC_PROBE: probeScript('unreadable-files') }, { timeout: 60000 });
const filesCreated = ['library/books.json', 'corrections/corrections.json'].filter((f) => fs.existsSync(path.join(wsMissing, f)));
const ledgerAfterOpeningBoard = fs.existsSync(path.join(wsMissing, 'actions', 'ledger.json'));
const unreadableKept = ['library/books.json', 'corrections/corrections.json'].every((f) => fs.readFileSync(path.join(wsUnreadable, f), 'utf8') === '{ this is not JSON');

// Today on the sample as shipped, with its ledger and one note between meetings, and on the starter workspace. Each is
// its own copy, and neither run may change it.
const wsBriefing = `${WS}-briefing`;
const wsStarter = `${WS}-starter`;
fs.cpSync(DATA, wsBriefing, { recursive: true });
fs.writeFileSync(path.join(wsBriefing, '.sample-workspace'), 'Marks this copy as the sample, so the demo badge shows.\n');
const BRIEFING_NOTE = 'Kumquat: Sam mentioned it in the hallway, between meetings.';
fs.mkdirSync(path.join(wsBriefing, 'notes'), { recursive: true });
fs.writeFileSync(path.join(wsBriefing, 'notes', 'notes.json'), `${JSON.stringify({ version: 1, notes: [
  { id: 'N-0c0ffee1', date: '2026-09-21', person: 'Sam Torres', meeting: null, item: null, text: BRIEFING_NOTE, created: '2026-09-21T09:00:00.000Z' },
] }, null, 2)}\n`);
fs.cpSync(path.join(REPO, 'starter-workspace'), wsStarter, { recursive: true });
// What may never show on Today: the start of each Manager-only note in the summaries, as the page shows it (no Markdown
// marks), and the note between meetings.
const privateTexts = [BRIEFING_NOTE.slice(0, 30), ...fs.readdirSync(path.join(wsBriefing, 'meeting-notes')).filter((f) => f.endsWith('.md'))
  .flatMap((f) => fs.readFileSync(path.join(wsBriefing, 'meeting-notes', f), 'utf8').split('\n'))
  .map((line) => line.match(/manager-only note:?\**:?\s*(.+)$/i)?.[1]).filter(Boolean)
  .map((t) => t.replace(/[*_`]/g, '').trim().slice(0, 40))];
const briefingBefore = hashTree(wsBriefing);
const starterBefore = hashTree(wsStarter);
await run('debug', 'briefing', { MC_PROBE_WORKSPACE: wsBriefing, MC_PROBE: probeScript('briefing', privateTexts) }, { timeout: 120000 });
await run('debug', 'starter', { MC_PROBE_WORKSPACE: wsStarter, MC_PROBE: probeScript('starter') }, { timeout: 60000 });
const briefingChanged = changed(briefingBefore, hashTree(wsBriefing));
const starterChanged = changed(starterBefore, hashTree(wsStarter));

// The Playbook page on a copy of the sample with its playbook/ taken out: the empty state. The run may not change it.
const wsNoPlaybook = `${WS}-no-playbook`;
fs.cpSync(DATA, wsNoPlaybook, { recursive: true });
fs.writeFileSync(path.join(wsNoPlaybook, '.sample-workspace'), 'Marks this copy as the sample, so the demo badge shows.\n');
fs.rmSync(path.join(wsNoPlaybook, 'playbook'), { recursive: true, force: true });
const noPlaybookBefore = hashTree(wsNoPlaybook);
await run('debug', 'playbook-none', { MC_PROBE_WORKSPACE: wsNoPlaybook, MC_PROBE: probeScript('playbook-none') }, { timeout: 60000 });
const noPlaybookChanged = changed(noPlaybookBefore, hashTree(wsNoPlaybook));

// The Playbook page on a copy of the sample that holds the tests' full playbook (0.5.0). The run may not change it.
const PLAYBOOK_FIXTURE = path.join(REPO, 'test', 'fixtures', 'playbook-full');
const wsPlaybook = `${WS}-playbook`;
fs.cpSync(DATA, wsPlaybook, { recursive: true });
fs.writeFileSync(path.join(wsPlaybook, '.sample-workspace'), 'Marks this copy as the sample, so the demo badge shows.\n');
// The fixture's playbook in place of the one the sample ships (0.5.0 step 3).
fs.rmSync(path.join(wsPlaybook, 'playbook'), { recursive: true, force: true });
fs.cpSync(PLAYBOOK_FIXTURE, wsPlaybook, { recursive: true });
const playbookBefore = hashTree(wsPlaybook);
// "Export…" on that page saves here, in place of the save panel (0.5.0 step 2).
const exportPlace = `${WS}-exports`;
fs.mkdirSync(exportPlace, { recursive: true });
await run('debug', 'playbook', { MC_PROBE_WORKSPACE: wsPlaybook, MC_PROBE: probeScript('playbook'), MC_PROBE_EXPORT: exportPlace }, { timeout: 90000 });
const playbookChanged = changed(playbookBefore, hashTree(wsPlaybook));

// The same playbook with things the export check finds: a name from people.md and an email address in the rules, the
// words "Manager-only" in the changelog, and a link to people.md among the agents. "Export…" may write nothing.
const wsFindings = `${WS}-playbook-findings`;
fs.cpSync(wsPlaybook, wsFindings, { recursive: true });
fs.appendFileSync(path.join(wsFindings, 'playbook', 'rules.md'), '5. Ask Dana before a release.\n6. Send the notes to release-team@example.com.\n');
fs.appendFileSync(path.join(wsFindings, 'playbook', 'CHANGELOG.md'), '- Taken from a Manager-only note.\n');
fs.symlinkSync(path.join(wsFindings, 'people.md'), path.join(wsFindings, 'playbook', 'agents', 'people.md'));
const findingsPlace = `${WS}-exports-findings`;
fs.mkdirSync(findingsPlace, { recursive: true });
const findingsBefore = hashTree(wsFindings);
await run('debug', 'playbook-findings', { MC_PROBE_WORKSPACE: wsFindings, MC_PROBE: probeScript('playbook-findings'), MC_PROBE_EXPORT: findingsPlace }, { timeout: 90000 });
const findingsChanged = changed(findingsBefore, hashTree(wsFindings));

// Shared notes (0.6.0 step 2) on a copy of the sample with the six hand-written notes: one summary is left without a
// note, one note has three lines added that the check finds, one more note names no summary, and one summary has a
// file name that can't be passed to Terminal. The run may not change it. Copy in the probe build uses a pasteboard of
// its own, and "Write shared notes in Claude Code" only records what it would run.
const SHARED = { ready: '2026-09-10_kevin-riley_1on1.md', notReady: '2026-09-08_kevin-praveen_1on1.md', none: '2026-05-05_kevin-sam_1on1.md', unmatched: 'names-nothing.md' };
const SHARED_NOTE = 'Kumquat: Praveen said the pager rota feels unfair since the spring reshuffle, and asked me to keep it between us until Friday.';
const wsShared = `${WS}-shared`;
fs.cpSync(DATA, wsShared, { recursive: true });
fs.writeFileSync(path.join(wsShared, '.sample-workspace'), 'Marks this copy as the sample, so the demo badge shows.\n');
fs.cpSync(path.join(REPO, 'test', 'fixtures', 'shared-sample', 'shared'), path.join(wsShared, 'shared'), { recursive: true });
fs.rmSync(path.join(wsShared, 'shared', SHARED.none));
// The ready note gets an opening line and a closing line (0.6.0), as the share-notes skill now writes them: a
// paragraph between the four header lines and the first section, and one after the last section.
const SHARED_OPENING = 'On the replica rebuild, I said: "a great pick."';
const SHARED_CLOSING = 'See you in two weeks.';
{
  const file = path.join(wsShared, 'shared', SHARED.ready);
  const text = fs.readFileSync(file, 'utf8');
  const under = `**Source:** meeting-notes/${SHARED.ready}\n\n## What we covered\n`;
  if (text.split(under).length !== 2 || !text.endsWith('\n')) throw new Error('the ready note is not in the shape this check adds its two lines to');
  fs.writeFileSync(file, `${text.replace(under, `**Source:** meeting-notes/${SHARED.ready}\n\n${SHARED_OPENING}\n\n## What we covered\n`)}\n${SHARED_CLOSING}\n`);
}
fs.appendFileSync(path.join(wsShared, 'shared', SHARED.notReady),
  '- Praveen has started tuning out repeat alerts.\n- You said the pager rota feels unfair since the spring reshuffle.\n- Manager-only note: do not send this line.\n');
fs.writeFileSync(path.join(wsShared, 'shared', SHARED.unmatched), fs.readFileSync(path.join(wsShared, 'shared', SHARED.ready), 'utf8')
  .replace(`meeting-notes/${SHARED.ready}`, 'meeting-notes/2026-01-01_nobody.md'));
fs.copyFileSync(path.join(WS, 'meeting-notes', ODD_NAME), path.join(wsShared, 'meeting-notes', ODD_NAME));
fs.mkdirSync(path.join(wsShared, 'notes'), { recursive: true });
fs.writeFileSync(path.join(wsShared, 'notes', 'notes.json'), `${JSON.stringify({ version: 1, notes: [
  { id: 'N-0c0ffee1', date: '2026-09-09', person: 'Praveen Iyer', meeting: null, item: null, text: SHARED_NOTE, created: '2026-09-09T09:00:00.000Z' },
] }, null, 2)}\n`);
// What may never show on these pages: the start of each Manager-only note in the summaries, and the note between
// meetings. (The lines added to the note above are the note's own; a finding shows them and nothing around them.)
const sharedPrivateTexts = [SHARED_NOTE.slice(0, 30), ODD_NOTE.slice(0, 30), ...privateTexts.slice(1)];
// What the command line's check says of each note, to hold the window to: the same core, asked another way.
const cliCheck = (name) => {
  const res = sh(exePath('debug'), ['--check', wsShared, '--file', `shared/${name}`], { cwd: os.tmpdir() });
  const out = res.stdout.split('\n');
  const findings = [];
  out.forEach((line, i) => {
    const m = line.match(/^shared\/[^:]+: (line \d+: .*)$/);
    if (m) findings.push({ found: m[1], quote: out[i + 1]?.startsWith('  > ') ? out[i + 1].slice(4) : null });
  });
  return { code: res.status, first: out[0], findings };
};
const sharedBefore = hashTree(wsShared);
const sharedCli = Object.fromEntries(Object.entries(SHARED).filter(([k]) => k !== 'none').map(([k, name]) => [k, cliCheck(name)]));
await run('debug', 'shared', { MC_PROBE_WORKSPACE: wsShared, MC_PROBE: probeScript('shared', sharedPrivateTexts) }, { timeout: 150000 });
const sharedChanged = changed(sharedBefore, hashTree(wsShared));

// The window becomes active again (0.6.0, the fixes from the rehearsal), on a copy of the sample as shipped: one shared
// note, for September 8, ready. At each step the probe script asks for, this writes in shared/ what Claude Code would
// (a note for September 10 and one that names no summary; a note for September 15; a line in September 8's that the
// check finds; or nothing), brings Finder to the front, and comes back to the app the way a click on its Dock icon
// does. The app's own window event then tells the page. Nothing here is the probe's doing but the reporting.
const REFRESH = { sep8: '2026-09-08_kevin-praveen_1on1.md', sep10: '2026-09-10_kevin-riley_1on1.md', sep15: '2026-09-15_kevin-sam_1on1.md', unmatched: 'names-nothing.md' };
const REFRESH_LINE = '- A line added in Terminal, with the mark (suggested).';
const wsRefresh = `${WS}-refresh`;
fs.cpSync(DATA, wsRefresh, { recursive: true });
fs.writeFileSync(path.join(wsRefresh, '.sample-workspace'), 'Marks this copy as the sample, so the demo badge shows.\n');
const refreshNote = (name) => fs.readFileSync(path.join(REPO, 'test', 'fixtures', 'shared-sample', 'shared', name), 'utf8');
const refreshWrites = {
  meetings() {
    fs.writeFileSync(path.join(wsRefresh, 'shared', REFRESH.sep10), refreshNote(REFRESH.sep10));
    fs.writeFileSync(path.join(wsRefresh, 'shared', REFRESH.unmatched), refreshNote(REFRESH.sep10).replace(`meeting-notes/${REFRESH.sep10}`, 'meeting-notes/2026-01-01_nobody.md'));
  },
  meeting() { fs.writeFileSync(path.join(wsRefresh, 'shared', REFRESH.sep15), refreshNote(REFRESH.sep15)); },
  view() { fs.appendFileSync(path.join(wsRefresh, 'shared', REFRESH.sep8), `${REFRESH_LINE}\n`); },
};
const refreshBefore = hashTree(wsRefresh);
const refreshSteps = [];
await run('debug', 'refresh', { MC_PROBE_WORKSPACE: wsRefresh, MC_PROBE: probeScript('refresh') }, {
  timeout: 150000,
  async onStep(step, child) {
    refreshWrites[step]?.();
    const written = changed(refreshBefore, hashTree(wsRefresh)).filter((k) => !k.endsWith('/'));
    sh('open', ['-a', 'Finder']);
    await sleep(1000);
    sh('open', [appPath('debug')]);
    await sleep(300);
    // Coming back is to the app already running, never a second one.
    refreshSteps.push({ step, written, running: sh('pgrep', ['-f', exePath('debug')]).stdout.trim().split('\n').filter(Boolean).map(Number), pid: child.pid });
  },
});
const refreshChanged = changed(refreshBefore, hashTree(wsRefresh)).filter((k) => !k.endsWith('/'));

// The File menu, opened over the Help page, for its screenshot.
await run('debug', 'file-menu', { MC_PROBE_WORKSPACE: WS, MC_PROBE: probeScript('file-menu') }, { timeout: 60000 });

// New Workspace… on the welcome window (0.4.1): the starter is copied to WS-new in place of the Save panel, and "Set up
// in Claude Code" is "clicked". The probe build's recording runner prints what it would run; nothing is run.
const wsNew = `${WS}-new`;
fs.rmSync(SETTINGS, { force: true });
await run('debug', 'new-workspace', { MC_PROBE: probeScript('new-workspace'), MC_PROBE_NEW: wsNew, MC_PROBE_SETUP: '1' }, { timeout: 60000 });
const newWorkspaceChanged = fs.existsSync(wsNew) ? changed(hashTree(path.join(REPO, 'starter-workspace')), hashTree(wsNew)) : null;

// The normal build's welcome window, for the screenshot.
fs.rmSync(SETTINGS, { force: true });
await run('release', 'release-welcome', {}, { untilWindow: true });
fs.writeFileSync(SETTINGS, settingsText);

// The normal build: no probe, opened from the settings file as a person would see it.
await run('release', 'release', {}, { untilWindow: true });
const outsideAfterRelease = snapOutside();
const repoAfter = snapRepo();

// Put the settings folder back.
fs.rmSync(SETTINGS_DIR, { recursive: true, force: true });
if (savedSettings) { fs.mkdirSync(SETTINGS_DIR, { recursive: true }); for (const [f, b] of Object.entries(savedSettings)) fs.writeFileSync(path.join(SETTINGS_DIR, f), b); }

// ---------- results ----------
const ev = (what, run = 'session') => events.filter((e) => e.what === what && e.run === run).map((e) => e.data);
const one = (what, run) => ev(what, run)[0];
const pages = ev('page');
const outsideChanged = changed(outsideBefore, outsideAfter).filter((k) => !k.endsWith('/'));
const outsideDirsCreated = changed(outsideBefore, outsideAfter).filter((k) => k.endsWith('/'));
let settingsValue = null;
try { settingsValue = JSON.parse(settingsText); } catch { /* reported below */ }
const wsChanged = changed(wsBefore, wsAfter).filter((k) => !k.endsWith('/'));
// The refresh run: after each step, up to the probe script's next report, how many times the app said the window was
// active and what the page then asked the core for.
const afterStep = (n) => {
  const all = timeline.filter((t) => t.run === 'refresh');
  const starts = all.map((t, i) => (t.what === 'report' && t.name === 'refresh-step' ? i : -1)).filter((i) => i >= 0);
  if (starts[n] === undefined) return null;
  const rest = all.slice(starts[n] + 1);
  const until = rest.findIndex((t) => t.what === 'report');
  const span = until < 0 ? rest : rest.slice(0, until);
  return { actives: span.filter((t) => t.what === 'active').length, requests: span.filter((t) => t.what === 'request').map((t) => `${t.method} ${decodeURIComponent(t.target)} ${t.status}`) };
};
const REFRESH_STEPS = ['meetings', 'meetings-idle', 'meeting', 'meeting-idle', 'view', 'view-idle', 'board'];
const REFRESH_READS = { meetings: ['GET /api/meetings 200'], meeting: [`GET /api/meeting?file=${REFRESH.sep15} 200`], view: [`GET /api/shared?file=${REFRESH.sep8} 200`], board: [] };
const refreshAfter = REFRESH_STEPS.map((_, i) => afterStep(i));
const refreshLine = (lines, file) => lines?.find((l) => l.file === file);
const refreshed = (what) => one(what, 'refresh');
const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 1;
let savedNotes = [];
try { savedNotes = JSON.parse(fs.readFileSync(path.join(WS, 'notes', 'notes.json'), 'utf8')).notes; } catch { /* reported below */ }
const csp = one('csp');
// The cards the Agents page should show: the coach, then each agent file in name order, then each skill folder's
// SKILL.md in name order, named as the core names them (the name: line, hyphens as spaces, first letter capital).
const cardName = (file, fallback) => {
  const name = fs.readFileSync(file, 'utf8').match(/^---\n[^]*?^name:\s*(.+)$/m)?.[1].trim() || fallback;
  const spaced = name.replace(/[-_]+/g, ' ').trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
};
const skillsDir = path.join(WS, '.claude', 'skills');
const skillNames = (fs.existsSync(skillsDir) ? fs.readdirSync(skillsDir).sort() : [])
  .filter((d) => fs.existsSync(path.join(skillsDir, d, 'SKILL.md'))).map((d) => cardName(path.join(skillsDir, d, 'SKILL.md'), d));
const agentNames = ['Coach', ...fs.readdirSync(path.join(WS, '.claude', 'agents')).filter((f) => f.endsWith('.md')).sort()
  .map((f) => cardName(path.join(WS, '.claude', 'agents', f), f.slice(0, -3))), ...skillNames];
const agentCards = one('agent-cards');
// The check's header has no "Prior context" line, so that field shows "could not read", as on the other check meetings.
const ODD_FIELDS = ['Date: October 13, 2026', 'Duration: 1m', 'Attendees: Kevin Collins, Sam Ortiz', 'Company: Harborline Cloud', 'Type: 1:1', 'Prior context: could not read'];
const verdict = (ok) => (ok ? 'pass' : 'FAIL');
// The folder that holds home folders ("/Users" on a Mac), worked out here so this file doesn't spell it out.
const HOMES = `${path.dirname(os.homedir())}/`;
const homePaths = fs.readFileSync(exePath('release')).toString('latin1').split(HOMES).length - 1;
const lsofClean = Object.values(lsofs).every((l) => l.sockets === 'none' && l.listening === 'none');
const HELP_SECTIONS = ['Getting started', 'Make it your own', 'Everyday use', 'FAQ', 'Troubleshooting'];
const help = one('help');
const fileMenu = one('file-menu');
const shotsTaken = fs.readdirSync(SHOTS);
const briefing = one('briefing', 'briefing');
const starter = one('starter', 'starter');
// Today's layout at 1440 and 1100 px, in the session's workspace and on the sample: the tiles and the six panels, Team
// health beside the list at 1440 and below it at 1100.
const TODAY_PANELS = 'Needs you now,Team health,What went well,What I could do better,This week in numbers,Weekly activity';
const todayLayoutOk = (run) => [1440, 1100].every((w) => ev('today-layout', run).some((x) => Math.abs(x.width - w) <= 1
  && x.tiles === 5 && x.panels.join() === TODAY_PANELS && x.rows > 0 && x.problemCount === 0
  && (w === 1440 ? x.teamBeside : x.teamBelow)));
// The sample's values, as test/briefing.test.js has them.
const SAMPLE_TILES = {
  'due-today': ['Due today', '0', 'Nothing due today'], overdue: ['Overdue', '4', '3 over 30 days'],
  'due-this-week': ['Due this week', '0', 'Next: 3 due Tue, Sep 29'], completed: ['Completed', '2', 'This week · 2 last week'],
  'team-alerts': ['Team alerts', '0', 'No one flagged'],
};
const SAMPLE_OVERDUE = ['A-260505-2', 'A-260505-3', 'A-260505-4', 'A-260915-4'];
// Playbook (0.5.0): the starter playbook the sample and the starter ship, the empty state without one, and the
// fixture's playbook as the page should show it. A guardrail's "Blocks" is its script's "# Blocks:" line, without the
// code marks.
const playbookEmpty = one('playbook-empty', 'playbook-none');
const playbookSample = one('playbook-sample', 'briefing');
const playbookStarter = one('playbook-starter', 'starter');
const shippedBlocks = (ws) => fs.readFileSync(path.join(REPO, ws, 'playbook', 'hooks', 'block-destructive.sh'), 'utf8').match(/^# Blocks: (.*)$/m)[1].replace(/`/g, '');
// The starter playbook as the page shows it: `date` is its changelog's, as the page writes a date.
const shippedOk = (x, ws, date) => !!x && x.page === 'playbook' && x.current === 'playbook' && x.heading === 'Playbook' && !x.error && !x.notice && !x.wide && !x.bad
  && x.version === `Version 1.0.0 · ${date}`
  && x.groups.map((g) => `${g.heading}:${g.cards.length}`).join() === 'Rules:1,Skills:2,Agents:0,Guardrails:1'
  && x.groups.flatMap((g) => g.cards).map((c) => c.name).join() === 'Standing rules,Handover note,Incident summary,Block destructive'
  && x.groups[0].cards[0].rules === 'Rules (3)' && x.groups[1].cards.map((c) => c.rules).join() === 'Rules (5),Rules (7)'
  && x.groups[3].cards[0].fields.Blocks === shippedBlocks(ws) && x.groups[3].cards[0].fields.Tool === 'Bash' && x.groups[3].cards[0].rules === null
  && x.groups.flatMap((g) => g.cards).every((c) => c.fields.Purpose && c.fields['Last reviewed'] && c.rulesOpen !== true)
  // Nothing it could not read, and its one control is the app's "Export…" link, under "Ready to export".
  && x.marks === 0 && x.controls === 1 && x.exportCheck?.ready && !x.exportCheck.blocked && x.exportCheck.files.length === 0
  && x.exportCheck.text === 'Ready to export. The check found nothing that has to stay in this workspace.' && x.exportCheck.button === 'action:export-playbook'
  && x.layout.problemCount === 0;
const playbookFull = ev('playbook-full', 'playbook');
const hooksDir = path.join(PLAYBOOK_FIXTURE, 'playbook', 'hooks');
const fixtureBlocks = fs.readdirSync(hooksDir).filter((f) => f.endsWith('.sh')).sort()
  .map((f) => fs.readFileSync(path.join(hooksDir, f), 'utf8').match(/^# Blocks: (.*)$/m)[1].replace(/`/g, ''));
const playbookFullOk = (x) => !!x && x.page === 'playbook' && x.current === 'playbook' && !x.error && !x.notice && !x.wide && !x.bad
  && x.version === 'Version 1.2.0 · Oct 1, 2026'
  && x.groups.map((g) => `${g.heading}:${g.cards.length}`).join() === 'Rules:1,Skills:2,Agents:1,Guardrails:2'
  && x.groups[0].cards[0].name === 'Standing rules' && x.groups[0].cards[0].rules === 'Rules (4)'
  && x.groups[3].cards.map((c) => c.fields.Blocks).join('|') === fixtureBlocks.join('|') && x.groups[3].cards.every((c) => c.rules === null)
  // In the sample, review age counts to its newest meeting, Sep 22: the two items reviewed on Aug 15 are due.
  && x.groups.flatMap((g) => g.cards).map((c) => c.badge).join() === 'Reviewed,Review due,Reviewed,Reviewed,Reviewed,Review due'
  && x.groups.flatMap((g) => g.cards).every((c) => c.fields.Purpose && c.fields['Last reviewed'] && c.rulesOpen !== true)
  // Its one control is the app's "Export…" link.
  && x.controls === 1 && x.marks === 0
  && x.layout.blocks.join() === 'Rules,Skills,Agents,Guardrails' && x.layout.rows === 10 && x.layout.problemCount === 0;
// The export (0.5.0 step 2). On the full playbook: "Ready to export", and the kit "Export…" wrote. With findings: the
// list by file, and nothing written.
const readyOk = (x) => !!x?.exportCheck && x.exportCheck.ready && !x.exportCheck.blocked && x.exportCheck.shown
  && x.exportCheck.text === 'Ready to export. The check found nothing that has to stay in this workspace.'
  && x.exportCheck.files.length === 0 && x.exportCheck.button === 'action:export-playbook' && x.exportCheck.buttonText === 'Export…'
  && x.exportCheck.belowVersion && x.exportCheck.aboveCards && !x.exportCheck.cutOff;
const FINDINGS = [
  ['playbook/agents/people.md', ['is a link, not a file']],
  ['playbook/CHANGELOG.md', ['line 15: the words "Manager-only"']],
  ['playbook/rules.md', ['line 11: the name "Dana", from people.md', 'line 12: an email address: release-team@example.com']],
];
const playbookFindings = ev('playbook-findings', 'playbook-findings');
const findingsOk = (x) => !!x?.exportCheck && x.exportCheck.blocked && !x.exportCheck.ready && x.exportCheck.shown
  && x.exportCheck.text === 'Not ready to export. The check found 4 things in 3 files. Nothing is exported until they are gone.'
  && JSON.stringify(x.exportCheck.files.map((f) => [f.file, f.found])) === JSON.stringify(FINDINGS)
  && x.exportCheck.button === 'action:export-playbook' && x.exportCheck.belowVersion && x.exportCheck.aboveCards && !x.exportCheck.cutOff
  && !x.error && !x.wide && !x.bad && x.layout.problemCount === 0
  // The link is listed as something that could not be read; the cards for the real files are all there.
  && x.groups.map((g) => `${g.heading}:${g.cards.length}`).join() === 'Rules:1,Skills:2,Agents:1,Guardrails:2';
const KIT_NAME = 'team-playbook-1.2.0';
const kitDir = path.join(exportPlace, KIT_NAME);
const kitFiles = fs.existsSync(kitDir) ? hashTree(kitDir) : {};
const fixtureFiles = hashTree(path.join(PLAYBOOK_FIXTURE, 'playbook'));
const KIT_MADE = ['.claude-plugin/marketplace.json', '.claude-plugin/plugin.json', 'README.md', 'hooks/hooks.json', 'settings-hooks.json'];
const kitList = Object.keys(kitFiles).filter((f) => f !== './' && !f.endsWith('/')).sort();
const kitOk = kitList.length === Object.keys(fixtureFiles).filter((f) => !f.endsWith('/')).length + KIT_MADE.length
  && kitList.every((f) => (KIT_MADE.includes(f) ? !(f in fixtureFiles) : kitFiles[f] === fixtureFiles[f]))
  && fs.readdirSync(exportPlace).join() === KIT_NAME;
const exportTold = one('export-told', 'playbook') || '';
// Actions (0.4.1): what the recording runner printed for each click, and what each should have been: osascript, with the
// workspace folder and the command as its two arguments, and nothing else.
const actionsSeen = one('actions');
// Shared notes (0.6.0 step 2): what the 'shared' run reported, and what it is held to.
const bothWidths = (what, ok) => [1440, 1100].every((w) => ev(what, 'shared').some((x) => Math.abs(x.width - w) <= 1 && ok(x)));
const sharedBlocks = (name, ok) => bothWidths('shared-block', (x) => x.name === name && x.shown && x.aboveArticle && x.cutOff === 0 && !x.wide && x.leaks.length === 0 && x.status === '' && ok(x));
const READY_LINE = 'Shared note: ready';
const SHARED_LINES = [[ODD_NAME, 'No shared note', 'is-none'], ['2026-09-22_dana-kevin_1on1.md', READY_LINE, 'is-ready'], ['2026-09-15_kevin-sam_1on1.md', READY_LINE, 'is-ready'],
  [SHARED.ready, READY_LINE, 'is-ready'], [SHARED.notReady, 'Shared note: not ready · the check found 3 things', 'is-not-ready'],
  ['2026-07-28_kevin-praveen_1on1.md', READY_LINE, 'is-ready'], [SHARED.none, 'No shared note', 'is-none']];
const COLLEAGUES = { ready: 'Before sending, read the lines that name: Praveen Iyer (6 lines), Sam Torres (1 line).',
  notReady: 'Before sending, read the lines that name: Dana Whitfield (1 line), Sam Torres (1 line), Riley Brooks (7 lines).' };
const noteHref = (name) => `#/meetings/shared/${encodeURIComponent(name)}`;
const copyHref = (name) => `action:copy-shared-note:${encodeURIComponent(name)}`;
const controlsAre = (note, expected) => JSON.stringify(note?.controls) === JSON.stringify(expected);
const COPY_OFF = { text: 'Copy', href: null, disabled: true };
const WHY_OFF = 'Copy is off while the check finds anything in the note.';
const sameFindings = (note, cli) => JSON.stringify(note?.findings) === JSON.stringify(cli.findings);
const COPIED = 'Copied. Paste it into a message or a document.';
const NOT_COPIED = 'Nothing was copied. The check found 3 things in this note: fix them in the note, then copy.';
const NAME_NOT_PASSED = "This summary's file name can't be passed to Terminal, so nothing was started.";
const copyPuts = ev('copy-put', 'shared');
const sharedReadyText = fs.readFileSync(path.join(wsShared, 'shared', SHARED.ready), 'utf8');
// What Copy hands over (step 3): the note without its "Source:" line, which names a file in the manager's workspace.
const SHARED_SOURCE_LINE = `**Source:** meeting-notes/${SHARED.ready}\n`;
const sharedCopiedText = sharedReadyText.replace(SHARED_SOURCE_LINE, '');
const sharedViews = (name, ok) => bothWidths('shared-view', (x) => x.name === name && !x.error && !x.bad && x.page === 'meetings' && x.current === 'meetings'
  && x.block?.shown && x.block.cutOff === 0 && !x.block.wide && x.articleWide === 0 && !x.marksLeft && !x.privateSwitch && x.privateMarks === 0 && x.leaks.length === 0 && ok(x));
const SHARED_SHOTS = ['meetings', 'block-ready', 'block-not-ready', 'block-none', 'block-odd-name', 'view-ready', 'view-not-ready']
  .flatMap((n) => [`shared-shared-${n}.png`, `shared-shared-${n}-1100.png`]).concat(['shared-shared-copied.png', 'shared-shared-view-unmatched.png']);
const sameFolder = (a, b) => { try { return fs.realpathSync(a) === fs.realpathSync(b); } catch { return a === b; } };
const ranInTerminal = (plan, action, folder, command) => plan?.action === action && sameFolder(plan.folder, folder) && plan.steps.length === 1
  && plan.steps[0].osascript?.script.startsWith('on run argv\n') && plan.steps[0].osascript.script.includes('quoted form of folderPath')
  && plan.steps[0].osascript.args.length === 2 && sameFolder(plan.steps[0].osascript.args[0], folder) && plan.steps[0].osascript.args[1] === command;
const plans = (run) => ev('action', run);
const AGENT_STEMS = fs.readdirSync(path.join(WS, '.claude', 'agents')).filter((f) => /^[a-z0-9-]+\.md$/.test(f)).sort().map((f) => f.slice(0, -3));
// The Info.plist and the signature of the normal build.
const releasePlist = path.join(appPath('release'), 'Contents', 'Info.plist');
const appleEventsText = sh('/usr/libexec/PlistBuddy', ['-c', 'Print :NSAppleEventsUsageDescription', releasePlist]).stdout.trim();
const entitlements = sh('codesign', ['-d', '--entitlements', '-', '--xml', appPath('release')]).stdout;

const checklist = {
  'no listening port for the app\'s process (lsof)': verdict(lsofClean && Object.keys(lsofs).length >= 3),
  'works with Wi-Fi off': 'needs Kevin (the app opened no socket at all; see lsof)',
  'welcome window: the app name, the two sentences and the four buttons': verdict(
    one('welcome', 'welcome')?.name === NAME && one('welcome', 'welcome')?.text.length === 2
    && one('welcome', 'welcome')?.buttons.join('|') === 'Choose Folder…|New Workspace…|Open Sample…|Quit'),
  'welcome window: the main button is "Open Sample…" on first launch and "Choose Folder…" when the folder is missing': verdict(
    one('welcome', 'welcome')?.primary.join() === 'Open Sample…' && one('welcome', 'welcome')?.focused === 'Open Sample…'
    && one('welcome', 'missing')?.primary.join() === 'Choose Folder…' && one('welcome', 'missing')?.focused === 'Choose Folder…'),
  'welcome window: Choose Folder… opens the workspace and remembers it': verdict(
    !!one('main-after-welcome', 'welcome') && events.some((e) => e.run === 'restart' && e.what === 'ready')),
  'missing folder: the welcome window names it, Quit ends the app, nothing is created': verdict(
    one('welcome', 'missing')?.text.some((t) => t === shownPath(gone)) && one('welcome-click', 'missing') === 'Quit'
    && !missingResult.folderCreated && missingResult.settingsUnchanged),
  'the pages can\'t call the app (no Tauri permissions)': verdict([one('welcome', 'welcome'), one('main-after-welcome', 'welcome'), one('welcome', 'missing')]
    .every((x) => x && (x.appCalls.bridge === false || ['dialog', 'opener', 'fs'].every((k) => x.appCalls[k].startsWith('refused'))))),
  'a workspace without books.json or corrections.json shows a plain notice naming the file, not an error': verdict(
    ['library', 'corrections'].every((p) => {
      const r = one('missing-files', 'missing-files')?.[p];
      return r && !r.error && r.tableShown === false && r.notice?.includes(p === 'library' ? 'library/books.json' : 'corrections/corrections.json');
    })),
  'a books.json or corrections.json that can\'t be read is still an error, and is not overwritten': verdict(
    ['library', 'corrections'].every((p) => /could not read/.test(one('unreadable-files', 'unreadable-files')?.[p]?.error || '')) && unreadableKept),
  'every page loads': verdict(pages.length > 0 && pages.every((p) => !p.error)),
  'the Help link in the sidebar foot opens the Help page: its five sections, nothing marked "could not read", no link out': verdict(
    help?.link === 'Help' && help.hash === '#/help' && help.page === 'help' && help.current === 'page'
    && help.sections.join() === HELP_SECTIONS.join() && help.marks === 0 && !help.error && help.linksOut.length === 0 && !help.wide),
  'Help: "Set up my workspace in Claude Code" and "review a meeting in Claude Code" are links to action:setup and action:review; each click goes to the app, which in the sample (its CLAUDE.md has no "Setting up this workspace") says "This workspace is already set up" and runs nothing, and would run claude "/review-transcript" in Terminal in the workspace, and the page stays': verdict(
    actionsSeen?.helpActions.map((a) => `${a.text}=${a.href}`).join('|') === 'Set up my workspace in Claude Code=action:setup|review a meeting in Claude Code=action:review'
    && actionsSeen.helpStayed.length === 2 && actionsSeen.helpStayed.every(Boolean)
    && !fs.readFileSync(path.join(WS, 'CLAUDE.md'), 'utf8').includes('## Setting up this workspace')
    && plans('session')[0]?.action === 'setup' && sameFolder(plans('session')[0].folder, WS) && plans('session')[0].steps.length === 1
    && /^This workspace is already set up\n/.test(plans('session')[0].steps[0].tell || '')
    && ranInTerminal(plans('session')[1], 'review', WS, 'claude "/review-transcript"')),
  [`Agents: "Ask in Claude Code" on each of the ${AGENT_STEMS.length} agents' cards, "Run in Claude Code" on the review-transcript skill's, none on the coach's or on the share-notes and learn-my-voice skills'; the skill's runs claude "/review-transcript" and risk-radar's claude "Use the risk-radar agent", and the page stays`]: verdict(
    actionsSeen?.cards.length === AGENT_STEMS.length + 1 + skillNames.length && skillNames.length === 3
    && actionsSeen.cards[0].file === 'CLAUDE.md' && actionsSeen.cards[0].buttons.length === 0
    && ['learn-my-voice', 'share-notes'].every((n) => actionsSeen.cards.some((c) => c.file === `.claude/skills/${n}/SKILL.md` && c.buttons.length === 0))
    && AGENT_STEMS.every((n) => actionsSeen.cards.some((c) => c.file === `.claude/agents/${n}.md` && c.buttons.length === 1
      && c.buttons[0].text === 'Ask in Claude Code' && c.buttons[0].href === `action:agent:${n}`))
    && actionsSeen.cards.some((c) => c.file === '.claude/skills/review-transcript/SKILL.md' && c.buttons.length === 1
      && c.buttons[0].text === 'Run in Claude Code' && c.buttons[0].href === 'action:review')
    && actionsSeen.buttonsClicked.join() === 'action:review,action:agent:risk-radar' && actionsSeen.buttonsStayed.every(Boolean)
    && ranInTerminal(plans('session')[2], 'review', WS, 'claude "/review-transcript"') && ranInTerminal(plans('session')[3], 'agent:risk-radar', WS, 'claude "Use the risk-radar agent"')),
  'an action: address that is not one of the app\'s actions does nothing: the app refuses it and the page stays': verdict(
    actionsSeen?.refused.length === 4 && actionsSeen.refusedStayed.every(Boolean)
    && ev('action-refused').join('|') === actionsSeen.refused.join('|') && plans('session').length === 4),
  'New Workspace…: the message offers "Set up in Claude Code"; the click would run claude "Set up my workspace" in Terminal in the new folder, which is the starter, unchanged': verdict(
    one('dialog', 'new-workspace')?.buttons.join('|') === 'Set up in Claude Code|Not Now' && /^Your new workspace is ready\./.test(one('dialog', 'new-workspace').message)
    && plans('new-workspace').length === 1 && ranInTerminal(plans('new-workspace')[0], 'setup', wsNew, 'claude "Set up my workspace"')
    && !!one('new-workspace-open', 'new-workspace') && Array.isArray(newWorkspaceChanged) && newWorkspaceChanged.length === 0),
  'the normal build: Info.plist says why the app sends Apple events to Terminal, and its signature has the apple-events entitlement': verdict(
    appleEventsText === 'Chief of Staff for Managers opens Terminal in your workspace and starts Claude Code there.'
    && /<key>com\.apple\.security\.automation\.apple-events<\/key>\s*<true\/>/.test(entitlements)),
  'the File menu has New Workspace… just above Open Sample Workspace…': verdict(
    fileMenu?.includes('New Workspace…') && fileMenu.indexOf('Open Sample Workspace…') === fileMenu.indexOf('New Workspace…') + 1),
  'the File menu has Export Team Playbook…, between two separators, below Open Sample Workspace…': verdict(
    !!fileMenu && fileMenu.indexOf('Export Team Playbook…') === fileMenu.indexOf('Open Sample Workspace…') + 2
    && fileMenu[fileMenu.indexOf('Export Team Playbook…') - 1] === '' && fileMenu[fileMenu.indexOf('Export Team Playbook…') + 1] === ''),
  'screenshots of the Help page, the welcome window and the File menu': verdict(
    ['session-help.png', 'welcome-welcome.png', 'release-welcome-window.png', 'file-menu.png'].every((f) => shotsTaken.includes(f))),
  'the app opens on Today, the first page in the sidebar': verdict(one('ready')?.page === 'today' && one('ready')?.firstNav === 'today'),
  'the sidebar is Today, Meetings, Board, People, Agents, Playbook, Library': verdict(
    one('ready')?.nav?.join() === 'Today,Meetings,Board,People,Agents,Playbook,Library'),
  'Playbook in the sample: the page opens from the sidebar on the starter playbook the sample ships: version 1.0.0 of Sep 15, 2026, "Ready to export", the standing rules, the two skills and the guardrail with what it blocks, every card "Reviewed" at the sample\'s date, nothing it could not read, and nothing written': verdict(
    fs.existsSync(path.join(DATA, 'playbook', 'rules.md')) && playbookSample?.link === 'Playbook' && playbookSample.hash === '#/playbook'
    && shippedOk(playbookSample, 'sample-workspace', 'Sep 15, 2026')
    && playbookSample.groups.flatMap((g) => g.cards).every((c) => c.badge === 'Reviewed')
    && briefingChanged.length === 0 && shotsTaken.includes('briefing-playbook-sample.png')),
  'Playbook in the starter: the same starter playbook, dated Oct 18, 2026, "Ready to export", nothing it could not read, and nothing written': verdict(
    shippedOk(playbookStarter, 'starter-workspace', 'Oct 18, 2026') && starterChanged.length === 0 && shotsTaken.includes('starter-playbook.png')),
  'Playbook on a copy of the sample with playbook/ taken out: the page opens from the sidebar and shows the empty state: the explanation, the link to Help, no card, no version, nothing to press, no error, and nothing written': verdict(
    !fs.existsSync(path.join(wsNoPlaybook, 'playbook')) && noPlaybookChanged.length === 0 && playbookEmpty?.link === 'Playbook' && playbookEmpty.hash === '#/playbook'
    && playbookEmpty.page === 'playbook' && playbookEmpty.current === 'playbook' && playbookEmpty.heading === 'Playbook'
    && /^There is no playbook\/ folder in this workspace, so there is no team playbook to show\. A playbook is a folder of /.test(playbookEmpty.notice || '')
    && playbookEmpty.noticeShown === true && playbookEmpty.helpLink === '#/help' && playbookEmpty.cards === 0 && playbookEmpty.groups.length === 0
    && playbookEmpty.version === null && playbookEmpty.controls === 0 && playbookEmpty.marks === 0 && !playbookEmpty.error
    && !playbookEmpty.wide && !playbookEmpty.bad && shotsTaken.includes('playbook-none-playbook-empty.png')),
  'Playbook on a full playbook (the tests\' fixture in a copy of the sample) at 1440 px and at 1100 px wide: the version and its date, then Rules, Skills, Agents and Guardrails with their cards, each guardrail says what it blocks, "Review due" counts to the sample\'s date, nothing to press or type in, nothing overflows, nothing is cut off; a click opens one card\'s rules; and nothing is written': verdict(
    [1440, 1100].every((w) => playbookFull.some((x) => Math.abs(x.width - w) <= 1 && playbookFullOk(x)))
    && one('playbook-rules-open', 'playbook')?.opened.join() === 'Standing rules' && one('playbook-rules-open', 'playbook').layout.problemCount === 0
    && playbookChanged.length === 0 && ['playbook-playbook.png', 'playbook-playbook-1100.png', 'playbook-playbook-rules-open.png'].every((f) => shotsTaken.includes(f))),
  'Playbook on the full playbook says "Ready to export" under the version and above the cards, at 1440 px and at 1100 px, with the app\'s Export… link': verdict(
    [1440, 1100].every((w) => playbookFull.some((x) => Math.abs(x.width - w) <= 1 && readyOk(x)))),
  'Playbook on a playbook the check finds things in (a name from people.md, an email address, "Manager-only", a link), at 1440 px and at 1100 px: "Not ready to export" and the findings list, grouped by file, each with its line; the cards are still shown; nothing is cut off': verdict(
    [1440, 1100].every((w) => playbookFindings.some((x) => Math.abs(x.width - w) <= 1 && findingsOk(x)))
    && ['playbook-findings-playbook-findings.png', 'playbook-findings-playbook-findings-1100.png'].every((f) => shotsTaken.includes(f))),
  'Export… on the full playbook (the probe build saves where it is told, in place of the save panel): asks to save team-playbook-1.2.0, writes that new folder with the playbook\'s files byte for byte and the five files the app writes, says where the kit is and what it holds, and leaves the workspace as it was': verdict(
    one('export-panel', 'playbook') === KIT_NAME && one('export-outcome', 'playbook')?.startsWith('Exported(') && kitOk
    && exportTold.startsWith('The team playbook kit is ready\n\n') && exportTold.includes(`${KIT_NAME}\n`)
    && exportTold.endsWith('It holds 4 standing rules, 2 skills, 1 agent and 2 guardrails, with a README.md that says how to install it.')
    && ev('export-warned', 'playbook').length === 0 && one('playbook-export-clicked', 'playbook')?.page === 'playbook' && playbookChanged.length === 0),
  'Export… on the playbook with findings: says it is not ready and what the check found, shows no save panel, writes nothing where it would have saved, and leaves the workspace as it was': verdict(
    one('export-outcome', 'playbook-findings') === 'NotReady(4)' && ev('export-panel', 'playbook-findings').length === 0 && ev('export-told', 'playbook-findings').length === 0
    && (one('export-warned', 'playbook-findings') || '').startsWith('The playbook is not ready to export\n\nNothing was exported. The check found 4 things:')
    && fs.readdirSync(findingsPlace).length === 0 && findingsChanged.length === 0),
  'Meetings on the sample as shipped: the September 8 summary says "Shared note: ready", the other five say "No shared note", and there is no notice': verdict(
    one('shared-sample', 'briefing')?.lines.length === 6 && one('shared-sample', 'briefing').lines.every((l) => l.inside
      && (l.file === SHARED.notReady ? l.text === READY_LINE && l.tone === 'is-ready' : l.text === 'No shared note' && l.tone === 'is-none'))
    && one('shared-sample', 'briefing').lines.filter((l) => l.file === SHARED.notReady).length === 1
    && one('shared-sample', 'briefing').notice === null && !one('shared-sample', 'briefing').error),
  'Meetings with shared notes, at 1440 px and at 1100 px wide: each summary has its one line (none, ready, or not ready with the number the check found), inside its row': verdict(
    bothWidths('shared-lines', (x) => !x.error && !x.wide && x.leaks.length === 0
      && JSON.stringify(x.lines.map((l) => [l.file, l.text, l.tone])) === JSON.stringify(SHARED_LINES) && x.lines.every((l) => l.inside))
    && sharedCli.notReady.first === 'Not ready to share: the check found 3 things' && sharedCli.ready.first === 'Ready to share'),
  'the note whose Source names no summary is listed in one notice, by file name, as could not be matched to a meeting, and opens from there': verdict(
    bothWidths('shared-lines', (x) => x.notice === `1 shared note could not be matched to a meeting. Its “Source:” line names no summary in meeting-notes/: ${SHARED.unmatched}`
      && x.noticeLinks.join() === noteHref(SHARED.unmatched))
    && one('shared-unmatched-view', 'shared')?.hash === `#/meetings/shared/${SHARED.unmatched}` && one('shared-unmatched-view', 'shared').back?.text === '← All meetings'
    && one('shared-unmatched-view', 'shared').block?.tone === 'is-blocked' && !one('shared-unmatched-view', 'shared').error
    && /^This note could not be matched to a meeting/.test(one('shared-unmatched-view', 'shared').block.unmatched || '')
    && controlsAre(one('shared-unmatched-view', 'shared').block.notes[0], [COPY_OFF])
    && sameFindings(one('shared-unmatched-view', 'shared').block.notes[0], sharedCli.unmatched) && sharedCli.unmatched.findings.length === 1),
  'the Shared note block, ready: the state, the colleagues with their line counts, View and Copy': verdict(
    sharedBlocks('ready', (x) => x.tone === 'is-ready' && x.heading === 'Shared note' && x.notes.length === 1
      && x.notes[0].state === `Ready to share. The check found nothing in shared/${SHARED.ready}. · for Riley Brooks` && x.notes[0].findings.length === 0
      && x.notes[0].colleagues === COLLEAGUES.ready
      && controlsAre(x.notes[0], [{ text: 'View', href: noteHref(SHARED.ready), disabled: false }, { text: 'Copy', href: copyHref(SHARED.ready), disabled: false }]))),
  'the Shared note block, not ready: each finding with its line number and the note\'s own line, as the command line check prints them; Copy is off and says why': verdict(
    sharedCli.notReady.code === 1 && sharedCli.notReady.findings.length === 3 && sharedCli.notReady.findings.every((f) => f.quote)
    && sharedBlocks('not-ready', (x) => x.tone === 'is-blocked' && x.notes.length === 1
      && x.notes[0].state === `Not ready to share. The check found 3 things in shared/${SHARED.notReady}. · for Praveen Iyer`
      && sameFindings(x.notes[0], sharedCli.notReady) && x.notes[0].colleagues === COLLEAGUES.notReady
      && controlsAre(x.notes[0], [{ text: 'View', href: noteHref(SHARED.notReady), disabled: false }, COPY_OFF]) && x.notes[0].why === WHY_OFF)),
  'the Shared note block, no note: "No shared note" and the button "Write shared notes in Claude Code"; for a summary whose file name can\'t be passed to Terminal the button is off and the page says why': verdict(
    sharedBlocks('none', (x) => x.tone === 'is-none' && x.notes.length === 1 && /^No shared note\./.test(x.notes[0].state)
      && controlsAre(x.notes[0], [{ text: 'Write shared notes in Claude Code', href: `action:share-notes:${SHARED.none}`, disabled: false }]))
    && sharedBlocks('odd-name', (x) => x.tone === 'is-none' && x.notes.length === 1
      && controlsAre(x.notes[0], [{ text: 'Write shared notes in Claude Code', href: null, disabled: true }])
      && /^This summary’s file name can’t be passed to Terminal/.test(x.notes[0].why || ''))),
  'View opens the note on its own page, formatted, with the state at the top, Copy and the link back to the meeting; a note that is not ready is shown whole with Copy off': verdict(
    sharedViews('ready', (x) => x.hash === `#/meetings/shared/${SHARED.ready}` && x.back?.text === '← Back to the meeting, Sep 10, 2026' && x.back.href === `#/meetings/${SHARED.ready}`
      && x.block.tone === 'is-ready' && x.title === 'Riley & Kevin: 1:1 notes | September 10, 2026' && x.fields.join() === 'For:,From:,Meeting:,Source:' && new Set(x.fieldTops).size === 4
      && x.headings.includes('What we covered') && x.tables > 0 && x.block.notes[0].colleagues === COLLEAGUES.ready
      && controlsAre(x.block.notes[0], [{ text: 'Copy', href: copyHref(SHARED.ready), disabled: false }]))
    && sharedViews('not-ready', (x) => x.hash === `#/meetings/shared/${SHARED.notReady}` && x.back?.href === `#/meetings/${SHARED.notReady}` && x.block.tone === 'is-blocked'
      && sameFindings(x.block.notes[0], sharedCli.notReady) && controlsAre(x.block.notes[0], [COPY_OFF]) && x.block.notes[0].why === WHY_OFF && x.headings.includes('What we covered'))
    && one('shared-view-clicked', 'shared')?.hash === `#/meetings/shared/${SHARED.ready}` && !!one('shared-view-clicked', 'shared').title
    && one('shared-back', 'shared')?.hash === `#/meetings/${SHARED.ready}` && !!one('shared-back', 'shared').heading && one('shared-back', 'shared').block
    && one('shared-no-note', 'shared')?.notice === 'There is no shared note named "nope.md" in shared/.' && !one('shared-no-note', 'shared').error),
  'Copy, on the note\'s page and in the meeting\'s block: the app is handed one item in two forms, the formatted text and the note\'s Markdown byte for byte, each without the note\'s Source line, which View still shows, and the page says "Copied"': verdict(
    copyPuts.length === 2 && copyPuts.every((p) => ['public.html', 'public.utf8-plain-text'].every((t) => p.types.includes(t))
      && sharedReadyText.split(SHARED_SOURCE_LINE).length === 2 && p.plain === sharedCopiedText && !p.plain.includes('Source') && !p.html.includes('Source') && !p.html.includes('meeting-notes/')
      && p.html.startsWith('<meta charset="utf-8"><h1>Riley &amp; Kevin: 1:1 notes | September 10, 2026</h1>')
      && p.html.includes('<strong>For:</strong> Riley Brooks<br><strong>From:</strong> Kevin Collins<br>') && p.html.includes('<table border="1"') && !p.html.includes('class=') && !/\*\*|^## /m.test(p.html))
    && ev('shared-copied', 'shared').length === 2 && ev('shared-copied', 'shared').every((x) => x.status === COPIED && !x.isError)
    && ev('shared-copied', 'shared')[0].hash === `#/meetings/shared/${SHARED.ready}` && ev('shared-copied', 'shared')[1].hash === `#/meetings/${SHARED.ready}`
    && ev('copy-outcome', 'shared').slice(0, 2).join() === 'Copied,Copied'),
  'a copy asked for a note the check finds something in, or for a name that is no note, hands over nothing, and the page says so': verdict(
    ev('copy-outcome', 'shared').join() === 'Copied,Copied,NotReady(3),NoNote' && copyPuts.length === 2
    && ev('shared-copy-refused', 'shared').length === 2 && ev('shared-copy-refused', 'shared')[0].copyLinks === 0
    && ev('shared-copy-refused', 'shared')[0].status === NOT_COPIED && ev('shared-copy-refused', 'shared')[0].isError
    && controlsAre(ev('shared-copy-refused', 'shared')[0].block?.notes[0], [COPY_OFF])
    && ev('shared-copy-refused', 'shared')[1].status === 'Nothing was copied: shared/ has no note by that name.' && ev('shared-copy-refused', 'shared')[1].isError),
  '"Write shared notes in Claude Code" would open Terminal in the workspace with /share-notes and the summary\'s file; the page stays': verdict(
    plans('shared').length === 1 && ranInTerminal(plans('shared')[0], `share-notes:${SHARED.none}`, wsShared, `claude "/share-notes meeting-notes/${SHARED.none}"`)
    && one('shared-write-clicked', 'shared')?.stayed === true && one('shared-write-clicked', 'shared').href === `action:share-notes:${SHARED.none}`),
  'an address that carries any other name (a space, a quote, a semicolon, "$(", a backtick, "..", a name that is no summary) starts nothing; for each one that reaches the app, the page says the name can\'t be passed to Terminal': verdict(
    one('shared-write-refused', 'shared')?.tried.length === 12 && plans('shared').length === 1
    // Each either reached the app, which refused it and said so, or was no address the window would hand over at all.
    && one('shared-write-refused', 'shared').statuses.every((t) => t === NAME_NOT_PASSED || t === '')
    && ev('action-refused', 'shared').length === one('shared-write-refused', 'shared').statuses.filter((t) => t === NAME_NOT_PASSED).length
    && ev('said', 'shared').filter((x) => x.message === NAME_NOT_PASSED && x.ok === false).length === ev('action-refused', 'shared').length
    // The plain ones always reach it: a name that is no summary, "..", a path, and a name with a query.
    && one('shared-write-refused', 'shared').tried.every((href, i) => !/nope\.md$|:\.\.$|\.\.\/meeting-notes|\?x=1$/.test(href) || one('shared-write-refused', 'shared').statuses[i] === NAME_NOT_PASSED)),
  'the shared notes run wrote nothing in the workspace, and no private text was on any of its pages': verdict(
    sharedChanged.length === 0 && ev('shot-refused', 'shared').length === 0 && ev('error', 'shared').length === 0 && ev('done', 'shared').length === 1),
  'screenshots of the Meetings list, each Shared note block and a note\'s own page, at 1440 px and at 1100 px': verdict(SHARED_SHOTS.every((f) => shotsTaken.includes(f))),
  'coming back to the app\'s window: each time, the app tells the page once and the page reads its shared-note parts once (Meetings, a meeting, View) and nothing on the Board; every request of the run is a read; it is the same app, never a second one': verdict(
    ev('refresh-step', 'refresh').join() === REFRESH_STEPS.join() && refreshSteps.length === REFRESH_STEPS.length
    && REFRESH_STEPS.every((step, i) => refreshAfter[i]?.actives === 1 && JSON.stringify(refreshAfter[i].requests) === JSON.stringify(REFRESH_READS[step.split('-')[0]]))
    && timeline.filter((t) => t.run === 'refresh' && t.what === 'request').every((t) => t.method === 'GET')
    && refreshSteps.every((x) => x.running.length === 1 && x.running[0] === x.pid)
    && ev('error', 'refresh').length === 0 && ev('done', 'refresh').length === 1),
  'coming back with new notes in shared/, on Meetings: the summary\'s line and the notice change in place; the list, the tracked table and the heading are the same nodes, and the window is where it was scrolled to': verdict(
    refreshed('refresh-meetings')?.came && refreshed('refresh-meetings').drawn
    && refreshed('refresh-meetings').before.every((l) => (l.file === REFRESH.sep8 ? l.text === READY_LINE : l.text === 'No shared note')) && refreshed('refresh-meetings').beforeNotice === null
    && refreshed('refresh-meetings').lines.length === 6
    && refreshed('refresh-meetings').lines.every((l) => l.inside && l.oneLine && ([REFRESH.sep8, REFRESH.sep10].includes(l.file) ? l.text === READY_LINE && l.tone === 'is-ready' : l.text === 'No shared note' && l.tone === 'is-none'))
    && !!refreshLine(refreshed('refresh-meetings').lines, REFRESH.sep10)
    && refreshed('refresh-meetings').notice === `1 shared note could not be matched to a meeting. Its “Source:” line names no summary in meeting-notes/: ${REFRESH.unmatched}`
    && refreshed('refresh-meetings').kept > 40 && refreshed('refresh-meetings').sameNodes && refreshed('refresh-meetings').sameLines
    && refreshed('refresh-meetings').y > 0 && refreshed('refresh-meetings').yAfter === refreshed('refresh-meetings').y && !refreshed('refresh-meetings').error),
  'coming back with a new note, on a meeting\'s page: the Shared note block alone is drawn again; the summary and "Since this meeting" are the same nodes, and a note half typed there keeps its text, the keyboard\'s focus and its caret, at the same place on screen': verdict(
    refreshed('refresh-meeting')?.came && refreshed('refresh-meeting').drawn
    && refreshed('refresh-meeting').before?.tone === 'is-none' && refreshed('refresh-meeting').block?.tone === 'is-ready'
    && refreshed('refresh-meeting').block.notes[0].state === `Ready to share. The check found nothing in shared/${REFRESH.sep15}. · for Sam Torres`
    && controlsAre(refreshed('refresh-meeting').block.notes[0], [{ text: 'View', href: noteHref(REFRESH.sep15), disabled: false }, { text: 'Copy', href: copyHref(REFRESH.sep15), disabled: false }])
    && refreshed('refresh-meeting').kept > 100 && refreshed('refresh-meeting').sameNodes && refreshed('refresh-meeting').sameBox
    && refreshed('refresh-meeting').value === 'Half a note, typed before going to Terminal' && refreshed('refresh-meeting').focused
    && refreshed('refresh-meeting').caret.join() === '4,4' && refreshed('refresh-meeting').y > 0 && near(refreshed('refresh-meeting').topAfter, refreshed('refresh-meeting').top)),
  'coming back with the note changed, on View: the note and what the check found are drawn again, where the window was scrolled to': verdict(
    refreshed('refresh-view')?.came && refreshed('refresh-view').drawn && refreshed('refresh-view').before?.tone === 'is-ready'
    && refreshed('refresh-view').block?.tone === 'is-blocked' && refreshed('refresh-view').block.notes[0].findings.length === 1
    && refreshed('refresh-view').block.notes[0].findings[0].quote === REFRESH_LINE && controlsAre(refreshed('refresh-view').block.notes[0], [COPY_OFF])
    && refreshed('refresh-view').lines.join() === REFRESH_LINE.slice(2) && !refreshed('refresh-view').error && !refreshed('refresh-view').bad
    && refreshed('refresh-view').y > 0 && refreshed('refresh-view').yAfter === refreshed('refresh-view').y),
  'coming back with nothing new, on Meetings, a meeting, View and the Board: every node of the page is the same one, the half-typed note is as it was, and the window is where it was': verdict(
    ['refresh-meetings-idle', 'refresh-meeting-idle', 'refresh-view-idle', 'refresh-board'].every((w) => refreshed(w)?.came && refreshed(w).sameNodes)
    && ['refresh-meetings-idle', 'refresh-meeting-idle', 'refresh-view-idle'].every((w) => refreshed(w).yAfter === refreshed(w).y)
    && refreshed('refresh-meeting-idle').value === 'Half a note, typed before going to Terminal' && refreshed('refresh-board').kept > 100 && !refreshed('refresh-board').error),
  'the coming-back run left the workspace as this script wrote it: the four notes it changed in shared/, and nothing by the app': verdict(
    JSON.stringify(refreshChanged) === JSON.stringify([REFRESH.sep8, REFRESH.sep10, REFRESH.sep15, REFRESH.unmatched].map((f) => `shared/${f}`).sort())
    && JSON.stringify(refreshSteps.at(-1)?.written) === JSON.stringify(refreshChanged)
    && ['refresh-meetings.png', 'refresh-meeting.png', 'refresh-view.png'].every((f) => shotsTaken.includes(f))),
  'a note with an opening line and a closing line: View draws the opening as a paragraph between the header\'s lines and the first heading and the closing as the last paragraph, each inside the note\'s column; a note without them has neither': verdict(
    sharedViews('ready', (x) => x.opening?.text === SHARED_OPENING && x.opening.shown && x.opening.belowHeader && x.closing?.text === SHARED_CLOSING && x.closing.shown && x.closing.belowLastSection
      && x.headings.join() === 'What we covered,What we decided,Action items,Still open from earlier,Your goals' && x.fields.join() === 'For:,From:,Meeting:,Source:')
    && sharedViews('not-ready', (x) => x.opening === null && x.closing === null)
    && sharedCli.ready.first === 'Ready to share'),
  'Copy hands over the opening line and the closing line in both forms, in their places: the Markdown as written, and the formatted text as two paragraphs': verdict(
    copyPuts.length === 2 && copyPuts.every((p) => p.plain === sharedCopiedText
      && p.plain.includes(`**Meeting:** September 10, 2026\n\n${SHARED_OPENING}\n\n## What we covered\n`) && p.plain.endsWith(`\n\n${SHARED_CLOSING}\n`)
      && p.html.includes('<p>On the replica rebuild, I said: &quot;a great pick.&quot;</p>\n<h2>What we covered</h2>') && p.html.endsWith(`</ul>\n<p>${SHARED_CLOSING}</p>\n`))),
  'pasting a copied note into Mail, Slack, a document and a plain-text field': 'needs Kevin (the check never touches the clipboard: click Copy in the app, then paste)',
  'People, one person\'s page and Agents at 1440 px and at 1100 px wide: drawn, nothing overflows, nothing cut off': verdict(
    ['people', 'person', 'agents'].every((n) => [1440, 1100].every((w) => ev('section-layout').some((x) => x.name === n && Math.abs(x.width - w) <= 1
      && x.rows > 0 && x.problemCount === 0
      && (n !== 'person' || ['They owe', 'You owe them', 'Meetings'].every((h) => x.blocks.includes(h)))
      && (n !== 'agents' || x.blocks.join() === 'Agents and the coach,Rules learned'))))),
  'People at 1440 px and at 1100 px wide: the columns line up down the page, in rows with a flag and rows without': verdict(
    [1440, 1100].every((w) => ev('people-columns').some((x) => Math.abs(x.width - w) <= 1 && x.rows > 1
      && Object.values(x.lefts).every((l) => l.length === 1 && l[0] >= 0)))),
  '#/corrections opens Agents at "Rules learned", with the ids the checks look up': verdict(
    one('corrections-moved')?.page === 'agents' && one('corrections-moved')?.current === 'agents' && one('corrections-moved')?.heading === 'Rules learned'
    && one('corrections-moved')?.scrolled > 0 && one('corrections-moved')?.ids.length === 0
    // At the top of the window, or as far down as the page goes when the section is shorter than the window.
    && (Math.abs(one('corrections-moved')?.rulesTop ?? 999) < 80 || one('corrections-moved')?.scrolled >= one('corrections-moved')?.maxScroll - 1)),
  [`Agents shows the coach, ${agentNames.length - 1 - skillNames.length} agents (five in the sample) and ${skillNames.length} skill${skillNames.length === 1 ? '' : 's'}: ${agentNames.join(', ')}`]: verdict(
    agentCards?.closed.map((c) => c.name).join() === agentNames.join()),
  'Agents: every card\'s rules start closed behind "Rules (N)", N the number of rules': verdict(
    agentCards?.closed.length > 0 && agentCards.closed.every((c) => c.open === false && !c.rulesShown && c.rules > 0 && c.summary === `Rules (${c.rules})`)),
  'Agents: a click opens one card\'s rules and leaves the others closed, a second click closes it, and the control takes the keyboard focus': verdict(
    agentCards?.opened >= 0 && agentCards.focused
    && agentCards.oneOpen.every((c, i) => c.open === (i === agentCards.opened) && c.rulesShown === (i === agentCards.opened))
    && agentCards.closedAgain.every((c) => c.open === false)),
  'Agents: after leaving the page and coming back, every card is closed again': verdict(
    agentCards?.afterReturn.length === agentNames.length && agentCards.afterReturn.every((c) => c.open === false)),
  'Today at 1440 px and at 1100 px wide, in the session\'s workspace and on the sample: the five tiles and every panel are drawn, nothing overflows, nothing is cut off, and Team health is beside the list at 1440 px and below it at 1100 px': verdict(
    todayLayoutOk('session') && todayLayoutOk('briefing')),
  'Today on the sample: the five tiles show the sample\'s values': verdict(
    JSON.stringify(briefing?.tiles) === JSON.stringify(SAMPLE_TILES) && briefing?.rows.length === 7 && /^Good (morning|afternoon|evening), Kevin\.$/.test(briefing?.greeting || '')),
  'Today: the Overdue tile filters the list to its 4 items and is named above it; a second click clears it': verdict(
    briefing?.filtered.rows.slice().sort().join() === SAMPLE_OVERDUE.join() && /^Filtered to Overdue: 4 items of 11\./.test(briefing.filtered.named || '')
    && briefing.filtered.pressed === 'true' && briefing.cleared.rows.join() === briefing.rows.join() && !briefing.cleared.named && briefing.cleared.pressed === 'false'),
  'Today: the Week picker changes Completed, the numbers\' heading and the reflections, and is back on This week on the next visit': verdict(
    briefing?.lastWeek.completed.join('|') === 'Completed|2|Last week · 2 this week' && briefing.lastWeek.heading === 'Last week in numbers'
    && briefing.lastWeek.reflections.length > 0 && briefing.lastWeek.reflections.every(([h, d]) => h === '#/meetings/2026-09-15_kevin-sam_1on1.md' && d === 'Sep 15')
    && briefing.thisWeekReflections.length > 0 && briefing.thisWeekReflections.every(([h, d]) => h === '#/meetings/2026-09-22_dana-kevin_1on1.md' && d === 'Sep 22')
    && briefing.weekAfterReturn === 'this'),
  'Today: with Last week picked, Your overdue items and 1:1 coverage say "as of Sep 22"; with This week, their own lines': verdict(
    briefing?.lastWeek.notes.join('|') === 'as of Sep 22|as of Sep 22'
    && briefing.thisWeekNotes.join('|') === 'items you own, past due|reports met in 14 days'),
  'Today: a meeting link\'s date never breaks ("Sep 15" stays on one line), at 1440 px and at 1100 px wide, in the session\'s workspace and on the sample': verdict(
    ['session', 'briefing'].every((run) => [1440, 1100].every((w) => ev('today-layout', run).some((x) => Math.abs(x.width - w) <= 1
      && x.meetingDates.count > 0 && x.meetingDates.wrapped.length === 0)))),
  'Meetings: the warnings are grouped by kind with their counts, most first, and each group opens to its files; the total is the core\'s and Today\'s': verdict((() => {
    const w = one('meetings-warnings', 'session');
    if (!w?.panel || !w.groups?.length) return false;
    const counts = w.groups.map((g) => g.count);
    return w.total === w.warnings && w.total === w.todayFoot && counts.reduce((a, b) => a + b, 0) === w.total
      && counts.every((c, i) => i === 0 || counts[i - 1] >= c) && new Set(w.groups.map((g) => g.kind)).size === w.groups.length
      && w.groups.every((g) => g.open && g.kind && g.files.length === g.count && g.files.every((f) => f.length > 0));
  })()),
  'Today: the activity chart draws 6 weeks and 18 points, each labelled with its value': verdict(
    briefing?.chart.weeks.join() === 'Aug 17,Aug 24,Aug 31,Sep 7,Sep 14,Sep 21' && briefing.chart.points === 18 && briefing.chart.labelled === 18),
  'Today: Search finds Riley among the action items, the meetings and the people, and Escape clears it': verdict(
    briefing?.search.items.some((t) => t.includes('Riley Brooks')) && briefing.search.meetings.some((t) => t.includes('Riley'))
    && briefing.search.people.some((t) => t.startsWith('Riley Brooks')) && briefing.search.cleared === true),
  'Today: no note text and no Manager-only note on the page, with the list and every reflection opened, in either week': verdict(
    privateTexts.length > 1 && Array.isArray(briefing?.privateThisWeek) && briefing.privateThisWeek.length === 0 && briefing.privateLastWeek.length === 0),
  'Today: opening it, filtering, searching and picking a week wrote nothing (the sample and the starter)': verdict(
    !!briefing && !!starter && briefingChanged.length === 0 && starterChanged.length === 0),
  'the starter\'s Today: the tiles show 0, the list says there is nothing yet and links to Help, and there are no errors': verdict(
    !!starter && !starter.error && !starter.bad && !starter.invalidDate && starter.couldNotRead === 0
    && Object.values(starter.tiles).every((t) => t[1] === '0') && Object.keys(starter.tiles).length === 5
    && /^Nothing yet: there are no meeting summaries\./.test(starter.empty || '') && starter.help === 'Help' && starter.rows === 0 && starter.points === 18),
  'screenshots of Today at 1440 px and 1100 px, and with Last week picked': verdict(
    ['briefing-today.png', 'briefing-today-lower.png', 'briefing-today-1100.png', 'briefing-today-1100-team.png', 'briefing-today-1100-lower.png',
      'briefing-today-last-week.png', 'briefing-today-last-week-lower.png', 'starter-today.png'].every((f) => shotsTaken.includes(f))),
  'Close on Today closes the item; its row stays in place with Reopen, and one line says what happened': verdict(
    one('today-closed')?.column === 'done' && one('today-closed')?.inPlace === true && one('today-closed')?.reopenButton === true
    && /^Closed “/.test(one('today-closed')?.status || '')),
  'the edit button is an SVG pencil in the text colour, on Board cards and in the Library, at both widths': verdict(
    ev('edit-buttons').length === 4 && ev('edit-buttons').every((x) => x.count > 0 && x.notPencil === 0 && x.notTextColour === 0)),
  'a meeting\'s tables fill their block': verdict(ev('meeting-tables').length > 0 && ev('meeting-tables').every((x) => x.notFilling === 0)),
  'Meetings: the tracked table starts hidden with more than 15 rows (shown otherwise); its Show/Hide button, clicked, shows and hides the filters, the table and the legend, keeps the heading, the count and itself, says "<n> tracked items" while hidden, a filter still works when shown, and the choice is kept on coming back': verdict((() => {
    const t = one('tracked-toggle');
    const kept = one('tracked-kept');
    if (!t?.states) return false;
    const ALL = ['tracked-filters', 'tracked-table', 'tracked-legend'];
    const shown = (s) => s.text === 'Hide' && s.expanded === 'true' && s.shown.join() === ALL.join() && new RegExp(`^Showing \\d+ of ${t.rows}$`).test(s.count);
    const hidden = (s) => s.text === 'Show' && s.expanded === 'false' && s.shown.length === 0 && s.count === `${t.rows} tracked items`;
    const order = t.rows > 15 ? [hidden, shown, hidden, shown] : [shown, hidden, shown];
    const firstShown = t.states.find(shown);
    return t.states.length === order.length && t.states.every((s, i) => order[i](s) && s.headingShown && s.buttonShown && s.controls === ALL.join(' '))
      && t.states.slice(1).every((s) => s.focused) && shown(t.end)
      && !!firstShown && /^Showing \d+ of /.test(t.filtered) && t.filtered !== firstShown.count
      && kept?.width === 1100 && kept.text === 'Hide' && kept.tableShown === true && shotsTaken.includes('session-meetings-tracked-hidden.png');
  })()),
  'a date in the Meetings table never wraps, at 1440 px and at 1100 px wide': verdict(
    [1440, 1100].every((w) => ev('date-cells').some((x) => x.width === w && x.count > 0 && x.wrapped.length === 0))),
  'a card moves and the move is saved; a drag into Done closes it': verdict(one('card-moved')?.column === 'doing'
    && one('card-dragged')?.column === 'done' && /^\d{4}-\d{2}-\d{2}$/.test(one('card-dragged')?.closed || '')),
  'Close moves a card to Done with a closed date, and Reopen moves it to To do and clears the date': verdict(
    one('card-closed')?.column === 'done' && /^\d{4}-\d{2}-\d{2}$/.test(one('card-closed')?.closed || '')
    && one('card-reopened')?.column === 'todo' && one('card-reopened')?.closed === null),
  'an age in the Meetings table never wraps': verdict(one('age-cells')?.count > 0 && one('age-cells')?.wrapped.length === 0),
  'an ID in the Meetings table never wraps, at 1440 px and at 1100 px wide': verdict(
    [1440, 1100].every((w) => ev('id-cells').some((x) => x.width === w && x.count > 0 && x.wrapped.length === 0))),
  'at 1440 px and at 1100 px wide, no card\'s ID or title is cut off and nothing overflows its column (suggestions hidden and shown)': verdict(
    ev('board-layout').length === 4 && [1440, 1100].every((w) => ev('board-layout').filter((x) => Math.abs(x.width - w) <= 1).length === 2)
    && ev('board-layout').every((x) => x.columns === 3 && x.cards > 0 && x.problemCount === 0)),
  'Close puts a card at the top of Done, and Reopen at the top of To do': verdict(
    one('card-closed')?.topOfDone === one('card-closed')?.id && one('card-closed')?.doneCards > 1
    && one('card-reopened')?.topOfTodo === one('card-reopened')?.id),
  'an action item opens in place, with no dialog, and its due date and note save from there': verdict(
    one('card-edited')?.inCard === true && one('card-edited')?.dialogOpen === false && one('card-edited')?.focused === 'card-edit-due'
    && one('card-edited')?.openCards === 1 && one('card-edited')?.myDue === '2026-10-30' && one('card-edited')?.note === 'Checked in the app window.'
    && one('card-edited')?.closedAfterSave === true),
  'a book and a correction save': verdict(one('book-saved')?.status === 'Book added.' && one('correction-saved')?.status === 'Entry added.'),
  'the private-notes switch is off after a reload and after a restart': verdict(
    one('switch-on-load')?.on === false && one('switch-turned-on')?.on === true && one('switch-turned-on')?.privateNotesShown > 0
    && one('switch-after-reload')?.on === false && one('switch-after-reload')?.privateNotesShown === 0
    && one('switch-after-restart', 'restart')?.on === false && one('switch-after-restart', 'restart')?.privateNotesShown === 0),
  'a summary named with spaces, an apostrophe, an ampersand and an accented letter opens from the Meetings page and from its Board card, with its header fields and its private note hidden': verdict(
    [one('odd-meeting'), one('odd-meeting-from-board')].every((v) => v && !v.error && v.hash === `#/meetings/${ODD_NAME}`
      && v.heading === 'Kevin & Sam: Café check | October 13, 2026' && v.fields.join('|') === ODD_FIELDS.join('|')
      && v.on === false && v.privateNotesShown === 0 && v.privateStatus === '1 private note hidden')
    && one('odd-meeting').listed && one('odd-meeting-from-board').cards > 0
    && meetingRequests.some((r) => r.status === 200 && new URLSearchParams(r.target.split('?')[1]).get('file') === ODD_NAME)),
  'adding a note on a person\'s page saves it to notes/notes.json with its meeting and item; with the switch off it shows as "private note" and the box is empty again': verdict(
    one('note-added-person')?.status === 'Note added.' && one('note-added-person').rows >= 1 && one('note-added-person').privateLabel
    && one('note-added-person').textOnPage === false && one('note-added-person').boxEmpty
    && savedNotes.some((n) => n.person === one('note-added-person').person && n.item === one('note-added-person').item
      && n.meeting === (one('note-added-person').meeting || null) && n.text === NOTE_TEXT)),
  'adding a note on a meeting\'s page: the meeting and its one other attendee are filled in, and the note shows as "private note"': verdict(
    one('note-added-meeting')?.status === 'Note added.' && one('note-added-meeting').prefilled === one('note-added-meeting').person
    && one('note-added-meeting').privateLabel && one('note-added-meeting').textOnPage === false
    && savedNotes.some((n) => n.meeting === one('note-added-meeting').file && n.person === one('note-added-meeting').person && n.text === MEETING_NOTE)),
  'the switch shows a note\'s text with its line breaks, and hides it again': verdict(
    one('note-switch-on')?.on === true && one('note-switch-on').textAsWritten === true && one('note-switch-on').editButtons > 0
    && one('note-switch-off')?.on === false && one('note-switch-off').privateLabel && one('note-switch-off').textOnPage === false
    && one('note-switch-off').editButtons === 0),
  'the markers: "1 note" on the item\'s Board card and Today row, linking to the person\'s page, and the count on the People row, never the text': verdict(
    ['note-marker-board', 'note-marker-today'].every((w) => one(w)?.found && one(w).text === '1 note'
      && one(w).href === `#/people/${encodeURIComponent(one('note-added-person')?.person || '')}` && one(w).holdsText === false)
    && /^\d+ notes? since the last meeting$/.test(one('note-count-people')?.text || '') && one('note-count-people').pageHoldsText === false),
  'the notes sections on a person\'s page and a meeting\'s page at 1440 px and at 1100 px wide, a card and a Today row with a marker: nothing overflows, nothing cut off': verdict(
    ['person-notes', 'meeting-notes'].every((n) => [1440, 1100].every((w) => ev('section-layout').some((x) => x.name === n && Math.abs(x.width - w) <= 1
      && x.rows > 0 && x.problemCount === 0 && x.blocks.includes(n === 'person-notes' ? 'Notes between meetings' : 'Since this meeting'))))
    && one('board-layout-notes')?.problemCount === 0 && one('today-layout-notes')?.problemCount === 0),
  'after a restart the notes are still there, with the switch off and their text hidden': verdict(
    one('notes-after-restart', 'restart')?.rows > 0 && one('notes-after-restart', 'restart').privateLabels === one('notes-after-restart', 'restart').rows
    && one('notes-after-restart', 'restart').on === false && one('notes-after-restart', 'restart').textOnPage === false),
  'a name that is not a summary shows a plain notice naming it and the link back, not an error': verdict(
    ev('no-summary').length === 2 && ev('no-summary').every((v) => !v.error && v.notice === `There is no summary named "${v.name}" in meeting-notes/.`
      && v.backLink === '← All meetings')),
  'external links open in the browser and not in the app window': verdict(one('external-link')?.stayed === true && one('external-window-open')?.stayed === true),
  'an impossible date never shows "Invalid Date"': verdict(pages.length > 0 && pages.every((p) => !p.invalidDate)),
  'the Board shows the action items in To do with no import, and opening it writes nothing': verdict(
    one('board-open')?.cards > 0 && one('board-open')?.todo === one('board-open')?.cards && one('board-open')?.importButton === false
    && one('missing-files', 'missing-files')?.board?.cards > 0 && !one('missing-files', 'missing-files')?.board?.error && !ledgerAfterOpeningBoard),
  'the sample workspace ships without board.json or notes/notes.json, and with its actions/ledger.json': verdict(
    ['board/board.json', 'notes/notes.json'].every((f) => !fs.existsSync(path.join(REPO, 'sample-workspace', f))
      && !fs.existsSync(path.join(appPath('release'), 'Contents', 'Resources', 'sample-workspace', f)))
    && fs.existsSync(path.join(REPO, 'sample-workspace', 'actions', 'ledger.json'))
    && fs.existsSync(path.join(appPath('release'), 'Contents', 'Resources', 'sample-workspace', 'actions', 'ledger.json'))
    && fs.readFileSync(path.join(appPath('release'), 'Contents', 'Resources', 'sample-workspace', 'actions', 'ledger.json'), 'utf8')
      === fs.readFileSync(path.join(REPO, 'sample-workspace', 'actions', 'ledger.json'), 'utf8')),
  'only the settings file changed outside the workspace, holding the folder path and nothing else': verdict(
    outsideChanged.length === 1 && outsideChanged[0] === SETTINGS
    && settingsValue && Object.keys(settingsValue).join() === 'workspace' && settingsValue.workspace === WS),
  'no screenshot shows a private note': verdict(ev('shot-refused').length === 0 && !fs.readdirSync(SHOTS).some((f) => /private/i.test(f))),
  'only the four allowed files changed in the workspace, and the session created notes/notes.json': verdict(
    wsChanged.every((f) => WRITABLE.includes(f)) && wsChanged.includes('notes/notes.json') && savedNotes.length === 2),
  'the content security policy blocks other origins and inline scripts': verdict(csp && !csp.inlineScriptRan && csp.violations.length >= 3),
  [`the release binary contains no "${HOMES}"`]: verdict(homePaths === 0),
  'the repository and the sample workspace are unchanged': verdict(changed(repoBefore, repoAfter).length === 0),
};

const report = {
  app: NAME, bundleId: ID, timings,
  homePathsInReleaseBinary: homePaths,
  binaryBytes: fs.statSync(exePath('release')).size,
  bundleSize: Object.fromEntries(['debug', 'release'].map((p) => [p, sh('du', ['-sh', appPath(p)]).stdout.split('\t')[0]])),
  checklist,
  details: {
    errors: events.filter((e) => e.what === 'error'),
    pages: pages.map((p) => `${p.name}: ${p.error ? `ERROR ${p.error}` : 'ok'}${p.invalidDate ? ' INVALID DATE' : ''} (could not read ×${p.couldNotRead}, demo badge ${p.demoBadge ? 'on' : 'off'}, title "${p.title}")`),
    welcome: { firstLaunch: one('welcome', 'welcome'), afterChoose: one('main-after-welcome', 'welcome'), missing: one('welcome', 'missing'), missingResult },
    help,
    actions: { clicks: actionsSeen, plans: plans('session'), refused: ev('action-refused'), newWorkspace: { dialog: one('dialog', 'new-workspace'), plans: plans('new-workspace'), changed: newWorkspaceChanged },
      releaseInfoPlist: appleEventsText, releaseEntitlements: entitlements },
    fileMenu,
    boardOpen: one('board-open'),
    ageCells: one('age-cells'),
    idCells: ev('id-cells'),
    dateCells: ev('date-cells'),
    todayLayout: ev('today-layout'),
    todayOnTheSample: { ...briefing, layout: ev('today-layout', 'briefing'), workspaceChanged: briefingChanged, privateTextsLookedFor: privateTexts.length },
    todayOnTheStarter: { ...starter, workspaceChanged: starterChanged },
    playbook: { inTheSample: playbookSample, inTheStarter: playbookStarter, withNoPlaybook: { ...playbookEmpty, workspaceChanged: noPlaybookChanged }, full: playbookFull, rulesOpen: one('playbook-rules-open', 'playbook'), workspaceChanged: playbookChanged },
    playbookExport: {
      findings: playbookFindings, findingsWorkspaceChanged: findingsChanged, kit: kitList, kitOk,
      panel: one('export-panel', 'playbook'), told: exportTold, outcome: one('export-outcome', 'playbook'),
      withFindings: { outcome: one('export-outcome', 'playbook-findings'), warned: one('export-warned', 'playbook-findings'), written: fs.readdirSync(findingsPlace) },
    },
    sharedNotes: {
      onTheSample: one('shared-sample', 'briefing'), lines: ev('shared-lines', 'shared'), blocks: ev('shared-block', 'shared'), views: ev('shared-view', 'shared'),
      viewClicked: one('shared-view-clicked', 'shared'), back: one('shared-back', 'shared'), unmatched: one('shared-unmatched-view', 'shared'), noNote: one('shared-no-note', 'shared'),
      commandLine: sharedCli,
      copy: { puts: copyPuts.map((p) => ({ types: p.types, htmlBytes: p.html?.length ?? null, htmlStart: p.html?.slice(0, 160) ?? null, plainIsTheFileWithoutItsSourceLine: p.plain === sharedCopiedText, sourceInHtml: p.html?.includes('Source') ?? null })),
        outcomes: ev('copy-outcome', 'shared'), copied: ev('shared-copied', 'shared'), refused: ev('shared-copy-refused', 'shared'), said: ev('said', 'shared') },
      write: { clicked: one('shared-write-clicked', 'shared'), plans: plans('shared'), refused: one('shared-write-refused', 'shared'), refusedByTheApp: ev('action-refused', 'shared') },
      workspaceChanged: sharedChanged, oddMeetingInTheSession: one('odd-meeting')?.shared,
    },
    comingBackToTheWindow: {
      steps: REFRESH_STEPS.map((step, i) => ({ ...refreshSteps[i], ...refreshAfter[i] })), meetings: refreshed('refresh-meetings'), meetingsIdle: refreshed('refresh-meetings-idle'),
      meeting: refreshed('refresh-meeting'), meetingIdle: refreshed('refresh-meeting-idle'), view: refreshed('refresh-view'), viewIdle: refreshed('refresh-view-idle'),
      board: refreshed('refresh-board'), workspaceChanged: refreshChanged,
    },
    sectionLayout: ev('section-layout'),
    peopleColumns: ev('people-columns'),
    correctionsMoved: one('corrections-moved'),
    agentCards,
    todayClosed: one('today-closed'),
    editButtons: ev('edit-buttons'),
    meetingTables: ev('meeting-tables'),
    meetingsWarnings: one('meetings-warnings'),
    trackedToggle: { atFirstVisit: one('tracked-toggle'), keptAt1100: one('tracked-kept') },
    opensOn: one('ready'),
    boardLayout: ev('board-layout'),
    cardEdited: one('card-edited'),
    missingFiles: { ...one('missing-files', 'missing-files'), filesCreatedByAdding: filesCreated, ledgerAfterOpeningBoard },
    unreadableFiles: one('unreadable-files', 'unreadable-files'),
    moves: { button: one('card-moved'), drag: one('card-dragged'), close: one('card-closed'), reopen: one('card-reopened') },
    saves: { book: one('book-saved'), correction: one('correction-saved') },
    privateSwitch: { onLoad: one('switch-on-load'), turnedOn: one('switch-turned-on'), afterReload: one('switch-after-reload'), afterRestart: one('switch-after-restart', 'restart') },
    notes: {
      addedOnPersonPage: one('note-added-person'), addedOnMeetingPage: one('note-added-meeting'),
      switchOn: one('note-switch-on'),
      switchOff: one('note-switch-off'), markers: { board: one('note-marker-board'), today: one('note-marker-today'), people: one('note-count-people') },
      layout: { sections: ev('section-layout').filter((x) => /notes$/.test(x.name)), board: one('board-layout-notes'), today: one('today-layout-notes') },
      afterRestart: one('notes-after-restart', 'restart'), saved: savedNotes.length,
    },
    oddName: {
      file: ODD_NAME, fromMeetingsPage: one('odd-meeting'), fromBoard: one('odd-meeting-from-board'), notASummary: ev('no-summary'),
      // The requests the core received from the window for these names, as sent.
      requests: meetingRequests.filter((r) => /caf|CLAUDE|nobody/i.test(decodeURIComponent(r.target))),
    },
    links: { click: one('external-link'), windowOpen: one('external-window-open') },
    csp,
    lsof: lsofs,
    outsideChangedDuringSession: outsideChanged,
    outsideFoldersCreatedDuringSession: outsideDirsCreated,
    outsideChangedByReleaseRun: changed(outsideAfter, outsideAfterRelease),
    settingsFile: settingsText,
    workspaceChanged: wsChanged,
    screenshots: fs.readdirSync(SHOTS).sort(),
  },
};
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
process.exit(Object.values(checklist).some((v) => v === 'FAIL') ? 1 : 0);
