// 0.5.0 step 1: the team playbook's folder, playbook/, and the Playbook page. The core reads the folder and answers
// GET /api/playbook: the cards (rules, skills, agents, guardrails), the version and date of the changelog's newest
// entry, and what it could not read. Review age is the Agents page's: due after 30 days, counted to the sample's date
// in the sample. A workspace with no playbook/ is not an error. Nothing under playbook/ is ever written, nothing
// outside it is shown, and no other answer changes: the sample and the starter have no playbook yet, so each of their
// answers is the one 0.4.3 gave.
//
// 0.5.0 step 2: the answer gains "exportCheck", ready or the list of findings, and the page shows it. No link under
// playbook/ is read or followed. A guardrail needs a "# Tool:" line. The export itself is the app's (the test server
// has none): core/src/playbook.rs and app/src/export.rs test the kit and its writing.
//
// 0.5.0 step 3: the sample and the starter ship a starter playbook (test/starter-playbook.test.js), so the tests here
// that want another playbook, or none, take the shipped one out of their copy first. The coach's CLAUDE.md gained
// playbook/ in its Sources and one Standing rule, which its card on Agents shows: with those taken back out, the
// answer is 0.4.3's.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { everyAnswer } from './helpers/answers.js';
import { openPage } from './helpers/page.js';
import { changedFiles, LEDGER, SITE_DIR, snapshot, startSite } from './helpers/site.js';

const FIXTURES = path.join(SITE_DIR, 'test', 'fixtures');
const SAMPLE = path.join(SITE_DIR, 'sample-workspace');
const STARTER = path.join(SITE_DIR, 'starter-workspace');
const SAMPLE_AS_OF = '2026-09-22';
const NO_PLAYBOOK = { file: 'playbook', found: 'not found: this workspace has no playbook/ folder to export' };
const NONE = { found: false, folder: 'playbook', version: null, date: null, cards: [], warnings: [], exportCheck: { ready: false, findings: [NO_PLAYBOOK] } };
const READY = { ready: true, findings: [] };

// A copy with no playbook/ folder: the one the sample and the starter ship is taken out.
const noPlaybook = (root) => fs.rmSync(path.join(root, 'playbook'), { recursive: true, force: true });
// A copy of the sample with a fixture's playbook/ in place of its own, then whatever `more` changes.
const withPlaybook = (fixture, more) => (root) => {
  noPlaybook(root);
  fs.cpSync(path.join(FIXTURES, fixture), root, { recursive: true });
  if (more) more(path.join(root, 'playbook'), root);
};
// The sample as a person opens it, with its ledger; and the starter, in place of the sample.
const sampleAsShipped = (root) => {
  fs.mkdirSync(path.join(root, 'actions'), { recursive: true });
  fs.copyFileSync(path.join(SAMPLE, LEDGER), path.join(root, LEDGER));
};
const starter = (root) => {
  for (const f of fs.readdirSync(root)) fs.rmSync(path.join(root, f), { recursive: true, force: true });
  fs.cpSync(STARTER, root, { recursive: true });
};
const then = (...steps) => (root) => { for (const step of steps) step(root); };
async function withSite(options, fn) {
  const site = await startSite(options);
  try {
    return await fn(site);
  } finally {
    await site.stop();
  }
}

// The page as drawn: its sections by heading, and its cards, one string each.
const sections = (html) => html.split(/<section class="page-section playbook-group"/).slice(1).map((s) => ({
  heading: s.match(/<h2[^>]*>([^<]*)<\/h2>/)?.[1],
  cards: s.split(/<article class="agent-card playbook-card\b/).slice(1).map((c) => c.split('</article>')[0]),
  none: /<p class="muted playbook-none">None in this playbook\.<\/p>/.test(s),
}));
const text = (html) => html.replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
// A workspace's files by path, as snapshot() gives them, where the workspace holds links: a link is listed by where it
// points, and never opened.
const snapshotWithLinks = (root) => {
  const out = {};
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name);
      const rel = path.relative(root, abs).split(path.sep).join('/');
      if (entry.isSymbolicLink()) out[rel] = `-> ${fs.readlinkSync(abs)}`;
      else if (entry.isDirectory()) walk(abs);
      else out[rel] = crypto.createHash('sha256').update(fs.readFileSync(abs)).digest('hex');
    }
  };
  walk(root);
  return out;
};
const field = (card, label) => card.match(new RegExp(`<dt>${label}</dt><dd>([^]*?)</dd>`))?.[1] ?? null;
const versionLine = (html) => text(html.match(/<p class="playbook-version" id="playbook-version">([^]*?)<\/p>/)?.[1] ?? '');
const CNR = '<span class="cnr">could not read</span>';

describe('a workspace with a full playbook', () => {
  let site;
  let view;
  let untouched;
  before(async () => {
    site = await startSite({ demo: false, prepare: withPlaybook('playbook-full') });
    untouched = snapshot(site.root);
    view = await site.api.playbook();
  });
  after(async () => { await site?.stop(); });

  test('the answer: found, the version and date of the newest changelog entry, and nothing it could not read', () => {
    const { cards, ...rest } = view;
    assert.deepEqual(rest, {
      found: true, folder: 'playbook', version: '1.2.0', date: '2026-10-01', dateText: 'Oct 1, 2026',
      changelog: 'playbook/CHANGELOG.md', changelogFound: true, today: site.today, reviewAfterDays: 30, warnings: [],
      // Nothing in it names anyone in the sample's people.md, a home folder or an address.
      exportCheck: READY,
    });
    assert.deepEqual(cards.map((c) => [c.group, c.name, c.file]), [
      ['rules', 'Standing rules', 'playbook/rules.md'],
      ['skills', 'Decision record', 'playbook/skills/decision-record/SKILL.md'],
      ['skills', 'Handoff note', 'playbook/skills/handoff-note/SKILL.md'],
      ['agents', 'Release notes', 'playbook/agents/release-notes.md'],
      ['guardrails', 'Block force push', 'playbook/hooks/block-force-push.sh'],
      ['guardrails', 'Keep secrets out', 'playbook/hooks/keep-secrets-out.sh'],
    ]);
    for (const c of cards) assert.deepEqual(c.warnings, [], c.file);
  });

  test('the rules card: Purpose, Last reviewed and the numbered rules, a wrapped rule joined', () => {
    const rules = view.cards[0];
    assert.equal(rules.purposeHtml, 'The standing rules every assistant on the team follows, whatever it is asked to do.');
    assert.equal(rules.rulesHtml.length, 4);
    assert.equal(rules.rulesHtml[1], 'Never paste a customer&#39;s name, email address or account number into a summary. Write &quot;the customer&quot; and give the ticket number.');
    // The file has no Sources line and needs none.
    assert.equal('sources' in rules, false);
  });

  test('a skill and an agent are read as the Agents page reads them', () => {
    const [decision, handoff] = view.cards.filter((c) => c.group === 'skills');
    // With no "Purpose:" line, a skill shows its description.
    assert.equal(decision.purposeHtml, 'Records a decision the team has made, with the options it turned down and why.');
    assert.equal(handoff.purposeHtml, 'Write a short handoff note so the next person can pick the work up without a meeting.');
    assert.equal(decision.sourcesHtml, 'the discussion in this session and <code>decisions/</code>.');
    assert.deepEqual([handoff.id, handoff.rulesCaption, handoff.rulesHtml.length], ['handoff-note', 'When asked for a handoff note:', 3]);
    const agent = view.cards.find((c) => c.group === 'agents');
    assert.deepEqual([agent.id, agent.tools, agent.rulesHtml.length], ['release-notes', 'Read, Grep, Glob', 3]);
    // A playbook's skill is not installed here, so its card names no command to run.
    for (const c of view.cards) assert.equal('command' in c, false, c.file);
  });

  test('a guardrail says what it blocks and the tool it applies to, from the header comment lines of its script', () => {
    const [push, secrets] = view.cards.filter((c) => c.group === 'guardrails');
    assert.deepEqual([push.id, push.purposeHtml, push.blocksHtml, push.tool], ['block-force-push', 'Keep the shared history as it is.',
      '<code>git push --force</code> and <code>git push -f</code>, on any branch.', 'Bash']);
    // A blank line after "#!" and before the comment lines is still the header.
    assert.deepEqual([secrets.purposeHtml, secrets.blocksHtml, secrets.tool], ['Keep credentials out of the conversation.',
      'Reading <code>.env</code> files and anything under <code>secrets/</code>.', 'Read']);
    for (const c of [push, secrets]) assert.equal('rulesHtml' in c, false);
  });

  test('review due after 30 days, counted to today in a workspace of your own', () => {
    assert.equal(site.today, '2026-10-24');
    const ages = Object.fromEntries(view.cards.map((c) => [c.file.replace('playbook/', ''), [c.lastReviewed, c.daysSince, c.reviewDue]]));
    assert.deepEqual(ages, {
      'rules.md': ['2026-10-01', 23, false],
      'skills/decision-record/SKILL.md': ['2026-08-15', 70, true],
      'skills/handoff-note/SKILL.md': ['2026-10-01', 23, false],
      'agents/release-notes.md': ['2026-10-01', 23, false],
      'hooks/block-force-push.sh': ['2026-10-01', 23, false],
      'hooks/keep-secrets-out.sh': ['2026-08-15', 70, true],
    });
  });

  test('the page: the version and its date, then Rules, Skills, Agents and Guardrails, each card under its heading', async () => {
    const page = await openPage(site, '#/playbook', { config: { demo: false } });
    const html = page.html();
    assert.equal(page.body.dataset.page, 'playbook');
    assert.match(html, /<h1>Playbook<\/h1>/);
    assert.equal(versionLine(html), 'Version 1.2.0 · Oct 1, 2026');
    assert.ok(html.indexOf('id="playbook-version"') < html.indexOf('<section'), 'the version is above the cards');
    const drawn = sections(html);
    assert.deepEqual(drawn.map((s) => [s.heading, s.cards.length]), [['Rules', 1], ['Skills', 2], ['Agents', 1], ['Guardrails', 2]]);
    assert.deepEqual(drawn.flatMap((s) => s.cards.map((c) => text(c.match(/<h3 class="agent-name">([^]*?)<\/h3>/)[1]))), view.cards.map((c) => c.name));
    assert.doesNotMatch(html, /class="cnr"|class="notice/);
    assert.doesNotMatch(html, /playbook-none/);
  });

  test('the page: a guardrail\'s card shows what it blocks, and has no rules', async () => {
    const guardrails = sections((await openPage(site, '#/playbook')).html())[3].cards;
    assert.equal(field(guardrails[0], 'Blocks'), '<code>git push --force</code> and <code>git push -f</code>, on any branch.');
    assert.equal(field(guardrails[1], 'Blocks'), 'Reading <code>.env</code> files and anything under <code>secrets/</code>.');
    assert.deepEqual(guardrails.map((g) => field(g, 'Tool')), ['Bash', 'Read']);
    for (const g of guardrails) {
      assert.ok(field(g, 'Purpose') && field(g, 'Last reviewed'));
      assert.equal(field(g, 'Sources it may read'), null);
      assert.doesNotMatch(g, /agent-rules|<h4>Rules<\/h4>/);
    }
  });

  test('the page: the other cards keep their rules closed behind "Rules (N)", and show Sources and Tools as Agents does', async () => {
    const [rules, skills, agents] = sections((await openPage(site, '#/playbook')).html());
    for (const [card, n] of [[rules.cards[0], 4], [skills.cards[0], 3], [skills.cards[1], 3], [agents.cards[0], 3]]) {
      const block = card.match(/<details class="agent-rules"[^>]*>[^]*?<\/details>/)[0];
      assert.doesNotMatch(block.match(/^<details[^>]*>/)[0], /\sopen\b/);
      assert.equal(text(block.match(/<summary[^>]*>([^]*?)<\/summary>/)[1]), `Rules (${n})`);
      assert.equal(block.match(/<li>/g).length, n);
    }
    assert.equal(field(rules.cards[0], 'Sources it may read'), null, 'rules.md has no Sources line');
    assert.equal(field(rules.cards[0], 'Blocks'), null);
    assert.equal(field(agents.cards[0], 'Tools'), 'Read, Grep, Glob');
    assert.ok(field(skills.cards[0], 'Sources it may read'));
  });

  test('the page: "Review due" on the two items reviewed more than 30 days ago, "Reviewed" on the rest', async () => {
    const cards = sections((await openPage(site, '#/playbook')).html()).flatMap((s) => s.cards);
    const marks = cards.map((c) => text(c.match(/<span class="badge[^>]*>([^<]*)<\/span>/)[1]));
    assert.deepEqual(marks, ['Reviewed', 'Review due', 'Reviewed', 'Reviewed', 'Reviewed', 'Review due']);
    assert.match(field(cards[1], 'Last reviewed'), /^Aug 15, 2026 <span class="muted">· 70 days ago<\/span>$/);
  });

  test('the page says "Ready to export", above the cards, and lists no findings', async () => {
    const html = (await openPage(site, '#/playbook', { config: { demo: false } })).html();
    const box = html.match(/<div class="playbook-export is-ready" id="playbook-export">([^]*?)<\/div>/)?.[1];
    assert.ok(box, html.slice(0, 2000));
    assert.equal(text(box), 'Ready to export. The check found nothing that has to stay in this workspace.');
    assert.ok(html.indexOf('id="playbook-version"') < html.indexOf('id="playbook-export"') && html.indexOf('id="playbook-export"') < html.indexOf('<section'));
    assert.doesNotMatch(html, /is-blocked|export-file|Not ready to export/);
  });

  test('the page only shows: no button, form or field; its one link that does something is "Export…", and only in the app', async () => {
    const controls = /<button|<form|<input|<select|<textarea|<dialog|claude-action/;
    const plain = (await openPage(site, '#/playbook', { config: { demo: false } })).html();
    assert.doesNotMatch(plain, controls);
    assert.doesNotMatch(plain, /href="action:|\bbtn\b|Export…/, 'the test server has no export, so the page offers none');
    const inApp = (await openPage(site, '#/playbook', { config: { demo: false, actions: true } })).html();
    assert.doesNotMatch(inApp, controls);
    assert.deepEqual(inApp.match(/<a [^>]*href="action:[^"]*"[^>]*>[^<]*<\/a>/g), ['<a class="btn btn-small" id="playbook-export-button" href="action:export-playbook">Export…</a>']);
    assert.equal(inApp.match(/\bbtn\b/g).length, 2, 'one link, with the two button classes');
    // Apart from that link the two pages are the same.
    const drawn = async (config) => (await openPage(site, '#/playbook', { config })).el('app').innerHTML;
    assert.equal((await drawn({ demo: false, actions: true })).replace(/\s*<p class="export-run">[^]*?<\/p>/, ''), await drawn({ demo: false }));
  });

  test('Today\'s counts don\'t change: its review-due count is the agents\', not the playbook\'s', async () => {
    assert.equal(view.cards.filter((c) => c.reviewDue).length, 2);
    const agentsDue = (await site.api.agents()).cards.filter((c) => c.reviewDue).length;
    assert.equal((await site.api.today()).foot.agentsReviewDue, agentsDue);
    assert.equal((await site.api.agents()).cards.some((c) => c.file.startsWith('playbook/')), false);
    assert.equal((await site.api.library()).agents.includes('Release notes'), false, 'nor is a playbook agent one of the Library\'s readers');
  });

  test('read-only: nothing answers a write, and after every read and the page nothing under playbook/ or anywhere else has changed', async () => {
    for (const res of [await site.post('/api/playbook', {}), await site.put('/api/playbook', {}), await site.del('/api/playbook')]) assert.equal(res.status, 405);
    // Nor is there an export to ask for here: only the app has one.
    for (const p of ['/api/playbook/cards', '/api/playbook/rules', '/api/playbook/export', '/api/playbook/kit', '/api/export']) {
      assert.equal((await site.get(p)).status, 404, p);
      assert.ok((await site.post(p, { force: true })).status >= 404, p);
    }
    await site.api.everyDefaultResponse();
    await openPage(site, '#/playbook');
    assert.deepEqual(changedFiles(untouched, snapshot(site.root)), []);
  });
});

describe('the same playbook changes no other answer', () => {
  test('with and without playbook/, every answer but /api/playbook is byte-identical', async () => {
    const [bare, full] = await Promise.all([
      withSite({ demo: false, prepare: noPlaybook }, everyAnswer),
      withSite({ demo: false, prepare: withPlaybook('playbook-full') }, everyAnswer),
    ]);
    assert.deepEqual(Object.keys(full), Object.keys(bare));
    assert.ok(Object.keys(bare).length > 30);
    for (const p of Object.keys(bare)) {
      if (p === '/api/playbook') assert.notEqual(full[p], bare[p]);
      else assert.equal(full[p], bare[p], p);
    }
  });
});

describe('a full playbook in the sample', () => {
  test('review age counts to the sample\'s date, whatever today is: 0 days for a later review, 38 days and due for Aug 15', async () => {
    const answers = [];
    for (const today of ['2026-10-20', '2027-06-01']) {
      await withSite({ demo: true, today, prepare: withPlaybook('playbook-full') }, async (site) => {
        const res = await site.api.playbookRaw();
        answers.push(res.text);
        assert.equal(res.json.today, SAMPLE_AS_OF, today);
        assert.deepEqual(res.json.cards.map((c) => [c.lastReviewed, c.daysSince, c.reviewDue]), [
          ['2026-10-01', 0, false], ['2026-08-15', 38, true], ['2026-10-01', 0, false],
          ['2026-10-01', 0, false], ['2026-10-01', 0, false], ['2026-08-15', 38, true],
        ]);
        // The sample's own agents are all reviewed after its date, so Today still counts none due.
        assert.equal((await site.api.today()).foot.agentsReviewDue, 0);
      });
    }
    assert.equal(answers[0], answers[1], 'byte-identical on both days');
  });
});

describe('a workspace with no playbook', () => {
  const GOLDEN = JSON.parse(fs.readFileSync(path.join(FIXTURES, 'answers-0.4.3.json'), 'utf8'));
  const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
  // What 0.5.0 adds, and what it changed on purpose: Help has new sections (help.md), covered by test/help.test.js.
  const ADDED = ['/api/playbook'];
  const CHANGED = ['/api/help'];
  // 0.6.0, before packaging: the sample's six summaries were brought to the review-transcript skill's Executive
  // Summary rule, four of them first and May 5 and September 10 after. Sentences moved inside each file, from the Executive Summary to Other Insights or out as a copy of
  // what an Open Items row already said; no table row changed. So the six meetings' own pages changed, with and
  // without the private notes, and no other answer did: Today, the Board, People and the Meetings list are as in 0.4.3.
  const REWRITTEN = ['2026-05-05_kevin-sam_1on1.md', '2026-07-28_kevin-praveen_1on1.md', '2026-09-08_kevin-praveen_1on1.md', '2026-09-10_kevin-riley_1on1.md', '2026-09-15_kevin-sam_1on1.md', '2026-09-22_dana-kevin_1on1.md'];
  const rewritten = (key, p) => key === 'sample' && REWRITTEN.some((f) => p === `/api/meeting?file=${f}` || p === `/api/meeting?file=${f}&private=1`);
  // Step 3 changed one more answer, in one card: the coach's, on /api/agents, shows CLAUDE.md's Sources line, which
  // gained playbook/, and its Standing rules, which gained one. Taken back out of the answer's text, in those three
  // places and nowhere else, they leave 0.4.3's answer, byte for byte.
  const AGENTS = '/api/agents';
  const RULE = ',"playbook/ is shared with the team. Put nothing from a meeting or a note in it, and no name from people.md. The app checks each file there when you save it."';
  const SOURCE = ', notes/notes.json, playbook/"';
  // 0.6.0 step 3 changed the same answer in two more ways: the coach's Standing rules gained the rule about shared/,
  // right after the playbook's, and the workspace has two more skills, learn-my-voice and share-notes, each with a
  // card of its own. Taken back out of the answer's text, the rule and the two cards whole, they leave 0.5.0's answer,
  // and with the playbook's changes taken out too, 0.4.3's, byte for byte: no other card changed, but for the
  // review-transcript skill's review date (below).
  const SHARED_RULE = ',"shared/ holds notes written to the other person in a meeting. Write one only with the share-notes skill, and put nothing in it from Other Insights, a Manager-only note or notes/notes.json. The app checks each note there when you save it."';
  const NEW_SKILLS = ['learn-my-voice', 'share-notes'];
  const agentsAsIn050 = (answer) => {
    assert.equal(answer.split(RULE + SHARED_RULE).length, 2, 'the rule about shared/, once, after the playbook\'s');
    let out = answer.replace(SHARED_RULE, '');
    const cards = JSON.parse(answer.slice(answer.indexOf(' ') + 1)).cards;
    assert.deepEqual(cards.filter((c) => c.role === 'skill').map((c) => c.id), ['learn-my-voice', 'review-transcript', 'share-notes']);
    for (const id of NEW_SKILLS) {
      const card = `,${JSON.stringify(cards.find((c) => c.id === id))}`;
      assert.equal(out.split(card).length, 2, `the ${id} card, once`);
      out = out.replace(card, '');
    }
    for (const word of ['share-notes', 'learn-my-voice', 'voice.md']) assert.equal(out.includes(word), false, `${word} is nowhere else in the answer`);
    return out;
  };
  // The fixes from 0.6.0's rehearsal changed the same answer in one more place: the review-transcript skill gained its
  // Executive Summary section, which is not among the rules its card shows, and with it a new "Last reviewed" date.
  // The card's date and the days counted from it, put back as they were (the sample counts to its own date, so 0 both
  // ways; the starter counts to the test's today, October 24), leave the card as 0.4.3 gave it.
  const reviewedAsIn043 = (answer, key) => {
    const days = key === 'sample' ? ['0', '0'] : ['-41', '-28'];
    const now = `"lastReviewed":"2026-12-04","lastReviewedText":"2026-12-04","daysSince":${days[0]},`;
    assert.equal(answer.split(now).length, 2, 'the review-transcript card\'s review date, once');
    assert.equal(answer.includes('2026-12-04') && answer.split('2026-12-04').length === 3, true, 'and that date nowhere else');
    return answer.replace(now, `"lastReviewed":"2026-11-21","lastReviewedText":"2026-11-21","daysSince":${days[1]},`);
  };
  const coachAsIn043 = (answer060, key) => {
    const answer = reviewedAsIn043(agentsAsIn050(answer060), key);
    assert.equal(answer.split(RULE).length, 2, 'the new rule, once');
    assert.equal(answer.split(SOURCE).length, 3, 'playbook/ at the end of "sources" and of "sourcesHtml"');
    assert.equal(answer.split('playbook').length, 4, 'and nowhere else in the answer');
    return answer.replace(RULE, '').split(SOURCE).join(', notes/notes.json"');
  };

  // 0.6.0 step 2 changed the Meetings answers, in one way: each summary in /api/meetings has its line about a shared
  // note and the answer lists the notes that name no summary, and /api/meeting has the Shared note block. The starter
  // has no shared/ folder. The sample has one note since step 3, for September 8, and it is ready: that summary's line
  // is "Shared note: ready" and its block holds the note; every other line is "No shared note" and every other block
  // is empty. Taken back out of the answer's text, in those places and nowhere else, they leave 0.4.3's answer, byte
  // for byte.
  const NO_NOTE = ',"shared":{"state":"none","notes":0,"found":0,"text":"No shared note"}';
  const READY_NOTE = ',"shared":{"state":"ready","notes":1,"found":0,"text":"Shared note: ready"}';
  const NONE_UNMATCHED = '"sharedUnmatched":[],';
  const EMPTY_BLOCK = ',"shared":{"notes":[],"canStart":true}';
  const SEP8 = '2026-09-08_kevin-praveen_1on1.md';
  const SEP8_BLOCK = `,"shared":{"notes":[{"name":"${SEP8}","file":"shared/${SEP8}","for":"Praveen Iyer","ready":true,"found":0,"findings":[],"colleagues":[{"name":"Dana Whitfield","lines":1},{"name":"Sam Torres","lines":1},{"name":"Riley Brooks","lines":6}]}],"canStart":true}`;
  const meetingsAsIn043 = (answer, key) => {
    const meetings = JSON.parse(answer.slice(answer.indexOf(' ') + 1)).meetings;
    const ready = key === 'sample' ? 1 : 0;
    assert.equal(meetings.length, key === 'sample' ? 6 : 0);
    assert.equal(answer.split(NO_NOTE).length - 1, meetings.length - ready, 'one line for each summary with no note');
    assert.equal(answer.split(READY_NOTE).length - 1, ready, 'and one for the sample\'s summary with a note');
    assert.deepEqual(meetings.filter((m) => m.shared.state !== 'none').map((m) => m.file), ready ? [SEP8] : []);
    assert.equal(answer.split(NONE_UNMATCHED).length, 2, 'the notes that name no summary, once');
    // "shared" stands twice in each "No shared note" line (its key, and the text), once in the ready line (its key)
    // and once in the list's key.
    assert.equal(answer.split('shared').length - 1, (meetings.length - ready) * 2 + ready + 1, 'and nowhere else in the answer');
    return answer.split(NO_NOTE).join('').replace(READY_NOTE, '').replace(NONE_UNMATCHED, '');
  };
  const meetingAsIn043 = (answer, p) => {
    // With or without "&private=1", the block is the same: it holds nothing of the summary.
    const block = p.includes(encodeURIComponent(SEP8)) ? SEP8_BLOCK : EMPTY_BLOCK;
    assert.equal(answer.endsWith(`${block}}`), true, `the block, last in the answer: ${p}`);
    assert.equal(answer.split(',"shared":').length, 2, 'once');
    return `${answer.slice(0, -block.length - 1)}}`;
  };

  for (const [name, shipped] of [['the sample', { demo: true, prepare: sampleAsShipped }], ['the starter', { demo: false, prepare: starter }]]) {
    const key = name.split(' ')[1];
    const options = { ...shipped, prepare: then(shipped.prepare, noPlaybook) };

    test(`${name} without its playbook/: the answer says there is none: not an error, no cards, nothing it could not read`, async () => {
      await withSite(options, async (site) => {
        const res = await site.api.playbookRaw();
        assert.equal(res.status, 200);
        assert.deepEqual(res.json, NONE);
        assert.doesNotMatch(site.output(), /could not read|Server error/i);
      });
    });

    // As shipped, with its playbook/, and again without it: the folder changes no answer but /api/playbook.
    for (const [how, opts] of [['as shipped', shipped], ['without its playbook/', options]]) {
      test(`${name}, ${how}: every answer 0.4.3 gave is byte-identical, apart from the new /api/playbook, Help's new sections, on /api/agents the coach's Sources, its two new rules and the two new skills' cards, and on the Meetings answers what they say of shared notes`, async () => {
        await withSite({ ...opts, today: GOLDEN.today }, async (site) => {
          const now = await everyAnswer(site);
          assert.deepEqual(Object.keys(now).filter((p) => !ADDED.includes(p)), Object.keys(GOLDEN[key]));
          for (const p of ADDED) assert.equal(p in now, true, p);
          assert.equal(Object.keys(GOLDEN[key]).filter((p) => rewritten(key, p)).length, key === 'sample' ? 12 : 0);
          for (const [p, hash] of Object.entries(GOLDEN[key])) {
            if (CHANGED.includes(p)) assert.notEqual(sha(now[p]), hash, `${p} changed in this step`);
            else if (rewritten(key, p)) assert.notEqual(sha(meetingAsIn043(now[p], p)), hash, `${p}: its summary's Executive Summary was rewritten`);
            else if (p === AGENTS) assert.equal(sha(coachAsIn043(now[p], key)), hash, `${p}, with the coach's Sources and rules and the review-transcript skill's review date as they were, and without the two new skills' cards`);
            else if (p === '/api/meetings') assert.equal(sha(meetingsAsIn043(now[p], key)), hash, `${p}, without what it says of shared notes`);
            else if (p.startsWith('/api/meeting?')) assert.equal(sha(meetingAsIn043(now[p], p)), hash, `${p}, without its Shared note block`);
            else assert.equal(sha(now[p]), hash, p);
          }
        });
      });
    }
  }

  test('the answer key itself is as 0.4.3 recorded it', () => {
    assert.equal(sha(fs.readFileSync(path.join(FIXTURES, 'answers-0.4.3.json'))), 'ef4239aa98377cd165e33bd2c5cd26e20824d897d97366be74c860fd11634a97');
  });

  test('the page: a short explanation and a link to Help, with no cards, no version and no error', async () => {
    await withSite({ demo: true, prepare: then(sampleAsShipped, noPlaybook) }, async (site) => {
      const before = snapshot(site.root);
      const page = await openPage(site, '#/playbook');
      const html = page.html();
      assert.equal(page.body.dataset.page, 'playbook');
      assert.match(html, /<h1>Playbook<\/h1>/);
      const notice = html.match(/<div class="notice" id="playbook-missing">([^]*?)<\/div>/)?.[1];
      assert.ok(notice, html);
      assert.match(text(notice), /^There is no playbook\/ folder in this workspace, so there is no team playbook to show\. A playbook is a folder of standing rules, skills, agents and guardrails/);
      assert.match(notice, /<a href="#\/help">Help<\/a>/);
      assert.doesNotMatch(html, /agent-card|playbook-version|playbook-group|notice-error|notice-warn|class="cnr"|Something went wrong/);
      assert.doesNotMatch(html, /<button|<form|<input|href="action:/);
      assert.deepEqual(changedFiles(before, snapshot(site.root)), []);
    });
  });

  test('a file named playbook is not a playbook', async () => {
    await withSite({ demo: false, prepare(root) { noPlaybook(root); fs.writeFileSync(path.join(root, 'playbook'), 'not a folder\n'); } }, async (site) => {
      assert.deepEqual(await site.api.playbook(), NONE);
    });
  });

  test('an empty playbook/ folder is a playbook with nothing in it: four empty groups and no version yet', async () => {
    await withSite({ demo: false, prepare(root) { noPlaybook(root); fs.mkdirSync(path.join(root, 'playbook')); } }, async (site) => {
      const view = await site.api.playbook();
      assert.deepEqual([view.found, view.version, view.date, view.changelogFound, view.cards, view.warnings], [true, null, null, false, [], []]);
      const html = (await openPage(site, '#/playbook', { config: { demo: false } })).html();
      assert.deepEqual(sections(html).map((s) => [s.heading, s.cards.length, s.none]), [['Rules', 0, true], ['Skills', 0, true], ['Agents', 0, true], ['Guardrails', 0, true]]);
      assert.equal(versionLine(html), 'No version yet: there is no playbook/CHANGELOG.md.');
      assert.doesNotMatch(html, /playbook-missing|class="cnr"|notice-warn/);
    });
  });
});

describe('a playbook where each kind of item could not be read', () => {
  const PROBLEMS = 20;
  let site;
  let view;
  before(async () => {
    site = await startSite({ demo: false, prepare: withPlaybook('playbook-unreadable') });
    view = await site.api.playbook();
  });
  after(async () => { await site?.stop(); });

  test('the answer still comes, with a card for each item and every problem listed in the Agents page\'s words', () => {
    assert.deepEqual([view.found, view.version, view.date, view.changelogFound], [true, null, null, true]);
    assert.deepEqual(view.cards.map((c) => [c.group, c.file]), [
      ['rules', 'playbook/rules.md'],
      ['skills', 'playbook/skills/no-fields/SKILL.md'],
      ['agents', 'playbook/agents/no-fields.md'],
      ['guardrails', 'playbook/hooks/half-header.sh'],
      ['guardrails', 'playbook/hooks/no-header.sh'],
      ['guardrails', 'playbook/hooks/no-tool.sh'],
    ]);
    assert.deepEqual(view.warnings.map((w) => `${w.file}: ${w.message}`), [
      'playbook/CHANGELOG.md: newest entry could not read ("## Version 2, November"): not in the form "## <version> · <date>"',
      'playbook/rules.md: "Purpose:" line could not read',
      'playbook/rules.md: "Last reviewed:" date could not read ("2026-02-30")',
      'playbook/rules.md: rules could not read: no numbered list found',
      'playbook/skills/no-fields/SKILL.md: "Purpose:" line could not read',
      'playbook/skills/no-fields/SKILL.md: "Sources:" line could not read',
      'playbook/skills/no-fields/SKILL.md: "Last reviewed:" date could not read',
      'playbook/skills/no-fields/SKILL.md: rules could not read: no numbered list found',
      'playbook/agents/no-fields.md: "Purpose:" line could not read',
      'playbook/agents/no-fields.md: "Sources:" line could not read',
      'playbook/agents/no-fields.md: "Last reviewed:" date could not read',
      'playbook/agents/no-fields.md: rules could not read: no numbered list found',
      'playbook/hooks/half-header.sh: "Blocks:" line could not read',
      'playbook/hooks/half-header.sh: "Tool:" line could not read',
      'playbook/hooks/half-header.sh: "Last reviewed:" date could not read ("last spring")',
      'playbook/hooks/no-header.sh: "Purpose:" line could not read',
      'playbook/hooks/no-header.sh: "Blocks:" line could not read',
      'playbook/hooks/no-header.sh: "Tool:" line could not read',
      'playbook/hooks/no-header.sh: "Last reviewed:" date could not read',
      // Everything but the tool it applies to.
      'playbook/hooks/no-tool.sh: "Tool:" line could not read',
    ]);
    assert.equal(view.warnings.length, PROBLEMS);
    // Each card carries its own, and they add up to the list, after the changelog's.
    assert.equal(view.cards.reduce((n, c) => n + c.warnings.length, 0), view.warnings.length - 1);
    for (const w of view.warnings) assert.match(w.message, /could not read/);
  });

  test('nothing is guessed: no purpose, no date, no review mark, and a script\'s comments past its header are not read', () => {
    const [half, none, noTool] = view.cards.filter((c) => c.group === 'guardrails');
    for (const c of view.cards.filter((x) => x !== noTool)) assert.deepEqual([c.lastReviewed, c.daysSince, c.reviewDue], [null, null, false], c.file);
    assert.deepEqual([half.purposeHtml, half.blocksHtml, half.tool, half.lastReviewedText], ['Stop a release on a Friday.', null, null, 'last spring']);
    // "# Blocks:" with nothing after it does not take the next line as its value.
    assert.deepEqual([none.purposeHtml, none.blocksHtml, none.tool], [null, null, null]);
    // Without "# Tool:" the rest of the card is still read.
    assert.deepEqual([noTool.purposeHtml, noTool.blocksHtml, noTool.tool, noTool.lastReviewed],
      ['Stop a deploy outside working hours.', '<code>deploy.sh</code> between 6 pm and 8 am.', null, '2026-10-01']);
    assert.equal(view.cards[0].purposeHtml, null);
    assert.deepEqual(view.cards[0].rulesHtml, []);
    assert.equal(view.cards[0].lastReviewedText, '2026-02-30', 'a date that does not exist is shown as written, never rolled over');
  });

  test('the page lists the 20 problems at the top and says "could not read" in each place', async () => {
    const html = (await openPage(site, '#/playbook', { config: { demo: false } })).html();
    assert.match(html, /<details class="notice notice-warn">\s*<summary><strong>20 things could not be read\.<\/strong>/);
    assert.equal(html.match(/<li><code>playbook\//g).length, PROBLEMS);
    assert.equal(versionLine(html), 'Version could not read · from playbook/CHANGELOG.md');
    const [rules, skills, agents, guardrails] = sections(html);
    assert.equal(field(rules.cards[0], 'Purpose'), CNR);
    assert.equal(field(rules.cards[0], 'Last reviewed'), CNR);
    assert.match(rules.cards[0], /<h4>Rules<\/h4>\s*<p><span class="cnr">could not read<\/span><\/p>/);
    for (const card of [skills.cards[0], agents.cards[0]]) {
      for (const label of ['Purpose', 'Sources it may read', 'Last reviewed']) assert.equal(field(card, label), CNR, label);
    }
    assert.equal(field(guardrails.cards[0], 'Blocks'), CNR);
    assert.equal(field(guardrails.cards[1], 'Purpose'), CNR);
    assert.deepEqual(guardrails.cards.map((c) => field(c, 'Tool')), [CNR, CNR, CNR]);
    assert.ok(field(guardrails.cards[2], 'Purpose') !== CNR && field(guardrails.cards[2], 'Blocks') !== CNR);
    assert.equal(html.match(/<span class="badge badge-unknown">Review date unknown<\/span>/g).length, 5);
    assert.doesNotMatch(html, /notice-error|Something went wrong|Invalid Date|undefined|NaN/);
  });

  test('each problem is printed once, however often the page is read', async () => {
    await site.api.playbook();
    await site.api.playbook();
    const lines = site.output().split('\n').filter((l) => l.startsWith('[could not read] playbook/'));
    assert.equal(lines.length, PROBLEMS);
    assert.equal(new Set(lines).size, PROBLEMS);
  });

  test('everything that could not be read blocks the export: the check lists each one, with its file', () => {
    assert.equal(view.exportCheck.ready, false);
    assert.deepEqual(view.exportCheck.findings, view.warnings.map((w) => ({ file: w.file, found: w.message })));
  });

  test('the page says "Not ready to export" and lists the findings grouped by file, each file once', async () => {
    const html = (await openPage(site, '#/playbook', { config: { demo: false } })).html();
    const box = html.match(/<div class="playbook-export is-blocked" id="playbook-export">([^]*?)\n    <\/div>/)?.[1];
    assert.ok(box, html.slice(0, 3000));
    assert.match(text(box), /^Not ready to export\. The check found 20 things in 7 files\. Nothing is exported until they are gone\./);
    const files = box.split('<li class="export-file">').slice(1).map((f) => ({
      file: text(f.match(/^<code>([^<]*)<\/code>/)[1]),
      found: [...f.matchAll(/<li class="export-finding">([^]*?)<\/li>/g)].map((m) => text(m[1])),
    }));
    assert.deepEqual(files.map((f) => [f.file, f.found.length]), [
      ['playbook/CHANGELOG.md', 1], ['playbook/rules.md', 3], ['playbook/skills/no-fields/SKILL.md', 4], ['playbook/agents/no-fields.md', 4],
      ['playbook/hooks/half-header.sh', 3], ['playbook/hooks/no-header.sh', 4], ['playbook/hooks/no-tool.sh', 1],
    ]);
    assert.deepEqual(files[6].found, ['"Tool:" line could not read']);
    assert.deepEqual(files.flatMap((f) => f.found.map((found) => `${f.file}: ${found}`)), view.warnings.map((w) => `${w.file}: ${w.message}`));
    assert.doesNotMatch(html, /is-ready|Ready to export\./);
    // The test server has no export, so there is nothing to press; in the app the link is there, and the app checks again.
    assert.doesNotMatch(html, /href="action:/);
    assert.match((await openPage(site, '#/playbook', { config: { demo: false, actions: true } })).html(), /href="action:export-playbook"/);
  });
});

describe('the changelog, the rules and the folders, one case each', () => {
  const read = (more, options = {}) => withSite({ demo: false, ...options, prepare: withPlaybook('playbook-full', more) }, (site) => site.api.playbook());
  const changelog = (body) => (dir) => fs.writeFileSync(path.join(dir, 'CHANGELOG.md'), body);
  const problems = (view) => view.warnings.map((w) => `${w.file}: ${w.message}`);

  test('no CHANGELOG.md: no version, and that is not a problem', async () => {
    const view = await read((dir) => fs.rmSync(path.join(dir, 'CHANGELOG.md')));
    assert.deepEqual([view.version, view.date, view.changelogFound, view.warnings, view.cards.length], [null, null, false, [], 6]);
  });

  test('a changelog with no "## " entry', async () => {
    const view = await read(changelog('# Changelog\n\nNothing yet.\n\n### 1.0.0 · 2026-06-02\n'));
    assert.deepEqual([view.version, view.date], [null, null]);
    assert.deepEqual(problems(view), ['playbook/CHANGELOG.md: newest entry could not read: no "## <version> · <date>" heading found']);
  });

  test('a newest entry whose date could not be read keeps its version, and the page says so', async () => {
    await withSite({ demo: false, prepare: withPlaybook('playbook-full', changelog('## 2.0.0 · 03/08/2026\n\n- Could be March or August.\n')) }, async (site) => {
      const view = await site.api.playbook();
      assert.deepEqual([view.version, view.date, view.dateText], ['2.0.0', null, '03/08/2026']);
      assert.deepEqual(problems(view), ['playbook/CHANGELOG.md: newest entry\'s date could not read ("03/08/2026")']);
      assert.equal(versionLine((await openPage(site, '#/playbook', { config: { demo: false } })).html()), 'Version 2.0.0 · date could not read');
    });
  });

  test('a date that does not exist is refused', async () => {
    assert.deepEqual(problems(await read(changelog('## 2.0.0 · 2026-02-30\n'))), ['playbook/CHANGELOG.md: newest entry\'s date could not read ("2026-02-30")']);
  });

  test('between the version and the date, "·", "-", "–" or "—" is read; anything else is not the form', async () => {
    for (const mark of ['·', '-', '–', '—']) {
      const view = await read(changelog(`# Changelog\n\n## 2.0.0-rc.1 ${mark} Nov 1, 2026\n\n- One.\n\n## 1.2.0 ${mark} 2026-10-01\n`));
      assert.deepEqual([view.version, view.date, view.dateText, view.warnings, view.exportCheck], ['2.0.0-rc.1', '2026-11-01', 'Nov 1, 2026', [], READY], mark);
    }
    for (const heading of ['## 2.0.0, 2026-11-01', '## 2.0.0 : 2026-11-01', '## 2.0.0-2026-11-01', '## 2.0.0 2026-11-01']) {
      const view = await read(changelog(`${heading}\n`));
      assert.equal(view.version, null, heading);
      assert.deepEqual(problems(view), [`playbook/CHANGELOG.md: newest entry could not read ("${heading}"): not in the form "## <version> · <date>"`]);
    }
  });

  test('the date is read as "Last reviewed" is: Nov 1, 2026 or 2026-11-01', async () => {
    for (const written of ['Nov 1, 2026', 'November 1 2026', '2026-11-01']) {
      const view = await read(changelog(`# Changelog\n\n## v3 · ${written}\n\n- One.\n\n## 2.0.0 · 2026-10-01\n`));
      assert.deepEqual([view.version, view.date, view.dateText, view.warnings], ['v3', '2026-11-01', written, []], written);
    }
  });

  test('a changelog that is not newest first: which version is current could not be read, so none is shown', async () => {
    const view = await read(changelog('## 1.0.0 · 2026-06-02\n\n- First.\n\n## 1.2.0 · Oct 1, 2026\n\n- Newest, but written last.\n'));
    assert.deepEqual([view.version, view.date, view.dateText], [null, null, null]);
    assert.deepEqual(problems(view), ['playbook/CHANGELOG.md: newest entry could not read: "1.0.0 · 2026-06-02" is first, but "1.2.0 · Oct 1, 2026" is dated after it']);
  });

  test('rules.md: numbered lines after the first list has ended are reported, not shown and not dropped silently', async () => {
    const view = await read((dir) => fs.appendFileSync(path.join(dir, 'rules.md'), '\n## More\n\n1. A rule in a second list.\n2. And another.\n'));
    assert.equal(view.cards[0].rulesHtml.length, 4);
    assert.deepEqual(problems(view), ['playbook/rules.md: rules after the first numbered list could not read: 2 numbered lines come after it ended']);
  });

  test('rules.md: a "Purpose:" with nothing after it is missing; the next line is never taken as its value', async () => {
    const view = await read((dir) => fs.writeFileSync(path.join(dir, 'rules.md'), 'Purpose:\nLast reviewed: 2026-10-01\n\n1. One rule.\n'));
    assert.deepEqual([view.cards[0].purposeHtml, view.cards[0].lastReviewed, view.cards[0].rulesHtml], [null, '2026-10-01', ['One rule.']]);
    assert.deepEqual(problems(view), ['playbook/rules.md: "Purpose:" line could not read']);
  });

  test('only the named places are read: a skill folder needs SKILL.md, an agent is a .md file, a guardrail a .sh file', async () => {
    const view = await read((dir) => {
      fs.mkdirSync(path.join(dir, 'skills', 'empty-folder'));
      fs.writeFileSync(path.join(dir, 'skills', 'loose-file.md'), 'Purpose: not a skill\n');
      fs.writeFileSync(path.join(dir, 'agents', 'notes.txt'), 'Purpose: not an agent\n');
      fs.mkdirSync(path.join(dir, 'agents', 'folder.md'));
      fs.writeFileSync(path.join(dir, 'hooks', 'hooks.json'), '{}\n');
      fs.writeFileSync(path.join(dir, 'hooks', 'README.md'), '# Purpose: not a guardrail\n');
      fs.mkdirSync(path.join(dir, 'hooks', 'folder.sh'));
      fs.writeFileSync(path.join(dir, 'README.md'), 'Purpose: not read\n\n1. Not a rule.\n');
      fs.mkdirSync(path.join(dir, 'extras'));
      fs.writeFileSync(path.join(dir, 'extras', 'more-rules.md'), '1. Not read.\n');
    });
    assert.equal(view.cards.length, 6);
    assert.deepEqual(view.warnings, []);
  });

  test('a link under playbook/ is never read or followed: to people.md, to meeting-notes/, or to a file outside the workspace', async () => {
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-playbook-outside-'));
    try {
      fs.writeFileSync(path.join(outside, 'rules.md'), 'Purpose: Zanzibar-outside\nLast reviewed: 2026-10-01\n\n1. Quillfeather-outside.\n');
      await withSite({
        demo: false,
        prepare: withPlaybook('playbook-full', (dir, root) => {
          // The rules are a link to people.md, a skill is a link to meeting-notes/, an agent is a link to a file outside.
          fs.rmSync(path.join(dir, 'rules.md'));
          fs.symlinkSync(path.join(root, 'people.md'), path.join(dir, 'rules.md'));
          fs.symlinkSync(path.join(root, 'meeting-notes'), path.join(dir, 'skills', 'notes'));
          fs.symlinkSync(path.join(outside, 'rules.md'), path.join(dir, 'agents', 'outside.md'));
          // A skill folder that is real, holding a link to a summary as its SKILL.md; and a link the page has no use for.
          fs.mkdirSync(path.join(dir, 'skills', 'summary'));
          fs.symlinkSync(path.join(root, 'meeting-notes', '2026-09-22_dana-kevin_1on1.md'), path.join(dir, 'skills', 'summary', 'SKILL.md'));
          fs.mkdirSync(path.join(dir, 'extras'));
          fs.symlinkSync(path.join(root, 'people.md'), path.join(dir, 'extras', 'who.md'));
        }),
      }, async (site) => {
        const before = snapshotWithLinks(site.root);
        const res = await site.api.playbookRaw();
        assert.equal(res.status, 200, res.text.slice(0, 300));
        const links = ['playbook/agents/outside.md', 'playbook/extras/who.md', 'playbook/rules.md', 'playbook/skills/notes', 'playbook/skills/summary/SKILL.md'];
        assert.deepEqual(res.json.warnings, links.map((file) => ({ file, message: 'is a link, not a file' })));
        // Each one blocks the export.
        assert.deepEqual(res.json.exportCheck, { ready: false, findings: links.map((file) => ({ file, found: 'is a link, not a file' })) });
        // No card is made from a link, and nothing behind one is in the answer: no one from people.md, no summary.
        assert.deepEqual(res.json.cards.map((c) => c.file), ['playbook/skills/decision-record/SKILL.md', 'playbook/skills/handoff-note/SKILL.md',
          'playbook/agents/release-notes.md', 'playbook/hooks/block-force-push.sh', 'playbook/hooks/keep-secrets-out.sh']);
        assert.doesNotMatch(res.text, /Zanzibar|Quillfeather|Whitfield|Praveen|Riley|Torres|SRE Manager|Harborline|Attendees|Action Items|A-26\d{4}-\d/);
        const html = (await openPage(site, '#/playbook', { config: { demo: false } })).html();
        assert.match(html, /<strong>5 things could not be read\.<\/strong>/);
        assert.match(text(html), /Not ready to export\. The check found 5 things in 5 files\./);
        assert.match(html, /<li class="export-file"><code>playbook\/skills\/notes<\/code>\s*<ul><li class="export-finding">is a link, not a file<\/li><\/ul>/);
        assert.doesNotMatch(html, /Whitfield|Praveen|Harborline|Zanzibar/);
        assert.deepEqual(changedFiles(before, snapshotWithLinks(site.root)), []);
      });
    } finally {
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });

  test('playbook/ itself as a link is a playbook none of which is read', async () => {
    await withSite({
      demo: false,
      prepare: withPlaybook('playbook-full', (dir, root) => {
        fs.renameSync(dir, path.join(root, 'the-real-playbook'));
        fs.symlinkSync(path.join(root, 'the-real-playbook'), dir);
      }),
    }, async (site) => {
      const view = await site.api.playbook();
      assert.deepEqual([view.found, view.cards, view.version], [true, [], null]);
      assert.deepEqual(view.warnings, [{ file: 'playbook', message: 'is a link, not a file' }]);
      assert.deepEqual(view.exportCheck, { ready: false, findings: [{ file: 'playbook', found: 'is a link, not a file' }] });
    });
  });
});

// The export check (0.5.0 step 2): what it looks for in the files a kit would carry, one case each, on a copy of the
// sample, whose people.md names Kevin Collins, Dana Whitfield, Praveen Iyer, Sam Torres and Riley Brooks.
describe('the export check', () => {
  const check = (more) => withSite({ demo: false, prepare: withPlaybook('playbook-full', more) }, async (site) => {
    const before = snapshot(site.root);
    const view = await site.api.playbook();
    assert.deepEqual(changedFiles(before, snapshot(site.root)), [], 'the check writes nothing');
    return view;
  });
  const found = (view) => view.exportCheck.findings.map((f) => `${f.file}${f.line ? `:${f.line}` : ''}: ${f.found}`);
  const write = (rel, body) => (dir) => fs.writeFileSync(path.join(dir, rel), body);
  const append = (rel, body) => (dir) => fs.appendFileSync(path.join(dir, rel), body);

  test('the full playbook is ready, and so is one with only a changelog', async () => {
    assert.deepEqual((await check()).exportCheck, READY);
    const bare = await check((dir) => { for (const f of ['rules.md', 'skills', 'agents', 'hooks']) fs.rmSync(path.join(dir, f), { recursive: true }); });
    assert.deepEqual([bare.cards, bare.exportCheck], [[], READY]);
  });

  test('a name from people.md: the Name or an "Also called" name, as a whole word, in any case', async () => {
    const view = await check(write('skills/handoff-note/who.md', [
      'Hand the on-call notes to RILEY.',
      'sam torres reviews them; Praveen\'s sign-off comes last.',
      'The same goes for a sample, for Samantha and for Danas: none of these is a name.',
      'Kevin',
      '   Collins, across two lines.',
    ].join('\n')));
    assert.deepEqual(found(view), [
      'playbook/skills/handoff-note/who.md:1: the name "Riley", from people.md',
      'playbook/skills/handoff-note/who.md:2: the name "Sam Torres", from people.md',
      'playbook/skills/handoff-note/who.md:2: the name "Sam", from people.md',
      'playbook/skills/handoff-note/who.md:2: the name "Praveen", from people.md',
      'playbook/skills/handoff-note/who.md:4: the name "Kevin Collins", from people.md',
      'playbook/skills/handoff-note/who.md:4: the name "Kevin", from people.md',
    ]);
    // Nothing is said of the cards: the check blocks the export, not the page.
    assert.deepEqual([view.warnings, view.cards.length], [[], 6]);
  });

  test('a name in a file\'s own name counts too', async () => {
    const view = await check((dir) => fs.renameSync(path.join(dir, 'agents', 'release-notes.md'), path.join(dir, 'agents', 'dana-release-notes.md')));
    assert.deepEqual(found(view), ['playbook/agents/dana-release-notes.md: in the file\'s name: the name "Dana", from people.md']);
  });

  // The folder that holds home folders on a Mac, put together here: no committed file spells it out (tools/publish.mjs
  // scans for it).
  const USERS = `/${'Users'}/`;
  test('a path under a home folder: one that starts with the Users folder, ~/… and C:\\Users\\…', async () => {
    const view = await check(write('skills/handoff-note/where.md', `Save it in ${USERS}someone/handoffs/today.md.\n\nOr in ~/handoffs, or on Windows in C:\\Users\\someone\\handoffs.\nNot these: docs${USERS}guide.md, example.com/home/page, /usr/local/bin.\n`));
    assert.deepEqual(found(view), [
      `playbook/skills/handoff-note/where.md:1: a path under a home folder: ${USERS}someone/handoffs/today.md`,
      'playbook/skills/handoff-note/where.md:3: a path under a home folder: ~/handoffs',
      'playbook/skills/handoff-note/where.md:3: a path under a home folder: C:\\Users\\someone\\handoffs',
    ]);
  });

  test('an email address, in a script as in a rule', async () => {
    const view = await check((dir) => {
      append('hooks/block-force-push.sh', '# Questions to release-team@example.com\n')(dir);
      append('rules.md', '5. Send the weekly note to team.leads+notes@example.co.uk.\n')(dir);
    });
    assert.deepEqual(found(view), [
      'playbook/rules.md:11: an email address: team.leads+notes@example.co.uk',
      'playbook/hooks/block-force-push.sh:15: an email address: release-team@example.com',
    ]);
  });

  test('the words "Manager-only", in any case', async () => {
    const view = await check(append('CHANGELOG.md', '\n- Taken from a manager-only note.\n- MANAGER-ONLY, again. A manager only signs off: that is not it.\n'));
    assert.deepEqual(found(view), ['playbook/CHANGELOG.md:16: the words "Manager-only"', 'playbook/CHANGELOG.md:17: the words "Manager-only"']);
  });

  test('a file that is not text: a picture in a skill\'s folder, or text with a NUL in it', async () => {
    const view = await check((dir) => {
      fs.writeFileSync(path.join(dir, 'skills', 'handoff-note', 'logo.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xff]));
      fs.writeFileSync(path.join(dir, 'skills', 'decision-record', 'data.md'), 'text\0more\n');
    });
    assert.deepEqual(found(view), ['playbook/skills/decision-record/data.md: is not text', 'playbook/skills/handoff-note/logo.png: is not text']);
  });

  test('a hidden file in a skill\'s folder, such as .DS_Store, stays behind and is not looked at', async () => {
    const view = await check((dir) => fs.writeFileSync(path.join(dir, 'skills', 'handoff-note', '.DS_Store'), Buffer.from([0, 1, 2, 0xff])));
    assert.deepEqual(view.exportCheck, READY);
  });

  test('no version: no changelog, or a changelog whose newest entry could not be read', async () => {
    assert.deepEqual(found(await check((dir) => fs.rmSync(path.join(dir, 'CHANGELOG.md')))), ['playbook/CHANGELOG.md: not found, so the playbook has no version']);
    assert.deepEqual(found(await check(write('CHANGELOG.md', '# Changelog\n\nNothing yet.\n'))), ['playbook/CHANGELOG.md: newest entry could not read: no "## <version> · <date>" heading found']);
  });

  test('a version that could not name a folder, such as one with "../" in it', async () => {
    for (const version of ['../../outside', 'a/b', '.hidden']) {
      assert.deepEqual(found(await check(write('CHANGELOG.md', `## ${version} · 2026-10-01\n`))),
        [`playbook/CHANGELOG.md: the version "${version}" can't name the kit's folder: a version is letters, digits, ".", "-", "_" and "+" only`], version);
    }
  });

  test('a guardrail without "# Tool:", or with something that is not a tool\'s name there', async () => {
    const script = (tool) => `#!/bin/sh\n# Purpose: p\n# Blocks: b\n${tool}# Last reviewed: 2026-10-01\nexit 0\n`;
    assert.deepEqual(found(await check(write('hooks/x.sh', script('')))), ['playbook/hooks/x.sh: "Tool:" line could not read']);
    assert.deepEqual(found(await check(write('hooks/x.sh', script('# Tool:\n')))), ['playbook/hooks/x.sh: "Tool:" line could not read']);
    assert.deepEqual(found(await check(write('hooks/x.sh', script('# Tool: every tool\n')))),
      ['playbook/hooks/x.sh: "Tool:" line could not read ("every tool"): it takes a tool\'s name, such as Bash, or several with "|" between them']);
    const several = await check(write('hooks/x.sh', script('# Tool: Edit|Write|mcp__files__write\n')));
    assert.deepEqual([several.exportCheck, several.cards.at(-1).tool], [READY, 'Edit|Write|mcp__files__write']);
  });

  test('a guardrail whose file name could not be written into a command', async () => {
    const view = await check((dir) => fs.renameSync(path.join(dir, 'hooks', 'keep-secrets-out.sh'), path.join(dir, 'hooks', 'keep "secrets" out.sh')));
    assert.deepEqual(found(view), ['playbook/hooks/keep "secrets" out.sh: its name can\'t be written into a guardrail\'s command: a script\'s name is letters, digits, ".", "-" and "_" only']);
  });

  test('people.md that could not be read blocks too: its names can\'t be looked for; with no people.md there are none', async () => {
    const view = await check((dir, root) => fs.writeFileSync(path.join(root, 'people.md'), '# People\n\nNo table.\n'));
    assert.deepEqual(found(view), ['people.md: the table could not read, so its names can\'t be looked for']);
    assert.deepEqual((await check((dir, root) => fs.rmSync(path.join(root, 'people.md')))).exportCheck, READY);
  });

  test('the page shows each file once, with its findings and their lines', async () => {
    await withSite({
      demo: false,
      prepare: withPlaybook('playbook-full', (dir) => {
        append('rules.md', '5. Ask Dana first.\n6. Or write to dana@example.com.\n')(dir);
        append('CHANGELOG.md', '- From a Manager-only note.\n')(dir);
      }),
    }, async (site) => {
      const html = (await openPage(site, '#/playbook', { config: { demo: false } })).html();
      const box = html.match(/<div class="playbook-export is-blocked" id="playbook-export">([^]*?)\n    <\/div>/)[1];
      assert.match(text(box), /^Not ready to export\. The check found 4 things in 2 files\./);
      const files = box.split('<li class="export-file">').slice(1).map((f) => [text(f.match(/^<code>([^<]*)<\/code>/)[1]), [...f.matchAll(/<li class="export-finding">([^]*?)<\/li>/g)].map((m) => text(m[1]))]);
      assert.deepEqual(files, [
        ['playbook/CHANGELOG.md', ['line 15: the words "Manager-only"']],
        ['playbook/rules.md', ['line 11: the name "Dana", from people.md', 'line 12: an email address: dana@example.com', 'line 12: the name "Dana", from people.md']],
      ]);
      // The cards are all there, and nothing "could not be read": the findings are the export's, not the page's.
      assert.doesNotMatch(html, /could not be read|class="cnr"/);
      assert.equal(sections(html).reduce((n, g) => n + g.cards.length, 0), 6);
    });
  });
});

describe('the core\'s playbook reader and its kit', () => {
  const read = (file) => fs.readFileSync(path.join(SITE_DIR, 'core', 'src', file), 'utf8').split('#[cfg(test)]')[0];
  const source = read('playbook.rs');
  const kit = read('kit.rs');

  test('names only paths under playbook/, and reads one file outside it: people.md, for the export check', () => {
    // Every constant that is a path, not a message.
    const paths = [...source.matchAll(/^(?:pub )?const \w+: &str = "([^" ]+)";$/gm)].map((m) => m[1]);
    assert.equal(paths.length, 6);
    for (const p of paths) assert.match(p, /^playbook(\/|$)/);
    assert.equal(source.match(/people::load_people\(/g).length, 1);
    // Files are read in one place, never through a link; the kit reads none.
    assert.equal(source.match(/\.read_plain\(/g).length, 1);
    assert.doesNotMatch(source, /read_text|\.resolve\(|\.exists\(|list_dir|read_to_string|canonicalize/);
    assert.doesNotMatch(kit, /Workspace|read_plain|read_text|read_to_string|\bws\b/);
  });

  test('have no call that writes, creates, renames or removes a file', () => {
    for (const text of [source, kit]) assert.doesNotMatch(text, /fs::|store::|\bwrite\w*\(|create_dir|rename|remove_|File::|OpenOptions/);
  });

  test('the core has no route that exports: only the app does, after the check', () => {
    const lib = read('lib.rs');
    assert.doesNotMatch(lib, /"\/api\/[^"]*(export|kit)[^"]*"/);
    assert.equal(lib.match(/playbook::kit\(/g).length, 1);
  });
});
