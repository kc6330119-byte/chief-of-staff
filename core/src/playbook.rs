// playbook/, the team playbook, for the Playbook page and for the export: the standing rules, the skills, the agents
// and the guardrails a team shares, and the version in its changelog. Nothing under playbook/ is ever written, and
// nothing is written anywhere from here: the app writes a kit (app/src/export.rs) from what this file hands it.
//
//   playbook/rules.md                 "Purpose:" and "Last reviewed:" lines, then the numbered rules
//   playbook/skills/<name>/SKILL.md   read as .claude/skills are; the skill's other files go into a kit with it
//   playbook/agents/<name>.md         read as .claude/agents are
//   playbook/hooks/<name>.sh          header comment lines: "# Purpose:", "# Blocks:", "# Tool:", "# Last reviewed:"
//   playbook/CHANGELOG.md             newest entry first: "## <version> · <date>", then its lines
//
// No link is followed (0.5.0 step 2). Each file above is read once, as a regular file reached without a link
// (Workspace::read_plain), and what a kit would carry is exactly the bytes that were read and checked. A link anywhere
// under playbook/ is reported and never opened.
//
// The export check reads one file outside playbook/: people.md, for the names a kit must not carry.
use std::sync::LazyLock;

use serde::Serialize;
use serde_json::{json, Value};

use crate::agents::{display_name, label_value, parse_instruction, parse_reviewed, parse_rules, reviewed_warning, split_frontmatter, As, REVIEW_AFTER_DAYS};
use crate::markdown::{render_inline, split_lines};
use crate::meetings::COULD_NOT_READ;
use crate::paths::{Kind, Plain, Workspace};
use crate::{js, people, Error, Warning};

pub const FOLDER: &str = "playbook";
const RULES: &str = "playbook/rules.md";
const SKILLS_DIR: &str = "playbook/skills";
const AGENTS_DIR: &str = "playbook/agents";
const HOOKS_DIR: &str = "playbook/hooks";
const CHANGELOG: &str = "playbook/CHANGELOG.md";

/// What a link under playbook/ is reported as, whether it points at a file or at a folder.
pub const IS_A_LINK: &str = "is a link, not a file";
/// The largest file read from playbook/: a megabyte. A larger one is reported, not read.
const LARGEST: u64 = 1024 * 1024;

/// A file a kit would carry, as it was read.
pub(crate) struct Carried {
    /// In the workspace: "playbook/skills/handoff-note/SKILL.md".
    pub(crate) rel: String,
    /// In a kit: "skills/handoff-note/SKILL.md".
    pub(crate) kit: String,
    /// The file's text: exactly its bytes when it is text, and what could be made of them when it is not.
    pub(crate) text: String,
    state: State,
}

#[derive(PartialEq)]
enum State {
    /// UTF-8 with no NUL in it.
    Text,
    NotText,
    TooLarge,
}

/// playbook/ as found on disk, with no link followed.
#[derive(Default)]
struct Scan {
    /// Every link under playbook/, or playbook/ itself.
    links: Vec<String>,
    carried: Vec<Carried>,
    rules: bool,
    skills: Vec<String>,
    agents: Vec<String>,
    hooks: Vec<String>,
    changelog: bool,
}

impl Scan {
    fn text(&self, rel: &str) -> &str {
        self.carried.iter().find(|c| c.rel == rel).map_or("", |c| c.text.as_str())
    }
}

fn links_under(ws: &Workspace, rel: &str, out: &mut Vec<String>) -> Result<(), Error> {
    for (name, kind) in ws.entries(rel)? {
        let child = format!("{rel}/{name}");
        match kind {
            Kind::Link => out.push(child),
            Kind::Dir => links_under(ws, &child, out)?,
            _ => {}
        }
    }
    Ok(())
}

fn carry(ws: &Workspace, rel: &str, out: &mut Vec<Carried>) -> Result<(), Error> {
    let (text, state) = match ws.read_plain(rel, LARGEST)? {
        Plain::Bytes(bytes) => match String::from_utf8(bytes) {
            Ok(text) if !text.contains('\0') => (text, State::Text),
            Ok(text) => (text, State::NotText),
            Err(e) => (String::from_utf8_lossy(e.as_bytes()).into_owned(), State::NotText),
        },
        Plain::TooLarge => (String::new(), State::TooLarge),
        // It was a regular file when it was listed and is not one now: nothing of it is read or carried.
        Plain::Not(_) => return Ok(()),
    };
    let kit = rel.strip_prefix("playbook/").unwrap_or(rel).to_string();
    out.push(Carried { rel: rel.to_string(), kit, text, state });
    Ok(())
}

/// Every regular file in a skill's folder, and in the folders inside it. A name that starts with "." is left out, as
/// .DS_Store is; a link is never opened.
fn carry_folder(ws: &Workspace, rel: &str, out: &mut Vec<Carried>) -> Result<(), Error> {
    for (name, kind) in ws.entries(rel)? {
        if name.starts_with('.') { continue; }
        let child = format!("{rel}/{name}");
        match kind {
            Kind::File => carry(ws, &child, out)?,
            Kind::Dir => carry_folder(ws, &child, out)?,
            _ => {}
        }
    }
    Ok(())
}

/// None when the workspace has no playbook/ folder.
fn scan(ws: &Workspace) -> Result<Option<Scan>, Error> {
    let mut found = Scan::default();
    match ws.kind(FOLDER)? {
        Kind::Dir => {}
        // A link named playbook is not followed: there is a playbook, and none of it can be read.
        Kind::Link => {
            found.links.push(FOLDER.to_string());
            return Ok(Some(found));
        }
        _ => return Ok(None),
    }
    links_under(ws, FOLDER, &mut found.links)?;
    if ws.kind(CHANGELOG)? == Kind::File {
        found.changelog = true;
        carry(ws, CHANGELOG, &mut found.carried)?;
    }
    if ws.kind(RULES)? == Kind::File {
        found.rules = true;
        carry(ws, RULES, &mut found.carried)?;
    }
    // Each skill is a folder holding SKILL.md, and each agent a .md file, as under .claude/.
    for (dir, kind) in ws.entries(SKILLS_DIR)? {
        let folder = format!("{SKILLS_DIR}/{dir}");
        if kind != Kind::Dir || ws.kind(&format!("{folder}/SKILL.md"))? != Kind::File { continue; }
        carry_folder(ws, &folder, &mut found.carried)?;
        found.skills.push(dir);
    }
    for (file, kind) in ws.entries(AGENTS_DIR)? {
        if kind != Kind::File || !file.ends_with(".md") { continue; }
        carry(ws, &format!("{AGENTS_DIR}/{file}"), &mut found.carried)?;
        found.agents.push(file);
    }
    for (file, kind) in ws.entries(HOOKS_DIR)? {
        if kind != Kind::File || !file.ends_with(".sh") { continue; }
        carry(ws, &format!("{HOOKS_DIR}/{file}"), &mut found.carried)?;
        found.hooks.push(file);
    }
    Ok(Some(found))
}

/// The review fields every card carries, as the Agents page's cards do.
fn review(reviewed_raw: Option<String>, as_of: &As, warn: &mut dyn FnMut(String)) -> [(&'static str, Value); 4] {
    let last_reviewed = parse_reviewed(reviewed_raw.as_deref());
    if last_reviewed.is_none() { warn(reviewed_warning(reviewed_raw.as_deref())); }
    let days_since = as_of.days_since(last_reviewed.as_deref());
    [
        ("lastReviewed", json!(last_reviewed)),
        ("lastReviewedText", json!(reviewed_raw)),
        ("daysSince", json!(days_since)),
        ("reviewDue", json!(days_since.is_some_and(|d| d > REVIEW_AFTER_DAYS))),
    ]
}

fn card(fields: Vec<(&'static str, Value)>, warnings: Vec<Warning>) -> Value {
    let mut out = serde_json::Map::new();
    for (k, v) in fields { out.insert(k.to_string(), v); }
    out.insert("warnings".into(), json!(warnings));
    Value::Object(out)
}

/// A card read as the Agents page reads one, with the Playbook page's group put first.
fn grouped(group: &str, read: Value) -> Value {
    let mut out = serde_json::Map::new();
    out.insert("group".into(), json!(group));
    if let Value::Object(fields) = read { out.extend(fields); }
    Value::Object(out)
}

/// A label's value, or None, reported, when the line is missing or has nothing after the label.
fn labelled(text: &str, label: &str, warn: &mut dyn FnMut(String)) -> Option<String> {
    let value = label_value(text, label).filter(|v| !v.is_empty());
    if value.is_none() { warn(format!("\"{label}:\" line {COULD_NOT_READ}")); }
    value
}

/// playbook/rules.md: the standing rules. Its rules are its first numbered list, read as an agent's are; numbered
/// lines after that list has ended are reported, never shown as rules or dropped without a word. Answers the card and
/// how many rules it has.
fn rules_card(src: &str, as_of: &As) -> (Value, usize) {
    static ITEM: LazyLock<regex::Regex> = LazyLock::new(|| js::re(r"^\d+\.\s+", ""));
    let mut warnings = Vec::new();
    let mut warn = |message: String| warnings.push(Warning::new(RULES, message));
    let body = split_frontmatter(src).body;
    let purpose = labelled(body, "Purpose", &mut warn);
    let reviewed = review(label_value(body, "Last reviewed"), as_of, &mut warn);
    let (_, rules) = parse_rules(body);
    if rules.is_empty() {
        warn(format!("rules {COULD_NOT_READ}: no numbered list found"));
    } else {
        let later = split_lines(body).iter().filter(|l| ITEM.is_match(l)).count() - rules.len();
        if later > 0 {
            let lines = if later == 1 { "1 numbered line comes".to_string() } else { format!("{later} numbered lines come") };
            warn(format!("rules after the first numbered list {COULD_NOT_READ}: {lines} after it ended"));
        }
    }
    let mut fields = vec![
        ("group", json!("rules")),
        ("file", json!(RULES)),
        ("name", json!("Standing rules")),
        ("purposeHtml", json!(purpose.as_deref().map(render_inline))),
    ];
    fields.extend(reviewed);
    fields.push(("rulesHtml", json!(rules.iter().map(|r| render_inline(r)).collect::<Vec<_>>())));
    (card(fields, warnings), rules.len())
}

/// The comment lines at the top of a script, without their "#": every line before the first one that is neither
/// blank nor a comment. The "#!" line is not one of them.
fn header_comments(src: &str) -> String {
    let mut out = Vec::new();
    for line in split_lines(src) {
        let line = js::trim(line);
        if line.is_empty() { continue; }
        let Some(comment) = line.strip_prefix('#') else { break };
        if comment.starts_with('!') { continue; }
        out.push(js::trim(comment.trim_start_matches('#')));
    }
    out.join("\n")
}

/// A guardrail as its header says it: what a kit's hooks files and README are written from.
pub(crate) struct Guardrail {
    /// The script's file name, "block-force-push.sh".
    pub(crate) file: String,
    pub(crate) purpose: Option<String>,
    pub(crate) blocks: Option<String>,
    /// The tool it runs before: a tool's name, or several with "|" between them, as a hook's matcher takes.
    pub(crate) tool: Option<String>,
}

/// playbook/hooks/<name>.sh: a guardrail. What it is for, what it blocks and the tool it applies to come from its
/// header comment lines; the script itself is never run and never read past its header.
fn guardrail_card(file: &str, src: &str, as_of: &As) -> (Value, Guardrail) {
    // What a hook's matcher takes: tool names, such as Bash, Read or mcp__server__tool.
    static TOOLS: LazyLock<regex::Regex> = LazyLock::new(|| js::re(r"^[A-Za-z][A-Za-z0-9_-]*(\|[A-Za-z][A-Za-z0-9_-]*)*$", ""));
    let rel = format!("{HOOKS_DIR}/{file}");
    let id = file.strip_suffix(".sh").unwrap_or(file);
    let mut warnings = Vec::new();
    let mut warn = |message: String| warnings.push(Warning::new(rel.as_str(), message));
    let header = header_comments(src);
    let purpose = labelled(&header, "Purpose", &mut warn);
    let blocks = labelled(&header, "Blocks", &mut warn);
    let tool = match label_value(&header, "Tool").filter(|v| !v.is_empty()) {
        Some(written) if TOOLS.is_match(&written) => Some(written),
        Some(written) => {
            warn(format!("\"Tool:\" line {COULD_NOT_READ} (\"{written}\"): it takes a tool's name, such as Bash, or several with \"|\" between them"));
            None
        }
        None => {
            warn(format!("\"Tool:\" line {COULD_NOT_READ}"));
            None
        }
    };
    let reviewed = review(label_value(&header, "Last reviewed"), as_of, &mut warn);
    let mut fields = vec![
        ("group", json!("guardrails")),
        ("file", json!(rel)),
        ("name", json!(display_name(id))),
        ("id", json!(id)),
        ("purposeHtml", json!(purpose.as_deref().map(render_inline))),
        ("blocksHtml", json!(blocks.as_deref().map(render_inline))),
        ("tool", json!(tool)),
    ];
    fields.extend(reviewed);
    (card(fields, warnings), Guardrail { file: file.to_string(), purpose, blocks, tool })
}

#[derive(Default)]
struct Changelog {
    found: bool,
    version: Option<String>,
    date: Option<String>,
    date_text: Option<String>,
    warnings: Vec<Warning>,
}

/// playbook/CHANGELOG.md: the playbook's version and its date are those of the first "## <version> · <date>" entry.
/// Between the version and the date, "·", "-", "–" or "—" is read. If a later entry is dated after the first, the file
/// is not newest first, and which version is current could not be read.
fn read_changelog(src: &str) -> Changelog {
    static ENTRY: LazyLock<regex::Regex> = LazyLock::new(|| js::re(r"^##\s+(.+)$", ""));
    static FORM: LazyLock<regex::Regex> = LazyLock::new(|| js::re(r"^(\S+)\s+[·\-–—]\s+(.+)$", ""));
    let mut log = Changelog { found: true, ..Changelog::default() };
    let mut warn = |message: String| log.warnings.push(Warning::new(CHANGELOG, message));
    // Each entry's heading as written, with its version and its date where they could be read.
    let entries: Vec<(String, Option<(String, String, Option<String>)>)> = split_lines(src).iter()
        .filter_map(|l| ENTRY.captures(l).map(|c| js::trim(&c[1]).to_string()))
        .map(|title| {
            let read = FORM.captures(&title).map(|c| (c[1].to_string(), js::trim(&c[2]).to_string(), parse_reviewed(Some(js::trim(&c[2])))));
            (title, read)
        })
        .collect();
    let Some((title, first)) = entries.first() else {
        warn(format!("newest entry {COULD_NOT_READ}: no \"## <version> · <date>\" heading found"));
        return log;
    };
    let Some((version, date_text, date)) = first else {
        warn(format!("newest entry {COULD_NOT_READ} (\"## {title}\"): not in the form \"## <version> · <date>\""));
        return log;
    };
    let Some(date) = date else {
        warn(format!("newest entry's date {COULD_NOT_READ} (\"{date_text}\")"));
        log.version = Some(version.clone());
        log.date_text = Some(date_text.clone());
        return log;
    };
    let later = entries[1..].iter().filter_map(|(_, read)| read.as_ref()).find(|(_, _, d)| d.as_ref().is_some_and(|d| d > date));
    if let Some((later_version, later_text, _)) = later {
        warn(format!("newest entry {COULD_NOT_READ}: \"{version} · {date_text}\" is first, but \"{later_version} · {later_text}\" is dated after it"));
        return log;
    }
    log.version = Some(version.clone());
    log.date = Some(date.clone());
    log.date_text = Some(date_text.clone());
    log
}

/// Something the export check found: the file, what was found in it, and the line when it is in the file's text.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Finding {
    pub file: String,
    pub found: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub line: Option<usize>,
}

impl Finding {
    fn new(file: &str, found: impl Into<String>) -> Finding {
        Finding { file: file.to_string(), found: found.into(), line: None }
    }
}

/// A version names the kit's folder, team-playbook-<version>, so it is letters, digits, ".", "-", "_" and "+" only.
pub(crate) fn version_names_a_folder(version: &str) -> bool {
    static FORM: LazyLock<regex::Regex> = LazyLock::new(|| js::re(r"^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$", ""));
    FORM.is_match(version)
}

/// A guardrail's file name is written into a command, so it is letters, digits, ".", "-" and "_" only.
pub(crate) fn names_a_script(file: &str) -> bool {
    static FORM: LazyLock<regex::Regex> = LazyLock::new(|| js::re(r"^[A-Za-z0-9][A-Za-z0-9._-]*\.sh$", ""));
    FORM.is_match(file)
}

/// The pattern that finds a name from people.md in any case, with any white space between its words. None for a name
/// that has no words.
pub(crate) fn name_pattern(name: &str) -> Option<regex::Regex> {
    let words: Vec<String> = name.split(js::is_ws).filter(|w| !w.is_empty()).map(regex::escape).collect();
    (!words.is_empty()).then(|| js::re(&words.join(r"\s+"), "i"))
}

/// Where a name's pattern is found in `text` as a whole word: no letter or digit just before it or just after it.
pub(crate) fn whole_words(re: &regex::Regex, text: &str) -> Vec<usize> {
    let mut out = Vec::new();
    let mut from = 0;
    while let Some(m) = re.find_at(text, from) {
        let before = text[..m.start()].chars().next_back();
        let after = text[m.end()..].chars().next();
        if !before.is_some_and(char::is_alphanumeric) && !after.is_some_and(char::is_alphanumeric) {
            out.push(m.start());
            from = m.end();
        } else {
            from = m.start() + text[m.start()..].chars().next().map_or(1, char::len_utf8);
        }
        if from >= text.len() { break; }
    }
    out
}

/// What the export check finds in `text` whoever is in people.md: a path under a home folder, an email address and
/// the words "Manager-only". Where each starts, and what it is, in no order. The shared notes' check (shared.rs) looks
/// for the same three, found the same way.
pub(crate) fn find_plain(text: &str) -> Vec<(usize, String)> {
    // A path under a home folder: one that starts with the Users or home folder at the top of the disk, not as the
    // middle of a longer path; ~/…; C:\Users\…
    static HOME: LazyLock<regex::Regex> = LazyLock::new(|| js::re(r#"(?:^|[^A-Za-z0-9._~-])(/(?:Users|home)/[^\s/"'`<>()\\]+[^\s"'`<>()]*)"#, "m"));
    static TILDE: LazyLock<regex::Regex> = LazyLock::new(|| js::re(r#"(?:^|[^A-Za-z0-9._~/-])(~/[^\s"'`<>()]*)"#, "m"));
    static WINDOWS: LazyLock<regex::Regex> = LazyLock::new(|| js::re(r#"(?:^|[^A-Za-z0-9])([A-Za-z]:\\+Users\\[^\s"'`<>()]*)"#, "m"));
    static EMAIL: LazyLock<regex::Regex> = LazyLock::new(|| js::re(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+", ""));
    static MANAGER_ONLY: LazyLock<regex::Regex> = LazyLock::new(|| js::re(r"manager[-\u{2010}\u{2011}\u{2013}]only", "i"));
    let mut out = Vec::new();
    for re in [&*HOME, &*TILDE, &*WINDOWS] {
        for c in re.captures_iter(text) {
            let m = c.get(1).unwrap();
            // Without the full stop or comma of the sentence it is in.
            let path = m.as_str().trim_end_matches(['.', ',', ';', ':']);
            out.push((m.start(), format!("a path under a home folder: {}", js::slice_to(path, 80))));
        }
    }
    for m in EMAIL.find_iter(text) { out.push((m.start(), format!("an email address: {}", js::slice_to(m.as_str(), 80)))); }
    for m in MANAGER_ONLY.find_iter(text) { out.push((m.start(), "the words \"Manager-only\"".to_string())); }
    out
}

/// The words the export check looks for. It matches words; it does not judge whether they matter.
struct Words {
    /// Each Name and "Also called" name in people.md, as written there, with the pattern that finds it in any case.
    names: Vec<(String, regex::Regex)>,
}

impl Words {
    fn new(people: &people::People) -> Words {
        let mut names: Vec<(String, regex::Regex)> = Vec::new();
        for p in &people.people {
            for name in std::iter::once(&p.name).chain(&p.also_called) {
                if names.iter().any(|(n, _)| n == name) { continue; }
                if let Some(re) = name_pattern(name) { names.push((name.clone(), re)); }
            }
        }
        Words { names }
    }

    /// What is found in `text`: where each starts, and what it is.
    fn find(&self, text: &str) -> Vec<(usize, String)> {
        let mut out = Vec::new();
        for (name, re) in &self.names {
            for at in whole_words(re, text) { out.push((at, format!("the name \"{name}\", from {}", people::FILE))); }
        }
        out.extend(find_plain(text));
        out.sort();
        out
    }
}

/// playbook/ as read: the page's cards, and what a kit is made from.
pub(crate) struct Read {
    pub(crate) carried: Vec<Carried>,
    cards: Vec<Value>,
    pub(crate) rule_count: Option<usize>,
    pub(crate) skills: Vec<String>,
    pub(crate) agents: Vec<String>,
    pub(crate) guardrails: Vec<Guardrail>,
    changelog_found: bool,
    pub(crate) version: Option<String>,
    pub(crate) date: Option<String>,
    date_text: Option<String>,
    warnings: Vec<Warning>,
    /// What the export check found; none when the playbook is ready to export.
    pub(crate) findings: Vec<Finding>,
}

/// Reads playbook/ once: the cards, and the export check on what a kit would carry. None when there is no playbook/.
pub(crate) fn read(ws: &Workspace, as_of: &As) -> Result<Option<Read>, Error> {
    let Some(found) = scan(ws)? else { return Ok(None) };
    let mut warnings: Vec<Warning> = found.links.iter().map(|l| Warning::new(l.as_str(), IS_A_LINK)).collect();
    for c in found.carried.iter().filter(|c| c.state == State::TooLarge) {
        warnings.push(Warning::new(c.rel.as_str(), format!("{COULD_NOT_READ}: it is larger than 1 MB")));
    }
    let log = if found.changelog { read_changelog(found.text(CHANGELOG)) } else { Changelog::default() };
    warnings.extend(log.warnings.iter().cloned());

    let mut cards = Vec::new();
    let mut rule_count = None;
    if found.rules {
        let (card, count) = rules_card(found.text(RULES), as_of);
        cards.push(card);
        rule_count = Some(count);
    }
    for dir in &found.skills {
        let rel = format!("{SKILLS_DIR}/{dir}/SKILL.md");
        cards.push(grouped("skills", parse_instruction(&rel, found.text(&rel), dir, true, as_of)));
    }
    for file in &found.agents {
        let rel = format!("{AGENTS_DIR}/{file}");
        cards.push(grouped("agents", parse_instruction(&rel, found.text(&rel), file.strip_suffix(".md").unwrap_or(file), false, as_of)));
    }
    let mut guardrails = Vec::new();
    for file in &found.hooks {
        let (card, guardrail) = guardrail_card(file, found.text(&format!("{HOOKS_DIR}/{file}")), as_of);
        cards.push(card);
        guardrails.push(guardrail);
    }
    for c in &cards {
        for w in c["warnings"].as_array().unwrap() {
            warnings.push(Warning::new(w["file"].as_str().unwrap(), w["message"].as_str().unwrap()));
        }
    }

    // The export check. Everything that could not be read, and every link, blocks an export; so does a playbook with
    // no version, a file that is not text, and each of the words looked for.
    let mut findings: Vec<Finding> = warnings.iter().map(|w| Finding::new(&w.file, w.message.as_str())).collect();
    if !found.links.iter().any(|l| l == FOLDER) {
        if !found.changelog && !found.links.iter().any(|l| l == CHANGELOG) {
            findings.push(Finding::new(CHANGELOG, "not found, so the playbook has no version"));
        }
        if let Some(version) = log.version.as_deref().filter(|v| !version_names_a_folder(v)) {
            findings.push(Finding::new(CHANGELOG, format!("the version \"{version}\" can't name the kit's folder: a version is letters, digits, \".\", \"-\", \"_\" and \"+\" only")));
        }
        let people = people::load_people(ws)?;
        for w in people.warnings.iter().filter(|w| w.message.contains(COULD_NOT_READ)) {
            findings.push(Finding::new(&w.file, format!("{}, so its names can't be looked for", w.message)));
        }
        let words = Words::new(&people);
        for c in &found.carried {
            if c.state == State::NotText { findings.push(Finding::new(&c.rel, "is not text")); }
            if c.rel.starts_with(&format!("{HOOKS_DIR}/")) && !names_a_script(&c.kit["hooks/".len()..]) {
                findings.push(Finding::new(&c.rel, "its name can't be written into a guardrail's command: a script's name is letters, digits, \".\", \"-\" and \"_\" only"));
            }
            for (_, what) in words.find(&c.kit) {
                findings.push(Finding::new(&c.rel, format!("in the file's name: {what}")));
            }
            for (at, what) in words.find(&c.text) {
                let line = c.text[..at].matches('\n').count() + 1;
                findings.push(Finding { file: c.rel.clone(), found: what, line: Some(line) });
            }
        }
    }
    let mut seen = std::collections::HashSet::new();
    findings.retain(|f| seen.insert((f.file.clone(), f.found.clone(), f.line)));

    Ok(Some(Read {
        carried: found.carried, cards, rule_count, skills: found.skills, agents: found.agents, guardrails,
        changelog_found: log.found, version: log.version, date: log.date, date_text: log.date_text, warnings, findings,
    }))
}

fn export_check(findings: &[Finding]) -> Value {
    json!({ "ready": findings.is_empty(), "findings": findings })
}

/// What the export check says when there is no playbook/ folder.
pub fn no_playbook() -> Finding {
    Finding::new(FOLDER, "not found: this workspace has no playbook/ folder to export")
}

/// The Playbook page's answer. A workspace with no playbook/ folder is not an error: the answer says so with
/// "found": false, and nothing is dated or read. Review age counts to today, or in the sample to `sample_as_of()`
/// (meetings::sample_as_of), which is asked for only when there is a playbook to show. "exportCheck" says whether the
/// playbook is ready to export, or lists what was found.
pub fn load_playbook(ws: &Workspace, sample_as_of: impl FnOnce() -> Result<Option<String>, Error>) -> Result<Value, Error> {
    let none = || json!({
        "found": false, "folder": FOLDER, "version": null, "date": null, "cards": [], "warnings": [],
        "exportCheck": export_check(&[no_playbook()]),
    });
    if !matches!(ws.kind(FOLDER)?, Kind::Dir | Kind::Link) { return Ok(none()); }
    let as_of = As::new(ws, sample_as_of()?.as_deref());
    // Gone since it was looked for: there is no playbook.
    let Some(read) = read(ws, &as_of)? else { return Ok(none()) };
    Ok(json!({
        "found": true,
        "folder": FOLDER,
        "version": read.version,
        "date": read.date,
        "dateText": read.date_text,
        "changelog": CHANGELOG,
        "changelogFound": read.changelog_found,
        "cards": read.cards,
        "today": as_of.date,
        "reviewAfterDays": REVIEW_AFTER_DAYS,
        "warnings": read.warnings,
        "exportCheck": export_check(&read.findings),
    }))
}

/// The export check on the whole playbook, for the app's check mode and its hook (0.5.0 step 3).
#[derive(Debug, Clone, PartialEq)]
pub struct Checked {
    /// What the check found: none when the playbook is ready to export.
    pub findings: Vec<Finding>,
    /// The files an export would carry, each by its path in the workspace: "playbook/rules.md".
    pub carried: Vec<String>,
}

/// Runs the export check. None when the workspace has no playbook/ folder. Read-only, like the page.
pub fn check(ws: &Workspace) -> Result<Option<Checked>, Error> {
    // Review age is not part of the check, so it counts to today.
    Ok(read(ws, &As::new(ws, None))?.map(|read| Checked { carried: read.carried.iter().map(|c| c.rel.clone()).collect(), findings: read.findings }))
}

/// The kit an export would write, or what the export check found. Read-only, like the page: the app writes the kit.
pub fn kit(ws: &Workspace) -> Result<Result<crate::kit::Kit, Vec<Finding>>, Error> {
    // Review age is not part of a kit, so it counts to today.
    let Some(read) = read(ws, &As::new(ws, None))? else { return Ok(Err(vec![no_playbook()])) };
    if !read.findings.is_empty() { return Ok(Err(read.findings)); }
    Ok(Ok(crate::kit::build(&read)))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::{Path, PathBuf};

    fn none() -> Value {
        json!({ "found": false, "folder": "playbook", "version": null, "date": null, "cards": [], "warnings": [],
            "exportCheck": { "ready": false, "findings": [{ "file": "playbook", "found": "not found: this workspace has no playbook/ folder to export" }] } })
    }

    fn scratch(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("mc-core-playbook-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn copy(from: &Path, to: &Path) {
        fs::create_dir_all(to).unwrap();
        for entry in fs::read_dir(from).unwrap() {
            let entry = entry.unwrap();
            let target = to.join(entry.file_name());
            if entry.file_type().unwrap().is_dir() { copy(&entry.path(), &target); } else { fs::copy(entry.path(), target).unwrap(); }
        }
    }

    const PEOPLE: &str = "# People\n\n| Name | Role | Relationship | Also called |\n|---|---|---|---|\n| Kevin Collins | SRE Manager | me | Kevin |\n| Dana Whitfield | Kevin's manager | manager | Dana, D.W. |\n";

    /// A workspace holding the tests' full playbook and a people.md, then whatever `more` changes in playbook/.
    fn full(name: &str, more: impl FnOnce(&Path)) -> (PathBuf, Workspace) {
        let dir = scratch(name);
        copy(&Path::new(env!("CARGO_MANIFEST_DIR")).join("../test/fixtures/playbook-full"), &dir);
        fs::write(dir.join("people.md"), PEOPLE).unwrap();
        more(&dir.join("playbook"));
        let ws = Workspace::new(&dir).with_today("2026-10-24");
        (dir, ws)
    }

    fn found(ws: &Workspace) -> Vec<String> {
        let findings = kit(ws).unwrap().expect_err("the check finds something");
        // The app's check mode and hook are given the same findings.
        assert_eq!(check(ws).unwrap().expect("a playbook").findings, findings);
        // The page's answer lists the same findings.
        let view = load_playbook(ws, || Ok(None)).unwrap();
        assert_eq!(view["exportCheck"], json!({ "ready": false, "findings": findings }));
        findings.iter().map(|f| match f.line {
            Some(line) => format!("{}:{line}: {}", f.file, f.found),
            None => format!("{}: {}", f.file, f.found),
        }).collect()
    }

    #[test]
    fn header_comments_stop_at_the_first_line_of_the_script() {
        let src = "#!/bin/sh\n# Purpose: Stop a push to main.\n#\n\n## Blocks: git push to main\n# Last reviewed: 2026-11-01\nset -e\n# Purpose: not this one\n";
        assert_eq!(header_comments(src), "Purpose: Stop a push to main.\n\nBlocks: git push to main\nLast reviewed: 2026-11-01");
        assert_eq!(header_comments("echo hi\n# Purpose: too late\n"), "");
        assert_eq!(header_comments(""), "");
    }

    #[test]
    fn the_sample_date_is_asked_for_only_when_there_is_a_playbook() {
        let dir = scratch("dated");
        let ws = Workspace::new(&dir).with_today("2026-11-28");
        assert_eq!(load_playbook(&ws, || panic!("nothing is dated without a playbook")).unwrap(), none());
        assert_eq!(check(&ws).unwrap(), None);
        // A file named playbook is not a playbook.
        fs::write(dir.join("playbook"), "not a folder").unwrap();
        assert_eq!(load_playbook(&ws, || panic!("nor with a file of that name")).unwrap()["found"], false);
        fs::remove_file(dir.join("playbook")).unwrap();
        fs::create_dir_all(dir.join("playbook")).unwrap();
        let empty = load_playbook(&ws, || Ok(Some("2026-09-22".into()))).unwrap();
        assert_eq!((&empty["found"], &empty["today"], empty["cards"].as_array().unwrap().len()), (&json!(true), &json!("2026-09-22"), 0));
        assert_eq!(load_playbook(&ws, || Ok(None)).unwrap()["today"], "2026-11-28");
        // An empty playbook has no version, so there is nothing to name a kit after.
        assert_eq!(found(&ws), ["playbook/CHANGELOG.md: not found, so the playbook has no version"]);
        let checked = check(&ws).unwrap().expect("an empty playbook is a playbook");
        assert_eq!((checked.findings.len(), checked.carried.len()), (1, 0));
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn the_changelog_heading_takes_a_dot_a_hyphen_or_a_dash_between_version_and_date() {
        for sep in ["·", "-", "–", "—"] {
            let log = read_changelog(&format!("# Changelog\n\n## 1.2.0-beta {sep} Oct 1, 2026\n\n- One.\n\n## 1.1.0 {sep} 2026-08-15\n"));
            assert_eq!((log.version.as_deref(), log.date.as_deref(), log.date_text.as_deref(), log.warnings.len()), (Some("1.2.0-beta"), Some("2026-10-01"), Some("Oct 1, 2026"), 0), "{sep}");
        }
        // Without spaces around it, or with another mark, the heading is not in the form.
        for heading in ["## 1.2.0-2026-10-01", "## 1.2.0, Oct 1, 2026", "## 1.2.0 : 2026-10-01", "## 1.2.0 2026-10-01"] {
            let log = read_changelog(heading);
            assert_eq!((log.version, log.warnings.len()), (None, 1), "{heading}");
        }
    }

    #[test]
    fn the_words_the_check_looks_for() {
        let people = people::People { found: true, warnings: Vec::new(), people: vec![
            people::Person { name: "Dana Whitfield".into(), role: String::new(), relationship: "manager".into(), also_called: vec!["Dana".into(), "D.W.".into()] },
            people::Person { name: "Sam Torres".into(), role: String::new(), relationship: "report".into(), also_called: vec!["Sam".into()] },
        ] };
        let words = Words::new(&people);
        let whats = |text: &str| words.find(text).into_iter().map(|(_, what)| what).collect::<Vec<_>>();
        let name = |n: &str| format!("the name \"{n}\", from people.md");
        // A name: whole word, any case, a full name across a line break, and next to punctuation or an underscore.
        assert_eq!(whats("Ask DANA first."), [name("Dana")]);
        assert_eq!(whats("dana whitfield\nand Dana\n   Whitfield"), [name("Dana Whitfield"), name("Dana"), name("Dana Whitfield"), name("Dana")]);
        assert_eq!(whats("notes_sam.md, (Sam), sam's and D.W. agree"), [name("Sam"), name("Sam"), name("Sam"), name("D.W.")]);
        for text in ["the same sample", "Samantha", "Danas", "x1Sam", "Sam2", "whitfield", "D.Wx"] { assert_eq!(whats(text), Vec::<String>::new(), "{text}"); }
        // A path under a home folder. Here and below, "/Users" and the "/" after it are written apart: no committed file
        // spells out the folder that holds home folders on a Mac (tools/publish.mjs scans for it).
        assert_eq!(whats(concat!("see /Users", "/kevin/notes/a.md and ~/Documents/x")), [concat!("a path under a home folder: /Users", "/kevin/notes/a.md"), "a path under a home folder: ~/Documents/x"]);
        assert_eq!(whats(concat!("file:///Users", "/kevin and (/home/kevin/x) and \"C:\\Users\\kevin\\x\"")), [concat!("a path under a home folder: /Users", "/kevin"), "a path under a home folder: /home/kevin/x", "a path under a home folder: C:\\Users\\kevin\\x"]);
        for text in [concat!("docs/Users", "/guide.md"), "example.com/home/page", "/Users", "/usr/local/bin", "a ~ b", "x~/y", "C:\\Windows\\x", "about 5~/10"] { assert_eq!(whats(text), Vec::<String>::new(), "{text}"); }
        // An email address, and the words "Manager-only".
        assert_eq!(whats("mail first.last+tag@example.co.uk."), ["an email address: first.last+tag@example.co.uk"]);
        assert_eq!(whats("a Manager-only note, MANAGER-ONLY, manager\u{2011}only"), ["the words \"Manager-only\""; 3]);
        for text in ["an email address", "@team-rules.md", "user@host", "the manager only approves", "manager, only"] { assert_eq!(whats(text), Vec::<String>::new(), "{text}"); }
    }

    #[test]
    fn a_clean_playbook_gives_a_kit_of_its_own_files_byte_for_byte() {
        let (dir, ws) = full("kit", |playbook| {
            // A skill's other files go with it; hidden files and what the page does not read stay behind.
            fs::write(playbook.join("skills/handoff-note/example.md"), "An example.\n").unwrap();
            fs::create_dir_all(playbook.join("skills/handoff-note/templates")).unwrap();
            fs::write(playbook.join("skills/handoff-note/templates/note.md"), "# Handoff\r\n\r\nCRLF and no newline at the end").unwrap();
            fs::write(playbook.join("skills/handoff-note/.DS_Store"), [0u8, 1, 2]).unwrap();
            fs::write(playbook.join("README.md"), "Not part of a kit.\n").unwrap();
            fs::write(playbook.join("hooks/notes.txt"), "Not a guardrail.\n").unwrap();
            fs::create_dir_all(playbook.join("skills/no-skill-file")).unwrap();
            fs::write(playbook.join("skills/no-skill-file/notes.md"), "Not a skill.\n").unwrap();
            fs::create_dir_all(playbook.join("extras")).unwrap();
            fs::write(playbook.join("extras/more.md"), "Not read.\n").unwrap();
        });
        assert_eq!(load_playbook(&ws, || Ok(None)).unwrap()["exportCheck"], json!({ "ready": true, "findings": [] }));
        let kit = kit(&ws).unwrap().expect("ready");
        assert_eq!((kit.version.as_str(), kit.folder.as_str()), ("1.2.0", "team-playbook-1.2.0"));
        assert_eq!(kit.files.iter().map(|f| f.path.as_str()).collect::<Vec<_>>(), [
            ".claude-plugin/plugin.json", ".claude-plugin/marketplace.json", "README.md", "CHANGELOG.md", "rules.md",
            "skills/decision-record/SKILL.md", "skills/handoff-note/SKILL.md", "skills/handoff-note/example.md", "skills/handoff-note/templates/note.md",
            "agents/release-notes.md", "hooks/block-force-push.sh", "hooks/keep-secrets-out.sh", "hooks/hooks.json", "settings-hooks.json",
        ]);
        // Each file from playbook/ is that file's bytes, under the same path; the rest are written by the app.
        let made = [".claude-plugin/plugin.json", ".claude-plugin/marketplace.json", "README.md", "hooks/hooks.json", "settings-hooks.json"];
        for f in &kit.files {
            match &f.from {
                Some(from) => {
                    assert_eq!(from, &format!("playbook/{}", f.path));
                    assert_eq!(f.bytes, fs::read(dir.join(from)).unwrap(), "{from}");
                }
                None => assert!(made.contains(&f.path.as_str()), "{}", f.path),
            }
        }
        assert_eq!(kit.files.iter().filter(|f| f.from.is_none()).count(), made.len());
        assert_eq!((kit.rules, kit.skills.join(","), kit.agents.join(","), kit.guardrails.join(",")),
            (Some(4), "decision-record,handoff-note".into(), "release-notes".into(), "block-force-push.sh,keep-secrets-out.sh".into()));
        assert_eq!(kit.holds(), "4 standing rules, 2 skills, 1 agent and 2 guardrails");

        let text = |path: &str| String::from_utf8(kit.files.iter().find(|f| f.path == path).unwrap().bytes.clone()).unwrap();
        let parsed = |path: &str| serde_json::from_str::<Value>(&text(path)).unwrap();
        assert_eq!(parsed(".claude-plugin/plugin.json"), json!({ "name": "team-playbook", "version": "1.2.0",
            "description": "The team playbook, version 1.2.0: the skills, agents and guardrails a team shares." }));
        let marketplace = parsed(".claude-plugin/marketplace.json");
        assert_eq!((&marketplace["name"], &marketplace["plugins"][0]["name"], &marketplace["plugins"][0]["source"]), (&json!("team-playbook-kit"), &json!("team-playbook"), &json!("./")));
        assert_eq!(parsed("hooks/hooks.json"), json!({ "hooks": { "PreToolUse": [
            { "matcher": "Bash", "hooks": [{ "type": "command", "command": "sh \"${CLAUDE_PLUGIN_ROOT}/hooks/block-force-push.sh\"" }] },
            { "matcher": "Read", "hooks": [{ "type": "command", "command": "sh \"${CLAUDE_PLUGIN_ROOT}/hooks/keep-secrets-out.sh\"" }] },
        ] } }));
        assert_eq!(parsed("settings-hooks.json"), json!({ "hooks": { "PreToolUse": [
            { "matcher": "Bash", "hooks": [{ "type": "command", "command": "sh \"$CLAUDE_PROJECT_DIR/.claude/hooks/block-force-push.sh\"" }] },
            { "matcher": "Read", "hooks": [{ "type": "command", "command": "sh \"$CLAUDE_PROJECT_DIR/.claude/hooks/keep-secrets-out.sh\"" }] },
        ] } }));

        // The README: the version, what is inside, both routes, the rules' @ line, each guardrail, and what an install leaves.
        let readme = text("README.md");
        for part in ["# Team playbook 1.2.0\n", "Version 1.2.0, dated 2026-10-01.", "## What is inside", "## Route 1: install it as a plugin", "## Route 2: copy the files",
            "## The standing rules", "## The guardrails", "`skills/`: 2 skills: `decision-record` and `handoff-note`.", "`agents/`: 1 agent: `release-notes`.",
            "\n   ```\n   claude plugin marketplace add \"<this folder>\" --scope project\n   ```\n", "\n   claude plugin install team-playbook@team-playbook-kit --scope project\n",
            "claude plugin uninstall team-playbook@team-playbook-kit --scope project", "claude plugin marketplace remove team-playbook-kit",
            // 0.5.0 step 3: under Route 1, what to do for a project shared in a repository.
            "\n\nThe install writes this folder's path on your computer into the project's `.claude/settings.json`, and that path\nmeans nothing on anyone else's computer. So for a project that is shared in a repository, use Route 2. Or keep\nthis kit in a git repository of its own and, in step 3, give that repository's address in place of this folder's\npath.\n\nTo remove the plugin, in the project's folder:\n",
            "each skill and agent is prefixed `team-playbook:`", "`team-playbook:decision-record` and `team-playbook:handoff-note`", "`team-playbook:release-notes`",
            "Copy `rules.md` into the project's top folder, under the name `team-rules.md`.", "\n   ```\n   @team-rules.md\n   ```\n", "`~/.claude/plugins/installed_plugins.json`",
            "`~/.claude/plugins/known_marketplaces.json`", "`~/.claude/plugins/cache/team-playbook-kit/`", "even with `--scope project`",
            "- `block-force-push.sh`, before the Bash tool.\n  Blocks: `git push --force` and `git push -f`, on any branch.\n  Purpose: Keep the shared history as it is.\n",
            "- `keep-secrets-out.sh`, before the Read tool.\n  Blocks: Reading `.env` files and anything under `secrets/`.\n", "To remove a guardrail:",
            "copy `settings-hooks.json` there", "`/decision-record` and `/handoff-note`"] {
            assert!(readme.contains(part), "the README has {part:?}:\n{readme}");
        }
        // That paragraph is under Route 1, before Route 2.
        let (route1, route2) = (readme.find("## Route 1: install it as a plugin").unwrap(), readme.find("## Route 2: copy the files").unwrap());
        let shared = readme.find("So for a project that is shared in a repository, use Route 2.").unwrap();
        assert!(route1 < shared && shared < route2);
        // The check, as the app's check mode and hook ask for it: nothing found, and the files an export carries are the
        // kit's own, each by its path in the workspace.
        let checked = check(&ws).unwrap().expect("a playbook");
        assert_eq!(checked.findings, []);
        assert_eq!(checked.carried, kit.files.iter().filter_map(|f| f.from.clone()).collect::<Vec<_>>());
        // It says nothing about this computer: no path of the workspace, and no name from people.md.
        assert!(!readme.contains(&*dir.to_string_lossy()) && !readme.contains("Kevin") && !readme.contains("Dana"), "{readme}");
        for f in &kit.files { assert!(!String::from_utf8_lossy(&f.bytes).contains("mc-core-playbook"), "{}", f.path); }
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_kit_for_a_playbook_with_only_rules_has_no_hooks_files_and_says_nothing_of_them() {
        let (dir, ws) = full("only-rules", |playbook| {
            for folder in ["skills", "agents", "hooks"] { fs::remove_dir_all(playbook.join(folder)).unwrap(); }
        });
        let kit = kit(&ws).unwrap().expect("ready");
        assert_eq!(kit.files.iter().map(|f| f.path.as_str()).collect::<Vec<_>>(), [".claude-plugin/plugin.json", ".claude-plugin/marketplace.json", "README.md", "CHANGELOG.md", "rules.md"]);
        assert_eq!(kit.holds(), "4 standing rules, 0 skills, 0 agents and 0 guardrails");
        let readme = String::from_utf8(kit.files[2].bytes.clone()).unwrap();
        assert!(readme.contains("## The standing rules") && readme.contains("\n1. Add the standing rules: follow"), "{readme}");
        for absent in ["## The guardrails", "`hooks/`", "`skills/`", "`agents/`", "settings-hooks.json", "prefixed", "Copy each"] { assert!(!readme.contains(absent), "{absent}:\n{readme}"); }
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn every_kind_of_finding_blocks_the_kit() {
        let cases: Vec<(&str, Box<dyn Fn(&Path)>, Vec<&str>)> = vec![
            ("could-not-read", Box::new(|p| fs::write(p.join("agents/release-notes.md"), "Purpose:\nSources: x\nLast reviewed: 2026-10-01\n\n1. One.\n").unwrap()),
                vec!["playbook/agents/release-notes.md: \"Purpose:\" line could not read"]),
            ("no-tool", Box::new(|p| fs::write(p.join("hooks/x.sh"), "#!/bin/sh\n# Purpose: p\n# Blocks: b\n# Last reviewed: 2026-10-01\nexit 0\n").unwrap()),
                vec!["playbook/hooks/x.sh: \"Tool:\" line could not read"]),
            ("bad-tool", Box::new(|p| fs::write(p.join("hooks/x.sh"), "#!/bin/sh\n# Purpose: p\n# Blocks: b\n# Tool: Bash and Read\n# Last reviewed: 2026-10-01\nexit 0\n").unwrap()),
                vec!["playbook/hooks/x.sh: \"Tool:\" line could not read (\"Bash and Read\"): it takes a tool's name, such as Bash, or several with \"|\" between them"]),
            ("not-text", Box::new(|p| fs::write(p.join("skills/handoff-note/logo.png"), [0x89u8, b'P', b'N', b'G', 0, 1, 2, 0xff]).unwrap()),
                vec!["playbook/skills/handoff-note/logo.png: is not text"]),
            ("nul", Box::new(|p| fs::write(p.join("skills/handoff-note/data.md"), "text with a NUL\0 in it\n").unwrap()),
                vec!["playbook/skills/handoff-note/data.md: is not text"]),
            ("no-changelog", Box::new(|p| fs::remove_file(p.join("CHANGELOG.md")).unwrap()),
                vec!["playbook/CHANGELOG.md: not found, so the playbook has no version"]),
            ("no-version", Box::new(|p| fs::write(p.join("CHANGELOG.md"), "# Changelog\n\nNothing yet.\n").unwrap()),
                vec!["playbook/CHANGELOG.md: newest entry could not read: no \"## <version> · <date>\" heading found"]),
            ("version-is-a-path", Box::new(|p| fs::write(p.join("CHANGELOG.md"), "## ../../outside · 2026-10-01\n").unwrap()),
                vec!["playbook/CHANGELOG.md: the version \"../../outside\" can't name the kit's folder: a version is letters, digits, \".\", \"-\", \"_\" and \"+\" only"]),
            ("a-name", Box::new(|p| fs::write(p.join("rules.md"), "Purpose: p\nLast reviewed: 2026-10-01\n\n1. Ask dana before a release.\n2. Kevin Collins signs off.\n").unwrap()),
                vec!["playbook/rules.md:4: the name \"Dana\", from people.md", "playbook/rules.md:5: the name \"Kevin Collins\", from people.md", "playbook/rules.md:5: the name \"Kevin\", from people.md"]),
            ("a-name-in-a-file-name", Box::new(|p| fs::write(p.join("skills/handoff-note/for-dana.md"), "Notes.\n").unwrap()),
                vec!["playbook/skills/handoff-note/for-dana.md: in the file's name: the name \"Dana\", from people.md"]),
            ("a-home-path", Box::new(|p| fs::write(p.join("skills/handoff-note/where.md"), concat!("Line one.\nSave it in /Users", "/someone/handoffs or ~/handoffs.\nOn Windows, C:\\Users\\someone\\handoffs.\n")).unwrap()),
                vec![concat!("playbook/skills/handoff-note/where.md:2: a path under a home folder: /Users", "/someone/handoffs"), "playbook/skills/handoff-note/where.md:2: a path under a home folder: ~/handoffs",
                    "playbook/skills/handoff-note/where.md:3: a path under a home folder: C:\\Users\\someone\\handoffs"]),
            ("an-email", Box::new(|p| { let f = p.join("hooks/block-force-push.sh"); fs::write(&f, fs::read_to_string(&f).unwrap() + "# Questions: release-team@example.com\n").unwrap(); }),
                vec!["playbook/hooks/block-force-push.sh:15: an email address: release-team@example.com"]),
            ("manager-only", Box::new(|p| { let f = p.join("CHANGELOG.md"); fs::write(&f, fs::read_to_string(&f).unwrap() + "- Copied from a manager-only note.\n").unwrap(); }),
                vec!["playbook/CHANGELOG.md:15: the words \"Manager-only\""]),
            ("a-script-name", Box::new(|p| fs::rename(p.join("hooks/block-force-push.sh"), p.join("hooks/block $(push).sh")).unwrap()),
                vec!["playbook/hooks/block $(push).sh: its name can't be written into a guardrail's command: a script's name is letters, digits, \".\", \"-\" and \"_\" only"]),
        ];
        for (name, change, expected) in cases {
            let (dir, ws) = full(name, |p| change(p));
            assert_eq!(found(&ws), expected, "{name}");
            fs::remove_dir_all(&dir).unwrap();
        }
    }

    #[test]
    fn people_md_that_could_not_be_read_blocks_since_its_names_cant_be_looked_for() {
        let (dir, ws) = full("people", |_| {});
        fs::write(dir.join("people.md"), "# People\n\nNo table here.\n").unwrap();
        assert_eq!(found(&ws), ["people.md: the table could not read, so its names can't be looked for"]);
        // With no people.md there are no names to look for, and that is not a finding.
        fs::remove_file(dir.join("people.md")).unwrap();
        assert!(kit(&ws).unwrap().is_ok());
        fs::remove_dir_all(&dir).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn a_link_is_reported_never_read_and_blocks_the_kit() {
        use std::os::unix::fs::symlink;
        let outside = scratch("link-outside");
        fs::write(outside.join("secret.md"), "Purpose: Zanzibar-outside\nLast reviewed: 2026-10-01\n\n1. Quillfeather-outside.\n").unwrap();
        let (dir, ws) = full("links", |playbook| {
            let root = playbook.parent().unwrap();
            fs::create_dir_all(root.join("meeting-notes")).unwrap();
            fs::write(root.join("meeting-notes/2026-10-01_kevin-dana_1on1.md"), "---\nname: leaked\n---\nPurpose: Xylophone-notes\n").unwrap();
            // rules.md is a link to people.md; a skill is a link to meeting-notes/; an agent is a link to a file outside.
            fs::remove_file(playbook.join("rules.md")).unwrap();
            symlink(root.join("people.md"), playbook.join("rules.md")).unwrap();
            symlink(root.join("meeting-notes"), playbook.join("skills/notes")).unwrap();
            symlink(outside.join("secret.md"), playbook.join("agents/secret.md")).unwrap();
            // A link inside a skill's folder, one that points nowhere, and one in a folder the page never reads.
            symlink(root.join("people.md"), playbook.join("skills/handoff-note/people.md")).unwrap();
            symlink(root.join("nowhere"), playbook.join("hooks/gone.sh")).unwrap();
            fs::create_dir_all(playbook.join("extras")).unwrap();
            symlink(root.join("meeting-notes"), playbook.join("extras/notes")).unwrap();
        });
        let links = ["playbook/agents/secret.md", "playbook/extras/notes", "playbook/hooks/gone.sh", "playbook/rules.md", "playbook/skills/handoff-note/people.md", "playbook/skills/notes"];
        assert_eq!(found(&ws), links.map(|l| format!("{l}: is a link, not a file")));
        let view = load_playbook(&ws, || Ok(None)).unwrap();
        assert_eq!(view["warnings"], json!(links.map(|l| json!({ "file": l, "message": "is a link, not a file" }))));
        // No card is made from a link, and nothing behind one is in the answer.
        let files: Vec<&str> = view["cards"].as_array().unwrap().iter().map(|c| c["file"].as_str().unwrap()).collect();
        assert_eq!(files, ["playbook/skills/decision-record/SKILL.md", "playbook/skills/handoff-note/SKILL.md", "playbook/agents/release-notes.md",
            "playbook/hooks/block-force-push.sh", "playbook/hooks/keep-secrets-out.sh"]);
        let answer = view.to_string();
        for leaked in ["Zanzibar", "Quillfeather", "Xylophone", "Whitfield", "SRE Manager", "leaked"] { assert!(!answer.contains(leaked), "{leaked}"); }

        // playbook/ itself as a link: a playbook none of which is read.
        let moved = dir.join("the-real-playbook");
        fs::rename(dir.join("playbook"), &moved).unwrap();
        symlink(&moved, dir.join("playbook")).unwrap();
        assert_eq!(found(&ws), ["playbook: is a link, not a file"]);
        let view = load_playbook(&ws, || Ok(None)).unwrap();
        assert_eq!((&view["found"], view["cards"].as_array().unwrap().len(), &view["version"]), (&json!(true), 0, &Value::Null));
        fs::remove_dir_all(&dir).unwrap();
        fs::remove_dir_all(&outside).unwrap();
    }

    #[test]
    fn a_name_inside_a_file_never_chooses_where_it_goes_in_the_kit() {
        let (dir, ws) = full("names", |playbook| {
            fs::write(playbook.join("skills/handoff-note/SKILL.md"), "---\nname: ../../../outside\ndescription: d\n---\nPurpose: p\nSources: s\nLast reviewed: 2026-10-01\n\n1. One.\n").unwrap();
            fs::write(playbook.join("agents/release-notes.md"), "---\nname: /etc/agent\n---\nPurpose: p\nSources: s\nLast reviewed: 2026-10-01\n\n1. One.\n").unwrap();
        });
        let kit = kit(&ws).unwrap().expect("ready");
        for f in &kit.files {
            assert!(!f.path.starts_with('/') && f.path.split('/').all(|part| !part.is_empty() && part != ".." && part != "."), "{}", f.path);
            if let Some(from) = &f.from { assert_eq!(from, &format!("playbook/{}", f.path)); }
        }
        assert_eq!((kit.skills.join(","), kit.agents.join(",")), ("decision-record,handoff-note".into(), "release-notes".into()));
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn only_a_plain_version_and_a_plain_script_name_go_into_a_kit() {
        for v in ["1.2.0", "v3", "2026.11", "1.0.0-beta+build_2"] { assert!(version_names_a_folder(v), "{v}"); }
        for v in ["", "..", "../x", "a/b", "a\\b", ".hidden", "-x", "1.0 beta", "1.0\n", &"9".repeat(65)] { assert!(!version_names_a_folder(v), "{v:?}"); }
        for f in ["block-force-push.sh", "a_b.2.sh", "A.sh"] { assert!(names_a_script(f), "{f}"); }
        for f in ["a b.sh", "a\"b.sh", "$(x).sh", "a;b.sh", ".hidden.sh", "-x.sh", "a.sh\n", "a.bash", "é.sh"] { assert!(!names_a_script(f), "{f:?}"); }
    }
}
