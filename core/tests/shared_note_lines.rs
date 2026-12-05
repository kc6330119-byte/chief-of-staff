// 0.6.0: a shared note may have one opening line, a paragraph between its four header lines and "## What we covered",
// and one closing line, a paragraph after "## Your goals". These tests hold the check, the note's own page (View) and
// the content handed over for Copy to both paragraphs. They use only what the core offers the app; the check itself
// (core/src/shared.rs) has no rule about where a note's text stands and was not changed for this.
use std::fs;
use std::path::{Path, PathBuf};

use chief_of_staff_core::paths::Workspace;
use chief_of_staff_core::shared::{check, copy, note_page, SharedNote};

const NOTE: &str = "2026-11-03_morgan-priya_1on1.md";
const SOURCE_LINE: &str = "**Source:** meeting-notes/2026-11-03_morgan-priya_1on1.md\n";
const OPENING: &str = "On the sweep, I said: \"What would you try first, if it were yours?\" Your next one is A-261103-1, the daily refund sweep.";
const CLOSING: &str = "See you in two weeks.";

fn copy_dir(from: &Path, to: &Path) {
    fs::create_dir_all(to).unwrap();
    for entry in fs::read_dir(from).unwrap() {
        let entry = entry.unwrap();
        let target = to.join(entry.file_name());
        if entry.file_type().unwrap().is_dir() { copy_dir(&entry.path(), &target); } else { fs::copy(entry.path(), target).unwrap(); }
    }
}

/// A scratch copy of the rules fixture whose ready note is rewritten by `change`.
fn with_note(name: &str, change: impl Fn(&str) -> String) -> (PathBuf, Workspace, String) {
    let dir = std::env::temp_dir().join(format!("mc-core-note-lines-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    copy_dir(&Path::new(env!("CARGO_MANIFEST_DIR")).join("../test/fixtures/shared-rules"), &dir);
    let file = dir.join("shared").join(NOTE);
    let text = change(&fs::read_to_string(&file).unwrap());
    fs::write(&file, &text).unwrap();
    let ws = Workspace::new(&dir).with_today("2026-11-10");
    (dir, ws, text)
}

/// The fixture's note with an opening line under its header and a closing line after Your goals.
fn with_both(opening: &str, closing: &str) -> impl Fn(&str) -> String + use<> {
    let (opening, closing) = (opening.to_string(), closing.to_string());
    move |text: &str| {
        assert!(text.contains(&format!("{SOURCE_LINE}\n## What we covered\n")) && text.ends_with("directly.\n"), "{text}");
        format!("{}\n{closing}\n", text.replace(&format!("{SOURCE_LINE}\n## What we covered\n"), &format!("{SOURCE_LINE}\n{opening}\n\n## What we covered\n")))
    }
}

fn found(note: &SharedNote) -> Vec<String> {
    note.findings.iter().map(|f| format!("line {}: {} | {}", f.line.unwrap_or(0), f.found, f.quote.clone().unwrap_or_default())).collect()
}

#[test]
fn a_note_with_an_opening_line_and_a_closing_line_is_read_and_is_ready() {
    let (dir, ws, text) = with_note("ready", with_both(OPENING, CLOSING));
    let lines: Vec<&str> = text.split('\n').collect();
    assert_eq!((lines[7], lines[9]), (OPENING, "## What we covered"));
    assert_eq!(&lines[lines.len() - 3..], ["", CLOSING, ""]);
    let note = check(&ws, NOTE).unwrap().unwrap();
    // The header is still read, with a paragraph between it and the first heading.
    assert_eq!((note.for_person.as_deref(), note.source.as_deref()), (Some("Priya Nair"), Some("meeting-notes/2026-11-03_morgan-priya_1on1.md")));
    assert_eq!(found(&note), Vec::<String>::new());
    assert!(note.ready());
    fs::remove_dir_all(&dir).unwrap();
}

#[test]
fn the_check_reads_the_opening_line_and_the_closing_line_as_it_reads_every_other_line() {
    // Each thing the check looks for, put in the opening line and again in the closing line.
    let insight = "Morgan tends to leave requests to other teams open ended";
    let cases: [(&str, String, &str); 5] = [
        ("words", format!("You said {insight}."), "10 words in a row that also stand in the source summary's Other Insights section: \"Morgan tends to leave requests to other teams open ended\""),
        ("manager-only", "Manager-only: keep this one.".to_string(), "the words \"Manager-only\""),
        ("suggested", "Write the refund macro (suggested).".to_string(), "the mark \"(suggested)\""),
        ("id", "Your next one is A-261199-9.".to_string(), "the action item ID A-261199-9: no summary defines it"),
        ("email", "Write to priya.nair@example.com.".to_string(), "an email address"),
    ];
    for (name, line, what) in &cases {
        let (dir, ws, text) = with_note(&format!("opening-{name}"), with_both(line, CLOSING));
        let note = check(&ws, NOTE).unwrap().unwrap();
        let got = found(&note);
        assert_eq!(got.len(), 1, "{name}: {got:?}");
        assert!(got[0].starts_with(&format!("line 8: {what}")) && got[0].ends_with(&format!(" | {line}")), "{name}: {got:?}");
        assert_eq!(text.split('\n').nth(7), Some(line.as_str()));
        fs::remove_dir_all(&dir).unwrap();

        let (dir, ws, text) = with_note(&format!("closing-{name}"), with_both(OPENING, line));
        let last = text.split('\n').count() - 1;
        let note = check(&ws, NOTE).unwrap().unwrap();
        let got = found(&note);
        assert_eq!(got.len(), 1, "{name}: {got:?}");
        assert!(got[0].starts_with(&format!("line {last}: {what}")) && got[0].ends_with(&format!(" | {line}")), "{name}: {got:?}");
        // While the check finds anything, nothing is handed over for copying.
        assert!(matches!(copy(&ws, NOTE).unwrap(), Some(Err(findings)) if findings.len() == 1));
        fs::remove_dir_all(&dir).unwrap();
    }
}

#[test]
fn a_colleague_named_in_either_line_is_counted_with_the_lines_that_name_them() {
    // Tomas was not in the meeting: the note names him on two lines already.
    let (dir, ws, _) = with_note("colleague-before", |t| t.to_string());
    let before = check(&ws, NOTE).unwrap().unwrap().colleagues.iter().find(|c| c.name.starts_with("Tomas")).map(|c| c.lines).unwrap();
    fs::remove_dir_all(&dir).unwrap();
    let (dir, ws, _) = with_note("colleague", with_both("Your next one is the sweep with Tomas.", "Tomas joins us in two weeks."));
    let note = check(&ws, NOTE).unwrap().unwrap();
    assert!(note.ready(), "{:?}", found(&note));
    assert_eq!(note.colleagues.iter().find(|c| c.name.starts_with("Tomas")).map(|c| c.lines), Some(before + 2));
    fs::remove_dir_all(&dir).unwrap();
}

#[test]
fn the_notes_own_page_draws_the_opening_line_before_the_first_heading_and_the_closing_line_last() {
    let (dir, ws, _) = with_note("page", with_both(OPENING, CLOSING));
    let page = note_page(&ws, NOTE).unwrap();
    assert_eq!(page["ready"], true);
    let html = page["html"].as_str().unwrap();
    let opening = "<p>On the sweep, I said: &quot;What would you try first, if it were yours?&quot; Your next one is A-261103-1, the daily refund sweep.</p>\n<h2>What we covered</h2>";
    assert!(html.contains(opening), "{html}");
    // The header lines are still a paragraph of their own, above it, each on its own line.
    let header = &html[..html.find("<p>On the sweep").unwrap()];
    assert!(header.starts_with("<h1>") && header.contains("<strong>For:</strong> Priya Nair") && header.trim_end().ends_with("</p>"), "{header}");
    assert_eq!(header.matches("<p>").count(), 1, "{header}");
    assert_eq!(header.matches("<strong>").count(), 4, "{header}");
    // The closing line is a paragraph after the last section's list, and the last thing on the page.
    assert!(html.ends_with("directly.</li>\n</ul>\n<p>See you in two weeks.</p>\n"), "{html}");
    assert_eq!(html.matches("<h2>").count(), 5);
    fs::remove_dir_all(&dir).unwrap();
}

#[test]
fn copy_hands_over_both_lines_in_both_forms_and_still_leaves_out_only_the_source_line() {
    let (dir, ws, text) = with_note("copy", with_both(OPENING, CLOSING));
    let copied = copy(&ws, NOTE).unwrap().unwrap().unwrap();
    // The Markdown: the file, byte for byte, without its Source line.
    assert_eq!(text.matches(SOURCE_LINE).count(), 1);
    assert_eq!(copied.markdown, text.replace(SOURCE_LINE, ""));
    assert!(copied.markdown.contains(&format!("**Meeting:** November 3, 2026\n\n{OPENING}\n\n## What we covered\n")), "{}", copied.markdown);
    assert!(copied.markdown.ends_with(&format!("directly.\n\n{CLOSING}\n")), "{}", copied.markdown);
    // The formatted text: the same two paragraphs, in the same places.
    assert!(copied.html.starts_with("<meta charset=\"utf-8\"><h1>"), "{}", copied.html);
    assert!(copied.html.contains("if it were yours?&quot; Your next one is A-261103-1, the daily refund sweep.</p>\n<h2>What we covered</h2>"), "{}", copied.html);
    assert!(copied.html.ends_with("</ul>\n<p>See you in two weeks.</p>\n"), "{}", copied.html);
    assert!(!copied.html.contains("Source") && !copied.html.contains("meeting-notes/"), "{}", copied.html);
    fs::remove_dir_all(&dir).unwrap();
}

#[test]
fn an_opening_line_that_starts_like_a_header_line_does_not_replace_the_header_or_leave_the_copy() {
    // "Source:" and "For:" at the start of the opening paragraph: the header's own lines, above, are the ones read,
    // and Copy takes out the header's Source line and no other.
    let opening = "Source: the pager log. For: the sweep, I said thank you.";
    let (dir, ws, text) = with_note("header-like", with_both(opening, CLOSING));
    let note = check(&ws, NOTE).unwrap().unwrap();
    assert_eq!((note.for_person.as_deref(), note.source.as_deref()), (Some("Priya Nair"), Some("meeting-notes/2026-11-03_morgan-priya_1on1.md")));
    assert!(note.ready(), "{:?}", found(&note));
    let copied = copy(&ws, NOTE).unwrap().unwrap().unwrap();
    assert_eq!(copied.markdown, text.replace(SOURCE_LINE, ""));
    assert!(copied.markdown.contains(opening) && copied.html.contains("<p>Source: the pager log."), "{}", copied.html);
    fs::remove_dir_all(&dir).unwrap();
}

#[test]
fn a_line_written_without_the_empty_line_above_it_is_still_checked_but_is_drawn_as_part_of_what_is_above() {
    // The skill asks for an empty line before and after each of the two lines. Without one, Markdown reads the line
    // as carrying on what is above it: the header's paragraph, or the last goal's item. The check still reads every
    // word of it; View and Copy draw it there, not as a paragraph of its own.
    let (dir, ws, _) = with_note("no-gap", |text| {
        format!("{}{CLOSING}\n", text.replace(&format!("{SOURCE_LINE}\n"), &format!("{SOURCE_LINE}Manager-only: keep this one.\n\n")))
    });
    let note = check(&ws, NOTE).unwrap().unwrap();
    assert_eq!(found(&note), ["line 7: the words \"Manager-only\" | Manager-only: keep this one."]);
    let page = note_page(&ws, NOTE).unwrap();
    let html = page["html"].as_str().unwrap();
    assert!(!html.contains("<p>Manager-only") && html.contains("Manager-only: keep this one.</p>\n<h2>What we covered</h2>"), "{html}");
    assert!(!html.contains("<p>See you in two weeks.</p>") && html.trim_end().ends_with("See you in two weeks.</li>\n</ul>"), "{html}");
    fs::remove_dir_all(&dir).unwrap();
}
