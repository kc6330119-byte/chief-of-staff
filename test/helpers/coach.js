// 0.4.0 step 2 moved the transcript review out of CLAUDE.md into the review-transcript skill, word for word. These put
// it back: CLAUDE.md as it was in step 1, rebuilt from today's CLAUDE.md and SKILL.md, so a test can show that nothing
// was reworded and that the app answers as it did.
import fs from 'node:fs';
import path from 'node:path';

export const SKILL = '.claude/skills/review-transcript/SKILL.md';

// What step 2 added to the moved text, and what it added to CLAUDE.md.
// 0.4.3: the step also says the app tells Claude the result, and that Claude's reply says what the check found.
export const LAST_STEP = '9. The app checks the summary when you save it and tells you the result. If it reports anything, fix it and save again. In your reply, say what the check found.\n';
export const PLACEHOLDER_RULE = `- If a table has no rows, leave it with its header rows only. Never add a placeholder
  row such as "None": every row in Action Items is read as an item.
`;
// 0.6.0, after the rehearsal: what the Executive Summary may hold, and why. A section of its own, between the review
// steps and Dates.
export const EXECUTIVE_SUMMARY = `## Executive Summary
- The Executive Summary holds only what was said in this meeting.
- A comparison with an earlier meeting, anything taken from another meeting's summary, and anything that
  did not come up go in Other Insights. When it is about a tracked item, put it in that item's row under
  Open Items from Earlier Meetings, in "Status now".
- No assessment of a person there, such as how they seemed or sounded ("tired", "didn't sound bought in",
  "answers got shorter"). That goes in Other Insights, and anything about wellbeing in the Manager-only
  note. The first sentence may describe the meeting itself: its length and its topics.
- Why: a shared note may draw from the Executive Summary, and the app's check passes those words. A line
  there about what was not said, or about another person's meeting, could go to the other person as written.

`;
export const STANDING_RULES = `## Standing rules
1. Use only information dated on or before the meeting. Ignore anything later.
2. Mark anything that wasn't said in the meeting as "(suggested)". Don't invent facts.
3. Never record health details. Keep observations about someone's wellbeing brief and factual in a single
   "Manager-only note".
4. You report; you never close an item.
5. To review a transcript, use the review-transcript skill in .claude/skills/review-transcript/.

`;

// 0.4.3, in the sample only: its sixth Standing rule, after the five both workspaces have.
export const SAMPLE_DATE_RULE = `6. This is the sample, so "today" is the date of the newest summary in meeting-notes/, as in the app. Count
   ages and periods to that date, never the real date.
`;

// 0.5.0: the playbook's Standing rule, the last one in each workspace (the sample's seventh, the starter's sixth), and
// playbook/ at the end of the Sources line.
export const playbookRule = (n) => `${n}. playbook/ is shared with the team. Put nothing from a meeting or a note in it, and no name from
   people.md. The app checks each file there when you save it.
`;
export const PLAYBOOK_SOURCE = ', playbook/';
// 0.6.0: the Standing rule about shared/, after the playbook's: the sample's eighth and the starter's seventh.
export const sharedRule = (n) => `${n}. shared/ holds notes written to the other person in a meeting. Write one only with the share-notes skill,
   and put nothing in it from Other Insights, a Manager-only note or notes/notes.json. The app checks each
   note there when you save it.
`;
// 0.5.0, in the starter's "Setting up this workspace": a step for the playbook's dates, after step 3; the two steps
// after it moved down one.
export const SETUP_PLAYBOOK_STEP = `4. In playbook/, set each "Last reviewed:" date and the date of the newest entry in
   playbook/CHANGELOG.md to today's date, written YYYY-MM-DD. Change nothing else there:
   leave its wording as it is, and put no name in it.
`;

// Step 3 of the starter's "Setting up this workspace", before 0.4.0 step 3 added the skill to it, and as it is now
// (0.4.2 added setting "Last reviewed"; 0.6.0, with three skills, says "every skill" where it named one).
export const SETUP_STEP3_BEFORE = `3. In this file and in every agent in .claude/agents/, replace "the manager" with the
   manager's first name where it names them, keeping the grammar right. Put the company
   name in templates/meeting-summary-template.md in place of <Company>.
`;
export const SETUP_STEP3 = `3. In this file, in every agent in .claude/agents/ and in every skill in
   .claude/skills/, replace "the manager" with the manager's first name where it names
   them, keeping the grammar right, and set "Last reviewed:" to today's date, written
   YYYY-MM-DD. Put the company name in templates/meeting-summary-template.md in place of
   <Company>.
`;

// The SHA-256 of each CLAUDE.md as committed in step 1 (41db239), which 0.3.3 left as it is.
export const SHA_STEP1 = {
  sample: '81ac0fb7cd858e7adf44624e757665fea42a05cf7fa73a252e3cfd6887306bcf',
  starter: '9a586f7c2b377d7dfb2ec0781f6a7fc431e8f981bf1c01cbe4e78bd28f0f7bec',
};

const read = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');

// The skill's sections from its first heading: the review steps, Dates and Action items.
export function skillSections(dir) {
  const skill = read(dir, SKILL);
  return skill.slice(skill.search(/^## /m));
}

// Step 1's CLAUDE.md: without the Standing rules (the sample's sixth, 0.5.0's playbook rule and 0.6.0's rule about
// shared/ with them), the skills
// folder and playbook/ in Sources, reviewed on 2026-10-14, and with the skill's sections, less the two lines step 2
// added and the Executive Summary section, back before "Notes between meetings"; and in the starter, setup step 3 as it was before step 3 of 0.4.0 and
// no step for the playbook.
export function claudeAsInStep1(dir) {
  const moved = skillSections(dir).replace(LAST_STEP, '').replace(PLACEHOLDER_RULE, '').replace(EXECUTIVE_SUMMARY, '');
  return read(dir, 'CLAUDE.md')
    .replace(sharedRule(8), '')
    .replace(sharedRule(7), '')
    .replace(playbookRule(7), '')
    .replace(playbookRule(6), '')
    .replace(`notes/notes.json${PLAYBOOK_SOURCE}\n`, 'notes/notes.json\n')
    .replace(SETUP_PLAYBOOK_STEP, '')
    .replace('\n5. Offer to start a goals file', '\n4. Offer to start a goals file')
    .replace('\n6. List every file you changed', '\n5. List every file you changed')
    .replace(SAMPLE_DATE_RULE, '')
    .replace(STANDING_RULES, '')
    .replace('templates/, .claude/skills/, library/', 'templates/, library/')
    .replace(/^Last reviewed: 2026-10-18$/m, 'Last reviewed: 2026-10-14')
    .replace(SETUP_STEP3, SETUP_STEP3_BEFORE)
    .replace('## Notes between meetings\n', `${moved}\n## Notes between meetings\n`);
}
