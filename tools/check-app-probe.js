// Run inside the app window by tools/check-app.mjs (app built with --features probe). It uses the pages the
// way a person would: clicks, form fields, the switch, a reload. It reports by requesting /__probe/<what>,
// which the app prints. MODE is replaced by the check script: "session", "restart", "welcome", "missing",
// "missing-files", "unreadable-files", "file-menu", "briefing" (the sample as shipped, for Today's values and its own
// starter playbook on the Playbook page), "starter" (Today, and its starter playbook), "playbook-none" (a copy of the
// sample without playbook/, for the page's empty state), "playbook" (a copy of the sample with the tests' full
// playbook), "playbook-findings" (the same with things the export check finds), "shared" (a copy of the sample with
// shared notes: one summary with none, one whose note the check finds something in, a note that names no summary and
// a summary whose file name can't be passed to Terminal), "refresh" (a copy of the sample as shipped, whose shared/
// check-app.mjs changes while the window is left and come back to) or
// "new-workspace" (New Workspace… on the welcome window, then "Set up in Claude Code").
// PRIVATE_TEXTS is replaced with the starts of the Manager-only notes and the note between meetings in the briefing
// workspace, none of which may show on Today.
// ODD_NAME is replaced with the file name of a summary that has spaces, an apostrophe, an ampersand and an
// accented letter (decision 76). NOTE_TEXT and MEETING_NOTE are the texts of the two notes between meetings it adds
// (step 8), each with a word found nowhere else.
(async () => {
  if (window.__probed) return;
  window.__probed = true;
  const MODE = '__MODE__';
  const ODD_NAME = '__ODD_NAME__';
  const NOTE_TEXT = '__NOTE_TEXT__';
  const MEETING_NOTE = '__MEETING_NOTE__';
  const PRIVATE_TEXTS = '__PRIVATE_TEXTS__';
  const NOTE_WORD = NOTE_TEXT.split(':')[0];
  const MEETING_WORD = MEETING_NOTE.split(':')[0];
  const report = (what, data) => fetch(`/__probe/${what}?${encodeURIComponent(JSON.stringify(data ?? null))}`).catch(() => {});
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (f, label, ms = 8000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) { const v = f(); if (v) return v; await sleep(50); }
    throw new Error(`timed out waiting for ${label}`);
  };
  const app = document.getElementById('app');
  const go = async (hash) => {
    location.hash = hash;
    await sleep(80);
    await waitFor(() => !app.querySelector('.loading'), `${hash} to load`);
    await sleep(150);
  };
  const pageState = (name) => ({
    name,
    error: app.querySelector('.notice-error')?.textContent.trim() || null,
    invalidDate: document.body.innerText.includes('Invalid Date'),
    couldNotRead: (document.body.innerText.match(/could not read/g) || []).length,
    title: document.title,
    demoBadge: !document.getElementById('demo-badge').hidden,
    textLength: app.innerText.length,
  });
  // A screenshot is never taken while a private note is on the page or the switch is on.
  const shot = async (name) => {
    const privateOnScreen = !!document.querySelector('.private-note') || document.getElementById('private-switch')?.checked === true;
    if (privateOnScreen) { await report('shot-refused', { name }); return; }
    await report('shot', name);
    await sleep(1200);
  };
  const json = async (path) => (await fetch(path, { cache: 'no-store' })).json();
  const violations = [];
  document.addEventListener('securitypolicyviolation', (e) => violations.push({ directive: e.violatedDirective, blocked: e.blockedURI }));
  const privateMeeting = async () => {
    for (const m of (await json('/api/meetings')).meetings) {
      if ((await json(`/api/meeting?file=${encodeURIComponent(m.file)}`)).privateNotes > 0) return m.file;
    }
    return null;
  };
  // Meetings' warnings (0.3.2): the panel and every group are opened as a person opens them, by clicking their
  // summaries; each group's count, kind and the files it shows are read, with the total in the first line, the
  // warnings the core gives and Today's last line; a screenshot is taken open, and all is closed again.
  const meetingsWarnings = async () => {
    const warnings = (await json('/api/meetings')).warnings.length;
    const todayFoot = (await json('/api/today')).foot?.couldNotRead ?? null;
    const panel = document.getElementById('meetings-warnings');
    if (!panel) return { panel: false, warnings, todayFoot };
    panel.querySelector(':scope > summary').click();
    await sleep(100);
    const details = [...panel.querySelectorAll('details.warning-group')];
    for (const g of details) g.querySelector(':scope > summary').click();
    await sleep(300);
    const groups = details.map((g) => ({
      count: Number(g.querySelector('.warning-count')?.textContent),
      kind: g.querySelector(':scope > summary').textContent.replace(/^\s*\d+\s*/, '').trim(),
      open: g.open,
      files: [...g.querySelectorAll(':scope > ul > li > code')].filter((c) => c.getClientRects().length > 0).map((c) => c.textContent),
    }));
    const total = Number(panel.querySelector(':scope > summary strong')?.textContent.match(/^\d+/)?.[0]);
    const result = { panel: panel.open, total, warnings, todayFoot, groups };
    await shot('meetings-warnings');
    for (const g of details) g.open = false;
    panel.open = false;
    await sleep(100);
    return result;
  };
  // Meetings' tracked table (0.4.2): how it starts, by the 15-row rule; the button clicked as a person clicks it, with
  // the table shown, a filter changed and put back, then hidden (a screenshot), and shown again for the rest of the session.
  const trackedToggle = async () => {
    const rows = (await json('/api/meetings')).tracked.length;
    const button = document.getElementById('tracked-toggle');
    if (!button) return { button: false, rows };
    const look = () => ({
      text: button.textContent.trim(),
      expanded: button.getAttribute('aria-expanded'),
      controls: button.getAttribute('aria-controls'),
      shown: ['tracked-filters', 'tracked-table', 'tracked-legend'].filter((id) => document.getElementById(id)?.getClientRects().length > 0),
      headingShown: document.getElementById('tracked-h')?.getClientRects().length > 0,
      buttonShown: button.getClientRects().length > 0,
      count: document.getElementById('tracked-count').textContent.trim(),
      focused: document.activeElement === button,
    });
    const press = async () => { button.focus(); button.click(); await sleep(200); return look(); };
    const states = [look()];
    if (!states[0].shown.length) states.push(await press());
    // With the table shown, "Hide suggested" changes the count and is put back.
    const suggested = document.getElementById('hide-suggested');
    suggested.click();
    await sleep(150);
    const filtered = document.getElementById('tracked-count').textContent.trim();
    suggested.click();
    await sleep(150);
    states.push(await press());
    await shot('meetings-tracked-hidden');
    states.push(await press());
    return { rows, states, filtered, end: look() };
  };
  const switchState = () => ({ on: document.getElementById('private-switch')?.checked ?? null, privateNotesShown: app.querySelectorAll('.private-note').length });

  // The window's inner width, set through the app (the page can't resize its own window).
  const resize = async (width, height = 900) => {
    await fetch(`/__probe/resize?${encodeURIComponent(JSON.stringify([width, height]))}`).catch(() => {});
    await waitFor(() => Math.abs(window.innerWidth - width) <= 1, `the window to be ${width} px wide`);
    await sleep(400);
  };
  // The Board's layout: no card's ID or title is cut off, and nothing overflows its card or its column.
  const boardLayout = () => {
    const problems = [];
    const within = (a, b) => a.left >= b.left - 0.5 && a.right <= b.right + 0.5;
    const name = (el) => el.getAttribute('class') || el.tagName.toLowerCase();
    let cards = 0;
    for (const col of app.querySelectorAll('.column')) {
      const cr = col.getBoundingClientRect();
      for (const card of col.querySelectorAll('.card')) {
        cards++;
        const r = card.getBoundingClientRect();
        const id = card.dataset.id;
        if (!within(r, cr)) problems.push(`${id}: the card overflows its column`);
        for (const el of card.querySelectorAll('*')) {
          const er = el.getBoundingClientRect();
          if (er.width > 0 && !within(er, r)) problems.push(`${id}: ${name(el)} overflows its card`);
        }
        for (const sel of ['.card-id', '.card-title']) {
          const el = card.querySelector(sel);
          if (!el) { if (sel === '.card-title' || !card.classList.contains('card-own')) problems.push(`${id}: no ${sel}`); continue; }
          if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) problems.push(`${id}: ${sel} is cut off`);
        }
      }
    }
    return { width: window.innerWidth, columns: app.querySelectorAll('.column').length, cards, problems: problems.slice(0, 20), problemCount: problems.length };
  };
  // Today's layout (0.3.0): the page never scrolls sideways; the tiles and every panel sit inside the page, nothing in
  // one runs outside it, every row sits inside its panel, and no chip, title, count or heading is cut off. Team health
  // is beside the list, or below it when there isn't room.
  const todayLayout = () => {
    const problems = [];
    const within = (a, b) => a.left >= b.left - 0.5 && a.right <= b.right + 0.5;
    const name = (el) => el.id || el.getAttribute('class') || el.tagName.toLowerCase();
    if (document.documentElement.scrollWidth > window.innerWidth + 1) problems.push(`the page is ${document.documentElement.scrollWidth} px wide`);
    const page = app.getBoundingClientRect();
    const panels = [...app.querySelectorAll('.today-head, .tile, .brief-panel')];
    for (const p of panels) {
      const pr = p.getBoundingClientRect();
      if (!within(pr, page)) problems.push(`${name(p)} overflows the page`);
      for (const el of p.querySelectorAll('*')) {
        const er = el.getBoundingClientRect();
        if (er.width > 0 && !el.closest('.search-results') && !within(er, pr)) problems.push(`${name(p)}: ${name(el)} overflows it`);
      }
    }
    let rows = 0;
    for (const row of app.querySelectorAll('.today-row')) {
      rows++;
      const r = row.getBoundingClientRect();
      if (!within(r, row.closest('.brief-panel').getBoundingClientRect())) problems.push(`${row.dataset.id}: the row overflows its panel`);
      for (const el of row.querySelectorAll('*')) {
        const er = el.getBoundingClientRect();
        if (er.width > 0 && !within(er, r)) problems.push(`${row.dataset.id}: ${name(el)} overflows its row`);
      }
    }
    for (const el of app.querySelectorAll('.chip, .today-title, h1, h2, .tile-label, .tile-count, .tile-sub, .team-name, .team-sub, .reflection-text, .number-value, .number-note')) {
      if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) problems.push(`${name(el.closest('[id]') || el)}: ${name(el)} is cut off`);
    }
    // A meeting link's date never breaks: "Sep 15" sits on one line, and is kept there by white-space: nowrap.
    const dates = [...app.querySelectorAll('.today-row a[href^="#/meetings/"]')].map((a) => a.querySelector('.nowrap'));
    const wrapped = dates.filter((d) => !d || getComputedStyle(d).whiteSpace !== 'nowrap' || lines(d) > 1).map((d) => d?.textContent ?? 'no date part');
    const now = document.getElementById('group-now')?.getBoundingClientRect();
    const team = document.getElementById('group-team')?.getBoundingClientRect();
    return {
      width: window.innerWidth,
      meetingDates: { count: dates.length, wrapped },
      tiles: app.querySelectorAll('.brief-tiles .tile').length,
      panels: [...app.querySelectorAll('.brief-panel')].map((p) => p.querySelector('h2')?.textContent.trim()),
      rows,
      teamBeside: !!(now && team) && team.left >= now.right - 0.5 && team.top < now.bottom,
      teamBelow: !!(now && team) && team.top >= now.bottom - 0.5,
      sub: document.getElementById('today-sub')?.textContent.trim() || null,
      count: document.getElementById('today-count')?.textContent || null,
      problems: problems.slice(0, 20),
      problemCount: problems.length,
    };
  };
  // Today's whole list, past the first seven.
  const showAllToday = async () => {
    const more = document.getElementById('now-more');
    if (more && /^Show all/.test(more.textContent.trim())) { more.click(); await sleep(150); }
  };
  // What Today shows: the tiles as label, count and second line; the list; the filter line; the reflections; the numbers.
  const tileValues = () => Object.fromEntries([...app.querySelectorAll('.brief-tiles .tile')].map((t) => [t.id.replace('tile-', ''),
    [t.querySelector('.tile-label').textContent.trim(), t.querySelector('.tile-count').textContent.trim(), t.querySelector('.tile-sub').textContent.trim()]]));
  const todayRows = () => [...app.querySelectorAll('#group-now .today-row')].map((r) => r.dataset.id);
  // The window shows only so much: a second screenshot with the lower panels in view.
  const shotLower = async (name, id) => {
    document.getElementById(id)?.scrollIntoView({ block: 'start' });
    await sleep(250);
    await shot(name);
    window.scrollTo(0, 0);
    await sleep(100);
  };
  const reflectionDates = () => [...app.querySelectorAll('.reflection-date')].map((a) => [decodeURIComponent(a.getAttribute('href')), a.textContent.trim()]);

  // People, a person's page and Agents: the page never scrolls sideways; every row, card and section head sits inside
  // its block, nothing in one runs outside it, and no chip, title or ID is cut off.
  const sectionLayout = (name) => {
    const problems = [];
    const within = (a, b) => a.left >= b.left - 0.5 && a.right <= b.right + 0.5;
    const label = (el) => el.getAttribute('class') || el.tagName.toLowerCase();
    if (document.documentElement.scrollWidth > window.innerWidth + 1) problems.push(`the page is ${document.documentElement.scrollWidth} px wide`);
    const blocks = [...app.querySelectorAll('.today-group, .page-section')];
    let rows = 0;
    for (const block of blocks) {
      const br = block.getBoundingClientRect();
      for (const row of block.querySelectorAll('.today-row, .today-person, .person-meeting, .people-not-in li, .agent-card, .section-head, .note-row, .note-box')) {
        rows++;
        const r = row.getBoundingClientRect();
        const id = row.dataset.id || row.querySelector('.today-title, .agent-name, h2')?.textContent.trim() || row.textContent.trim().slice(0, 40);
        if (!within(r, br)) problems.push(`${id}: ${label(row)} overflows its block`);
        for (const el of row.querySelectorAll('*')) {
          const er = el.getBoundingClientRect();
          if (er.width > 0 && !within(er, r)) problems.push(`${id}: ${label(el)} overflows its ${label(row)}`);
        }
        for (const el of row.querySelectorAll('.chip, .today-title, .today-id, .you-label, .badge, .note-marker, .note-date')) {
          if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) problems.push(`${id}: ${label(el)} is cut off`);
        }
      }
    }
    return {
      name, width: window.innerWidth,
      blocks: blocks.map((b) => b.querySelector('h2')?.textContent.trim() || b.getAttribute('aria-label') || '?'),
      rows, problems: problems.slice(0, 20), problemCount: problems.length,
    };
  };
  // The Playbook page as drawn (0.5.0): the notice when the workspace has no playbook/ folder, or the version line and
  // each group's cards with their fields; and anything a person could press or type in, which the page must not have.
  const playbookState = () => ({
    page: document.body.dataset.page,
    current: document.querySelector('.site-nav a[aria-current="page"]')?.dataset.page || null,
    heading: app.querySelector('h1')?.textContent.trim() || null,
    error: app.querySelector('.notice-error')?.textContent.trim() || null,
    notice: document.getElementById('playbook-missing')?.textContent.replace(/\s+/g, ' ').trim() || null,
    noticeShown: document.getElementById('playbook-missing')?.getClientRects().length > 0,
    helpLink: document.getElementById('playbook-missing')?.querySelector('a')?.getAttribute('href') || null,
    version: document.getElementById('playbook-version')?.textContent.replace(/\s+/g, ' ').trim() || null,
    groups: [...app.querySelectorAll('.playbook-group')].map((g) => ({
      heading: g.querySelector('h2')?.textContent.trim(),
      cards: [...g.querySelectorAll('.playbook-card')].map((c) => ({
        name: c.querySelector('.agent-name')?.textContent.trim(),
        badge: c.querySelector('.badge')?.textContent.trim(),
        fields: Object.fromEntries([...c.querySelectorAll('.agent-fields dt')].map((dt) => [dt.textContent.trim(), dt.nextElementSibling?.textContent.replace(/\s+/g, ' ').trim()])),
        rules: c.querySelector('details.agent-rules summary')?.textContent.trim() ?? null,
        rulesOpen: c.querySelector('details.agent-rules')?.open ?? null,
      })),
    })),
    // What the export check says (0.5.0 step 2): "Ready to export", or the findings grouped by file, and the app's
    // "Export…" link.
    exportCheck: (() => {
      const box = document.getElementById('playbook-export');
      if (!box) return null;
      const first = app.querySelector('.playbook-group');
      const version = document.getElementById('playbook-version');
      return {
        ready: box.classList.contains('is-ready'), blocked: box.classList.contains('is-blocked'),
        shown: box.getClientRects().length > 0,
        text: box.querySelector('p')?.textContent.replace(/\s+/g, ' ').trim() || null,
        files: [...box.querySelectorAll('.export-file')].map((f) => ({
          file: f.querySelector('code')?.textContent || null,
          found: [...f.querySelectorAll('.export-finding')].map((li) => li.textContent.replace(/\s+/g, ' ').trim()),
        })),
        button: box.querySelector('#playbook-export-button')?.getAttribute('href') || null,
        buttonText: box.querySelector('#playbook-export-button')?.textContent.trim() || null,
        belowVersion: !!version && version.getBoundingClientRect().bottom <= box.getBoundingClientRect().top + 0.5,
        aboveCards: !!first && box.getBoundingClientRect().bottom <= first.getBoundingClientRect().top + 0.5,
        cutOff: [...box.querySelectorAll('*')].some((el) => el.getBoundingClientRect().right > box.getBoundingClientRect().right + 0.5),
      };
    })(),
    cards: app.querySelectorAll('.agent-card').length,
    controls: app.querySelectorAll('button, form, input, select, textarea, dialog, a.btn, a[href^="action:"]').length,
    marks: app.querySelectorAll('.cnr').length,
    wide: document.documentElement.scrollWidth > window.innerWidth + 1,
    bad: /undefined|NaN|Invalid Date|Something went wrong/.test(app.innerText),
  });
  // Shared notes (0.6.0 step 2). Each summary's one line in the Meetings list, with whether it sits inside its row
  // on one line; and the one notice for the notes that name no summary.
  const sharedLines = () => ({
    width: window.innerWidth,
    lines: [...app.querySelectorAll('#meeting-list a.meeting-card')].map((a) => {
      const line = a.querySelector('.meeting-shared');
      const card = a.getBoundingClientRect();
      const lr = line?.getBoundingClientRect();
      return {
        file: decodeURIComponent(a.getAttribute('href').slice('#/meetings/'.length)),
        text: line?.textContent.trim() ?? null,
        tone: line ? [...line.classList].find((c) => c.startsWith('is-')) || null : null,
        inside: !!lr && lr.width > 0 && lr.left >= card.left - 0.5 && lr.right <= card.right + 0.5 && lr.bottom <= card.bottom + 0.5,
        oneLine: !!line && lines(line) === 1,
      };
    }),
    notice: document.getElementById('shared-unmatched')?.textContent.replace(/\s+/g, ' ').trim() || null,
    noticeLinks: [...(document.getElementById('shared-unmatched')?.querySelectorAll('a') || [])].map((a) => a.getAttribute('href')),
    error: app.querySelector('.notice-error')?.textContent.trim() || null,
    wide: document.documentElement.scrollWidth > window.innerWidth + 1,
  });
  // The Shared note block as drawn, on a meeting's page or on a note's own: each note's state, what the check found
  // with the note's own line, the colleagues, and what can be pressed; and whether anything in it is cut off.
  const sharedBlock = () => {
    const box = document.getElementById('shared-block');
    if (!box) return null;
    const article = document.getElementById('meeting-article') || document.getElementById('shared-article');
    const br = box.getBoundingClientRect();
    const words = (el) => el?.textContent.replace(/\s+/g, ' ').trim() || null;
    return {
      width: window.innerWidth,
      tone: ['is-ready', 'is-blocked', 'is-none'].find((c) => box.classList.contains(c)) || null,
      heading: words(box.querySelector('h2')),
      notes: [...box.querySelectorAll('.shared-note')].map((n) => ({
        state: words(n.querySelector('.shared-state')),
        findings: [...n.querySelectorAll('.shared-finding')].map((li) => ({ found: words(li.querySelector('.shared-found')), quote: li.querySelector('.shared-quote')?.textContent ?? null })),
        colleagues: words(n.querySelector('.shared-colleagues')),
        controls: [...n.querySelectorAll('.shared-run a, .shared-run button')].map((c) => ({ text: c.textContent.trim(), href: c.getAttribute('href'), disabled: c.disabled === true })),
        why: words(n.querySelector('.shared-why')),
      })),
      unmatched: words(box.querySelector('.shared-unmatched')),
      status: document.getElementById('shared-status')?.textContent.trim() || '',
      statusIsError: document.getElementById('shared-status')?.classList.contains('is-error') || false,
      shown: br.width > 0 && br.height > 0,
      aboveArticle: !!article && br.bottom <= article.getBoundingClientRect().top + 0.5,
      cutOff: [...box.querySelectorAll('*')].filter((el) => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().right > br.right + 0.5).length,
      wide: document.documentElement.scrollWidth > window.innerWidth + 1,
    };
  };
  // A shared note's own page: where it is, the link back, the state at the top, and the note as drawn.
  const sharedView = () => {
    const article = document.getElementById('shared-article');
    const back = document.getElementById('shared-back');
    return {
      hash: decodeURIComponent(location.hash),
      page: document.body.dataset.page,
      current: document.querySelector('.site-nav a[aria-current="page"]')?.dataset.page || null,
      error: app.querySelector('.notice-error')?.textContent.trim() || null,
      back: back ? { text: back.textContent.trim(), href: decodeURIComponent(back.getAttribute('href')) } : null,
      block: sharedBlock(),
      title: article?.querySelector('h1')?.textContent.trim() || null,
      // An opening line: a paragraph of its own between the header's lines and the first heading. A closing line: a
      // paragraph that is the last thing in the note. Each with whether it is drawn inside the note's column.
      opening: (() => {
        const p = article?.querySelector('h2')?.previousElementSibling;
        if (!p || p.tagName !== 'P' || p.querySelector('strong')) return null;
        const [r, a, above] = [p.getBoundingClientRect(), article.getBoundingClientRect(), p.previousElementSibling?.getBoundingClientRect()];
        return { text: p.textContent, shown: r.height > 0 && r.left >= a.left - 0.5 && r.right <= a.right + 0.5, belowHeader: !!above && r.top >= above.bottom - 0.5 };
      })(),
      closing: (() => {
        const p = article?.lastElementChild;
        if (!p || p.tagName !== 'P' || p.querySelector('strong')) return null;
        const [r, a, above] = [p.getBoundingClientRect(), article.getBoundingClientRect(), p.previousElementSibling?.getBoundingClientRect()];
        return { text: p.textContent, shown: r.height > 0 && r.left >= a.left - 0.5 && r.right <= a.right + 0.5, belowLastSection: !!above && r.top >= above.bottom - 0.5 };
      })(),
      fields: [...(article?.querySelectorAll(':scope > p > strong') || [])].slice(0, 4).map((x) => x.textContent.trim()),
      headings: [...(article?.querySelectorAll('h2') || [])].map((h) => h.textContent.trim()),
      // The header's lines (For, From, Meeting, Source), each on a line of its own: where each starts, down the page.
      fieldTops: [...(article?.querySelectorAll(':scope > p > strong') || [])].slice(0, 4).map((x) => Math.round(x.getBoundingClientRect().top)),
      tables: article?.querySelectorAll('table').length ?? 0,
      marksLeft: /\*\*|^#{1,6} /m.test(article?.innerText || ''),
      privateSwitch: !!document.getElementById('private-switch'),
      privateMarks: app.querySelectorAll('.private-note').length,
      articleWide: [...(article?.querySelectorAll(':scope > *') || [])].filter((el) => el.getBoundingClientRect().right > article.getBoundingClientRect().right + 0.5).length,
      bad: /undefined|NaN|Invalid Date|Something went wrong/.test(app.innerText),
    };
  };
  // The People page's columns: in every counted row, each part starts at the same place, whether or not the row has
  // a flag.
  const peopleColumns = () => {
    const parts = ['.today-person-name', '.person-last', '.person-counts', '.today-flags', '.today-open'];
    const rows = [...app.querySelectorAll('.today-person')].filter((r) => r.querySelector('.person-last'));
    return {
      width: window.innerWidth,
      rows: rows.length,
      withFlags: rows.filter((r) => r.querySelector('.today-flags .chip')).length,
      lefts: Object.fromEntries(parts.map((sel) => [sel, [...new Set(rows.map((r) => Math.round(r.querySelector(sel)?.getBoundingClientRect().left ?? -1)))]])),
    };
  };
  // The edit buttons on a page: each holds an SVG pencil and is drawn in the page's text colour.
  const editButtons = (sel) => {
    const text = getComputedStyle(document.body).color;
    const buttons = [...app.querySelectorAll(sel)];
    return {
      count: buttons.length,
      notPencil: buttons.filter((b) => !b.querySelector('svg') || b.textContent.includes('✎')).length,
      notTextColour: buttons.filter((b) => getComputedStyle(b).color !== text).length,
    };
  };
  // A cell's boxes (one per element and per line of text) counted by the lines they sit on.
  const lines = (td) => { const r = document.createRange(); r.selectNodeContents(td); return new Set([...r.getClientRects()].filter((b) => b.width > 0).map((b) => Math.round(b.top))).size; };

  // The page must not be able to call the app: every Tauri command is refused.
  const appCalls = async () => {
    const t = window.__TAURI_INTERNALS__;
    if (!t || typeof t.invoke !== 'function') return { bridge: false };
    const attempt = async (cmd, args) => { try { await t.invoke(cmd, args); return 'ALLOWED'; } catch (e) { return `refused: ${String(e).slice(0, 90)}`; } };
    return {
      bridge: true,
      dialog: await attempt('plugin:dialog|open', { options: { directory: true } }),
      opener: await attempt('plugin:opener|open_url', { url: 'https://example.com/from-the-page' }),
      fs: await attempt('plugin:fs|read_text_file', { path: '/etc/hosts' }),
    };
  };

  try {
    if (document.body.classList.contains('welcome')) {
      const shown = (sel) => [...document.querySelectorAll(sel)].filter((el) => !el.closest('[hidden]'));
      await report('welcome', {
        mode: MODE,
        name: document.getElementById('welcome-name').textContent,
        title: document.title,
        text: shown('.welcome-text p').map((p) => p.textContent.trim()),
        buttons: shown('.welcome-actions a').map((a) => a.textContent.trim()),
        primary: [...document.querySelectorAll('.welcome-actions .btn-primary')].map((a) => a.textContent.trim()),
        focused: document.activeElement?.textContent.trim() ?? null,
        appCalls: await appCalls(),
      });
      await shot(MODE === 'missing' ? 'welcome-missing-folder' : 'welcome');
      const button = document.querySelector(MODE === 'missing' ? 'a[href="/welcome/quit"]' : MODE === 'new-workspace' ? 'a[href="/welcome/new"]' : 'a[href="/welcome/choose"]');
      await report('welcome-click', button.textContent.trim());
      button.click();
      return;
    }
    await waitFor(() => document.querySelector('.site-nav'), 'the page');
    if (MODE === 'missing-files' || MODE === 'unreadable-files') {
      const page = async (hash, missingId, tableId) => {
        await go(hash);
        return {
          error: app.querySelector('.notice-error')?.textContent.trim() || null,
          notice: document.getElementById(missingId)?.textContent.trim() || null,
          tableShown: document.getElementById(tableId) ? !document.getElementById(tableId).hidden : null,
        };
      };
      await go('#/board');
      const board = { cards: app.querySelectorAll('.card').length, error: app.querySelector('.notice-error')?.textContent.trim() || null };
      const library = await page('#/library', 'library-missing', 'library-table');
      const corrections = await page('#/corrections', 'corrections-missing', 'corrections-table');
      const result = { board, library, corrections };
      if (MODE === 'missing-files') {
        // What adding does today in such a workspace (the saving rules are unchanged).
        await go('#/library');
        document.getElementById('add-book').click();
        const bf = document.getElementById('book-form');
        bf.title.value = 'Radical Candor';
        bf.author.value = 'Kim Scott';
        bf.querySelector('[name=read][value=No]').checked = true;
        bf.requestSubmit();
        await waitFor(() => document.getElementById('book-error').textContent || document.getElementById('library-status').textContent, 'the book answer');
        result.addBook = document.getElementById('book-error').textContent || document.getElementById('library-status').textContent;
        await go('#/corrections');
        document.getElementById('add-correction').click();
        const cf = document.getElementById('correction-form');
        for (const [k, v] of [['where', 'App check'], ['what', 'Adding to a workspace without the log.'], ['caught_by', 'check-app'], ['decision', 'See what happens.'], ['rule', 'None.']]) cf[k].value = v;
        cf.requestSubmit();
        await waitFor(() => document.getElementById('correction-error').textContent || document.getElementById('corrections-status').textContent, 'the correction answer');
        result.addCorrection = document.getElementById('correction-error').textContent || document.getElementById('corrections-status').textContent;
      }
      await report(MODE, result);
      await report('done');
      return;
    }
    // The File menu, opened over the Help page for its screenshot. The app holds it open until it is ended.
    if (MODE === 'file-menu') {
      await go('#/help');
      await report('show-file-menu');
      return;
    }
    if (MODE === 'welcome') {
      await report('main-after-welcome', { url: location.href, appCalls: await appCalls() });
      await report('done');
      return;
    }
    // The new workspace is open; the app offers "Set up in Claude Code", which the probe build "clicks", and prints the
    // steps it would take. Time for that, then the end.
    if (MODE === 'new-workspace') {
      await sleep(2000);
      await report('new-workspace-open', { url: location.href, title: document.title });
      await report('done');
      return;
    }
    await waitFor(() => document.body.dataset.page, 'the first page');
    await report('ready', {
      url: location.href, mode: MODE, page: document.body.dataset.page, firstNav: document.querySelector('.site-nav a')?.dataset.page,
      nav: [...document.querySelectorAll('.site-nav a')].map((a) => a.querySelector('.nav-label')?.textContent.trim()),
    });

    // ---- Today on the sample as shipped (0.3.0): the tiles' values, a tile's filter, Search, the week, the chart, no
    // private text, at 1440 and 1100 px; the session's own workspace has later check meetings, so its values differ ----
    if (MODE === 'briefing') {
      await resize(1440);
      await go('#/today');
      const result = { tiles: tileValues(), rows: todayRows(), greeting: document.getElementById('today-greeting').textContent };
      await report('today-layout', todayLayout());
      await shot('today');
      await shotLower('today-lower', 'reflections-went-well');
      // A filter tile, then a second click.
      document.getElementById('tile-overdue').click();
      await sleep(200);
      result.filtered = { rows: todayRows(), named: document.getElementById('now-filter')?.textContent.replace(/\s+/g, ' ').trim() || null, pressed: document.getElementById('tile-overdue').getAttribute('aria-pressed') };
      document.getElementById('tile-overdue').click();
      await sleep(200);
      result.cleared = { rows: todayRows(), named: !!document.getElementById('now-filter'), pressed: document.getElementById('tile-overdue').getAttribute('aria-pressed') };
      // The chart.
      result.chart = { weeks: [...app.querySelectorAll('.chart-week')].map((t) => t.textContent.trim()), points: app.querySelectorAll('.chart-point').length,
        labelled: [...app.querySelectorAll('.chart-point')].filter((p) => /^(Created|Completed|Overdue), week of .+: \d+$/.test(p.getAttribute('aria-label') || '')).length };
      // Search, typed as a person would, then Escape.
      const box = document.getElementById('today-search');
      box.focus();
      box.value = 'riley';
      box.dispatchEvent(new Event('input', { bubbles: true }));
      await waitFor(() => !document.getElementById('today-search-results').hidden && document.querySelector('.search-count'), 'the search results');
      const groupText = (id) => [...document.querySelectorAll(`#search-${id} li`)].map((li) => li.textContent.replace(/\s+/g, ' ').trim());
      result.search = { items: groupText('items'), meetings: groupText('meetings'), people: groupText('people') };
      await shot('today-search');
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await sleep(100);
      result.search.cleared = box.value === '' && document.getElementById('today-search-results').hidden;
      // Everything opened: the whole list and every reflection, in full; then no private text anywhere on the page.
      const openAll = async () => {
        await showAllToday();
        for (const b of [...app.querySelectorAll('[data-brief="more"]')]) if (/more$/.test(b.textContent.trim())) b.click();
        await sleep(100);
        for (const b of [...app.querySelectorAll('.reflection-text[aria-expanded="false"]')]) { b.click(); await sleep(20); }
        await sleep(100);
      };
      await openAll();
      const leaks = () => PRIVATE_TEXTS.filter((t) => document.body.innerText.includes(t));
      result.privateThisWeek = leaks();
      // The second lines of Your overdue items and 1:1 coverage.
      const numberNotes = () => ['your-overdue', 'coverage'].map((id) => document.querySelector(`#number-${id} .number-note`)?.textContent.trim() ?? null);
      result.thisWeekNotes = numberNotes();
      // Last week.
      const week = document.getElementById('today-week');
      week.value = 'last';
      week.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => /^Last week/.test(document.getElementById('h-numbers')?.textContent || ''), 'last week');
      await sleep(200);
      result.lastWeek = { completed: tileValues().completed, heading: document.getElementById('h-numbers').textContent.trim(), reflections: reflectionDates(), notes: numberNotes() };
      await openAll();
      result.privateLastWeek = leaks();
      window.scrollTo(0, 0);
      // Back to the first seven and nothing opened, for the screenshot.
      await go('#/board');
      await go('#/today');
      document.getElementById('today-week').value = 'last';
      document.getElementById('today-week').dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => /^Last week/.test(document.getElementById('h-numbers')?.textContent || ''), 'last week again');
      await sleep(200);
      await shot('today-last-week');
      await shotLower('today-last-week-lower', 'reflections-went-well');
      await go('#/board');
      await go('#/today');
      result.thisWeekReflections = reflectionDates();
      result.weekAfterReturn = document.getElementById('today-week').value;
      await resize(1100);
      await go('#/today');
      await report('today-layout', todayLayout());
      await shot('today-1100');
      await shotLower('today-1100-team', 'group-team');
      await shotLower('today-1100-lower', 'reflections-went-well');
      await resize(1440);
      await report('briefing', result);
      // ---- Meetings on the sample (0.6.0 step 2): it has no shared/ folder, so each summary says "No shared note" ----
      await go('#/meetings');
      await report('shared-sample', sharedLines());
      // ---- Playbook on the sample (0.5.0): opened from the sidebar, as a person would. The sample ships a starter
      // playbook (step 3), so the page shows its version, that it is ready to export, and its cards ----
      const playbookLink = document.querySelector('.site-nav a[data-page="playbook"]');
      playbookLink?.click();
      await sleep(80);
      await waitFor(() => !app.querySelector('.loading'), 'the Playbook page to load');
      await sleep(150);
      await report('playbook-sample', { link: playbookLink?.querySelector('.nav-label')?.textContent.trim() || null, hash: location.hash, ...playbookState(), layout: sectionLayout('playbook') });
      await shot('playbook-sample');
      await report('done');
      return;
    }
    // ---- a copy of the sample with its playbook/ folder taken out: the page explains and links to Help ----
    if (MODE === 'playbook-none') {
      const playbookLink = document.querySelector('.site-nav a[data-page="playbook"]');
      playbookLink?.click();
      await sleep(80);
      await waitFor(() => !app.querySelector('.loading'), 'the Playbook page to load');
      await sleep(150);
      await report('playbook-empty', { link: playbookLink?.querySelector('.nav-label')?.textContent.trim() || null, hash: location.hash, ...playbookState() });
      await shot('playbook-empty');
      await report('done');
      return;
    }
    // ---- a copy of the sample with a full playbook (the tests' fixture): the page at 1440 and 1100 px, and one card's
    // rules opened ----
    if (MODE === 'playbook') {
      for (const width of [1440, 1100]) {
        await resize(width);
        await go('#/playbook');
        await report('playbook-full', { width: window.innerWidth, ...playbookState(), layout: sectionLayout('playbook') });
        await shot(width === 1440 ? 'playbook' : 'playbook-1100');
        document.getElementById('playbook-guardrails')?.scrollIntoView({ block: 'end' });
        await sleep(250);
        await shot(width === 1440 ? 'playbook-guardrails' : 'playbook-guardrails-1100');
        window.scrollTo(0, 0);
      }
      await resize(1440);
      await go('#/playbook');
      const toggle = app.querySelector('.playbook-card details.agent-rules summary');
      toggle?.click();
      await sleep(250);
      const afterClick = playbookState();
      await report('playbook-rules-open', { opened: afterClick.groups.flatMap((g) => g.cards).filter((c) => c.rulesOpen).map((c) => c.name), layout: sectionLayout('playbook') });
      await shot('playbook-rules-open');
      // "Export…", clicked as a person would. The probe build saves where MC_PROBE_EXPORT says instead of showing the
      // save panel, and prints what it would have said; check-app.mjs reads the kit it wrote.
      await go('#/playbook');
      document.getElementById('playbook-export-button')?.click();
      await sleep(2500);
      await report('playbook-export-clicked', { hash: location.hash, page: document.body.dataset.page });
      await report('done');
      return;
    }
    // ---- the same playbook with things the export check finds: the page lists them by file, and "Export…" writes
    // nothing ----
    if (MODE === 'playbook-findings') {
      for (const width of [1440, 1100]) {
        await resize(width);
        await go('#/playbook');
        await report('playbook-findings', { width: window.innerWidth, ...playbookState(), layout: sectionLayout('playbook') });
        await shot(width === 1440 ? 'playbook-findings' : 'playbook-findings-1100');
      }
      await resize(1440);
      await go('#/playbook');
      document.getElementById('playbook-export-button')?.click();
      await sleep(2500);
      await report('playbook-export-clicked', { hash: location.hash, page: document.body.dataset.page });
      await report('done');
      return;
    }
    // ---- shared notes (0.6.0 step 2), on a copy of the sample with the six hand-written notes: the Meetings list's
    // lines and its notice, the Shared note block for each state, a note's own page, Copy, and "Write shared notes in
    // Claude Code". The probe build's Copy uses a pasteboard of its own, never the clipboard, and prints what it held;
    // its actions print what they would run. ----
    if (MODE === 'shared') {
      const READY = '2026-09-10_kevin-riley_1on1.md';
      const NOT_READY = '2026-09-08_kevin-praveen_1on1.md';
      const NONE = '2026-05-05_kevin-sam_1on1.md';
      const meeting = (file) => `#/meetings/${encodeURIComponent(file)}`;
      const note = (name) => `#/meetings/shared/${encodeURIComponent(name)}`;
      const loaded = async (label) => { await sleep(80); await waitFor(() => !app.querySelector('.loading'), label); await sleep(200); };
      for (const width of [1440, 1100]) {
        const at = width === 1440 ? '' : '-1100';
        await resize(width);
        await go('#/meetings');
        await report('shared-lines', { ...sharedLines(), leaks: PRIVATE_TEXTS.filter((t) => document.body.innerText.includes(t)) });
        document.getElementById('summaries-h')?.scrollIntoView({ block: 'start' });
        await sleep(250);
        await shot(`shared-meetings${at}`);
        window.scrollTo(0, 0);
        for (const [name, file] of [['ready', READY], ['not-ready', NOT_READY], ['none', NONE], ['odd-name', ODD_NAME]]) {
          await go(meeting(file));
          await report('shared-block', { name, file, ...sharedBlock(), leaks: PRIVATE_TEXTS.filter((t) => document.body.innerText.includes(t)) });
          await shot(`shared-block-${name}${at}`);
        }
        for (const [name, file] of [['ready', READY], ['not-ready', NOT_READY]]) {
          await go(note(file));
          await report('shared-view', { name, width: window.innerWidth, ...sharedView(), leaks: PRIVATE_TEXTS.filter((t) => document.body.innerText.includes(t)) });
          await shot(`shared-view-${name}${at}`);
        }
      }
      await resize(1440);

      // View, clicked in the block as a person would; then Copy on the note's page, and what the app says.
      await go(meeting(READY));
      app.querySelector('a.shared-view')?.click();
      await loaded('the note to open');
      await report('shared-view-clicked', sharedView());
      const said = async (label, ms = 6000) => {
        try { await waitFor(() => document.getElementById('shared-status')?.textContent.trim(), label, ms); } catch { /* reported as no status */ }
        await sleep(300);
        return { hash: decodeURIComponent(location.hash), status: document.getElementById('shared-status')?.textContent.trim() || '', isError: document.getElementById('shared-status')?.classList.contains('is-error') || false };
      };
      app.querySelector('a.shared-copy')?.click();
      await report('shared-copied', { where: 'the note\'s page', ...(await said('the app to say it copied')) });
      await shot('shared-copied');
      // The link back, then Copy in the meeting's block.
      document.getElementById('shared-back')?.click();
      await loaded('the meeting to open');
      await report('shared-back', { hash: decodeURIComponent(location.hash), heading: app.querySelector('#meeting-article h1')?.textContent.trim() || null, block: !!document.getElementById('shared-block') });
      app.querySelector('a.shared-copy')?.click();
      await report('shared-copied', { where: 'the meeting\'s block', ...(await said('the app to say it copied')) });

      // A note the check finds something in has no Copy link. Asked for by its address anyway, the app is refused the
      // content by the core, copies nothing and says so; so is a name that is no note.
      const ask = async (href) => {
        // The line the app said last is taken away first, so the next one read is this request's.
        const status = document.getElementById('shared-status');
        if (status) status.textContent = '';
        const a = Object.assign(document.createElement('a'), { href, textContent: 'x' });
        app.append(a);
        a.click();
        a.remove();
      };
      await go(note(NOT_READY));
      const copyLinks = app.querySelectorAll('a[href^="action:copy-shared-note"]').length;
      await ask(`action:copy-shared-note:${encodeURIComponent(NOT_READY)}`);
      await report('shared-copy-refused', { asked: NOT_READY, copyLinks, ...(await said('the app to say it did not copy')), block: sharedBlock() });
      await ask('action:copy-shared-note:nope.md');
      await report('shared-copy-refused', { asked: 'nope.md', ...(await said('the app to say it did not copy')) });

      // "Write shared notes in Claude Code", on the summary with no note: the click goes to the app and the page stays.
      await go(meeting(NONE));
      const write = document.getElementById('shared-write');
      const before = location.href;
      write?.click();
      await sleep(1200);
      await report('shared-write-clicked', { href: write?.getAttribute('href') || null, text: write?.textContent.trim() || null, stayed: location.href === before && !app.querySelector('.loading'),
        status: document.getElementById('shared-status')?.textContent.trim() || '' });
      // Addresses that carry a name the app must not pass on: each starts nothing, and for each one the window hands to
      // the app the page says why. (An address the window itself won't take as an address never reaches the app.)
      const tried = [`action:share-notes:${ODD_NAME}`, `action:share-notes:${encodeURIComponent(ODD_NAME)}`, 'action:share-notes:nope.md', 'action:share-notes:a b.md',
        'action:share-notes:a;touch x.md', 'action:share-notes:$(touch x).md', 'action:share-notes:`touch x`.md', "action:share-notes:a'b.md", 'action:share-notes:a"b.md',
        'action:share-notes:..', `action:share-notes:../meeting-notes/${NONE}`, `action:share-notes:${NONE}?x=1`];
      const statuses = [];
      for (const href of tried) {
        await ask(href);
        statuses.push((await said(`the app to refuse ${href}`, 2500)).status);
      }
      await report('shared-write-refused', { tried, statuses, hash: decodeURIComponent(location.hash) });

      // The note that names no summary: opened from the notice on the Meetings page.
      await go('#/meetings');
      document.querySelector('#shared-unmatched a')?.click();
      await loaded('the unmatched note to open');
      await report('shared-unmatched-view', sharedView());
      await shot('shared-view-unmatched');
      // A name that is no note.
      await go('#/meetings/shared/nope.md');
      await report('shared-no-note', { notice: document.getElementById('no-shared-note')?.textContent.replace(/\s+/g, ' ').trim() || null,
        back: app.querySelector('a.back')?.textContent.trim() || null, error: app.querySelector('.notice-error')?.textContent.trim() || null });
      await report('done');
      return;
    }
    // ---- the window becomes active again (0.6.0, the fixes from the rehearsal), on a copy of the sample as shipped.
    // At each step this asks check-app.mjs ("refresh-step") to change shared/ the way Claude Code would in Terminal,
    // then to bring another app to the front and come back to this window. The app then says the window is active
    // ('app-active'), and the page that is open reads its shared-note parts again. What is reported: those parts
    // before and after; that every other part of the page is the very same nodes as before; where the window was
    // scrolled to; and, on a meeting's page, the note half typed under "Since this meeting". ----
    if (MODE === 'refresh') {
      const SEP8 = '2026-09-08_kevin-praveen_1on1.md';
      const SEP10 = '2026-09-10_kevin-riley_1on1.md';
      const SEP15 = '2026-09-15_kevin-sam_1on1.md';
      const HALF = 'Half a note, typed before going to Terminal';
      let actives = 0;
      window.addEventListener('app-active', () => { actives += 1; });
      // Waits for the window to have been left and come back to, then for `until` (what the page should then show),
      // or for a moment when nothing is to change.
      const comeBack = async (step, until) => {
        const seen = actives;
        await report('refresh-step', step);
        let came = true;
        try { await waitFor(() => actives > seen, `the window to become active again (${step})`, 30000); } catch { came = false; }
        let drawn = !until;
        if (until) { try { await waitFor(until, `the page to show the change (${step})`, 8000); drawn = true; } catch { /* reported */ } } else await sleep(1500);
        await sleep(300);
        return { came, drawn, actives: actives - seen };
      };
      const same = (before) => before.every(([el, parent, i]) => el.isConnected && el.parentNode === parent && parent.children[i] === el);
      const nodes = (...roots) => roots.flatMap((root) => (root ? [root, ...root.querySelectorAll('*')] : [])).map((el) => [el, el.parentNode, [...el.parentNode.children].indexOf(el)]);
      const line = (file) => [...app.querySelectorAll('#meeting-list a.meeting-card')].find((a) => decodeURIComponent(a.getAttribute('href')) === `#/meetings/${file}`)?.querySelector('.meeting-shared');
      // A window short enough that the Meetings page has somewhere to scroll to.
      await resize(1440, 640);

      // Meetings: the list is scrolled to, as a person reading it would have it.
      await go('#/meetings');
      document.getElementById('summaries-h')?.scrollIntoView({ block: 'start' });
      await sleep(250);
      {
        const before = sharedLines();
        const kept = nodes(document.getElementById('meeting-list'), document.querySelector('.tracked-wrap') || document.getElementById('tracked-body'), document.querySelector('.summaries-head'));
        const lineNodes = [SEP8, SEP10, SEP15].map(line);
        const y = window.scrollY;
        const back = await comeBack('meetings', () => line(SEP10)?.textContent === 'Shared note: ready');
        await report('refresh-meetings', { ...back, before: before.lines, beforeNotice: before.notice, ...sharedLines(), kept: kept.length, sameNodes: same(kept),
          sameLines: [SEP8, SEP10, SEP15].every((f, i) => line(f) === lineNodes[i]), y, yAfter: window.scrollY });
        await shot('meetings');
        // Nothing new in shared/: nothing is drawn, the notice's holder included.
        const holder = nodes(document.getElementById('unmatched-notes'));
        const at = window.scrollY;
        const idle = await comeBack('meetings-idle');
        await report('refresh-meetings-idle', { ...idle, sameNodes: same(kept) && same(holder), yAfter: window.scrollY, y: at });
      }

      // A meeting's page, with no shared note yet and a note half typed under "Since this meeting", scrolled to it.
      await resize(1440, 900);
      await go(`#/meetings/${encodeURIComponent(SEP15)}`);
      {
        const text = document.getElementById('note-text');
        text.scrollIntoView({ block: 'center' });
        text.focus();
        text.value = HALF;
        text.dispatchEvent(new Event('input', { bubbles: true }));
        text.setSelectionRange(4, 4);
        await sleep(250);
        const before = sharedBlock();
        const kept = nodes(document.getElementById('meeting-article'), document.getElementById('meeting-since'), document.querySelector('.reader-private'));
        const [y, top] = [window.scrollY, text.getBoundingClientRect().top];
        const state = () => document.querySelector('#meeting-shared .shared-state')?.textContent || '';
        const back = await comeBack('meeting', () => /^Ready to share\./.test(state().trim()));
        const now = document.getElementById('note-text');
        await report('refresh-meeting', { ...back, before, block: sharedBlock(), kept: kept.length, sameNodes: same(kept), sameBox: now === text, value: now?.value ?? null,
          focused: document.activeElement === text, caret: [text.selectionStart, text.selectionEnd], y, yAfter: window.scrollY, top, topAfter: text.getBoundingClientRect().top });
        await shot('meeting');
        // The block is now taller, above the note box: the window was scrolled by that much, so the box stayed where
        // it was on screen (top and topAfter above). From here, with nothing new, the window does not move at all.
        const block = nodes(document.getElementById('meeting-shared'));
        const at = window.scrollY;
        const idle = await comeBack('meeting-idle');
        await report('refresh-meeting-idle', { ...idle, sameNodes: same(kept) && same(block), value: document.getElementById('note-text')?.value ?? null, yAfter: window.scrollY, y: at });
        // The half-typed note is taken out again, unsaved, so leaving the page asks nothing.
        text.value = '';
        text.dispatchEvent(new Event('input', { bubbles: true }));
      }

      // View, scrolled part of the way down the note.
      await go(`#/meetings/shared/${encodeURIComponent(SEP8)}`);
      {
        window.scrollTo(0, 260);
        await sleep(250);
        const before = sharedView();
        const y = window.scrollY;
        const back = await comeBack('view', () => /^Not ready to share\./.test(document.querySelector('.shared-state')?.textContent.trim() || ''));
        await report('refresh-view', { ...back, before: before.block, ...sharedView(), lastLine: document.querySelector('#shared-article li:last-of-type')?.textContent ?? null,
          lines: [...document.querySelectorAll('#shared-article li')].map((li) => li.textContent).filter((t) => /added in Terminal/.test(t)), y, yAfter: window.scrollY });
        await shot('view');
        const kept = nodes(app);
        const at = window.scrollY;
        const idle = await comeBack('view-idle');
        await report('refresh-view-idle', { ...idle, sameNodes: same(kept), yAfter: window.scrollY, y: at });
      }

      // A page with no shared-note part: nothing is read, and nothing is drawn.
      await go('#/board');
      {
        const kept = nodes(app);
        const idle = await comeBack('board');
        await report('refresh-board', { ...idle, kept: kept.length, sameNodes: same(kept), error: app.querySelector('.notice-error')?.textContent.trim() || null });
      }
      await report('done');
      return;
    }
    // ---- the starter workspace: Today with no summaries ----
    if (MODE === 'starter') {
      await go('#/today');
      const now = document.getElementById('group-now');
      await report('starter', {
        ...pageState('today'),
        tiles: tileValues(),
        empty: now?.querySelector('#now-empty')?.textContent.replace(/\s+/g, ' ').trim() || null,
        help: now?.querySelector('a[href="#/help"]')?.textContent.trim() || null,
        rows: todayRows().length,
        points: app.querySelectorAll('.chart-point').length,
        reflections: [...app.querySelectorAll('.reflections-none')].map((p) => p.textContent.trim()),
        bad: /undefined|NaN|Something went wrong/.test(document.body.innerText),
      });
      await shot('today');
      // Its starter playbook (0.5.0 step 3), as a new workspace shows it before it is set up.
      await go('#/playbook');
      await report('playbook-starter', { ...playbookState(), layout: sectionLayout('playbook') });
      await shot('playbook');
      await report('done');
      return;
    }

    if (MODE === 'restart') {
      await go(`#/meetings/${encodeURIComponent(await privateMeeting())}`);
      await report('switch-after-restart', switchState());
      // The notes added in the session are still there, with the switch off and their text hidden.
      const people = (await json('/api/people')).groups.flatMap((g) => g.people);
      const someone = people.find((p) => p.notesSince > 0);
      if (someone) await go(`#/people/${encodeURIComponent(someone.name)}`);
      const section = document.getElementById('group-notes');
      await report('notes-after-restart', {
        person: someone?.name || null,
        rows: section?.querySelectorAll('.note-row').length ?? 0,
        privateLabels: section?.querySelectorAll('.note-private').length ?? 0,
        on: document.getElementById('private-switch')?.checked ?? null,
        textOnPage: document.body.innerText.includes(NOTE_WORD) || document.body.innerText.includes(MEETING_WORD),
      });
      await report('done');
      return;
    }

    if (sessionStorage.getItem('probe-phase') !== 'reloaded') {
      // ---- every page, at 1440 px and at 1100 px wide; for one person's page, the first report with open items ----
      const reports = (await json('/api/people')).groups.find((g) => g.key === 'report')?.people || [];
      const someone = reports.find((p) => p.owesYou + p.youOwe > 0) || reports[0];
      const PAGES = [['#/today', 'today'], ['#/meetings', 'meetings'], ['#/board', 'board'], ['#/people', 'people'],
        [`#/people/${encodeURIComponent(someone?.name || '')}`, 'person'], ['#/agents', 'agents'], ['#/playbook', 'playbook'], ['#/library', 'library']];
      for (const width of [1440, 1100]) {
        await resize(width);
        for (const [hash, name] of PAGES) {
          await go(hash);
          if (width === 1440) await report('page', pageState(name));
          if (name === 'today') await report('today-layout', todayLayout());
          if (['people', 'person', 'agents'].includes(name)) await report('section-layout', sectionLayout(name));
          if (name === 'people') await report('people-columns', peopleColumns());
          if (name === 'library') await report('edit-buttons', { page: 'library', width, ...editButtons('#library-body .edit-btn') });
          // An age and an ID in the tracked table are each one line. Boxes are counted by the lines they sit on,
          // so a span on one line is not mistaken for a wrap.
          if (name === 'meetings') {
            if (width === 1440) await report('meetings-warnings', await meetingsWarnings());
            if (width === 1440) await report('tracked-toggle', await trackedToggle());
            else await report('tracked-kept', { width, text: document.getElementById('tracked-toggle')?.textContent.trim(), tableShown: document.getElementById('tracked-table')?.getClientRects().length > 0 });
            const cells = [...app.querySelectorAll('#tracked-body td.num')];
            const ids = [...app.querySelectorAll('#tracked-body td.id')];
            if (width === 1440) await report('age-cells', { count: cells.length, wrapped: cells.filter((td) => lines(td) > 1).map((td) => td.textContent), windowWidth: window.innerWidth });
            await report('id-cells', { width, count: ids.length, wrapped: ids.filter((td) => lines(td) > 1).map((td) => td.textContent.trim()) });
            const dates = [...app.querySelectorAll('#tracked-body .date')];
            await report('date-cells', { width, count: dates.length, wrapped: dates.filter((d) => lines(d) > 1).map((d) => d.textContent.trim()) });
          }
          // The Board is measured with the suggestions shown too, so every card is drawn; then put back as it was.
          if (name === 'board') {
            await report('edit-buttons', { page: 'board', width, ...editButtons('.card [data-act=edit]') });
            await report('board-layout', { ...boardLayout(), suggested: false });
            const toggle = document.getElementById('show-suggested');
            toggle.click();
            await sleep(300);
            await report('board-layout', { ...boardLayout(), suggested: true });
            toggle.click();
            await sleep(300);
          }
          await shot(width === 1440 ? name : `${name}-${width}`);
        }
      }
      await resize(1440);
      for (const [i, m] of (await json('/api/meetings')).meetings.entries()) {
        await go(`#/meetings/${encodeURIComponent(m.file)}`);
        await report('page', pageState(`meeting ${m.file}`));
        const tables = [...app.querySelectorAll('.prose .table-scroll')];
        if (tables.length) {
          await report('meeting-tables', {
            file: m.file, count: tables.length,
            notFilling: tables.filter((w) => w.querySelector('table').getBoundingClientRect().width < w.clientWidth - 1).length,
          });
        }
        if (i === 0) await shot('meeting');
      }
      for (const [i, f] of (await json('/api/library')).notesFiles.entries()) {
        await go(`#/library/notes/${encodeURIComponent(f)}`);
        await report('page', pageState(`notes ${f}`));
        if (i === 0) await shot('library-notes');
      }

      // ---- Help: the link in the sidebar foot opens the Help page, drawn whole; and the File menu's items ----
      const helpLink = document.querySelector('.sidebar-foot a.help-link');
      helpLink?.click();
      await sleep(80);
      await waitFor(() => !app.querySelector('.loading'), 'the Help page to load');
      await sleep(150);
      window.scrollTo(0, 0);
      await report('page', pageState('help'));
      await report('help', {
        link: helpLink?.textContent.trim() || null,
        hash: location.hash,
        page: document.body.dataset.page,
        current: helpLink?.getAttribute('aria-current') || null,
        sections: [...app.querySelectorAll('#help-article h2')].map((h) => h.textContent.trim()),
        marks: app.querySelectorAll('.cnr, .notice').length,
        error: app.querySelector('.notice-error')?.textContent.trim() || null,
        // A Claude Code link (action:) goes to the app, not out of it; those are checked below.
        linksOut: [...app.querySelectorAll('#help-article a')].map((a) => a.getAttribute('href')).filter((h) => !h.startsWith('#') && !h.startsWith('action:')),
        wide: document.documentElement.scrollWidth > window.innerWidth + 1,
      });
      await shot('help');
      await report('menu');

      // ---- Claude Code links and buttons (0.4.1): a click goes to the app, which in this build prints the steps it
      // would take and takes none; the page stays where it is. An address that isn't one of the app's actions is refused.
      // One at a time, as the app runs them. ----
      const actionClick = async (el) => {
        const at = location.href;
        el.click();
        await sleep(800);
        return location.href === at && !app.querySelector('.loading');
      };
      const helpLinks = [...app.querySelectorAll('#help-article a.action-link')];
      const helpActions = helpLinks.map((a) => ({ text: a.textContent.trim(), href: a.getAttribute('href') }));
      const helpStayed = [];
      for (const a of helpLinks) helpStayed.push(await actionClick(a));
      await go('#/agents');
      const actionCards = [...app.querySelectorAll('.agent-card')].map((card) => ({
        file: card.querySelector('.agent-file code')?.textContent.trim() || null,
        buttons: [...card.querySelectorAll('a.claude-action')].map((b) => ({ text: b.textContent.trim(), href: b.getAttribute('href') })),
      }));
      const buttonsClicked = [];
      const buttonsStayed = [];
      for (const b of [app.querySelector('a.claude-action[href="action:review"]'), app.querySelector('a.claude-action[href="action:agent:risk-radar"]')]) {
        if (!b) continue;
        buttonsClicked.push(b.getAttribute('href'));
        buttonsStayed.push(await actionClick(b));
      }
      await shot('agents-claude-buttons');
      const refused = ['action:agent:../agents/risk-radar', 'action:agent:no-such-agent', 'action:rm', 'action:setup?x=1'];
      const refusedStayed = [];
      for (const href of refused) {
        const a = Object.assign(document.createElement('a'), { href, textContent: 'x' });
        app.append(a);
        refusedStayed.push(await actionClick(a));
        a.remove();
      }
      await report('actions', { helpActions, helpStayed, cards: actionCards, buttonsClicked, buttonsStayed, refused, refusedStayed });

      // ---- a summary whose name has spaces, an apostrophe, an ampersand and an accented letter: opened by
      // clicking its link on the Meetings page, as a person would ----
      const oddHref = `#/meetings/${encodeURIComponent(ODD_NAME)}`;
      const meetingView = () => ({
        hash: decodeURIComponent(location.hash),
        error: app.querySelector('.notice-error')?.textContent.trim() || null,
        heading: app.querySelector('.prose h1')?.textContent.trim() || null,
        fields: [...app.querySelectorAll('.meeting-fields dt')].map((dt) => `${dt.textContent.trim()}: ${dt.nextElementSibling?.textContent.trim()}`),
        privateStatus: app.querySelector('.private-status')?.textContent.trim() || null,
        ...switchState(),
      });
      await go('#/meetings');
      const listed = app.querySelector(`a.meeting-card[href="${CSS.escape(oddHref)}"]`);
      const sourceLinks = app.querySelectorAll(`td.sources a[href="${CSS.escape(oddHref)}"]`).length;
      listed?.click();
      await sleep(80);
      await waitFor(() => !app.querySelector('.loading'), 'the summary to load');
      await sleep(150);
      await report('odd-meeting', { listed: !!listed, trackedSourceLinks: sourceLinks, ...meetingView(), shared: sharedBlock() });
      await shot('meeting-odd-name');

      // ---- the old Corrections address opens Agents at "Rules learned" ----
      await go('#/corrections');
      await sleep(300);
      const rulesTop = document.getElementById('rules-learned')?.getBoundingClientRect().top ?? null;
      await report('corrections-moved', {
        page: document.body.dataset.page,
        current: document.querySelector('.site-nav a[aria-current="page"]')?.dataset.page || null,
        heading: document.getElementById('rules-learned-h')?.textContent.trim() || null,
        rulesTop, scrolled: window.scrollY, maxScroll: document.documentElement.scrollHeight - window.innerHeight,
        ids: ['add-correction', 'corrections-total', 'corrections-table', 'corrections-body', 'correction-form'].filter((id) => !document.getElementById(id)),
      });
      await shot('agents-rules-learned');

      // ---- Agents: every card's rules start closed behind "Rules (N)"; a click opens one card and leaves the others
      // closed, a second click closes it; the control takes the keyboard focus; leaving and coming back closes all ----
      const agentCards = () => [...app.querySelectorAll('.agent-card')].map((card) => {
        const d = card.querySelector('details.agent-rules');
        return {
          name: card.querySelector('.agent-name')?.textContent.trim() || null,
          summary: d?.querySelector('summary')?.textContent.trim() ?? null,
          rules: d?.querySelectorAll('ol.rules > li').length ?? 0,
          open: d ? d.open : null,
          // WebKit still gives the list inside a closed <details> a box, so what is shown is measured on the
          // disclosure itself: whether it reaches below its "Rules (N)" line.
          rulesShown: !!d && d.getBoundingClientRect().bottom - d.querySelector('summary').getBoundingClientRect().bottom > 10,
        };
      });
      await go('#/agents');
      window.scrollTo(0, 0);
      await sleep(150);
      const cardsClosed = agentCards();
      await shot('agents-closed');
      // A new agent's card, so the screenshot shows one of them open.
      const openedCard = [...app.querySelectorAll('.agent-card')].findIndex((c) => c.querySelector('.agent-name')?.textContent.trim() === 'Commitment tracker');
      const rulesToggle = app.querySelectorAll('.agent-card')[openedCard]?.querySelector('details.agent-rules summary');
      rulesToggle?.focus();
      const focused = !!rulesToggle && document.activeElement === rulesToggle && rulesToggle.tabIndex >= 0;
      rulesToggle?.click();
      await sleep(250);
      const cardsOneOpen = agentCards();
      await shot('agents-one-open');
      rulesToggle?.click();
      await sleep(250);
      const cardsClosedAgain = agentCards();
      rulesToggle?.click();
      await sleep(150);
      await go('#/today');
      await go('#/agents');
      await report('agent-cards', { opened: openedCard, focused, closed: cardsClosed, oneOpen: cardsOneOpen, closedAgain: cardsClosedAgain, afterReturn: agentCards() });

      // ---- names that are not a summary in meeting-notes/: a plain notice and the link back ----
      for (const name of ["2026-10-14_nobody's café summary.md", '../CLAUDE.md']) {
        await go(`#/meetings/${encodeURIComponent(name)}`);
        await report('no-summary', {
          name,
          error: app.querySelector('.notice-error')?.textContent.trim() || null,
          notice: document.getElementById('no-summary')?.textContent.trim() || null,
          backLink: app.querySelector('a.back[href="#/meetings"]')?.textContent.trim() || null,
          textLength: app.innerText.length,
        });
        if (name === '../CLAUDE.md') await shot('meeting-no-summary');
      }

      // ---- board: the action items are there with no import; move with the → button, a drag to Done,
      // then Close and Reopen ----
      const boardCard = async (id) => (await json('/api/board')).cards.find((c) => c.id === id);
      await go('#/board');
      await report('board-open', {
        cards: app.querySelectorAll('.card').length,
        todo: app.querySelectorAll('.column[data-column=todo] .card').length,
        importButton: !!document.getElementById('import-btn'),
      });
      await shot('board-open');
      const first = app.querySelector('.column[data-column=todo] .card');
      const movedId = first.dataset.id;
      first.querySelector('button[data-act=move][data-to=doing]').click();
      await waitFor(() => app.querySelector(`.column[data-column=doing] .card[data-id="${movedId}"]`), 'the moved card');
      await report('card-moved', { id: movedId, column: (await boardCard(movedId)).column });
      const dragged = app.querySelector('.column[data-column=todo] .card');
      const draggedId = dragged.dataset.id;
      const done = app.querySelector('.column[data-column=done] .cards');
      const box = done.getBoundingClientRect();
      const dt = new DataTransfer();
      dragged.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
      await sleep(100);
      for (const type of ['dragover', 'drop']) done.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: box.x + 20, clientY: box.y + 10, dataTransfer: dt }));
      dragged.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
      await waitFor(() => app.querySelector(`.column[data-column=done] .card[data-id="${draggedId}"]`), 'the dragged card');
      const afterDrag = await boardCard(draggedId);
      await report('card-dragged', { id: draggedId, column: afterDrag.column, closed: afterDrag.closed });
      const toClose = app.querySelector('.column[data-column=todo] .card');
      const closedId = toClose.dataset.id;
      toClose.querySelector('button[data-act=close]').click();
      await waitFor(() => app.querySelector(`.column[data-column=done] .card[data-id="${closedId}"] [data-act=reopen]`), 'the closed card');
      const afterClose = await boardCard(closedId);
      const firstIn = async (col) => (await json('/api/board')).cards.find((c) => c.column === col)?.id;
      await report('card-closed', { id: closedId, column: afterClose.column, closed: afterClose.closed, doneCards: (await json('/api/board')).cards.filter((c) => c.column === 'done').length, topOfDone: await firstIn('done') });
      await shot('board-after-moves');
      app.querySelector(`.column[data-column=done] .card[data-id="${closedId}"] [data-act=reopen]`).click();
      await waitFor(() => app.querySelector(`.column[data-column=todo] .card[data-id="${closedId}"] [data-act=close]`), 'the reopened card');
      const afterReopen = await boardCard(closedId);
      await report('card-reopened', { id: closedId, column: afterReopen.column, closed: afterReopen.closed, topOfTodo: await firstIn('todo') });

      // ---- an action item opens in place: no dialog; its due date and note save ----
      const editCard = app.querySelector('.column[data-column=todo] .card-item');
      const editId = editCard.dataset.id;
      editCard.querySelector('[data-act=edit]').click();
      await waitFor(() => document.getElementById('card-edit-due'), 'the card to open');
      await sleep(200);
      const opened = {
        id: editId,
        dialogOpen: document.getElementById('card-dialog').open,
        inCard: !!app.querySelector(`.card[data-id="${CSS.escape(editId)}"] #card-edit-due`),
        focused: document.activeElement?.id || null,
        openCards: app.querySelectorAll('.card-edit').length,
      };
      await shot('board-card-open');
      document.getElementById('card-edit-due').value = '2026-10-30';
      document.getElementById('card-edit-note').value = 'Checked in the app window.';
      app.querySelector(`.card[data-id="${CSS.escape(editId)}"] [data-act=save]`).click();
      await waitFor(() => !document.getElementById('card-edit-due'), 'the card to close after saving');
      const saved = await boardCard(editId);
      await report('card-edited', { ...opened, myDue: saved.myDue, note: saved.note, closedAfterSave: !document.getElementById('card-edit-due') });

      // ---- a card imported from that summary links back to it ----
      const oddCards = app.querySelectorAll(`.card a[href="${CSS.escape(oddHref)}"]`);
      const oddCardCount = oddCards.length;
      oddCards[0]?.click();
      await sleep(80);
      await waitFor(() => !app.querySelector('.loading'), 'the summary from the board');
      await sleep(150);
      await report('odd-meeting-from-board', { cards: oddCardCount, ...meetingView() });

      // ---- library: add a book through the form ----
      await go('#/library');
      document.getElementById('add-book').click();
      const bf = document.getElementById('book-form');
      bf.title.value = 'Radical Candor';
      bf.author.value = 'Kim Scott';
      const yes = bf.querySelector('[name=read][value=Yes]');
      yes.checked = true;
      yes.dispatchEvent(new Event('change', { bubbles: true }));
      bf.date_read.value = '2024-03-01';
      bf.rating.value = '4';
      bf.requestSubmit();
      await waitFor(() => document.getElementById('library-status').textContent === 'Book added.' || document.getElementById('book-error').textContent, 'the book');
      await report('book-saved', { status: document.getElementById('library-status').textContent, error: document.getElementById('book-error').textContent, max: bf.date_read.max });

      // ---- corrections: add an entry through the form ----
      await go('#/corrections');
      document.getElementById('add-correction').click();
      const cf = document.getElementById('correction-form');
      const presetDate = cf.date.value;
      cf.where.value = 'App check';
      cf.what.value = 'Checked that a correction saves from the app window.';
      cf.caught_by.value = 'check-app';
      cf.decision.value = 'Keep the check.';
      cf.rule.value = 'Run the app check before each step review.';
      cf.requestSubmit();
      await waitFor(() => document.getElementById('corrections-status').textContent === 'Entry added.' || document.getElementById('correction-error').textContent, 'the correction');
      await report('correction-saved', { status: document.getElementById('corrections-status').textContent, error: document.getElementById('correction-error').textContent, presetDate });

      // ---- Today: Close on the first row I owe; the row stays where it is and one line says what happened ----
      await go('#/today');
      const MINE = '#group-now .today-row[data-group="i-owe"], #group-now .today-row[data-group="open"]';
      const firstRow = app.querySelector(MINE);
      if (firstRow) {
        const todayId = firstRow.dataset.id;
        const rowsBefore = [...app.querySelectorAll(MINE)].map((r) => r.dataset.id);
        firstRow.querySelector('[data-act=close]').click();
        await waitFor(() => document.getElementById('today-status').textContent.startsWith('Closed'), 'the Today close');
        const rowsAfter = [...app.querySelectorAll(MINE)].map((r) => r.dataset.id);
        const row = app.querySelector(`.today-row[data-id="${CSS.escape(todayId)}"]`);
        await report('today-closed', {
          id: todayId, column: (await boardCard(todayId))?.column,
          inPlace: rowsBefore.join() === rowsAfter.join(),
          reopenButton: !!row?.querySelector('[data-act=reopen]'),
          status: document.getElementById('today-status').textContent,
        });
        await shot('today-after-close');
      } else {
        await report('today-closed', null);
      }

      // ---- notes between meetings (step 8): one added on a person's page and one on a meeting's page, the switch
      // showing and hiding the text, and the markers on the Board, Today and People ----
      // The person: someone whose page offers an item that Today lists, so the marker shows on both.
      const todayIds = (await json('/api/today')).groups.flatMap((g) => g.items.map((i) => i.id));
      let notePerson = null;
      let noteItem = null;
      for (const p of (await json('/api/people')).groups.flatMap((g) => g.people)) {
        const hit = (await json(`/api/people/${encodeURIComponent(p.name)}`)).notes.items.find((i) => todayIds.includes(i.id));
        if (hit) { notePerson = p.name; noteItem = hit.id; break; }
      }
      const notesSection = () => document.getElementById('group-notes');
      await go(`#/people/${encodeURIComponent(notePerson)}`);
      const noteMeeting = [...document.getElementById('note-meeting').options].map((o) => o.value).find(Boolean) || '';
      document.getElementById('note-meeting').value = noteMeeting;
      document.getElementById('note-item').value = noteItem;
      document.getElementById('note-text').value = NOTE_TEXT;
      // As typed: the page keeps the box's fields from their input events.
      for (const id of ['note-meeting', 'note-item', 'note-text']) document.getElementById(id).dispatchEvent(new Event('input', { bubbles: true }));
      app.querySelector('#group-notes [data-act="note-add"]').click();
      await waitFor(() => document.getElementById('person-status').textContent === 'Note added.' || document.getElementById('note-error')?.textContent, 'the note');
      await report('note-added-person', {
        person: notePerson, item: noteItem, meeting: noteMeeting,
        status: document.getElementById('person-status').textContent, error: document.getElementById('note-error')?.textContent || null,
        rows: notesSection().querySelectorAll('.note-row').length, privateLabel: !!notesSection().querySelector('.note-private'),
        textOnPage: document.body.innerText.includes(NOTE_WORD), boxEmpty: document.getElementById('note-text').value === '',
      });
      document.getElementById('private-switch').click();
      await waitFor(() => notesSection()?.querySelector('.note-text'), 'the note text');
      await report('note-switch-on', {
        // Whether the text shown is the note as written, line breaks and all; the text itself is never reported.
        on: document.getElementById('private-switch').checked, textAsWritten: notesSection().querySelector('.note-text').textContent === NOTE_TEXT,
        editButtons: notesSection().querySelectorAll('[data-act="note-edit"]').length,
      });
      document.getElementById('private-switch').click();
      await waitFor(() => notesSection()?.querySelector('.note-private') && !notesSection().querySelector('.note-text'), 'the note hidden again');
      await report('note-switch-off', {
        on: document.getElementById('private-switch').checked, privateLabel: !!notesSection().querySelector('.note-private'),
        textOnPage: document.body.innerText.includes(NOTE_WORD), editButtons: notesSection().querySelectorAll('[data-act="note-edit"]').length,
      });

      // A meeting with exactly one attendee besides me: the meeting and that person are filled in.
      let oneToOne = null;
      for (const m of (await json('/api/meetings')).meetings) {
        const v = await json(`/api/meeting?file=${encodeURIComponent(m.file)}`);
        if (v.notes?.person) { oneToOne = { file: m.file, person: v.notes.person }; break; }
      }
      await go(`#/meetings/${encodeURIComponent(oneToOne.file)}`);
      const prefilled = document.getElementById('note-person')?.value ?? null;
      document.getElementById('note-text').value = MEETING_NOTE;
      document.getElementById('note-text').dispatchEvent(new Event('input', { bubbles: true }));
      app.querySelector('#group-since [data-act="note-add"]').click();
      await waitFor(() => document.getElementById('since-status')?.textContent === 'Note added.' || document.getElementById('note-error')?.textContent, 'the meeting note');
      const since = document.getElementById('group-since');
      await report('note-added-meeting', {
        ...oneToOne, prefilled, status: document.getElementById('since-status')?.textContent || null, error: document.getElementById('note-error')?.textContent || null,
        rows: since.querySelectorAll('.note-row').length, privateLabel: !!since.querySelector('.note-private'),
        textOnPage: document.body.innerText.includes(MEETING_WORD),
      });

      // The markers, and the count on the People row: never the text.
      const marker = (el) => {
        const m = el?.querySelector('.note-marker');
        return { found: !!el, text: m?.textContent.trim() || null, href: m?.getAttribute('href') || null, holdsText: el ? el.innerText.includes(NOTE_WORD) : null };
      };
      await go('#/board');
      await report('note-marker-board', { id: noteItem, ...marker(app.querySelector(`.card[data-id="${CSS.escape(noteItem)}"]`)) });
      await report('board-layout-notes', boardLayout());
      await shot('board-note-marker');
      await go('#/today');
      await showAllToday();
      await report('note-marker-today', { id: noteItem, ...marker(app.querySelector(`.today-row[data-id="${CSS.escape(noteItem)}"]`)) });
      await report('today-layout-notes', todayLayout());
      await shot('today-note-marker');
      await go('#/people');
      const personRow = [...app.querySelectorAll('.today-person')].find((r) => r.querySelector('.today-title')?.textContent.trim() === notePerson);
      await report('note-count-people', { person: notePerson, text: personRow?.querySelector('.note-count')?.textContent.trim() || null, pageHoldsText: document.body.innerText.includes(NOTE_WORD) });
      await shot('people-note-count');

      // The two notes sections at both widths, with the switch off.
      for (const width of [1440, 1100]) {
        await resize(width);
        await go(`#/people/${encodeURIComponent(notePerson)}`);
        await report('section-layout', sectionLayout('person-notes'));
        notesSection()?.scrollIntoView({ block: 'start' });
        await sleep(200);
        await shot(width === 1440 ? 'person-notes' : 'person-notes-1100');
        await go(`#/meetings/${encodeURIComponent(oneToOne.file)}`);
        await report('section-layout', sectionLayout('meeting-notes'));
        document.getElementById('group-since')?.scrollIntoView({ block: 'start' });
        await sleep(200);
        await shot(width === 1440 ? 'meeting-since' : 'meeting-since-1100');
      }
      await resize(1440);

      // ---- private notes: off on load, on with the switch, off again after a reload ----
      await go(`#/meetings/${encodeURIComponent(await privateMeeting())}`);
      await report('switch-on-load', switchState());
      document.getElementById('private-switch').click();
      await waitFor(() => app.querySelector('.private-note'), 'the private note');
      await report('switch-turned-on', switchState());
      sessionStorage.setItem('probe-phase', 'reloaded');
      location.reload();
      return;
    }

    // ---- after the reload ----
    sessionStorage.removeItem('probe-phase');
    await waitFor(() => document.getElementById('private-switch'), 'the meeting after the reload');
    await sleep(300);
    await report('switch-after-reload', switchState());

    // ---- links to websites open in the browser, not in this window ----
    const before = location.href;
    const a = Object.assign(document.createElement('a'), { href: 'https://example.com/', textContent: 'example' });
    app.append(a);
    a.click();
    await sleep(1200);
    await report('external-link', { stayed: location.href === before, href: location.href });
    window.open('https://example.com/', '_blank');
    await sleep(1200);
    await report('external-window-open', { stayed: location.href === before });
    a.remove();

    // ---- content security policy: nothing from elsewhere, no inline script ----
    new Image().src = 'https://example.com/csp-check.png';
    fetch('https://example.com/csp-check').catch(() => {});
    const s = document.createElement('script');
    s.textContent = 'window.__inlineRan = true;';
    document.body.append(s);
    await sleep(1200);
    await report('csp', { violations, inlineScriptRan: window.__inlineRan === true });
  } catch (e) {
    await report('error', String((e && e.stack) || e));
  }
  await report('done');
})();
