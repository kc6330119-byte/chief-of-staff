// CLAUDE.md (the coach), .claude/agents/*.md and .claude/skills/*/SKILL.md for the read-only Agents page.
use std::sync::LazyLock;

use serde_json::{json, Value};

use crate::markdown::{render_inline, split_lines};
use crate::meetings::{days_between, parse_dates, COULD_NOT_READ};
use crate::paths::Workspace;
use crate::{js, Error, Warning};

const AGENTS_DIR: &str = ".claude/agents";
const SKILLS_DIR: &str = ".claude/skills";
pub const REVIEW_AFTER_DAYS: i64 = 30;

/// "negotiation-prep" -> "Negotiation prep", the form books.json uses in "used_by".
pub fn display_name(name: &str) -> String {
    static SEP: LazyLock<regex::Regex> = LazyLock::new(|| js::re("[-_]+", ""));
    let spaced = SEP.replace_all(name, " ");
    let s = js::trim(&spaced);
    let mut chars = s.chars();
    match chars.next() {
        Some(first) => first.to_uppercase().chain(chars).collect(),
        None => String::new(),
    }
}

pub(crate) struct Frontmatter<'a> {
    meta: Vec<(String, String)>,
    pub(crate) body: &'a str,
}

impl Frontmatter<'_> {
    fn get(&self, key: &str) -> Option<&str> {
        self.meta.iter().rev().find(|(k, _)| k == key).map(|(_, v)| v.as_str())
    }
}

pub(crate) fn split_frontmatter(src: &str) -> Frontmatter<'_> {
    static FM: LazyLock<regex::Regex> = LazyLock::new(|| js::re(r"^---\r?\n([\s\S]*?)\r?\n---\r?\n?", ""));
    static KV: LazyLock<regex::Regex> = LazyLock::new(|| js::re(r"^([\w-]+):\s*(.*)$", ""));
    static QUOTES: LazyLock<regex::Regex> = LazyLock::new(|| js::re(r#"^["']|["']$"#, ""));
    let Some(m) = FM.captures(src) else { return Frontmatter { meta: Vec::new(), body: src } };
    let mut meta = Vec::new();
    for line in split_lines(&m[1]) {
        if let Some(kv) = KV.captures(line) {
            meta.push((kv[1].to_string(), QUOTES.replace_all(js::trim(&kv[2]), "").into_owned()));
        }
    }
    Frontmatter { meta, body: &src[m.get(0).unwrap().end()..] }
}

/// A "Label: value" line's value, read from that line alone, on the first line that has the label: None when no line
/// has it, and empty when the label has nothing after it. The next line is never taken as its value.
pub(crate) fn label_value(text: &str, label: &str) -> Option<String> {
    let re = js::re(&format!(r"^\**{}:\**[ \t]*(.*)$", regex::escape(label)), "i");
    split_lines(text).iter().find_map(|l| re.captures(l).map(|c| js::trim(&c[1]).to_string()))
}

pub(crate) fn parse_reviewed(value: Option<&str>) -> Option<String> {
    static ISO: LazyLock<regex::Regex> = LazyLock::new(|| js::re(r"^(\d{4})-(\d{2})-(\d{2})$", ""));
    static YEAR: LazyLock<regex::Regex> = LazyLock::new(|| js::re(r"\b\d{4}\b", ""));
    let value = value.filter(|v| !v.is_empty())?;
    if ISO.is_match(value) { return js::is_real_date(value).then(|| value.to_string()); }
    let written = parse_dates(value, "9999-12-31");
    if YEAR.is_match(value) && written.len() == 1 { written.into_iter().next() } else { None }
}

// The numbered rules: top-level "1." items, with wrapped lines joined. The line or heading just before
// the first item is kept as a caption ("When I give you a plan or a draft:").
pub(crate) fn parse_rules(body: &str) -> (Option<String>, Vec<String>) {
    static ITEM: LazyLock<regex::Regex> = LazyLock::new(|| js::re(r"^(\d+)\.\s+(.*)$", ""));
    static WRAPPED: LazyLock<regex::Regex> = LazyLock::new(|| js::re(r"^\s{2,}\S", ""));
    static HASHES: LazyLock<regex::Regex> = LazyLock::new(|| js::re(r"^#+\s*", ""));
    let lines = split_lines(body);
    let mut rules: Vec<String> = Vec::new();
    let mut caption = None;
    let mut current = false;
    for (i, line) in lines.iter().enumerate() {
        if let Some(item) = ITEM.captures(line) {
            if rules.is_empty() {
                if let Some(prev) = lines[..i].iter().rev().find(|l| !js::trim(l).is_empty()) {
                    caption = Some(js::trim(&HASHES.replace(prev, "")).to_string());
                }
            }
            rules.push(item[2].to_string());
            current = true;
        } else if current && WRAPPED.is_match(line) {
            let last = rules.last_mut().unwrap();
            last.push(' ');
            last.push_str(js::trim(line));
        } else if current && !js::trim(line).is_empty() {
            // A second, separate numbered list is not part of the same rule set.
            break;
        }
    }
    (caption, rules)
}

/// One card from a coach, agent or skill file in the workspace.
fn parse_instruction_file(ws: &Workspace, rel: &str, fallback_name: &str, skill: bool, as_of: &As) -> Result<Value, Error> {
    Ok(parse_instruction(rel, &ws.read_text(rel)?, fallback_name, skill, as_of))
}

/// One card from the text of a coach, agent or skill file. `skill` says the file is a SKILL.md, wherever it is kept:
/// the Playbook page reads its skills and agents with this too, from text it has read itself.
pub(crate) fn parse_instruction(rel: &str, src: &str, fallback_name: &str, skill: bool, as_of: &As) -> Value {
    let mut warnings = Vec::new();
    let mut warn = |message: String| warnings.push(Warning::new(rel, message));
    let fm = split_frontmatter(src);
    let body = fm.body;

    let name = fm.get("name").filter(|n| !n.is_empty()).unwrap_or(fallback_name).to_string();
    if name.is_empty() { warn(format!("name {COULD_NOT_READ}")); }
    // A skill with no "Purpose:" line shows its description, which is what Claude reads to choose it.
    // A label with nothing after it has no value: it counts as missing, and the next line is never taken instead.
    let labelled = |label: &str| label_value(body, label).filter(|v| !v.is_empty());
    let purpose = labelled("Purpose")
        .or_else(|| skill.then(|| fm.get("description")).flatten().filter(|d| !d.is_empty()).map(str::to_string));
    let sources = labelled("Sources");
    let reviewed_raw = labelled("Last reviewed");
    let last_reviewed = parse_reviewed(reviewed_raw.as_deref());
    if purpose.is_none() { warn(format!("\"Purpose:\" line {COULD_NOT_READ}")); }
    if sources.is_none() { warn(format!("\"Sources:\" line {COULD_NOT_READ}")); }
    if last_reviewed.is_none() { warn(reviewed_warning(reviewed_raw.as_deref())); }
    let (caption, rules) = parse_rules(body);
    if rules.is_empty() { warn(format!("rules {COULD_NOT_READ}: no numbered list found")); }

    let days_since = as_of.days_since(last_reviewed.as_deref());
    let tools = fm.get("tools").filter(|t| !t.is_empty());
    json!({
        "file": rel,
        "name": if name.is_empty() { Value::Null } else { json!(display_name(&name)) },
        "id": if name.is_empty() { Value::Null } else { json!(name) },
        "tools": tools,
        "sources": sources,
        "purposeHtml": purpose.as_deref().filter(|p| !p.is_empty()).map(render_inline),
        "sourcesHtml": sources.as_deref().filter(|s| !s.is_empty()).map(render_inline),
        "lastReviewed": last_reviewed,
        "lastReviewedText": reviewed_raw,
        "daysSince": days_since,
        "reviewDue": days_since.is_some_and(|d| d > REVIEW_AFTER_DAYS),
        "rulesCaption": caption,
        "rulesHtml": rules.iter().map(|r| render_inline(r)).collect::<Vec<_>>(),
        "warnings": warnings,
    })
}

/// What a "Last reviewed:" date that could not be read is reported as, with the text as written when there is any.
pub(crate) fn reviewed_warning(raw: Option<&str>) -> String {
    let raw = raw.filter(|r| !r.is_empty()).map(|r| format!(" (\"{r}\")")).unwrap_or_default();
    format!("\"Last reviewed:\" date {COULD_NOT_READ}{raw}")
}

/// The date review age counts to: today, or in the sample its as-of date, where a "Last reviewed" after it is 0 days.
pub(crate) struct As {
    pub(crate) date: String,
    sample: bool,
}

impl As {
    /// Counting to today, or in the sample to `sample_as_of` (meetings::sample_as_of).
    pub(crate) fn new(ws: &Workspace, sample_as_of: Option<&str>) -> As {
        match sample_as_of {
            Some(d) => As { date: d.to_string(), sample: true },
            None => As { date: ws.today(), sample: false },
        }
    }

    fn days(&self, d: i64) -> i64 {
        if self.sample { d.max(0) } else { d }
    }

    /// Days from a "Last reviewed" date to the as-of date; None when the date could not be read.
    pub(crate) fn days_since(&self, last_reviewed: Option<&str>) -> Option<i64> {
        last_reviewed.and_then(|d| days_between(d, &self.date)).map(|d| self.days(d))
    }
}

/// The cards, with review age counted to today, or in the sample to `sample_as_of` (meetings::sample_as_of).
pub fn load_agents(ws: &Workspace, sample_as_of: Option<&str>) -> Result<Value, Error> {
    let as_of = As::new(ws, sample_as_of);
    let mut warnings: Vec<Value> = Vec::new();
    let mut cards = Vec::new();

    if ws.exists("CLAUDE.md")? {
        let mut card = parse_instruction_file(ws, "CLAUDE.md", "Coach", false, &as_of)?;
        card["name"] = json!("Coach");
        card["role"] = json!("coach");
        cards.push(card);
    } else {
        warnings.push(json!({ "file": "CLAUDE.md", "message": "not found" }));
    }

    let files = ws.list_dir(AGENTS_DIR, ".md")?;
    for f in files.iter().flatten() {
        let mut card = parse_instruction_file(ws, &format!("{AGENTS_DIR}/{f}"), f.strip_suffix(".md").unwrap_or(f), false, &as_of)?;
        card["role"] = json!("agent");
        cards.push(card);
    }

    // Each skill is a folder holding SKILL.md; it is run as /<its name>.
    let skills = ws.list_dir(SKILLS_DIR, "")?.unwrap_or_default();
    for dir in &skills {
        let rel = format!("{SKILLS_DIR}/{dir}/SKILL.md");
        if !ws.exists(&rel)? { continue; }
        let mut card = parse_instruction_file(ws, &rel, dir, true, &as_of)?;
        card["role"] = json!("skill");
        card["command"] = card["id"].as_str().map_or(Value::Null, |id| json!(format!("/{id}")));
        cards.push(card);
    }

    for c in &cards { warnings.extend(c["warnings"].as_array().unwrap().iter().cloned()); }
    Ok(json!({
        "cards": cards,
        "agentsFolderFound": files.is_some(),
        "agentsFolder": AGENTS_DIR,
        "skillsFolder": SKILLS_DIR,
        "today": as_of.date,
        "reviewAfterDays": REVIEW_AFTER_DAYS,
        "warnings": warnings,
    }))
}

pub struct AgentSummary {
    pub name: String,
    pub sources_read: bool,
    pub notes_files: Vec<String>,
}

/// What a book's "used_by" can point at: the coach plus each agent, with the notes files each one's
/// Sources line names explicitly (a folder such as "library/" doesn't count as naming a file).
pub fn agent_summaries(ws: &Workspace) -> Result<Vec<AgentSummary>, Error> {
    static NOTES: LazyLock<regex::Regex> = LazyLock::new(|| js::re(r"\blibrary\/[\w.-]+\.md\b", ""));
    // Only the names and Sources are used, so review age counts to today.
    let agents = load_agents(ws, None)?;
    // A skill is not one of the readers a book names.
    Ok(agents["cards"].as_array().unwrap().iter().filter(|c| c["role"] != "skill" && c["name"].as_str().is_some_and(|n| !n.is_empty())).map(|c| {
        let sources = c["sources"].as_str();
        let mut notes_files: Vec<String> = Vec::new();
        for m in NOTES.find_iter(sources.unwrap_or("")) {
            if !notes_files.iter().any(|f| f == m.as_str()) { notes_files.push(m.as_str().to_string()); }
        }
        AgentSummary { name: c["name"].as_str().unwrap().to_string(), sources_read: sources.is_some(), notes_files }
    }).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    // The wider summary reader (0.3.1) is not used here: "Last reviewed" reads what it read before.
    #[test]
    fn a_label_with_nothing_after_it_never_takes_the_next_line() {
        let text = "Purpose:\nBlocks:   \n**Last reviewed:** 2026-11-01\npurpose: second";
        assert_eq!(label_value(text, "Purpose").as_deref(), Some(""));
        assert_eq!(label_value(text, "Blocks").as_deref(), Some(""));
        assert_eq!(label_value(text, "Last reviewed").as_deref(), Some("2026-11-01"));
        assert_eq!(label_value(text, "Sources"), None);
        assert_eq!(label_value("Not the Purpose: x", "Purpose"), None);
        assert_eq!(label_value("**Purpose**: bold, colon outside\r\nSources:\tafter a tab", "Sources").as_deref(), Some("after a tab"));
    }

    // On Agents as on Playbook (0.5.0 step 2): before, "Purpose:" with nothing after it showed the next line as the purpose.
    #[test]
    fn a_card_with_an_empty_label_says_could_not_read() {
        let as_of = As { date: "2026-11-28".into(), sample: false };
        let src = "---\nname: risk-radar\n---\nPurpose:\nSources: `meeting-notes/`\nLast reviewed:\n\n1. One rule.\n";
        let card = parse_instruction(".claude/agents/risk-radar.md", src, "risk-radar", false, &as_of);
        assert_eq!((&card["purposeHtml"], &card["lastReviewed"], &card["lastReviewedText"]), (&Value::Null, &Value::Null, &Value::Null));
        assert_eq!(card["sourcesHtml"], "<code>meeting-notes/</code>");
        let messages: Vec<&str> = card["warnings"].as_array().unwrap().iter().map(|w| w["message"].as_str().unwrap()).collect();
        assert_eq!(messages, ["\"Purpose:\" line could not read", "\"Last reviewed:\" date could not read"]);
        // "Sources:" with nothing after it does not take the "Last reviewed" line.
        let card = parse_instruction("x.md", "Purpose: p\nSources:\nLast reviewed: 2026-11-01\n\n1. One.\n", "x", false, &as_of);
        assert_eq!((&card["sources"], &card["sourcesHtml"], card["lastReviewed"].as_str()), (&Value::Null, &Value::Null, Some("2026-11-01")));
    }

    #[test]
    fn last_reviewed_reads_what_it_read_before() {
        assert_eq!(parse_reviewed(Some("2026-08-13")).as_deref(), Some("2026-08-13"));
        assert_eq!(parse_reviewed(Some("Aug 13, 2026")).as_deref(), Some("2026-08-13"));
        assert_eq!(parse_reviewed(Some("August 13 2026")).as_deref(), Some("2026-08-13"));
        for v in ["13 August 2026", "13 Aug 2026", "2026-08-13 (approx)", "Aug 13", "2026-02-30", "03/08/2026", "Aug 13, 2026 and Sep 1, 2026"] {
            assert_eq!(parse_reviewed(Some(v)), None, "{v}");
        }
    }
}
