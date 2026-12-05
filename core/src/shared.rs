// shared/, the shared notes (0.6.0 step 1). A summary in meeting-notes/ is written for the manager; a shared note is a
// version of it written to the other person in the meeting, saved as shared/<name>.md:
//
//   # <title>
//
//   **For:** <one person, spelled as in people.md>
//   **From:** <the manager>
//   **Meeting:** <the date in words>
//   **Source:** meeting-notes/<the summary's file name>
//
//   ## What we covered, ## What we decided, ## Action items, ## Still open from earlier, ## Your goals
//
// This file reads shared/*.md and checks each note: is it ready to share, or does it still hold something that is the
// manager's alone? It reads only. Nothing under shared/ is ever written, nothing is written anywhere from here, and a
// file in shared/ is never read as a meeting: the meetings are the files of meeting-notes/ and no others. No page shows
// any of a note's text but the note's own pages (below); the app's check mode and its hook ask for the check
// (app/src/check.rs, app/src/hook.rs).
//
// The pages (0.6.0 step 2). A shared note belongs to the summary its "Source:" line names. The Meetings page says of
// each summary whether it has one and whether it is ready; a meeting's own page lists what the check found, each with
// the note's own line; and a note opens on a page of its own, drawn whole. A note whose "Source:" names no summary is
// listed on the Meetings page by its file name. The note's content for copying (`copy`) is handed over only while the
// check finds nothing: the app asks for it there and nowhere else, so nothing in the app copies a note past the check.
// `share_notes_prompt` is what Claude Code is started with to write a summary's note, and it is given only for a
// summary the core lists whose file name is made of letters, digits, ".", "-" and "_" (`terminal_safe`).
//
// A note is not ready to share while the check finds any of these in it:
//   a. it can't be read: no "For:" or "Source:" line, a "For:" person who isn't in people.md or is the manager, a
//      source that isn't a summary in meeting-notes/, or a "For:" person who is not an attendee of the source;
//   b. the words "Manager-only";
//   c. the mark "(suggested)";
//   d. six or more words in a row that also stand in the source summary's "Other Insights" section, outside quotation
//      marks there, straight or curly;
//   e. six or more words in a row that also stand in another person's entry under the source's "Goals Review";
//   f. six or more words in a row that also stand in any note in notes/notes.json;
//   g. an action item ID that no summary defines, or one defined in a meeting the "For:" person did not attend;
//   h. a path under a home folder, or an email address, found as the team playbook's export check finds them;
//   i. six or more words in a row that also stand in a row of the source summary that a shared note may not take:
//      an "Action Items" row marked "(suggested)" or whose Status is Suggested, an "Open Items from Earlier Meetings"
//      row marked "(suggested…)", or an "Open Items" row whose ID is defined in a meeting the "For:" person did not
//      attend. An "Open Items" row with no ID is not such a row.
// Listed with the result and never blocking: each person in people.md who was not in the meeting and is named in the
// note, with the number of lines that name them.
//
// For d, e and i, a run of words does not count when the same run, whole, also stands in a place of the source summary
// that a shared note may take it from:
//   - the "Executive Summary";
//   - an "Action Items" row that is not marked "(suggested)";
//   - an "Open Items from Earlier Meetings" row whose ID is defined in a meeting the "For:" person attended (a row
//     with no ID, or one marked "(suggested…)", is not such a row);
//   - "Flip Cards" or "FAQ";
//   - the "For:" person's own entry under "Goals Review".
// No other part of the summary exempts a run: not its title or header lines, not the lines of "Goals Review" above its
// first entry, and nothing in "Other Insights". A summary states a plain fact of the meeting in more than one place,
// and its Manager-only note, another person's goals entry or a suggested item may repeat one; such a fact is the
// note's to hold. Rule f has no such exemption: a note of mine is never a place a shared note may take words from.
// A table row, in the places a note may take words from and in the rows of rule i alike, is compared cell by cell.
//
// A finding names the file and the line and quotes the shared note's own line. Nothing in a finding is taken from the
// summary, from Other Insights or from a note: the words a finding shows for d, e, f and i are cut from the shared
// note's own text.
//
// No link is followed, as in playbook/: a note is read as a regular file reached without a link, and a link is
// reported and never opened.
use std::collections::HashMap;
use std::sync::LazyLock;

use serde::Serialize;
use serde_json::{json, Value};

use crate::markdown::{plain_text, render_for_copy, render_whole, section_lines, split_lines};
use crate::meetings::{self, Meeting, COULD_NOT_READ};
use crate::paths::{Kind, Plain, Workspace};
use crate::people::{self, People};
use crate::{js, notes, playbook, today, Error};

pub const FOLDER: &str = "shared";
const MEETINGS: &str = "meeting-notes/";
/// The largest note read: a megabyte, as in playbook/. A larger one is reported, not read.
const LARGEST: u64 = 1024 * 1024;
/// How many words in a row count as taken from somewhere (rules d, e and f).
pub const WORDS_IN_A_ROW: usize = 6;

/// Something the check found in a shared note.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Finding {
    /// The shared note, "shared/<name>.md"; or the file the check could not do without, "notes/notes.json".
    pub file: String,
    /// The line of the shared note, counted from 1; none when the finding is that something is missing.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub line: Option<usize>,
    pub found: String,
    /// That line as the shared note has it, without the spaces at its ends.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub quote: Option<String>,
}

/// A person in people.md who was not in the meeting and is named in the note. Listed, never blocking.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Colleague {
    pub name: String,
    /// How many lines of the note name them, by their Name or an "Also called" name.
    pub lines: usize,
}

/// A shared note as read and checked.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SharedNote {
    /// "shared/<name>.md".
    pub file: String,
    /// The person the note is written to, by their Name in people.md; none when the "For:" line can't be read.
    #[serde(rename = "for")]
    pub for_person: Option<String>,
    /// The summary the note was made from, "meeting-notes/<name>.md"; none when the "Source:" line can't be read.
    pub source: Option<String>,
    /// What the check found: none when the note is ready to share.
    pub findings: Vec<Finding>,
    /// The colleagues it names; none when the source can't be read, since who was in the meeting is then unknown.
    pub colleagues: Vec<Colleague>,
}

impl SharedNote {
    pub fn ready(&self) -> bool {
        self.findings.is_empty()
    }

    /// The note's file name in shared/.
    pub fn name(&self) -> &str {
        self.file.strip_prefix(FOLDER).and_then(|f| f.strip_prefix('/')).unwrap_or(&self.file)
    }

    /// The file name of the summary the note belongs to; none when its "Source:" names no summary.
    pub fn summary(&self) -> Option<&str> {
        self.source.as_deref().and_then(|s| s.strip_prefix(MEETINGS))
    }

    /// As the pages show it: the state, and each finding with its line number and the note's own line. A finding
    /// about another file (notes/notes.json, when it can't be read) names that file.
    fn view(&self) -> Value {
        json!({
            "name": self.name(), "file": self.file, "for": self.for_person, "ready": self.ready(), "found": self.findings.len(),
            "findings": self.findings.iter().map(|f| json!({
                "file": (f.file != self.file).then_some(&f.file), "line": f.line, "found": f.found, "quote": f.quote,
            })).collect::<Vec<_>>(),
            "colleagues": self.colleagues,
        })
    }

    /// As the check's --json prints it: the note, with "ready" said outright.
    pub fn to_json(&self) -> Value {
        let mut out = serde_json::to_value(self).expect("a shared note is plain data");
        let fields = out.as_object_mut().expect("an object");
        let (findings, colleagues) = (fields.remove("findings"), fields.remove("colleagues"));
        fields.insert("ready".into(), Value::Bool(self.ready()));
        fields.extend(findings.map(|f| ("findings".to_string(), f)));
        fields.extend(colleagues.map(|c| ("colleagues".to_string(), c)));
        out
    }
}

// ---------- words in a row ----------

/// A word of the shared note: as it is compared, and where it stands.
struct Word {
    text: String,
    /// The line's place in the note, counted from 0.
    line: usize,
    start: usize,
    end: usize,
}

/// The words of a piece of text, each as it is compared and with where it starts and ends. A word is a run of letters
/// and digits; an apostrophe, a hyphen, a full stop or a colon between two of them stays inside it ("Sam's", "on-call",
/// "a.m", "2:45"). Capitals don't count, a curly apostrophe is a straight one, and everything else (spaces, other
/// punctuation, Markdown's marks) only separates words.
fn words(text: &str) -> Vec<(String, usize, usize)> {
    let chars: Vec<(usize, char)> = text.char_indices().collect();
    let joins = |c: char| matches!(c, '\'' | '\u{2019}' | '-' | '\u{2010}' | '\u{2011}' | '.' | ':');
    let mut out = Vec::new();
    let mut i = 0;
    while i < chars.len() {
        if !chars[i].1.is_alphanumeric() { i += 1; continue; }
        let start = i;
        let mut word = String::new();
        while i < chars.len() {
            let c = chars[i].1;
            if c.is_alphanumeric() {
                word.extend(c.to_lowercase());
            } else if joins(c) && chars.get(i + 1).is_some_and(|n| n.1.is_alphanumeric()) {
                word.push(match c { '\u{2019}' => '\'', '\u{2010}' | '\u{2011}' => '-', other => other });
            } else {
                break;
            }
            i += 1;
        }
        let end = chars.get(i).map_or(text.len(), |c| c.0);
        out.push((word, chars[start].0, end));
    }
    out
}

/// Whether a line starts something new: a heading, a list item, a table row, a quoted block, or a line that opens in
/// bold, as a field line does. A line that starts none of these carries on the paragraph or the item above it.
fn starts_block(line: &str) -> bool {
    static ITEM: LazyLock<regex::Regex> = LazyLock::new(|| js::re(r"^(?:[-+*]|\d{1,9}[.)])(?:\s|$)", ""));
    let t = js::trim(line);
    t.starts_with('#') || t.starts_with('|') || t.starts_with('>') || t.starts_with("**") || ITEM.is_match(t)
}

/// The blocks of some lines, each as the places of its first line and the line after its last: a paragraph, a list
/// item, a heading or a table row, with the lines it was wrapped onto. Words in a row are counted inside one block,
/// so wrapping a sentence onto the next line changes nothing.
fn blocks(lines: &[&str]) -> Vec<(usize, usize)> {
    let mut out: Vec<(usize, usize)> = Vec::new();
    let mut open = false;
    for (i, line) in lines.iter().enumerate() {
        if js::trim(line).is_empty() { open = false; continue; }
        if open && !starts_block(line) { out.last_mut().expect("an open block").1 = i + 1; continue; }
        out.push((i, i + 1));
        open = true;
    }
    out
}

/// The words of each block of some lines, as they are compared.
fn word_streams(lines: &[&str]) -> Vec<Vec<String>> {
    blocks(lines).into_iter().map(|(from, to)| words(&lines[from..to].join("\n")).into_iter().map(|w| w.0).collect()).collect()
}

/// A block's text outside quotation marks, as the pieces between its quotations. A quotation runs from a straight
/// mark to the next straight mark, or from a curly opening mark to the next curly closing mark, in the same block. A
/// mark with no partner is not a quotation: what follows it is still looked at.
fn outside_quotes(block: &str) -> Vec<&str> {
    let mut out = Vec::new();
    let mut from = 0;
    let mut at = 0;
    while let Some(open) = block[at..].find(['"', '\u{201C}']).map(|i| at + i) {
        let mark = block[open..].chars().next().expect("a mark");
        let close = if mark == '"' { '"' } else { '\u{201D}' };
        let inside = open + mark.len_utf8();
        match block[inside..].find(close) {
            Some(i) => {
                out.push(&block[from..open]);
                from = inside + i + close.len_utf8();
                at = from;
            }
            None => at = inside,
        }
    }
    out.push(&block[from..]);
    out
}

/// The words of each block of some lines that stand outside quotation marks. A quotation ends a run: the words before
/// it and the words after it are not in a row.
fn word_streams_outside_quotes(lines: &[&str]) -> Vec<Vec<String>> {
    blocks(lines).into_iter().flat_map(|(from, to)| {
        let block = lines[from..to].join("\n");
        outside_quotes(&block).into_iter().map(|piece| words(piece).into_iter().map(|w| w.0).collect::<Vec<String>>()).collect::<Vec<_>>()
    }).collect()
}

/// Text to look for words in a row in: its words, block by block, and where each run of WORDS_IN_A_ROW starts.
struct Text {
    streams: Vec<Vec<String>>,
    at: HashMap<String, Vec<(usize, usize)>>,
}

fn key(words: &[String]) -> String {
    words.join(" ")
}

impl Text {
    fn new(streams: Vec<Vec<String>>) -> Text {
        let mut at: HashMap<String, Vec<(usize, usize)>> = HashMap::new();
        for (s, stream) in streams.iter().enumerate() {
            for (i, run) in stream.windows(WORDS_IN_A_ROW).enumerate() { at.entry(key(run)).or_default().push((s, i)); }
        }
        Text { streams, at }
    }

    /// How many of `words`, from its first, stand in a row here: the longest such run, or 0 when it is shorter than
    /// WORDS_IN_A_ROW.
    fn longest(&self, words: &[String]) -> usize {
        if words.len() < WORDS_IN_A_ROW { return 0; }
        let Some(places) = self.at.get(&key(&words[..WORDS_IN_A_ROW])) else { return 0 };
        places.iter().map(|&(s, i)| words.iter().zip(&self.streams[s][i..]).take_while(|(a, b)| a == b).count()).max().unwrap_or(0)
    }

    /// The runs of a block of the note that stand here too, each as where it starts in the block and how many words it
    /// is. A run inside a longer one is not counted again.
    fn runs(&self, block: &[String]) -> Vec<(usize, usize)> {
        let mut out = Vec::new();
        let mut covered = 0;
        for i in 0..block.len() {
            let n = self.longest(&block[i..]);
            if n >= WORDS_IN_A_ROW && i + n > covered {
                out.push((i, n));
                covered = i + n;
            }
        }
        out
    }
}

// ---------- the workspace a note is checked against ----------

/// What every note is checked against, read once: people.md, the summaries, and my notes between meetings.
struct Context {
    people: People,
    meetings: Vec<Meeting>,
    /// The words of every note in notes/notes.json; or none when the file could not be read.
    notes: Option<Text>,
}

impl Context {
    fn read(ws: &Workspace) -> Result<Context, Error> {
        let all = notes::read_all(ws)?;
        let notes = all.error.is_none().then(|| Text::new(all.list.iter()
            .filter_map(|n| n.get("text").and_then(Value::as_str))
            .flat_map(|text| word_streams(&split_lines(text)))
            .collect()));
        Ok(Context { people: people::load_people(ws)?, meetings: meetings::load_meetings(ws)?, notes })
    }
}

/// The lines of the entries under a summary's "Goals Review": the "For:" person's own entry when `own`, or else every
/// other "### <name>" entry, each of which is another person's. The heading itself is not part of an entry, and the
/// lines above the first entry are no one's.
fn goal_entries<'a>(src: &'a str, people: &People, for_person: &str, own: bool) -> Vec<&'a str> {
    static ENTRY: LazyLock<regex::Regex> = LazyLock::new(|| js::re(r"^###\s+(.*)$", ""));
    static PARENS: LazyLock<regex::Regex> = LazyLock::new(|| js::re(r"\([^)]*\)", ""));
    let mut out = Vec::new();
    // None before the first entry.
    let mut theirs: Option<bool> = None;
    for line in section_lines(src, "Goals Review").unwrap_or_default() {
        if let Some(heading) = ENTRY.captures(line) {
            let name = plain_text(&heading[1]);
            let name = js::trim(&PARENS.replace_all(&name, "")).to_string();
            theirs = Some(people.resolve(&name) == Some(for_person));
        } else if theirs == Some(own) {
            out.push(line);
        }
    }
    out
}

/// The meetings whose summaries give an action item this ID.
fn defined_in<'a>(meetings: &'a [Meeting], id: &str) -> Vec<&'a Meeting> {
    meetings.iter().filter(|m| m.action_items.iter().any(|a| a.id.as_deref() == Some(id))).collect()
}

/// The words of the places in the source summary that a shared note may take words from (the list is at the top of
/// this file). A table row is taken cell by cell, so a run never crosses from one cell into the next. `for_person` is
/// none when who the note is for is not known: then no open item and no goals entry is among them.
fn may_take_from(src: &str, source: &Meeting, ctx: &Context, for_person: Option<&str>) -> Vec<Vec<String>> {
    let cell = |text: &str| words(text).into_iter().map(|w| w.0).collect::<Vec<String>>();
    let mut out = Vec::new();
    for heading in ["Executive Summary", "Flip Cards", "FAQ"] {
        out.extend(word_streams(&section_lines(src, heading).unwrap_or_default()));
    }
    for a in source.action_items.iter().filter(|a| !meetings::is_suggested(&a.text, &a.status)) {
        out.extend([Some(&a.text), Some(&a.owner), a.due.as_ref(), Some(&a.status)].into_iter().flatten().map(|c| cell(c)));
    }
    if let Some(name) = for_person {
        for o in source.open_items.iter().filter(|o| !meetings::is_suggested(&o.text, "")) {
            let defined = o.id.as_deref().map(|id| defined_in(&ctx.meetings, id)).unwrap_or_default();
            if defined.is_empty() || defined.iter().any(|m| !today::attended(m, &ctx.people, name)) { continue; }
            out.extend([&o.from, &o.text, &o.owner, &o.status].into_iter().map(|c| cell(c)));
        }
        out.extend(word_streams(&goal_entries(src, &ctx.people, name, true)));
    }
    out
}

/// A header line of a note, "**For:** Sam Torres": bold or plain, in any capitals, before the first "##" heading.
fn header_field(lines: &[&str], name: &str) -> Option<(usize, String)> {
    static FIELD: LazyLock<regex::Regex> = LazyLock::new(|| js::re(r"^\s*(?:\*\*)?(for|from|meeting|source)(?::\*\*|\*\*:|:)\s*(.*)$", "i"));
    static SECTION: LazyLock<regex::Regex> = LazyLock::new(|| js::re(r"^##\s", ""));
    let end = lines.iter().position(|l| SECTION.is_match(l)).unwrap_or(lines.len());
    lines[..end].iter().enumerate().find_map(|(i, line)| {
        let field = FIELD.captures(line)?;
        field[1].eq_ignore_ascii_case(name).then(|| (i, plain_text(&field[2])))
    })
}

/// The words of the rows of the source summary that a shared note may not take (rule i), cell by cell: an action item
/// that was suggested, an open item marked "(suggested…)", and an open item whose ID is defined in a meeting the
/// "For:" person did not attend. An open item with no ID, or with an ID no summary defines, is not among them. When
/// `for_person` is none, who attended what is not known, and only the suggested rows are. As in the places a note may
/// take words from, a row is taken cell by cell.
fn may_not_take(source: &Meeting, ctx: &Context, for_person: Option<&str>) -> Vec<Vec<String>> {
    // The mark is not among a row's words: it is rule c's to find, and a run is not made longer by it.
    static MARK: LazyLock<regex::Regex> = LazyLock::new(|| js::re(r"\(suggested[^)]*\)?", "i"));
    let cell = |text: &str| words(&MARK.replace_all(text, " ")).into_iter().map(|w| w.0).collect::<Vec<String>>();
    let mut out = Vec::new();
    for a in source.action_items.iter().filter(|a| meetings::is_suggested(&a.text, &a.status)) {
        out.extend([Some(&a.text), Some(&a.owner), a.due.as_ref(), Some(&a.status)].into_iter().flatten().map(|c| cell(c)));
    }
    for o in &source.open_items {
        let not_attended = || for_person.is_some_and(|name| {
            o.id.as_deref().is_some_and(|id| defined_in(&ctx.meetings, id).iter().any(|m| !today::attended(m, &ctx.people, name)))
        });
        if meetings::is_suggested(&o.text, "") || not_attended() {
            out.extend([&o.from, &o.text, &o.owner, &o.status].into_iter().map(|c| cell(c)));
        }
    }
    out
}

// ---------- the check ----------

/// What was found, with where: the line's place counted from 0 and the place in the line, to put the findings in the
/// note's own order.
struct Found {
    line: Option<usize>,
    column: usize,
    found: String,
}

fn check_note(ws: &Workspace, ctx: &Context, name: &str) -> Result<SharedNote, Error> {
    Ok(check_text(ws, ctx, name)?.0)
}

/// A note as read and checked, with the text the check read: none when the note could not be read as text.
fn check_text(ws: &Workspace, ctx: &Context, name: &str) -> Result<(SharedNote, Option<String>), Error> {
    let file = format!("{FOLDER}/{name}");
    let mut note = SharedNote { file: file.clone(), for_person: None, source: None, findings: Vec::new(), colleagues: Vec::new() };
    let unread = |mut note: SharedNote, found: String| {
        note.findings.push(Finding { file: note.file.clone(), line: None, found, quote: None });
        Ok((note, None))
    };
    let text = match ws.read_plain(&file, LARGEST)? {
        Plain::Bytes(bytes) => match String::from_utf8(bytes) {
            Ok(text) if !text.contains('\0') => text,
            _ => return unread(note, "is not text".into()),
        },
        Plain::TooLarge => return unread(note, format!("{COULD_NOT_READ}: it is larger than 1 MB")),
        Plain::Not(Kind::Link) => return unread(note, playbook::IS_A_LINK.into()),
        Plain::Not(_) => return unread(note, "is not a file".into()),
    };
    let lines = split_lines(&text);
    let mut found: Vec<Found> = Vec::new();
    let mut at_line = |line: usize, column: usize, what: String| found.push(Found { line: Some(line), column, found: what });
    let line_of = |offset: usize| text[..offset].matches('\n').count();
    let column_of = |offset: usize| offset - text[..offset].rfind('\n').map_or(0, |i| i + 1);

    // a. Who it is for, and the summary it was made from.
    let mut missing = Vec::new();
    let mut for_person = None;
    match header_field(&lines, "for") {
        None => missing.push("no \"For:\" line"),
        Some((line, written)) => match ctx.people.resolve(&written).and_then(|n| ctx.people.people.iter().find(|p| p.name == n)) {
            None => at_line(line, 0, format!("the \"For:\" person is not in {}", people::FILE)),
            Some(p) if p.relationship.eq_ignore_ascii_case("me") => at_line(line, 0, "the \"For:\" person is the manager: a shared note is written to the other person in the meeting".into()),
            Some(p) => for_person = Some((line, p.name.clone())),
        },
    }
    let mut source = None;
    match header_field(&lines, "source") {
        None => missing.push("no \"Source:\" line"),
        Some((line, written)) => match written.strip_prefix(MEETINGS).and_then(|f| ctx.meetings.iter().find(|m| m.file == f)) {
            None => at_line(line, 0, "the \"Source:\" summary is not in meeting-notes/".into()),
            Some(m) => source = Some(m),
        },
    }
    note.for_person = for_person.as_ref().map(|(_, name)| name.clone());
    if let (Some((line, name)), Some(m)) = (&for_person, source) {
        if !today::attended(m, &ctx.people, name) {
            at_line(*line, 0, "the \"For:\" person is not an attendee of the source summary".into());
            // Whose note this is is then not known: what depends on it (rule e, and the meetings of rule g) is not
            // looked for, as when there is no "For:" line. The one finding says why.
            for_person = None;
        }
    }
    note.source = source.map(|m| format!("{MEETINGS}{}", m.file));

    // b and h. The words "Manager-only", a path under a home folder and an email address, as the playbook's check
    // finds them.
    for (offset, what) in playbook::find_plain(&text) { at_line(line_of(offset), column_of(offset), what); }

    // c. The mark "(suggested)", as a summary writes it: "(suggested)", "(suggested then)", "(suggested; not said…)".
    static SUGGESTED: LazyLock<regex::Regex> = LazyLock::new(|| js::re(r"\(suggested\b", "i"));
    for m in SUGGESTED.find_iter(&text) { at_line(line_of(m.start()), column_of(m.start()), "the mark \"(suggested)\"".into()); }

    // g. Action item IDs: each must be one a summary gives an action item, in a meeting the "For:" person attended.
    static ID: LazyLock<regex::Regex> = LazyLock::new(|| js::re(r"\bA-\d+[a-z]?-\d+\b", ""));
    for m in ID.find_iter(&text) {
        let id = m.as_str();
        let defined = defined_in(&ctx.meetings, id);
        let what = if defined.is_empty() {
            Some("no summary defines it")
        } else if for_person.as_ref().is_some_and(|(_, name)| defined.iter().any(|mt| !today::attended(mt, &ctx.people, name))) {
            Some("it is defined in a meeting the \"For:\" person did not attend")
        } else {
            None
        };
        if let Some(what) = what { at_line(line_of(m.start()), column_of(m.start()), format!("the action item ID {id}: {what}")); }
    }

    // d, e, i and f. Words in a row that stand somewhere the note may not take them from. For d, e and i, not a run
    // that also stands, whole, where the note may take it from.
    let (mut insights, mut goals, mut rows, mut may) = (None, None, None, None);
    if let Some(m) = source {
        let src = ws.read_text(&format!("{MEETINGS}{}", m.file))?;
        let name = for_person.as_ref().map(|(_, name)| name.as_str());
        insights = Some(Text::new(word_streams_outside_quotes(&section_lines(&src, "Other Insights").unwrap_or_default())));
        goals = name.map(|name| Text::new(word_streams(&goal_entries(&src, &ctx.people, name, false))));
        rows = Some(Text::new(may_not_take(m, ctx, name)));
        may = Some(Text::new(may_take_from(&src, m, ctx, name)));
    }
    let places: Vec<(&str, &Text, Option<&Text>)> = [
        ("the source summary's Other Insights section", insights.as_ref(), may.as_ref()),
        ("another person's entry under the source summary's Goals Review", goals.as_ref(), may.as_ref()),
        ("a row of the source summary a shared note may not take", rows.as_ref(), may.as_ref()),
        ("a note in notes/notes.json", ctx.notes.as_ref(), None),
    ].into_iter().filter_map(|(place, text, may)| Some((place, text?, may))).collect();
    for (from, to) in blocks(&lines) {
        let mut block: Vec<Word> = Vec::new();
        for (i, line) in lines[from..to].iter().enumerate() {
            block.extend(words(line).into_iter().map(|(text, start, end)| Word { text, line: from + i, start, end }));
        }
        let compared: Vec<String> = block.iter().map(|w| w.text.clone()).collect();
        for (place, there, may) in &places {
            for (start, n) in there.runs(&compared) {
                if may.is_some_and(|may| may.longest(&compared[start..start + n]) >= n) { continue; }
                let (first, last) = (&block[start], &block[start + n - 1]);
                // The run as the note writes it: cut from the note's own lines, never from where it also stands.
                let written = if first.line == last.line {
                    lines[first.line][first.start..last.end].to_string()
                } else {
                    let mut parts = vec![lines[first.line][first.start..].to_string()];
                    parts.extend(lines[first.line + 1..last.line].iter().map(|l| l.to_string()));
                    parts.push(lines[last.line][..last.end].to_string());
                    parts.join(" ")
                };
                let written = written.split(js::is_ws).filter(|w| !w.is_empty()).collect::<Vec<_>>().join(" ");
                at_line(first.line, first.start, format!("{n} words in a row that also stand in {place}: \"{written}\""));
            }
        }
    }

    // In the note's own order; what is missing comes first.
    found.sort_by_key(|f| (f.line.map_or(0, |l| l + 1), f.column));
    let mut seen = std::collections::HashSet::new();
    note.findings = missing.into_iter().map(|what| Finding { file: file.clone(), line: None, found: what.to_string(), quote: None })
        .chain(found.into_iter().map(|f| Finding {
            file: file.clone(),
            line: f.line.map(|l| l + 1),
            quote: f.line.map(|l| js::trim(lines[l]).to_string()),
            found: f.found,
        }))
        .filter(|f| seen.insert((f.line, f.found.clone())))
        .collect();
    // Something outside the note that the check could not do without: my notes, whose words it looks for.
    if ctx.notes.is_none() {
        note.findings.push(Finding { file: notes::FILE.to_string(), line: None, found: format!("{COULD_NOT_READ}, so its notes can't be looked for"), quote: None });
    }

    // Listed, never blocking: who it names that was not in the meeting. The manager writes the note and is not listed.
    if let Some(m) = source {
        for p in ctx.people.people.iter().filter(|p| !p.relationship.eq_ignore_ascii_case("me") && !today::attended(m, &ctx.people, &p.name)) {
            let patterns: Vec<regex::Regex> = std::iter::once(&p.name).chain(&p.also_called).filter_map(|n| playbook::name_pattern(n)).collect();
            let named = lines.iter().filter(|line| patterns.iter().any(|re| !playbook::whole_words(re, line).is_empty())).count();
            if named > 0 { note.colleagues.push(Colleague { name: p.name.clone(), lines: named }); }
        }
    }
    Ok((note, Some(text)))
}

/// The shared notes' file names: the .md files in shared/, none if the folder is missing. A link is listed, to be
/// reported; it is never opened.
pub fn files(ws: &Workspace) -> Result<Vec<String>, Error> {
    Ok(ws.entries(FOLDER)?.into_iter().filter(|(name, kind)| name.ends_with(".md") && matches!(kind, Kind::File | Kind::Link)).map(|(name, _)| name).collect())
}

/// Every shared note, read and checked, in the order of their file names. Read-only.
pub fn load(ws: &Workspace) -> Result<Vec<SharedNote>, Error> {
    let names = files(ws)?;
    if names.is_empty() { return Ok(Vec::new()); }
    let ctx = Context::read(ws)?;
    names.iter().map(|name| check_note(ws, &ctx, name)).collect()
}

/// One shared note, read and checked: `name` is its file name in shared/. None when shared/ has no such note; the
/// name is compared with the listed names, never resolved as a path. Read-only.
pub fn check(ws: &Workspace, name: &str) -> Result<Option<SharedNote>, Error> {
    if !files(ws)?.iter().any(|f| f == name) { return Ok(None); }
    Ok(Some(check_note(ws, &Context::read(ws)?, name)?))
}

// ---------- the pages ----------

fn things(n: usize) -> String {
    format!("{n} thing{}", if n == 1 { "" } else { "s" })
}

/// The one line the Meetings page gives a summary: "No shared note", "Shared note: ready", or "Shared note: not ready"
/// with the number of things the check found. A summary that more than one note names (one each for two people in a
/// group meeting, say) gets their count, and how many are not ready.
fn summary_line(notes: &[&SharedNote]) -> Value {
    let not_ready = notes.iter().filter(|n| !n.ready()).count();
    let found: usize = notes.iter().map(|n| n.findings.len()).sum();
    let (state, text) = match (notes.len(), not_ready) {
        (0, _) => ("none", "No shared note".to_string()),
        (1, 0) => ("ready", "Shared note: ready".to_string()),
        (1, _) => ("not-ready", format!("Shared note: not ready \u{b7} the check found {}", things(found))),
        (n, 0) => ("ready", format!("{n} shared notes: ready")),
        (n, _) => ("not-ready", format!("{n} shared notes: {not_ready} not ready \u{b7} the check found {}", things(found))),
    };
    json!({ "state": state, "notes": notes.len(), "found": found, "text": text })
}

/// What the Meetings page says of the shared notes: each summary's line, by the summary's file name, and the file
/// names of the notes whose "Source:" names no summary, which could not be matched to a meeting. Read-only.
pub fn for_meetings(ws: &Workspace, summaries: &[String]) -> Result<(HashMap<String, Value>, Vec<String>), Error> {
    let notes = load(ws)?;
    let lines = summaries.iter().map(|file| {
        let own: Vec<&SharedNote> = notes.iter().filter(|n| n.summary() == Some(file.as_str())).collect();
        (file.clone(), summary_line(&own))
    }).collect();
    let unmatched = notes.iter().filter(|n| n.summary().is_none()).map(|n| n.name().to_string()).collect();
    Ok((lines, unmatched))
}

/// Whether a summary's file name can be carried into the command that starts Claude Code in Terminal: only letters
/// (A to Z, in either case), digits, ".", "-" and "_", and never "..". A space, a quotation mark, a semicolon, "$(",
/// a backtick or any other character means no: the name is never quoted or escaped to make it fit.
pub fn terminal_safe(name: &str) -> bool {
    !name.is_empty() && !name.contains("..") && name.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'_'))
}

/// What Claude Code is started with to write the shared note of the summary `name`: "/share-notes meeting-notes/<name>".
/// None unless `name` is one of the summaries listed from meeting-notes/ and can be carried into a command.
pub fn share_notes_prompt(ws: &Workspace, name: &str) -> Result<Option<String>, Error> {
    Ok((terminal_safe(name) && meetings::summary_files(ws)?.iter().any(|f| f == name)).then(|| format!("/share-notes {MEETINGS}{name}")))
}

/// The "Shared note" block of a meeting's page: the notes that name this summary, each with its state, what the check
/// found (the line number and the note's own line) and the colleagues it lists; and whether Claude Code can be started
/// for this summary from the app, which it can't when the file name can't be carried into a command. Read-only.
pub fn meeting_block(ws: &Workspace, file: &str) -> Result<Value, Error> {
    let notes = load(ws)?;
    Ok(json!({
        "notes": notes.iter().filter(|n| n.summary() == Some(file)).map(SharedNote::view).collect::<Vec<_>>(),
        "canStart": terminal_safe(file),
    }))
}

/// A shared note's own page: its state and what the check found, the meeting it belongs to, and the note drawn whole,
/// the way a summary is drawn but with nothing held back, since this is what would be sent. "html" is none for a note
/// that can't be read as text. Any name that is not a note listed from shared/ is NoSharedNote. Read-only.
pub fn note_page(ws: &Workspace, name: &str) -> Result<Value, Error> {
    if !files(ws)?.iter().any(|f| f == name) { return Err(Error::NoSharedNote(name.to_string())); }
    let ctx = Context::read(ws)?;
    let (note, text) = check_text(ws, &ctx, name)?;
    let meeting = note.summary().and_then(|file| ctx.meetings.iter().find(|m| m.file == file))
        .map(|m| json!({ "file": m.file, "title": m.title, "date": m.date }));
    let mut view = note.view();
    view["meeting"] = meeting.unwrap_or(Value::Null);
    view["html"] = text.map_or(Value::Null, |t| Value::String(render_whole(&t)));
    Ok(view)
}

/// A shared note's content for copying: as formatted text, and its Markdown as written, each without the note's
/// "Source:" line (step 3).
#[derive(Debug, Clone, PartialEq)]
pub struct Copy {
    pub html: String,
    pub markdown: String,
}

/// The content of the note `name` for copying, handed over only when the check finds nothing in it: otherwise what the
/// check found, and no content. The content is the text the check read. None when shared/ has no such note. Read-only.
pub fn copy(ws: &Workspace, name: &str) -> Result<Option<Result<Copy, Vec<Finding>>>, Error> {
    if !files(ws)?.iter().any(|f| f == name) { return Ok(None); }
    let (note, text) = check_text(ws, &Context::read(ws)?, name)?;
    Ok(Some(match text {
        Some(text) if note.ready() => {
            let markdown = without_source(&text);
            Ok(Copy { html: render_for_copy(&markdown), markdown })
        }
        _ => Err(note.findings),
    }))
}

/// A note as it is copied: without its "Source:" line, the one the check reads, and otherwise byte for byte. The line
/// names a file in the manager's workspace, which the person receiving the note has no use for. Only that line goes:
/// the page still shows it, and the file is not changed.
fn without_source(text: &str) -> String {
    let Some((source, _)) = header_field(&split_lines(text), "source") else { return text.to_string() };
    text.split_inclusive('\n').enumerate().filter(|(i, _)| *i != source).map(|(_, line)| line).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::{Path, PathBuf};

    const READY: &str = "2026-11-03_morgan-priya_1on1.md";
    const NOT_READY: &str = "not-ready.md";
    /// Ready too: every run in it that Other Insights or another person's goals entry repeats, the summary also states
    /// where a shared note may take it from.
    const ALSO_STATED: &str = "also-stated.md";
    const SUMMARY: &str = "meeting-notes/2026-11-03_morgan-priya_1on1.md";
    const OTHER_INSIGHTS: &str = "words in a row that also stand in the source summary's Other Insights section";
    const GOALS: &str = "words in a row that also stand in another person's entry under the source summary's Goals Review";
    const ROWS: &str = "words in a row that also stand in a row of the source summary a shared note may not take";

    fn fixture(name: &str) -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../test/fixtures").join(name)
    }

    fn copy(from: &Path, to: &Path) {
        fs::create_dir_all(to).unwrap();
        for entry in fs::read_dir(from).unwrap() {
            let entry = entry.unwrap();
            let target = to.join(entry.file_name());
            if entry.file_type().unwrap().is_dir() { copy(&entry.path(), &target); } else { fs::copy(entry.path(), target).unwrap(); }
        }
    }

    fn snapshot(dir: &Path) -> Vec<(PathBuf, Vec<u8>)> {
        let mut out = Vec::new();
        for entry in fs::read_dir(dir).unwrap() {
            let p = entry.unwrap().path();
            if p.is_dir() { out.extend(snapshot(&p)); } else { out.push((p.clone(), fs::read(&p).unwrap())); }
        }
        out.sort();
        out
    }

    /// A scratch copy of the rules fixture, then whatever `more` changes in it.
    fn rules(name: &str, more: impl FnOnce(&Path)) -> (PathBuf, Workspace) {
        let dir = std::env::temp_dir().join(format!("mc-core-shared-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        copy(&fixture("shared-rules"), &dir);
        more(&dir);
        let ws = Workspace::new(&dir).with_today("2026-11-10");
        (dir, ws)
    }

    /// A note's findings, one line each: "line 12: what was found", or what was found when it has no line.
    fn found(note: &SharedNote) -> Vec<String> {
        note.findings.iter().map(|f| {
            let place = if f.file == note.file { String::new() } else { format!("{}: ", f.file) };
            match f.line {
                Some(line) => format!("{place}line {line}: {}", f.found),
                None => format!("{place}{}", f.found),
            }
        }).collect()
    }

    fn compared(text: &str) -> Vec<String> {
        words(text).into_iter().map(|w| w.0).collect()
    }

    #[test]
    fn a_word_is_letters_and_digits_and_what_joins_them() {
        assert_eq!(compared("Sam's on-call week: 3 a.m., at 2:45 (the 1:1)."), ["sam's", "on-call", "week", "3", "a.m", "at", "2:45", "the", "1:1"]);
        // Capitals, a curly apostrophe and Markdown's marks change nothing; other punctuation only separates.
        assert_eq!(compared("**Sam\u{2019}s** `On-Call` _week_"), compared("sam's on-call week"));
        assert_eq!(compared("fix/tune/delete, ~9 \u{2192} 4 min; important\u{2014}and (40%)"), ["fix", "tune", "delete", "9", "4", "min", "important", "and", "40"]);
        // A mark that joins nothing is no part of a word.
        assert_eq!(compared("'quoted' -dash- end. :colon caf\u{e9}"), ["quoted", "dash", "end", "colon", "caf\u{e9}"]);
        assert_eq!(compared(""), Vec::<String>::new());
        // Where each word stands.
        assert_eq!(words("  It's fine."), [("it's".to_string(), 2, 6), ("fine".to_string(), 7, 11)]);
    }

    #[test]
    fn a_block_is_a_paragraph_or_an_item_with_the_lines_it_was_wrapped_onto() {
        let lines = ["# Title", "", "A paragraph", "wrapped onto a second line", "", "- an item", "  wrapped too", "- the next item", "**For:** someone", "**From:** someone",
            "| a | row |", "| another | row |", "1. numbered", "> quoted", "", ""];
        assert_eq!(blocks(&lines), [(0, 1), (2, 4), (5, 7), (7, 8), (8, 9), (9, 10), (10, 11), (11, 12), (12, 13), (13, 14)]);
        assert_eq!(blocks(&[]), []);
    }

    #[test]
    fn quotation_marks_straight_or_curly_end_a_run() {
        assert_eq!(outside_quotes("He said \"not this\" and \u{201C}not this either\u{201D} today."), ["He said ", " and ", " today."]);
        // A mark with no partner is not a quotation: what follows it is still looked at.
        assert_eq!(outside_quotes("one \"two\" three \"four five"), ["one ", " three \"four five"]);
        assert_eq!(outside_quotes("a \u{201C}b c"), ["a \u{201C}b c"]);
        // An apostrophe is not a quotation mark.
        assert_eq!(outside_quotes("Sam's 'own' words"), ["Sam's 'own' words"]);
        let lines = ["- Before \"said in the meeting, six words or more\" after the quotation the commentary goes on."];
        assert_eq!(word_streams_outside_quotes(&lines), [vec!["before"], vec!["after", "the", "quotation", "the", "commentary", "goes", "on"]]);
        // A quotation may be wrapped onto the next line of its block.
        assert_eq!(word_streams_outside_quotes(&["- A \"quotation that", "  is wrapped\" ends here"]), [vec!["a"], vec!["ends", "here"]]);
    }

    #[test]
    fn runs_are_the_longest_and_a_run_inside_a_longer_one_is_not_counted_again() {
        let there = Text::new(vec![compared("one two three four five six seven eight"), compared("alpha beta gamma delta epsilon zeta")]);
        assert_eq!(there.runs(&compared("zero one two three four five six seven nine")), [(1, 7)]);
        assert_eq!(there.runs(&compared("one two three four five")), []);
        assert_eq!(there.runs(&compared("two three four five six seven and alpha beta gamma delta epsilon zeta")), [(0, 6), (7, 6)]);
        // Five words from one block and one from the next are not six in a row.
        assert_eq!(there.runs(&compared("four five six seven eight alpha")), []);
    }

    #[test]
    fn the_ready_note_is_ready_and_lists_the_colleague_it_names() {
        let ws = Workspace::new(fixture("shared-rules"));
        let note = check(&ws, READY).unwrap().expect("the note");
        assert_eq!(note, SharedNote {
            file: format!("shared/{READY}"),
            for_person: Some("Priya Nair".into()),
            source: Some(format!("meeting-notes/{READY}")),
            findings: vec![],
            // By his Name on two lines and by "Tom" on a third. Ingrid is named nowhere, and Morgan writes the note.
            colleagues: vec![Colleague { name: "Tomas Reyes".into(), lines: 3 }],
        });
        assert!(note.ready());
        assert_eq!(note.to_json(), serde_json::json!({ "file": format!("shared/{READY}"), "for": "Priya Nair", "source": format!("meeting-notes/{READY}"),
            "ready": true, "findings": [], "colleagues": [{ "name": "Tomas Reyes", "lines": 3 }] }));
        assert_eq!(files(&ws).unwrap(), [READY, ALSO_STATED, NOT_READY]);
        assert_eq!(load(&ws).unwrap().iter().map(|n| (n.file.as_str(), n.ready())).collect::<Vec<_>>(),
            [("shared/2026-11-03_morgan-priya_1on1.md", true), ("shared/also-stated.md", true), ("shared/not-ready.md", false)]);
    }

    #[test]
    fn everything_the_check_finds_in_a_notes_text() {
        let ws = Workspace::new(fixture("shared-rules"));
        let note = check(&ws, NOT_READY).unwrap().expect("the note");
        assert_eq!(found(&note), [
            "line 11: 11 words in a row that also stand in the source summary's Other Insights section: \"Morgan tends to leave requests to other teams open ended, and\"",
            "line 12: the words \"Manager-only\"",
            "line 12: 8 words in a row that also stand in the source summary's Other Insights section: \"interviewing for a role on the billing team\"",
            "line 16: 18 words in a row that also stand in another person's entry under the source summary's Goals Review: \"The sweep will take fifteen minutes a day out of the hours he has left for the audit\"",
            // The words of a "(suggested)" action item, next to the mark.
            "line 17: 8 words in a row that also stand in a row of the source summary a shared note may not take: \"the escalation rota redesign as a stretch project\"",
            "line 17: the mark \"(suggested)\"",
            "line 24: the action item ID A-261105-1: it is defined in a meeting the \"For:\" person did not attend",
            "line 25: the action item ID A-261199-1: no summary defines it",
            "line 29: 10 words in a row that also stand in a note in notes/notes.json: \"worried the sweep will slip once the holiday queue starts\"",
            "line 30: a path under a home folder: ~/Documents/refunds",
            "line 30: an email address: refunds@fennick.example",
            // Words Other Insights repeats from a place that exempts nothing: a "(suggested)" action item, an open item
            // marked "(suggested then)", an open item of a meeting she did not attend, and an open item with no ID. The
            // first three are rows a shared note may not take, so each is found for that too; the last is not such a row.
            "line 31: 12 words in a row that also stand in the source summary's Other Insights section: \"ask finance whether a second approver can cover the Friday refund queue\"",
            "line 31: 12 words in a row that also stand in a row of the source summary a shared note may not take: \"ask finance whether a second approver can cover the Friday refund queue\"",
            "line 32: 10 words in a row that also stand in the source summary's Other Insights section: \"sit in on one finance approval call before month end\"",
            "line 32: 10 words in a row that also stand in a row of the source summary a shared note may not take: \"sit in on one finance approval call before month end\"",
            "line 33: 10 words in a row that also stand in the source summary's Other Insights section: \"move the audit's export job off the shared reporting server\"",
            "line 33: 10 words in a row that also stand in a row of the source summary a shared note may not take: \"move the audit's export job off the shared reporting server\"",
            "line 34: 10 words in a row that also stand in the source summary's Other Insights section: \"Finance takes more than a week to answer refund questions\"",
            // Rule i alone, on words nothing else in the summary repeats: an action item whose Status is Suggested, an
            // open item marked "(suggested then)", and an open item of a meeting she did not attend.
            "line 35: 7 words in a row that also stand in a row of the source summary a shared note may not take: \"with the billing lead for one afternoon\"",
            "line 36: 8 words in a row that also stand in a row of the source summary a shared note may not take: \"draft a one-page guide to refund reason codes\"",
            "line 37: 8 words in a row that also stand in a row of the source summary a shared note may not take: \"archive the retired macros before the audit closes\"",
        ]);
        assert_eq!((note.for_person.as_deref(), note.source.as_deref(), note.ready()), (Some("Priya Nair"), Some("meeting-notes/2026-11-03_morgan-priya_1on1.md"), false));
        assert_eq!(note.colleagues, [Colleague { name: "Tomas Reyes".into(), lines: 2 }]);
        // Every finding names the note and quotes the note's own line, whole.
        let text = fs::read_to_string(fixture("shared-rules").join("shared").join(NOT_READY)).unwrap();
        let lines: Vec<&str> = text.split('\n').collect();
        for f in &note.findings {
            assert_eq!(f.file, "shared/not-ready.md");
            assert_eq!(f.quote.as_deref(), Some(lines[f.line.unwrap() - 1].trim()), "{}", f.found);
        }
        assert_eq!(note.findings.len(), 21);
        assert_eq!(note.to_json()["findings"][1], serde_json::json!({ "file": "shared/not-ready.md", "line": 12, "found": "the words \"Manager-only\"",
            "quote": "- Manager-only: you are interviewing for a role on the billing team." }));
    }

    #[test]
    fn a_finding_never_quotes_the_summary_other_insights_or_a_note() {
        let ws = Workspace::new(fixture("shared-rules"));
        let note = check(&ws, NOT_READY).unwrap().expect("the note");
        let said = note.to_json().to_string();
        // What stands next to each run where it was taken from, and in none of the note's lines.
        for theirs in ["Priya noticed", "Priya mentioned she is", "Do not raise it", "stopped by after standup", "She is worried", "Close the macro audit", "December freeze", "Could do better",
            "Next steps for Morgan", "has yet to", "it is a pattern", "have Priya", "Repeated concern", "Not discussed"] {
            assert!(!said.contains(theirs), "{theirs}: {said}");
        }
        // The words a finding shows are the note's own: each run is cut from the line it quotes.
        let runs: Vec<&Finding> = note.findings.iter().filter(|f| f.found.contains("words in a row")).collect();
        assert_eq!(runs.len(), 15);
        for f in runs {
            let run = f.found.split_once(": \"").unwrap().1.strip_suffix('"').unwrap();
            assert!(f.quote.as_deref().unwrap().contains(run), "{}", f.found);
        }
    }

    #[test]
    fn a_note_that_cant_be_read_says_what_is_missing_or_wrong_in_its_header() {
        let for_line = "**For:** Priya Nair";
        let source_line = "**Source:** meeting-notes/2026-11-03_morgan-priya_1on1.md";
        let cases: Vec<(&str, Box<dyn Fn(&str) -> String>, Vec<&str>, Option<&str>, bool)> = vec![
            ("no-for", Box::new(|t| t.replace(&format!("{for_line}\n"), "")), vec!["no \"For:\" line"], None, true),
            ("no-source", Box::new(|t| t.replace(&format!("{source_line}\n"), "")), vec!["no \"Source:\" line"], Some("Priya Nair"), false),
            ("neither", Box::new(|t| t.replace(&format!("{for_line}\n"), "").replace(&format!("{source_line}\n"), "")), vec!["no \"For:\" line", "no \"Source:\" line"], None, false),
            ("not-in-people", Box::new(|t| t.replace(for_line, "**For:** Priya Nayar")), vec!["line 3: the \"For:\" person is not in people.md"], None, true),
            ("two-people", Box::new(|t| t.replace(for_line, "**For:** Priya Nair and Tomas Reyes")), vec!["line 3: the \"For:\" person is not in people.md"], None, true),
            ("no-one", Box::new(|t| t.replace(for_line, "**For:**")), vec!["line 3: the \"For:\" person is not in people.md"], None, true),
            ("the-manager", Box::new(|t| t.replace(for_line, "**For:** Morgan Ellis")), vec!["line 3: the \"For:\" person is the manager: a shared note is written to the other person in the meeting"], None, true),
            ("not-an-attendee", Box::new(|t| t.replace(for_line, "**For:** Ingrid Larsen")), vec!["line 3: the \"For:\" person is not an attendee of the source summary"], Some("Ingrid Larsen"), true),
            ("source-elsewhere", Box::new(|t| t.replace(source_line, "**Source:** shared/2026-11-03_morgan-priya_1on1.md")), vec!["line 6: the \"Source:\" summary is not in meeting-notes/"], Some("Priya Nair"), false),
            ("source-not-there", Box::new(|t| t.replace(source_line, "**Source:** meeting-notes/2026-11-04_nobody.md")), vec!["line 6: the \"Source:\" summary is not in meeting-notes/"], Some("Priya Nair"), false),
            ("source-outside", Box::new(|t| t.replace(source_line, "**Source:** meeting-notes/../people.md")), vec!["line 6: the \"Source:\" summary is not in meeting-notes/"], Some("Priya Nair"), false),
            ("source-bare", Box::new(|t| t.replace(source_line, "**Source:** 2026-11-03_morgan-priya_1on1.md")), vec!["line 6: the \"Source:\" summary is not in meeting-notes/"], Some("Priya Nair"), false),
            // A header line after the first "##" heading is not the header's.
            ("for-too-late", Box::new(|t| t.replace(&format!("{for_line}\n"), "").replace("## Your goals\n", &format!("## Your goals\n\n{for_line}\n"))), vec!["no \"For:\" line"], None, true),
        ];
        for (name, change, expected, for_person, has_source) in cases {
            let (dir, ws) = rules(name, |dir| {
                let file = dir.join("shared").join(READY);
                fs::write(&file, change(&fs::read_to_string(&file).unwrap())).unwrap();
            });
            let note = check(&ws, READY).unwrap().expect("the note");
            assert_eq!(found(&note), expected, "{name}");
            assert_eq!((note.for_person.as_deref(), note.source.is_some(), note.ready()), (for_person, has_source, false), "{name}");
            // A finding in a header line quotes that line; one for a line that is missing has no line to quote.
            for f in &note.findings { assert_eq!(f.quote.is_some(), f.line.is_some(), "{name}"); }
            // Who was in the meeting is known only from the source.
            assert_eq!(note.colleagues.is_empty(), !has_source, "{name}");
            fs::remove_dir_all(&dir).unwrap();
        }
    }

    #[test]
    fn the_header_is_read_bold_or_plain_in_any_capitals_and_by_an_also_called_name() {
        for (for_line, source_line) in [("**For**: Priya Nair", "**Source**: meeting-notes/2026-11-03_morgan-priya_1on1.md"), ("For: Priya", "SOURCE: `meeting-notes/2026-11-03_morgan-priya_1on1.md`"),
            ("**for:** **Priya Nair**", "**source:** meeting-notes/2026-11-03_morgan-priya_1on1.md")] {
            let (dir, ws) = rules("header-forms", |dir| {
                let file = dir.join("shared").join(READY);
                let text = fs::read_to_string(&file).unwrap().replace("**For:** Priya Nair", for_line).replace("**Source:** meeting-notes/2026-11-03_morgan-priya_1on1.md", source_line);
                fs::write(&file, text).unwrap();
            });
            let note = check(&ws, READY).unwrap().expect("the note");
            assert_eq!((note.for_person.as_deref(), note.source.as_deref(), found(&note)), (Some("Priya Nair"), Some("meeting-notes/2026-11-03_morgan-priya_1on1.md"), vec![]), "{for_line}");
            fs::remove_dir_all(&dir).unwrap();
        }
    }

    #[test]
    fn what_the_rest_of_the_check_can_still_find_is_found_when_the_header_cant_be_read() {
        let (dir, ws) = rules("still-found", |dir| {
            let file = dir.join("shared").join(NOT_READY);
            fs::write(&file, fs::read_to_string(&file).unwrap().replace("**For:** Priya Nair\n", "").replace("**Source:** meeting-notes/2026-11-03_morgan-priya_1on1.md\n", "")).unwrap();
        });
        let note = check(&ws, NOT_READY).unwrap().expect("the note");
        // Without a source there is no Other Insights or Goals Review to look in, and without a "For:" person no
        // meeting they did not attend; the rest is found as before, two lines higher.
        assert_eq!(found(&note), [
            "no \"For:\" line",
            "no \"Source:\" line",
            "line 10: the words \"Manager-only\"",
            "line 15: the mark \"(suggested)\"",
            "line 23: the action item ID A-261199-1: no summary defines it",
            "line 27: 10 words in a row that also stand in a note in notes/notes.json: \"worried the sweep will slip once the holiday queue starts\"",
            "line 28: a path under a home folder: ~/Documents/refunds",
            "line 28: an email address: refunds@fennick.example",
        ]);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn the_marks_and_the_ids_as_they_may_be_written() {
        let (dir, ws) = rules("marks", |dir| {
            let file = dir.join("shared").join(READY);
            let more = "\n- One *(suggested)* and one (Suggested then) and one (suggested; not said in the meeting).\n- Not the mark: suggested, (suggestedly), we suggested it.\n\
                - A-261103-1 twice, A-261103-1, and A-261103-3 are this meeting's.\n- Not IDs: ACT-110, RCA-2025-012, A-1, A-B-1. One that is: A-2611-9.\n- MANAGER\u{2011}ONLY in any capitals.\n";
            fs::write(&file, fs::read_to_string(&file).unwrap() + more).unwrap();
        });
        let note = check(&ws, READY).unwrap().expect("the note");
        // The same thing twice on one line is one finding.
        assert_eq!(found(&note), ["line 33: the mark \"(suggested)\"", "line 36: the action item ID A-2611-9: no summary defines it", "line 37: the words \"Manager-only\""]);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn words_in_a_row_are_found_across_a_wrapped_line_in_any_capitals_and_never_from_a_quotation() {
        let (dir, ws) = rules("wrapped", |dir| {
            let file = dir.join("shared").join(READY);
            // Other Insights' words wrapped onto a second line, in other capitals and with other punctuation; five of its
            // words; and the words it quotes from the meeting, which a note may hold.
            let more = "\n- It is true that MORGAN tends to leave\n  requests to other teams, open-ended.\n- Got the sweep idea from you.\n- \"What would you try first, if it were yours?\"\n\
                - What would you try first, if it were yours?\n- Five words of a note: stopped by after standup. She.\n";
            fs::write(&file, fs::read_to_string(&file).unwrap() + more).unwrap();
        });
        let note = check(&ws, READY).unwrap().expect("the note");
        // "open ended" there and "open-ended" here are not the same words, so the run ends before them.
        assert_eq!(found(&note), ["line 33: 8 words in a row that also stand in the source summary's Other Insights section: \"MORGAN tends to leave requests to other teams\""]);
        assert_eq!(note.findings[0].quote.as_deref(), Some("- It is true that MORGAN tends to leave"));
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn the_persons_own_goals_entry_may_be_used_and_every_other_entry_may_not() {
        let (dir, ws) = rules("goals", |dir| {
            let file = dir.join("shared").join(READY);
            let more = "\n- A named finance contact removes the most common reason for them.\n- Reviewed against the team's goals for the year.\n";
            fs::write(&file, fs::read_to_string(&file).unwrap() + more).unwrap();
            // An entry whose heading names no one in people.md is not the person's own.
            let summary = dir.join("meeting-notes").join(READY);
            fs::write(&summary, fs::read_to_string(&summary).unwrap().replace("### Priya Nair\n", "### Priya Nair\n1. Her own entry, which she may read in full.\n\n### The whole team\n")).unwrap();
        });
        let note = check(&ws, READY).unwrap().expect("the note");
        assert_eq!(found(&note), [
            // Her own goal's line now stands under "The whole team".
            "line 31: 18 words in a row that also stand in another person's entry under the source summary's Goals Review: \"Cut refund turnaround to five days:** the sweep is the first step that targets the oldest tickets directly\"",
            "line 33: 11 words in a row that also stand in another person's entry under the source summary's Goals Review: \"A named finance contact removes the most common reason for them\"",
        ]);
        fs::remove_dir_all(&dir).unwrap();
        // For the other person in the other meeting, the same summary's entries change sides.
        let (dir, ws) = rules("goals-other", |dir| {
            fs::write(dir.join("shared/for-tomas.md"), "# Tomas\n\n**For:** Tom\n**Source:** meeting-notes/2026-11-05_morgan-tomas_1on1.md\n\n## Your goals\n\n- Close the macro audit before the December freeze: on track.\n- A-261105-1 is yours; A-261103-1 is not.\n").unwrap();
        });
        let note = check(&ws, "for-tomas.md").unwrap().expect("the note");
        assert_eq!((note.for_person.as_deref(), found(&note)), (Some("Tomas Reyes"), vec!["line 9: the action item ID A-261103-1: it is defined in a meeting the \"For:\" person did not attend".to_string()]));
        assert_eq!(note.colleagues, []);
        fs::remove_dir_all(&dir).unwrap();
    }

    /// What the check finds in a note of a scratch copy of the fixture whose November 3 summary was changed.
    fn found_after(name: &str, note: &str, change: impl Fn(&str) -> String) -> Vec<String> {
        let (dir, ws) = rules(name, |dir| {
            let summary = dir.join(SUMMARY);
            let before = fs::read_to_string(&summary).unwrap();
            let after = change(&before);
            assert_ne!(after, before, "{name}: the summary was changed");
            fs::write(&summary, after).unwrap();
        });
        let out = found(&check(&ws, note).unwrap().expect("the note"));
        fs::remove_dir_all(&dir).unwrap();
        out
    }

    // Rules d and e: a run that the summary also states where a shared note may take it from does not count. The
    // fixture's also-stated.md holds one run from each such place, each repeated by Other Insights or by another
    // person's goals entry or by a row a note may not take, and is ready. Take the run out of its place, and it is found.
    #[test]
    fn a_run_the_summary_also_states_where_a_note_may_take_it_from_does_not_count() {
        let ws = Workspace::new(fixture("shared-rules"));
        let note = check(&ws, ALSO_STATED).unwrap().expect("the note");
        assert_eq!((found(&note), note.for_person.as_deref(), note.colleagues.len()), (vec![], Some("Priya Nair"), 0));

        let numbers = format!("line 10: 12 {OTHER_INSIGHTS}: \"41 tickets older than ten days, most of them waiting on finance\"");
        let card = format!("line 11: 10 {OTHER_INSIGHTS}: \"The sweep starts with the tickets that have waited longest\"");
        let faq = format!("line 12: 12 {OTHER_INSIGHTS}: \"a short sweep every day beats a long one that gets cancelled\"");
        let agreed = |also_i: bool| -> Vec<String> {
            [(16, "ask finance for a named contact for refund approvals"), (23, "Ask finance for a named contact for refund approvals")].into_iter()
                .flat_map(|(line, run)| [Some(format!("line {line}: 9 {OTHER_INSIGHTS}: \"{run}\"")), also_i.then(|| format!("line {line}: 9 {ROWS}: \"{run}\""))]).flatten().collect()
        };
        let reviewed = format!("line 17: 12 {ROWS}: \"review the sweep after two weeks and decide whether to keep it\"");
        let open = format!("line 27: 8 {OTHER_INSIGHTS}: \"write the refund macro for duplicate card charges\"");
        let open_i = format!("line 27: 8 {ROWS}: \"write the refund macro for duplicate card charges\"");
        let own_e = format!("line 31: 12 {GOALS}: \"the sweep is the first step that targets the oldest tickets directly\"");
        let own_d = format!("line 32: 8 {OTHER_INSIGHTS}: \"the queue held at three hours last week\"");
        // Each place comes before Other Insights in the summary, so the first of a run's two places is the one changed.
        let cases: Vec<(&str, Box<dyn Fn(&str) -> String>, Vec<String>)> = vec![
            ("the-executive-summary", Box::new(|t| t.replacen("41 tickets older than ten days, most of them waiting on finance", "many tickets are waiting", 1)), vec![numbers]),
            // Rule i has the same exemption: the words of a "(suggested)" action item that the Executive Summary also
            // states do not count, and without the Executive Summary's sentence they do.
            ("the-executive-summary-i", Box::new(|t| t.replace(" They will review the sweep after two weeks and decide whether to keep it.", "")), vec![reviewed]),
            ("a-flip-card", Box::new(|t| t.replacen("The sweep starts with the tickets that have waited longest, not the easiest ones.\n", "Oldest first.\n", 1)), vec![card.clone()]),
            // Under some other heading, the same words exempt nothing.
            ("not-flip-cards", Box::new(|t| t.replace("## Flip Cards\n", "## Cards\n")), vec![card]),
            ("the-faq", Box::new(|t| t.replacen("Because a short sweep every day beats a long one that gets cancelled.\n", "Because it is short.\n", 1)), vec![faq]),
            // A row that stops being one a note may take words from becomes one it may not: found for d and for i.
            ("an-action-item-marked-suggested", Box::new(|t| t.replace("for refund approvals | Morgan Ellis", "for refund approvals *(suggested)* | Morgan Ellis")), agreed(true)),
            ("an-action-item-whose-status-is-suggested", Box::new(|t| t.replace("| This week | 2026-11-06 | Agreed |", "| This week | 2026-11-06 | Suggested |")), agreed(true)),
            ("an-open-item-of-a-meeting-not-attended", Box::new(|t| t.replace("| A-261020-1 | Oct 20, 2026 |", "| A-261105-1 | Nov 5, 2026 |")), vec![open.clone(), open_i.clone()]),
            ("an-open-item-marked-suggested", Box::new(|t| t.replace("duplicate card charges | Priya Nair | 2 weeks", "duplicate card charges *(suggested then)* | Priya Nair | 2 weeks")), vec![open.clone(), open_i]),
            // An open item with no ID, or with an ID no summary defines, exempts nothing and is not a row of rule i.
            ("an-open-item-with-no-id", Box::new(|t| t.replace("| A-261020-1 | Oct 20, 2026 |", "|  | Oct 20, 2026 |")), vec![open.clone()]),
            ("an-open-item-no-summary-defines", Box::new(|t| t.replace("| A-261020-1 | Oct 20, 2026 |", "| A-261020-9 | Oct 20, 2026 |")), vec![open.clone()]),
            ("her-own-goals-entry-e", Box::new(|t| t.replace("1. **Cut refund turnaround to five days:** the sweep is the first step that targets the oldest tickets directly.\n", "")), vec![own_e]),
            ("her-own-goals-entry-d", Box::new(|t| t.replace("2. **Keep first replies under four hours:** the queue held at three hours last week.\n", "")), vec![own_d.clone()]),
        ];
        for (name, change, expected) in cases {
            assert_eq!(found_after(name, ALSO_STATED, change), expected, "{name}");
        }

        // With no "For:" person there is no meeting they attended and no entry of their own: neither an open item nor a
        // goals entry exempts a run, and rule e is not looked for at all. One line is gone, so each stands a line higher.
        let (dir, ws) = rules("also-stated-for-no-one", |dir| {
            let file = dir.join("shared").join(ALSO_STATED);
            fs::write(&file, fs::read_to_string(&file).unwrap().replace("**For:** Priya Nair\n", "")).unwrap();
        });
        assert_eq!(found(&check(&ws, ALSO_STATED).unwrap().unwrap()), ["no \"For:\" line".to_string(), open.replace("line 27", "line 26"), own_d.replace("line 32", "line 31")]);
        fs::remove_dir_all(&dir).unwrap();
    }

    // The four runs of not-ready.md that Other Insights repeats from a place that exempts nothing are found because of
    // what that place is: make it a place a shared note may take words from, and that run is no longer found. The same
    // holds for rule i: a run is found because of the row it stands in.
    #[test]
    fn a_suggested_row_and_an_open_item_of_a_meeting_not_attended_exempt_nothing_and_are_rows_a_note_may_not_take() {
        let ws = Workspace::new(fixture("shared-rules"));
        // The lines, of 31 to 37, with a finding for rule d, and those with one for rule i.
        let lines = |found: Vec<String>| -> (Vec<usize>, Vec<usize>) {
            let of = |place: &str| (31..=37).filter(|n| found.iter().any(|f| f.starts_with(&format!("line {n}: ")) && f.contains(place))).collect();
            (of(OTHER_INSIGHTS), of(ROWS))
        };
        assert_eq!(lines(found(&check(&ws, NOT_READY).unwrap().unwrap())), (vec![31, 32, 33, 34], vec![31, 32, 33, 35, 36, 37]));
        let cases: Vec<(&str, Box<dyn Fn(&str) -> String>, Vec<usize>, Vec<usize>)> = vec![
            // The "(suggested)" action item, agreed instead.
            ("agreed", Box::new(|t| t.replace("the Friday refund queue *(suggested)* | Morgan Ellis | Next week |  | Suggested |", "the Friday refund queue | Morgan Ellis | Next week |  | Agreed |")), vec![32, 33, 34], vec![32, 33, 35, 36, 37]),
            // Without its mark only: its status still says it was suggested.
            ("unmarked", Box::new(|t| t.replace("the Friday refund queue *(suggested)* |", "the Friday refund queue |")), vec![31, 32, 33, 34], vec![31, 32, 33, 35, 36, 37]),
            // The open item marked "(suggested then)", without the mark.
            ("open-unmarked", Box::new(|t| t.replace("before month end *(suggested then)* |", "before month end |")), vec![31, 33, 34], vec![31, 33, 35, 36, 37]),
            // The open item of Tomas's meeting, under the ID of an item from a meeting Priya attended.
            ("open-attended", Box::new(|t| t.replace("| A-261027-1 | Oct 27, 2026 (Tomas 1:1) |", "| A-261020-1 | Oct 20, 2026 |")), vec![31, 32, 34], vec![31, 32, 35, 36, 37]),
            // The open item with no ID, given one.
            ("open-with-an-id", Box::new(|t| t.replace("|  | **Repeated concern** (Oct 20; today) |", "| A-261020-1 | Oct 20, 2026 |")), vec![31, 32, 33], vec![31, 32, 33, 35, 36, 37]),
            // Rule i's own three: the action item whose Status is Suggested, agreed; the open item without its mark;
            // and the open item of Tomas's meeting without an ID, which is then no row of rule i.
            ("status-agreed", Box::new(|t| t.replace("for one afternoon | Morgan Ellis | Next month |  | Suggested |", "for one afternoon | Morgan Ellis | Next month |  | Agreed |")), vec![31, 32, 33, 34], vec![31, 32, 33, 36, 37]),
            ("guide-unmarked", Box::new(|t| t.replace("refund reason codes *(suggested then)* |", "refund reason codes |")), vec![31, 32, 33, 34], vec![31, 32, 33, 35, 37]),
            ("archive-no-id", Box::new(|t| t.replace("| A-261027-2 | Oct 27, 2026 (Tomas 1:1) |", "|  | Oct 27, 2026 (Tomas 1:1) |")), vec![31, 32, 33, 34], vec![31, 32, 33, 35, 36]),
        ];
        for (name, change, d, i) in cases {
            assert_eq!(lines(found_after(name, NOT_READY, change)), (d, i), "{name}");
        }
        // For Tomas, who was in the October 27 meeting, its open item would be his to read: the exemption follows the
        // "For:" person. (He was not in this meeting, which is the one finding.)
        let (dir, ws) = rules("for-tomas", |dir| {
            let file = dir.join("shared").join(NOT_READY);
            fs::write(&file, fs::read_to_string(&file).unwrap().replace("**For:** Priya Nair", "**For:** Tomas Reyes")).unwrap();
        });
        let note = found(&check(&ws, NOT_READY).unwrap().unwrap());
        assert_eq!(note[0], "line 3: the \"For:\" person is not an attendee of the source summary");
        // Not an attendee, so whose note it is is not known: no open item exempts a run, and only the suggested rows are
        // rows of rule i.
        assert_eq!(lines(note), (vec![31, 32, 33, 34], vec![31, 32, 35, 36]));
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn notes_json_that_could_not_be_read_blocks_since_its_notes_cant_be_looked_for() {
        let (dir, ws) = rules("notes", |dir| fs::write(dir.join("notes/notes.json"), "{ not json").unwrap());
        let note = check(&ws, READY).unwrap().expect("the note");
        assert_eq!(found(&note), ["notes/notes.json: could not read, so its notes can't be looked for"]);
        assert_eq!(note.findings[0], Finding { file: "notes/notes.json".into(), line: None, found: "could not read, so its notes can't be looked for".into(), quote: None });
        // With no notes/notes.json there are no notes to look for, and that is not a finding.
        fs::remove_dir_all(dir.join("notes")).unwrap();
        assert_eq!(found(&check(&ws, READY).unwrap().unwrap()), Vec::<String>::new());
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_file_that_is_not_text_or_is_too_large_is_reported_not_read() {
        let (dir, ws) = rules("not-text", |dir| {
            fs::write(dir.join("shared/binary.md"), [0x89u8, b'P', b'N', b'G', 0, 1, 2, 0xff]).unwrap();
            fs::write(dir.join("shared/nul.md"), "**For:** Priya Nair\0\n").unwrap();
            fs::write(dir.join("shared/large.md"), "x".repeat(1024 * 1024 + 1)).unwrap();
            fs::write(dir.join("shared/empty.md"), "").unwrap();
            // Not notes: a file that is not .md, a folder, and a note in a folder inside shared/.
            fs::write(dir.join("shared/notes.txt"), "Manager-only").unwrap();
            fs::create_dir_all(dir.join("shared/folder.md")).unwrap();
            fs::write(dir.join("shared/folder.md/inside.md"), "Manager-only").unwrap();
        });
        assert_eq!(files(&ws).unwrap(), [READY, ALSO_STATED, "binary.md", "empty.md", "large.md", NOT_READY, "nul.md"]);
        for (name, expected) in [("binary.md", vec!["is not text"]), ("nul.md", vec!["is not text"]), ("large.md", vec!["could not read: it is larger than 1 MB"]),
            ("empty.md", vec!["no \"For:\" line", "no \"Source:\" line"])] {
            assert_eq!(found(&check(&ws, name).unwrap().unwrap()), expected, "{name}");
        }
        // Only a note listed from shared/ is checked: the name is never resolved as a path.
        for name in ["notes.txt", "folder.md", "folder.md/inside.md", "../people.md", "../meeting-notes/2026-11-03_morgan-priya_1on1.md", "", "nope.md", "/etc/hosts"] {
            assert_eq!(check(&ws, name).unwrap(), None, "{name}");
        }
        fs::remove_dir_all(&dir).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn a_link_is_reported_and_never_opened() {
        use std::os::unix::fs::symlink;
        let (dir, ws) = rules("link", |dir| {
            symlink(dir.join("meeting-notes").join(READY), dir.join("shared/linked.md")).unwrap();
            symlink(dir.join("nowhere.md"), dir.join("shared/dangling.md")).unwrap();
        });
        for name in ["linked.md", "dangling.md"] {
            let note = check(&ws, name).unwrap().expect("listed");
            assert_eq!((found(&note), note.for_person.clone(), note.source.clone(), note.colleagues.len()), (vec!["is a link, not a file".to_string()], None, None, 0), "{name}");
            assert!(!note.to_json().to_string().contains("Morgan"), "{name}");
        }
        // shared/ itself as a link: no note is listed from it.
        let moved = dir.join("the-real-shared");
        fs::rename(dir.join("shared"), &moved).unwrap();
        symlink(&moved, dir.join("shared")).unwrap();
        assert_eq!(files(&ws).unwrap(), Vec::<String>::new());
        assert_eq!(check(&ws, READY).unwrap(), None);
        assert_eq!(load(&ws).unwrap(), []);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn reading_and_checking_write_nothing_and_a_file_in_shared_is_never_read_as_a_meeting() {
        let (dir, ws) = rules("read-only", |_| {});
        let before = snapshot(&dir);
        let summaries = meetings::summary_files(&ws).unwrap();
        assert_eq!(summaries, ["2026-10-20_morgan-priya_1on1.md", "2026-10-27_morgan-tomas_1on1.md", "2026-11-03_morgan-priya_1on1.md", "2026-11-05_morgan-tomas_1on1.md"]);
        let warnings = meetings::could_not_read(&ws, false).unwrap().len();
        assert_eq!(load(&ws).unwrap().len(), 3);
        for name in [READY, ALSO_STATED, NOT_READY, "nope.md"] { check(&ws, name).unwrap(); }
        assert_eq!(snapshot(&dir), before);
        // The meetings are the same with shared/ and without it, and nothing in shared/ is reported as a summary.
        assert_eq!(warnings, 0);
        fs::remove_dir_all(dir.join("shared")).unwrap();
        assert_eq!(meetings::summary_files(&ws).unwrap(), summaries);
        assert_eq!(meetings::could_not_read(&ws, false).unwrap().len(), warnings);
        // A workspace with no shared/ has no shared notes, and that is not an error.
        assert_eq!((files(&ws).unwrap().len(), load(&ws).unwrap().len(), check(&ws, READY).unwrap()), (0, 0, None));
        fs::remove_dir_all(&dir).unwrap();
    }

    // The six-note measurement (test/fixtures/shared-sample/README.txt): one hand-written note for each of the sample's
    // six summaries, holding only what a shared note may hold, checked in a copy of the sample.
    #[test]
    fn the_six_notes_written_by_hand_for_the_samples_summaries_as_measured() {
        let dir = std::env::temp_dir().join(format!("mc-core-shared-six-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        copy(&Path::new(env!("CARGO_MANIFEST_DIR")).join("../sample-workspace"), &dir);
        copy(&fixture("shared-sample").join("shared"), &dir.join("shared"));
        let ws = Workspace::new(&dir);
        let notes = load(&ws).unwrap();
        let measured: Vec<(&str, Option<&str>, Vec<String>, Vec<(&str, usize)>)> = notes.iter()
            .map(|n| (n.file.as_str(), n.for_person.as_deref(), found(n), n.colleagues.iter().map(|c| (c.name.as_str(), c.lines)).collect())).collect();
        // All six are ready. As rules d and e were first specified, the September 8 note had two findings, both false
        // alarms: "extra shifts are better since Riley started shadowing", which the Manager-only note repeats from
        // the Executive Summary, and "as secondary, and the weekly review", which stands in Praveen's own Goals Review
        // entry and in Riley's. Neither counts now: the summary also states each where a shared note may take it from.
        let ready = |file: &'static str, for_person: &'static str, colleagues: Vec<(&'static str, usize)>| (file, Some(for_person), Vec::<String>::new(), colleagues);
        assert_eq!(measured, [
            ready("shared/2026-05-05_kevin-sam_1on1.md", "Sam Torres", vec![("Dana Whitfield", 3), ("Praveen Iyer", 2)]),
            ready("shared/2026-07-28_kevin-praveen_1on1.md", "Praveen Iyer", vec![("Dana Whitfield", 2), ("Sam Torres", 5), ("Riley Brooks", 4)]),
            ready("shared/2026-09-08_kevin-praveen_1on1.md", "Praveen Iyer", vec![("Dana Whitfield", 1), ("Sam Torres", 1), ("Riley Brooks", 7)]),
            ready("shared/2026-09-10_kevin-riley_1on1.md", "Riley Brooks", vec![("Praveen Iyer", 6), ("Sam Torres", 1)]),
            ready("shared/2026-09-15_kevin-sam_1on1.md", "Sam Torres", vec![("Dana Whitfield", 1), ("Praveen Iyer", 2)]),
            ready("shared/2026-09-22_dana-kevin_1on1.md", "Dana Whitfield", vec![("Praveen Iyer", 6), ("Sam Torres", 4), ("Riley Brooks", 2)]),
        ]);
        // Each note's source is the summary of the same name.
        for n in &notes { assert_eq!(n.source.as_deref().map(|s| s.replace("meeting-notes/", "shared/")), Some(n.file.clone())); }
        fs::remove_dir_all(&dir).unwrap();
    }

    // ---------- the pages (step 2) ----------

    #[test]
    fn each_summary_gets_one_line_and_a_note_that_names_no_summary_is_listed_by_its_file_name() {
        let (dir, ws) = rules("lines", |dir| {
            // One summary with a ready note, one with a note the check finds something in, two with none.
            fs::rename(dir.join("shared").join(NOT_READY), dir.join("shared/tomas.md")).unwrap();
            fs::remove_file(dir.join("shared").join(ALSO_STATED)).unwrap();
            let tomas = fs::read_to_string(dir.join("shared/tomas.md")).unwrap().replace("2026-11-03_morgan-priya_1on1.md", "2026-11-05_morgan-tomas_1on1.md");
            fs::write(dir.join("shared/tomas.md"), tomas).unwrap();
            fs::write(dir.join("shared/adrift.md"), "# No header\n").unwrap();
            fs::write(dir.join("shared/elsewhere.md"), "**For:** Priya Nair\n**Source:** shared/2026-11-03_morgan-priya_1on1.md\n").unwrap();
        });
        let before = snapshot(&dir);
        let summaries = meetings::summary_files(&ws).unwrap();
        let (lines, unmatched) = for_meetings(&ws, &summaries).unwrap();
        let line = |file: &str| lines[file]["text"].as_str().unwrap().to_string();
        assert_eq!(line("2026-11-03_morgan-priya_1on1.md"), "Shared note: ready");
        assert_eq!(lines["2026-11-03_morgan-priya_1on1.md"], json!({ "state": "ready", "notes": 1, "found": 0, "text": "Shared note: ready" }));
        let found = check(&ws, "tomas.md").unwrap().unwrap().findings.len();
        assert!(found > 1);
        assert_eq!(lines["2026-11-05_morgan-tomas_1on1.md"], json!({ "state": "not-ready", "notes": 1, "found": found, "text": format!("Shared note: not ready \u{b7} the check found {found} things") }));
        assert_eq!(line("2026-10-20_morgan-priya_1on1.md"), "No shared note");
        assert_eq!(lines["2026-10-27_morgan-tomas_1on1.md"], json!({ "state": "none", "notes": 0, "found": 0, "text": "No shared note" }));
        assert_eq!(lines.len(), 4);
        // A source that is not a summary in meeting-notes/ is no match, even one that names a file that is there.
        assert_eq!(unmatched, ["adrift.md", "elsewhere.md"]);
        assert_eq!(snapshot(&dir), before);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_summary_that_several_notes_name_says_how_many_and_how_many_are_not_ready() {
        let (dir, ws) = rules("several", |_| {});
        let summaries = meetings::summary_files(&ws).unwrap();
        let (lines, unmatched) = for_meetings(&ws, &summaries).unwrap();
        assert_eq!(lines["2026-11-03_morgan-priya_1on1.md"], json!({ "state": "not-ready", "notes": 3, "found": 21, "text": "3 shared notes: 1 not ready \u{b7} the check found 21 things" }));
        assert_eq!(unmatched, Vec::<String>::new());
        // The meeting's block holds each, in the order of their file names, with each finding's line and the note's own line.
        let block = meeting_block(&ws, "2026-11-03_morgan-priya_1on1.md").unwrap();
        assert_eq!(block["canStart"], true);
        let notes = block["notes"].as_array().unwrap();
        assert_eq!(notes.iter().map(|n| (n["name"].as_str().unwrap(), n["ready"].as_bool().unwrap(), n["found"].as_u64().unwrap())).collect::<Vec<_>>(),
            [(READY, true, 0), (ALSO_STATED, true, 0), (NOT_READY, false, 21)]);
        let text = fs::read_to_string(dir.join("shared").join(NOT_READY)).unwrap();
        let lines_of: Vec<&str> = text.split('\n').collect();
        for f in notes[2]["findings"].as_array().unwrap() {
            assert_eq!(f["file"], Value::Null);
            assert_eq!(f["quote"].as_str().unwrap(), lines_of[f["line"].as_u64().unwrap() as usize - 1].trim());
        }
        assert_eq!(notes[0]["colleagues"], json!([{ "name": "Tomas Reyes", "lines": 3 }]));
        // A summary no note names has an empty block.
        assert_eq!(meeting_block(&ws, "2026-10-20_morgan-priya_1on1.md").unwrap(), json!({ "notes": [], "canStart": true }));
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_name_is_carried_into_a_command_only_when_it_is_letters_digits_and_three_marks() {
        for name in ["2026-11-03_morgan-priya_1on1.md", "A.b-c_d.MD", "x", "2026.md"] { assert!(terminal_safe(name), "{name}"); }
        for name in ["", "a b.md", "a'b.md", "a\"b.md", "a;b.md", "$(a).md", "a`b`.md", "a..b.md", "..", "../a.md", "a/b.md", "a\\b.md", "a&b.md", "a|b.md",
            "a\nb.md", "a\tb.md", "caf\u{e9}.md", "a$b.md", "a*b.md", "a~b.md", "a#b.md", "a%20b.md", "a:b.md", "a,b.md", "a(b).md", "a=b.md", "a@b.md", " a.md", "a.md "] {
            assert!(!terminal_safe(name), "{name:?}");
        }
        let (dir, ws) = rules("prompt", |dir| {
            fs::copy(dir.join("meeting-notes/2026-11-03_morgan-priya_1on1.md"), dir.join("meeting-notes/2026-11-03 morgan & priya.md")).unwrap();
        });
        assert_eq!(share_notes_prompt(&ws, "2026-11-03_morgan-priya_1on1.md").unwrap().as_deref(), Some("/share-notes meeting-notes/2026-11-03_morgan-priya_1on1.md"));
        // Fit for a command but not a summary; a summary but not fit for a command; a shared note's name.
        for name in ["nope.md", "2026-11-03_morgan-priya_1on1", "2026-11-03 morgan & priya.md", NOT_READY, "people.md", ""] {
            assert_eq!(share_notes_prompt(&ws, name).unwrap(), None, "{name:?}");
        }
        assert_eq!(meeting_block(&ws, "2026-11-03 morgan & priya.md").unwrap()["canStart"], false);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn the_content_for_copying_is_handed_over_only_when_the_check_finds_nothing() {
        let (dir, ws) = rules("copy", |_| {});
        let before = snapshot(&dir);
        let written = fs::read_to_string(dir.join("shared").join(READY)).unwrap();
        let content = super::copy(&ws, READY).unwrap().unwrap().unwrap();
        // The Markdown as written, less its "Source:" line (step 3); the formatted text has none either, and keeps
        // the three header lines above it, each on a line of its own.
        let source = "**Source:** meeting-notes/2026-11-03_morgan-priya_1on1.md\n";
        assert_eq!(written.matches(source).count(), 1);
        assert_eq!(content.markdown, written.replace(source, ""));
        assert!(!content.markdown.contains("Source") && !content.html.contains("Source") && !content.html.contains("meeting-notes/"), "{}", content.html);
        assert!(content.html.contains("<p><strong>For:</strong> Priya Nair<br><strong>From:</strong> Morgan Ellis<br><strong>Meeting:</strong> November 3, 2026</p>"), "{}", content.html);
        // The note's own page still shows the line, and the file is as it was.
        assert!(note_page(&ws, READY).unwrap()["html"].as_str().unwrap().contains("<strong>Source:</strong> meeting-notes/2026-11-03_morgan-priya_1on1.md"));
        assert!(content.html.starts_with("<meta charset=\"utf-8\"><h1>"), "{}", content.html);
        assert!(content.html.contains("<strong>For:</strong> Priya Nair"), "{}", content.html);
        // A table carries its own lines, and nothing of the app's page comes with it.
        assert!(content.html.contains("<table border=\"1\" cellspacing=\"0\" cellpadding=\"6\" style=\"border-collapse: collapse;\">"), "{}", content.html);
        assert!(!content.html.contains("class=") && !content.html.contains("table-scroll"), "{}", content.html);
        // Not ready: what the check found, exactly as the check gives it, and no content.
        assert_eq!(super::copy(&ws, NOT_READY).unwrap().unwrap(), Err(check(&ws, NOT_READY).unwrap().unwrap().findings));
        // No such note: nothing, for any name.
        for name in ["nope.md", "", "../people.md", "../meeting-notes/2026-11-03_morgan-priya_1on1.md", "shared/not-ready.md", "README.txt"] {
            assert_eq!(super::copy(&ws, name).unwrap(), None, "{name:?}");
        }
        assert_eq!(snapshot(&dir), before);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn only_the_source_line_the_check_reads_is_left_out_of_a_copy() {
        // However the line is written, it alone goes, with its line ending; every other byte stays.
        for (line, ending) in [("**Source:** meeting-notes/a.md", "\n"), ("Source: meeting-notes/a.md", "\n"), ("**source**: `meeting-notes/a.md`", "\r\n"), ("  SOURCE: meeting-notes/a.md", "\n")] {
            let (before, after) = (format!("# T{ending}{ending}**For:** Sam{ending}"), format!("{ending}## What we covered{ending}{ending}- Source: the pager log.{ending}- caf\u{e9}"));
            assert_eq!(without_source(&format!("{before}{line}{ending}{after}")), format!("{before}{after}"), "{line:?}");
        }
        // The first such line in the header is the one the check reads: a second one stays, and so does one in a section.
        assert_eq!(without_source("**Source:** meeting-notes/a.md\n**Source:** meeting-notes/b.md\n"), "**Source:** meeting-notes/b.md\n");
        // The last line of a file with no line ending after it.
        assert_eq!(without_source("**For:** Sam\n**Source:** meeting-notes/a.md"), "**For:** Sam\n");
        // A note with no such line is as it was.
        for text in ["", "# T\n\n## Notes\n\nSource: meeting-notes/a.md\n", "**For:** Sam\n"] { assert_eq!(without_source(text), text); }
    }

    #[test]
    fn a_note_that_stops_being_ready_stops_being_handed_over() {
        let (dir, ws) = rules("copy-later", |_| {});
        assert!(super::copy(&ws, READY).unwrap().unwrap().is_ok());
        // One finding of each kind in turn: each is enough.
        let written = fs::read_to_string(dir.join("shared").join(READY)).unwrap();
        for added in ["- Manager-only: keep this.", "- An idea (suggested).", "- Write to priya.nair@example.com.", "- See A-261027-1."] {
            fs::write(dir.join("shared").join(READY), format!("{written}{added}\n")).unwrap();
            let refused = super::copy(&ws, READY).unwrap().unwrap().unwrap_err();
            assert_eq!(refused.len(), 1, "{added}: {refused:?}");
        }
        // Without notes/notes.json to look in, the check can't say the note is ready, so nothing is handed over.
        fs::write(dir.join("shared").join(READY), &written).unwrap();
        fs::write(dir.join("notes/notes.json"), "{ not json").unwrap();
        assert_eq!(super::copy(&ws, READY).unwrap().unwrap().unwrap_err().len(), 1);
        // A note that can't be read as text, and a link, are never content.
        fs::write(dir.join("shared/not-text.md"), [0u8, 159, 146, 150]).unwrap();
        std::os::unix::fs::symlink(dir.join("people.md"), dir.join("shared/a-link.md")).unwrap();
        for name in ["not-text.md", "a-link.md"] { assert!(super::copy(&ws, name).unwrap().unwrap().is_err(), "{name}"); }
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_notes_own_page_shows_it_whole_with_its_state_and_its_meeting() {
        let (dir, ws) = rules("page", |dir| {
            fs::write(dir.join("shared/adrift.md"), "# Adrift\n\n- Manager-only note: mine.\n").unwrap();
        });
        let before = snapshot(&dir);
        let page = note_page(&ws, READY).unwrap();
        assert_eq!(page["name"], READY);
        assert_eq!(page["ready"], true);
        assert_eq!(page["meeting"], json!({ "file": "2026-11-03_morgan-priya_1on1.md", "title": "Morgan & Priya: 1:1 | November 3, 2026", "date": "2026-11-03" }));
        let html = page["html"].as_str().unwrap();
        assert!(html.starts_with("<h1>") && html.contains("<h2>What we covered</h2>"), "{html}");
        // Not the copy's form: this is drawn for the app's page.
        assert!(!html.contains("<meta") && !html.contains("border="), "{html}");
        // No Markdown source is in it.
        assert!(page.get("markdown").is_none() && !page.to_string().contains("**For:**"));
        // A note with no source: no meeting; and its own "Manager-only" line is drawn, since it is the note's.
        let adrift = note_page(&ws, "adrift.md").unwrap();
        assert_eq!(adrift["meeting"], Value::Null);
        assert_eq!(adrift["ready"], false);
        assert_eq!(adrift["html"], "<h1>Adrift</h1>\n<ul>\n<li>Manager-only note: mine.</li>\n</ul>\n");
        // Any other name is no shared note: nothing is read for it.
        for name in ["nope.md", "", "../people.md", "../meeting-notes/2026-11-03_morgan-priya_1on1.md", "README.txt"] {
            assert!(matches!(note_page(&ws, name), Err(Error::NoSharedNote(n)) if n == name), "{name:?}");
        }
        assert_eq!(snapshot(&dir), before);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn the_sample_ships_one_shared_note_that_is_ready_and_the_starter_none() {
        let shipped = |name: &str| Workspace::new(Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join(name));
        // 0.6.0 step 3: the sample's note for September 8, written by following its share-notes skill.
        let notes = load(&shipped("sample-workspace")).unwrap();
        assert_eq!(notes.len(), 1);
        let note = &notes[0];
        assert_eq!((note.file.as_str(), note.for_person.as_deref(), note.source.as_deref()),
            ("shared/2026-09-08_kevin-praveen_1on1.md", Some("Praveen Iyer"), Some("meeting-notes/2026-09-08_kevin-praveen_1on1.md")));
        assert_eq!(found(note), Vec::<String>::new());
        assert_eq!(note.colleagues.iter().map(|c| (c.name.as_str(), c.lines)).collect::<Vec<_>>(), [("Dana Whitfield", 1), ("Sam Torres", 1), ("Riley Brooks", 6)]);
        assert_eq!(load(&shipped("starter-workspace")).unwrap(), []);
    }
}
