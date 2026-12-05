// Hook mode: `chief-of-staff --hook` reads a Claude Code PostToolUse payload as JSON on stdin and checks the summary
// Claude just saved, with the same check as `--check <workspace> --file <summary>` (check.rs). The workspace's
// .claude/settings.json runs it after each Edit or Write. Like the check, it starts no part of Tauri, opens no window
// and no network connection, and writes nothing anywhere.
//
// Exit codes, as Claude Code reads them: 2 when the summary has things that could not be read, with the message for
// Claude on stderr; 0 otherwise. When it checked a summary and nothing could not be read (0.4.3), it says so to Claude:
// PostToolUse JSON on stdout, whose additionalContext Claude Code gives Claude next to the tool's result. A file that
// is not a summary is 0 with nothing said. A payload it can't read, or a summary it can't open, is 0 with one line on
// stderr: the hook never blocks Claude's work.
//
// A save under playbook/ (0.5.0 step 3) gets the team playbook's export check, the one `--check <workspace>
// --playbook` runs: exit 2 with what the check found in the saved file on stderr, for Claude to fix; otherwise exit 0
// and PostToolUse JSON that says the file is ready to export. Two other lines can take that one's place, also with
// exit 0: that an export leaves the file out, for a file under playbook/ that is not one an export carries, and that
// not all of the check could be done, when people.md could not be read for its names. A summary is handled as
// before, and first.
//
// A save of shared/<name>.md in a workspace (0.6.0 step 1) gets the shared notes' check, the one `--check <workspace>
// --file shared/<name>.md` runs: exit 2 with what the check found in the note on stderr, each with the note's own line
// under it, for Claude to fix; otherwise exit 0 and PostToolUse JSON that says the note is ready to share. Either way
// Claude is told which colleagues the note names who were not in the meeting. When notes/notes.json could not be read
// for its notes, the line says that not all of the check could be done, with exit 0. A summary is still handled first.
use std::ffi::OsString;
use std::io::Read;
use std::path::{Component, Path, PathBuf};

use chief_of_staff_core::playbook::Finding;
use serde_json::Value;

use crate::check::{self, File, Outcome};
use crate::workspace::looks_like_workspace;

const MEETINGS_DIR: &str = "meeting-notes";
const PLAYBOOK_DIR: &str = "playbook";
const SHARED_DIR: &str = "shared";

/// Whether the arguments ask for the hook.
pub fn wanted(args: &[OsString]) -> bool {
    args.iter().any(|a| a == "--hook")
}

/// Reads the payload from stdin and runs the hook.
pub fn run_stdin(args: &[OsString]) -> Outcome {
    let mut input = String::new();
    if let Err(e) = std::io::stdin().read_to_string(&mut input) {
        return passed(format!("the hook's input could not be read: {e}"));
    }
    run(args, &input)
}

/// Runs the hook on a payload: reads only.
pub fn run(args: &[OsString], input: &str) -> Outcome {
    if args.len() != 1 { return passed("usage: chief-of-staff --hook, with the hook's JSON on stdin".into()); }
    let payload: Value = match serde_json::from_str(input) {
        Ok(v) => v,
        Err(e) => return passed(format!("the hook's input is not JSON: {e}")),
    };
    let Some(written) = payload.pointer("/tool_input/file_path").and_then(Value::as_str).filter(|p| !p.is_empty()) else {
        return passed("the hook's input has no tool_input.file_path".into());
    };
    let mut path = PathBuf::from(written);
    if path.is_relative() {
        match payload.get("cwd").and_then(Value::as_str) {
            Some(cwd) => path = Path::new(cwd).join(path),
            None => return passed(format!("{written}: a relative path, and the hook's input has no cwd")),
        }
    }
    let Some(workspace) = summary_workspace(&path) else {
        if let Some((workspace, name)) = shared_save(&path) { return shared(&workspace, &name); }
        return match playbook_save(&path) {
            Some((workspace, rel)) => playbook(&workspace, &rel),
            // Not a summary, a shared note or a file in a workspace's playbook/: nothing is said.
            None => Outcome { code: 0, stdout: String::new(), stderr: String::new() },
        };
    };
    let name = path.file_name().unwrap().to_string_lossy().into_owned();
    match check::could_not_read(workspace, Some(&File::Path(path.clone()))) {
        Err(line) => passed(line),
        Ok(warnings) if warnings.is_empty() => Outcome { code: 0, stdout: said(&format!("{} checked {name}: nothing could not be read.", *chief_of_staff_core::APP_NAME)), stderr: String::new() },
        Ok(warnings) => {
            let n = warnings.len();
            let mut stderr = format!("{} could not read {n} thing{} in {name}:\n", *chief_of_staff_core::APP_NAME, if n == 1 { "" } else { "s" });
            for line in check::lines(&warnings) { stderr += &line; stderr.push('\n'); }
            stderr += "Fix these in the summary and save it again.\n";
            Outcome { code: 2, stdout: String::new(), stderr }
        }
    }
}

/// The workspace for a file that is a .md directly inside a meeting-notes/ folder: the folder that holds meeting-notes/.
fn summary_workspace(path: &Path) -> Option<&Path> {
    if path.extension()? != "md" { return None; }
    let meetings = path.parent()?;
    if meetings.file_name()? != MEETINGS_DIR { return None; }
    meetings.parent()
}

/// A path with "." and ".." folded away, as it is written: nothing on the disk is asked.
fn folded(path: &Path) -> PathBuf {
    let mut plain = PathBuf::new();
    for part in path.components() {
        match part {
            Component::ParentDir => { plain.pop(); }
            Component::CurDir => {}
            other => plain.push(other.as_os_str()),
        }
    }
    plain
}

/// For a .md file directly inside the shared/ of a folder that looks like a workspace: the workspace, and the note's
/// file name. None for any other file, so a folder named shared in some other project is passed over.
fn shared_save(path: &Path) -> Option<(PathBuf, String)> {
    let plain = folded(path);
    if plain.extension()? != "md" { return None; }
    let folder = plain.parent()?;
    if folder.file_name()? != SHARED_DIR { return None; }
    let workspace = folder.parent().filter(|w| looks_like_workspace(w))?;
    Some((workspace.to_path_buf(), plain.file_name()?.to_str()?.to_string()))
}

/// The shared notes' check, for the note that was saved. What it found in the note goes back to Claude with exit 2,
/// each finding with the note's own line under it; a note with nothing found is said to be ready to share. The
/// colleagues it names who were not in the meeting are listed either way, and never block.
fn shared(workspace: &Path, name: &str) -> Outcome {
    let app = &*chief_of_staff_core::APP_NAME;
    let rel = format!("{SHARED_DIR}/{name}");
    // A save that has since gone: nothing to say it is ready.
    if let Err(e) = std::fs::symlink_metadata(workspace.join(&rel)) { return passed(format!("{rel}: the file can't be opened: {e}")); }
    let note = match check::shared_check(workspace, name) {
        Ok(note) => note,
        Err(line) => return passed(line),
    };
    let named = check::colleagues_named(&note).map(|named| format!("Listed, not blocking: {named}"));
    // In the note itself.
    let mut own = note.clone();
    own.findings.retain(|f| f.file == rel);
    if !own.findings.is_empty() {
        let n = own.findings.len();
        let mut stderr = format!("{app} found {n} thing{} in {rel}, so it is not ready to share:\n", if n == 1 { "" } else { "s" });
        for line in check::shared_lines(&own) { stderr += &line; stderr.push('\n'); }
        stderr += "Fix these in the note and save it again.\n";
        if let Some(named) = &named { stderr += named; stderr.push('\n'); }
        return Outcome { code: 2, stdout: String::new(), stderr };
    }
    // Something outside the note that the check could not do without: notes/notes.json, whose notes it looks for. The
    // note is not said to be ready, and there is nothing in it to fix, so Claude's work goes on.
    let unchecked: Vec<String> = note.findings.iter().map(|f| format!("{}: {}", f.file, f.found)).collect();
    let mut line = if unchecked.is_empty() {
        format!("{app} checked {rel}: ready to share.")
    } else {
        format!("{app} checked {rel}, but not all of the shared notes' check could be done: {}.", unchecked.join("; "))
    };
    if let Some(named) = &named { line += " "; line += named; }
    Outcome { code: 0, stdout: said(&line), stderr: String::new() }
}

/// For a file under a workspace's playbook/: the workspace, and the file's path from there, "playbook/rules.md". The
/// workspace is the nearest folder above the file that holds a playbook/ on the way to it and looks like a workspace,
/// so a skill's folder that happens to be named playbook is not taken for one. None for any other file.
fn playbook_save(path: &Path) -> Option<(PathBuf, String)> {
    let plain = folded(path);
    let folder = plain.ancestors().skip(1).find(|a| a.file_name().is_some_and(|n| n == PLAYBOOK_DIR) && a.parent().is_some_and(looks_like_workspace))?;
    let workspace = folder.parent()?;
    let rel: Vec<String> = plain.strip_prefix(workspace).ok()?.components().map(|c| c.as_os_str().to_string_lossy().into_owned()).collect();
    Some((workspace.to_path_buf(), rel.join("/")))
}

/// The export check, for the one file under playbook/ that was saved. What the check found in that file goes back to
/// Claude with exit 2. A finding in another file of the playbook is not this save's, and nothing is said of it:
/// `--check <workspace> --playbook` and the Playbook page list them all.
fn playbook(workspace: &Path, rel: &str) -> Outcome {
    let app = &*chief_of_staff_core::APP_NAME;
    // A save that has since gone: nothing to say it is ready.
    if let Err(e) = std::fs::symlink_metadata(workspace.join(rel)) { return passed(format!("{rel}: the file can't be opened: {e}")); }
    let (found, carried) = match check::playbook_check(workspace) {
        Ok(checked) => (checked.findings, checked.carried),
        Err(line) => return passed(line),
    };
    // In the file itself, or a link on the way to it.
    let own: Vec<&Finding> = found.iter().filter(|f| f.file == rel || rel.starts_with(&format!("{}/", f.file))).collect();
    if !own.is_empty() {
        let n = own.len();
        let mut stderr = format!("{app} found {n} thing{} in {rel} that {} the team playbook's export:\n", if n == 1 { "" } else { "s" }, if n == 1 { "blocks" } else { "block" });
        for f in own { stderr += &check::finding_line(f); stderr.push('\n'); }
        stderr += "Fix these in the file and save it again.\n";
        return Outcome { code: 2, stdout: String::new(), stderr };
    }
    // Not a file an export carries, such as a skill saved outside a folder of its own: it is not said to be ready, since
    // an export would leave it behind. There is nothing in it to fix, so Claude's work goes on.
    if !carried.iter().any(|c| c == rel) {
        return Outcome { code: 0, stdout: said(&format!("{app} checked {rel}: an export leaves this file out. An export carries playbook/rules.md, \
            playbook/CHANGELOG.md, each folder in playbook/skills/ that has a SKILL.md, each .md file in playbook/agents/ and each .sh file in playbook/hooks/.")), stderr: String::new() };
    }
    // Something outside playbook/ that the check could not do without: people.md, whose names it looks for. The file is
    // not said to be ready either.
    let unchecked: Vec<String> = found.iter().filter(|f| f.file != PLAYBOOK_DIR && !f.file.starts_with("playbook/")).map(check::finding_line).collect();
    let line = if unchecked.is_empty() {
        format!("{app} checked {rel}: ready to export.")
    } else {
        format!("{app} checked {rel}, but not all of the export check could be done: {}.", unchecked.join("; "))
    };
    Outcome { code: 0, stdout: said(&line), stderr: String::new() }
}

/// A line for Claude from a check that passed, as the PostToolUse JSON Claude Code reads from a hook that exits 0.
/// Written in the same form as the workspace's check-summary.sh writes its own lines.
fn said(line: &str) -> String {
    format!("{{\"hookSpecificOutput\":{{\"hookEventName\":\"PostToolUse\",\"additionalContext\":{}}}}}\n", Value::String(line.to_string()))
}

/// Exit 0, so Claude's work goes on, with one line on stderr saying why nothing was checked.
fn passed(line: String) -> Outcome {
    Outcome { code: 0, stdout: String::new(), stderr: format!("{}: {line}\n", *chief_of_staff_core::APP_NAME) }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use serde_json::json;

    fn hook(input: &str) -> Outcome {
        run(&[OsString::from("--hook")], input)
    }

    fn repo(name: &str) -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join(name)
    }

    fn scratch(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("mc-hook-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    // The payloads Claude Code sent in step 1, for a Write and then an Edit of the same file.
    fn payload(tool: &str, file: &Path, cwd: &Path) -> String {
        let (input, response) = match tool {
            "Write" => (json!({ "file_path": file, "content": "first\n" }),
                json!({ "type": "create", "filePath": file, "content": "first\n", "structuredPatch": [], "originalFile": null, "userModified": false })),
            _ => (json!({ "file_path": file, "old_string": "first", "new_string": "second", "replace_all": false }),
                json!({ "filePath": file, "oldString": "first", "newString": "second", "originalFile": "first\n", "userModified": false, "replaceAll": false })),
        };
        json!({
            "session_id": "b1beff93-9d7d-4d5f-839e-887896d914c3",
            "transcript_path": "<home>/.claude/projects/p/b1beff93-9d7d-4d5f-839e-887896d914c3.jsonl",
            "cwd": cwd,
            "prompt_id": "18d9e4c3-3ecf-48f4-8f01-a8794dc0413e",
            "permission_mode": "default",
            "effort": { "level": "medium" },
            "hook_event_name": "PostToolUse",
            "tool_name": tool,
            "tool_input": input,
            "tool_response": response,
            "tool_use_id": "toolu_01RaZ1D8rffw2KSsaFLzEDYP",
            "duration_ms": 11,
        }).to_string()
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

    fn copy(from: &Path, to: &Path) {
        fs::create_dir_all(to).unwrap();
        for entry in fs::read_dir(from).unwrap() {
            let p = entry.unwrap().path();
            let t = to.join(p.file_name().unwrap());
            if p.is_dir() { copy(&p, &t); } else { fs::copy(&p, &t).unwrap(); }
        }
    }

    const BAD_ID: &str = "| A-2610-1 |";

    const PASSED: &str = "{\"hookSpecificOutput\":{\"hookEventName\":\"PostToolUse\",\"additionalContext\":\"Chief of Staff for Managers checked 2026-09-15_kevin-sam_1on1.md: nothing could not be read.\"}}\n";

    #[test]
    fn a_clean_summary_tells_claude_it_passed_for_write_and_edit() {
        let ws = repo("sample-workspace");
        let file = ws.join("meeting-notes/2026-09-15_kevin-sam_1on1.md");
        for tool in ["Write", "Edit"] {
            let out = hook(&payload(tool, &file, &ws));
            assert_eq!((out.code, out.stdout.as_str(), out.stderr.as_str()), (0, PASSED, ""), "{tool}");
            let said: Value = serde_json::from_str(&out.stdout).unwrap();
            assert_eq!(said, json!({ "hookSpecificOutput": { "hookEventName": "PostToolUse",
                "additionalContext": "Chief of Staff for Managers checked 2026-09-15_kevin-sam_1on1.md: nothing could not be read." } }));
        }
    }

    #[test]
    fn a_file_name_with_a_quote_or_a_backslash_is_escaped_in_the_json() {
        let dir = scratch("escaped");
        copy(&repo("sample-workspace"), &dir);
        let name = "2026-09-15_a \"b\" c\\d.md";
        fs::rename(dir.join("meeting-notes/2026-09-15_kevin-sam_1on1.md"), dir.join("meeting-notes").join(name)).unwrap();
        let out = hook(&payload("Write", &dir.join("meeting-notes").join(name), &dir));
        assert_eq!((out.code, out.stderr.as_str()), (0, ""));
        assert_eq!(out.stdout.lines().count(), 1);
        let said: Value = serde_json::from_str(&out.stdout).unwrap();
        assert_eq!(said.pointer("/hookSpecificOutput/additionalContext").and_then(Value::as_str),
            Some(format!("Chief of Staff for Managers checked {name}: nothing could not be read.").as_str()));
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_summary_with_warnings_exits_2_with_the_message_for_claude() {
        let dir = scratch("warnings");
        copy(&repo("sample-workspace"), &dir);
        let file = dir.join("meeting-notes/2026-09-15_kevin-sam_1on1.md");
        let text = fs::read_to_string(&file).unwrap();
        assert!(text.contains("\n| A-260915-1 |"));
        fs::write(&file, text.replacen("\n| A-260915-1 |", &format!("\n{BAD_ID}"), 1)).unwrap();
        let before = snapshot(&dir);
        for tool in ["Write", "Edit"] {
            let out = hook(&payload(tool, &file, &dir));
            assert_eq!(out.code, 2, "{tool}: {}", out.stderr);
            assert_eq!(out.stdout, "");
            let lines: Vec<&str> = out.stderr.lines().collect();
            assert_eq!(lines[0], "Chief of Staff for Managers could not read 1 thing in 2026-09-15_kevin-sam_1on1.md:");
            assert_eq!(lines[1], "2026-09-15_kevin-sam_1on1.md: ID \"A-2610-1\" is not in the form A-YYMMDD-n");
            assert_eq!(lines[2], "Fix these in the summary and save it again.");
            assert_eq!(lines.len(), 3);
            // The same lines as the check gives for that summary.
            let checked = check::run(Ok(check::Args { folder: dir.clone(), file: Some(File::Name("2026-09-15_kevin-sam_1on1.md".into())), json: false, playbook: false }));
            assert_eq!(checked.stdout.lines().skip(1).collect::<Vec<_>>(), lines[1..lines.len() - 1]);
        }
        assert_eq!(snapshot(&dir), before);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn several_warnings_are_counted() {
        let dir = scratch("several");
        fs::create_dir_all(dir.join("meeting-notes")).unwrap();
        let file = dir.join("meeting-notes/2026-10-02_b.md");
        fs::write(&file, "# B\n").unwrap();
        let out = hook(&payload("Write", &file, &dir));
        assert_eq!(out.code, 2);
        let n = out.stderr.lines().count() - 2;
        assert!(n > 1, "{}", out.stderr);
        assert!(out.stderr.starts_with(&format!("Chief of Staff for Managers could not read {n} things in 2026-10-02_b.md:\n")), "{}", out.stderr);
        assert!(out.stderr.ends_with("\nFix these in the summary and save it again.\n"));
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_file_that_is_not_a_summary_is_silent() {
        let ws = repo("sample-workspace");
        for rel in ["people.md", "CLAUDE.md", "templates/meeting-summary-template.md", "meeting-notes/notes.txt",
            "meeting-notes/sub/2026-09-15_x.md", "transcripts/Riley 1-1 - 20260929.txt", "shared/meeting-notes-copy.txt", "shared/sub/2026-09-15_x.md"] {
            let out = hook(&payload("Write", &ws.join(rel), &ws));
            assert_eq!((out.code, out.stdout.as_str(), out.stderr.as_str()), (0, "", ""), "{rel}");
        }
        // A relative path is read against cwd.
        let out = hook(&payload("Edit", Path::new("people.md"), &ws));
        assert_eq!((out.code, out.stderr.as_str()), (0, ""));
    }

    // ---- 0.6.0 step 1: a save of shared/<name>.md ----

    fn told(line: &str) -> String {
        format!("{{\"hookSpecificOutput\":{{\"hookEventName\":\"PostToolUse\",\"additionalContext\":{}}}}}\n", Value::String(line.to_string()))
    }

    /// A scratch copy of the shared notes' fixture workspace.
    fn shared_rules(name: &str) -> PathBuf {
        let dir = scratch(name);
        copy(&repo("test/fixtures/shared-rules"), &dir);
        dir
    }

    const SHARED_READY: &str = "Chief of Staff for Managers checked shared/2026-11-03_morgan-priya_1on1.md: ready to share. \
        Listed, not blocking: it names 1 colleague who was not in the meeting: Tomas Reyes (3 lines).";

    #[test]
    fn a_shared_note_with_nothing_found_tells_claude_it_is_ready_to_share() {
        let ws = repo("test/fixtures/shared-rules");
        for tool in ["Write", "Edit"] {
            let out = hook(&payload(tool, &ws.join("shared/2026-11-03_morgan-priya_1on1.md"), &ws));
            assert_eq!((out.code, out.stdout.as_str(), out.stderr.as_str()), (0, told(SHARED_READY).as_str(), ""), "{tool}");
        }
        let out = hook(&payload("Write", &ws.join("shared/also-stated.md"), &ws));
        assert_eq!((out.code, out.stdout.as_str(), out.stderr.as_str()), (0, told("Chief of Staff for Managers checked shared/also-stated.md: ready to share.").as_str(), ""));
        // From a session started elsewhere, by a relative path, and with the path written a roundabout way.
        let out = hook(&payload("Write", &ws.join("shared/../meeting-notes/../shared/2026-11-03_morgan-priya_1on1.md"), &std::env::temp_dir()));
        assert_eq!((out.code, out.stdout.as_str()), (0, told(SHARED_READY).as_str()));
        let out = hook(&payload("Edit", Path::new("shared/2026-11-03_morgan-priya_1on1.md"), &ws));
        assert_eq!((out.code, out.stdout.as_str()), (0, told(SHARED_READY).as_str()));
    }

    #[test]
    fn what_the_check_finds_in_the_saved_shared_note_exits_2_with_the_lines_for_claude() {
        let dir = shared_rules("shared-found");
        let before = snapshot(&dir);
        let out = hook(&payload("Write", &dir.join("shared/not-ready.md"), &dir));
        assert_eq!(out.code, 2);
        assert_eq!(out.stdout, "");
        let lines: Vec<&str> = out.stderr.lines().collect();
        assert_eq!(lines.len(), 45, "{}", out.stderr);
        assert_eq!(lines[0], "Chief of Staff for Managers found 21 things in shared/not-ready.md, so it is not ready to share:");
        assert_eq!(&lines[3..5], ["shared/not-ready.md: line 12: the words \"Manager-only\"", "  > - Manager-only: you are interviewing for a role on the billing team."]);
        assert_eq!(&lines[11..13], ["shared/not-ready.md: line 17: the mark \"(suggested)\"", "  > - Offer you the escalation rota redesign as a stretch project (suggested)."]);
        assert_eq!(lines[43], "Fix these in the note and save it again.");
        assert_eq!(lines[44], "Listed, not blocking: it names 1 colleague who was not in the meeting: Tomas Reyes (2 lines).");
        // The lines are the ones the check prints for the note.
        let checked = check::run(check::parse(&[OsString::from("--check"), dir.clone().into(), OsString::from("--file"), OsString::from("shared/not-ready.md")]).unwrap());
        assert_eq!(checked.code, 1);
        assert_eq!(checked.stdout.lines().skip(1).collect::<Vec<_>>()[..42], lines[1..43]);
        // One thing found, and no one named.
        fs::write(dir.join("shared/one.md"), "# Priya\n\n**For:** Priya Nair\n**Source:** meeting-notes/2026-11-03_morgan-priya_1on1.md\n\n## What we covered\n\n- Manager-only.\n").unwrap();
        let out = hook(&payload("Edit", &dir.join("shared/one.md"), &dir));
        assert_eq!((out.code, out.stdout.as_str(), out.stderr.as_str()), (2, "", "Chief of Staff for Managers found 1 thing in shared/one.md, so it is not ready to share:\n\
            shared/one.md: line 8: the words \"Manager-only\"\n  > - Manager-only.\nFix these in the note and save it again.\n"));
        fs::remove_file(dir.join("shared/one.md")).unwrap();
        // The hook writes nothing.
        assert_eq!(snapshot(&dir), before);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn a_shared_note_that_is_a_link_is_reported_and_never_opened() {
        let dir = shared_rules("shared-link");
        std::os::unix::fs::symlink(dir.join("meeting-notes/2026-11-03_morgan-priya_1on1.md"), dir.join("shared/linked.md")).unwrap();
        let out = hook(&payload("Write", &dir.join("shared/linked.md"), &dir));
        assert_eq!((out.code, out.stdout.as_str(), out.stderr.as_str()), (2, "", "Chief of Staff for Managers found 1 thing in shared/linked.md, so it is not ready to share:\n\
            shared/linked.md: is a link, not a file\nFix these in the note and save it again.\n"));
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn notes_json_that_could_not_be_read_is_said_and_the_shared_note_is_not_called_ready() {
        let dir = shared_rules("shared-notes");
        fs::write(dir.join("notes/notes.json"), "{ not json").unwrap();
        let out = hook(&payload("Write", &dir.join("shared/2026-11-03_morgan-priya_1on1.md"), &dir));
        assert_eq!((out.code, out.stdout.as_str(), out.stderr.as_str()), (0, told("Chief of Staff for Managers checked shared/2026-11-03_morgan-priya_1on1.md, \
            but not all of the shared notes' check could be done: notes/notes.json: could not read, so its notes can't be looked for. \
            Listed, not blocking: it names 1 colleague who was not in the meeting: Tomas Reyes (3 lines).").as_str(), ""));
        // What is in the note itself still goes back to be fixed.
        let out = hook(&payload("Write", &dir.join("shared/not-ready.md"), &dir));
        assert_eq!(out.code, 2);
        assert_eq!(out.stderr.lines().next().unwrap(), "Chief of Staff for Managers found 20 things in shared/not-ready.md, so it is not ready to share:");
        assert!(!out.stderr.contains("notes.json"), "{}", out.stderr);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_shared_folder_that_is_not_a_workspaces_is_passed_over_in_silence() {
        let dir = scratch("shared-elsewhere");
        fs::create_dir_all(dir.join("project/shared/sub")).unwrap();
        fs::write(dir.join("project/shared/notes.md"), "Manager-only\n").unwrap();
        fs::write(dir.join("project/shared/sub/notes.md"), "Manager-only\n").unwrap();
        for rel in ["project/shared/notes.md", "project/shared/sub/notes.md", "project/shared/gone.md"] {
            let out = hook(&payload("Write", &dir.join(rel), &dir));
            assert_eq!((out.code, out.stdout.as_str(), out.stderr.as_str()), (0, "", ""), "{rel}");
        }
        fs::remove_dir_all(&dir).unwrap();
        // In a workspace: only a .md file directly in shared/ is a shared note.
        let dir = shared_rules("shared-not-a-note");
        fs::create_dir_all(dir.join("shared/sub")).unwrap();
        for rel in ["shared/notes.txt", "shared/sub/2026-11-03_morgan-priya_1on1.md", "shared/not-ready.markdown"] {
            fs::write(dir.join(rel), "Manager-only\n").unwrap();
            let out = hook(&payload("Write", &dir.join(rel), &dir));
            assert_eq!((out.code, out.stdout.as_str(), out.stderr.as_str()), (0, "", ""), "{rel}");
        }
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_shared_note_that_is_not_there_exits_0_with_one_line() {
        for ws in [repo("test/fixtures/shared-rules"), repo("sample-workspace")] {
            let out = hook(&payload("Write", &ws.join("shared/gone.md"), &ws));
            assert_eq!((out.code, out.stdout.as_str(), out.stderr.lines().count()), (0, "", 1), "{}", out.stderr);
            assert!(out.stderr.starts_with("Chief of Staff for Managers: shared/gone.md: the file can't be opened: "), "{}", out.stderr);
        }
    }

    // ---- 0.5.0 step 3: a save under playbook/ ----

    fn ready(rel: &str) -> String {
        format!("{{\"hookSpecificOutput\":{{\"hookEventName\":\"PostToolUse\",\"additionalContext\":\"Chief of Staff for Managers checked {rel}: ready to export.\"}}}}\n")
    }

    const SHIPPED: [&str; 5] = ["playbook/rules.md", "playbook/CHANGELOG.md", "playbook/skills/handover-note/SKILL.md",
        "playbook/skills/incident-summary/SKILL.md", "playbook/hooks/block-destructive.sh"];

    #[test]
    fn a_playbook_file_with_nothing_in_it_tells_claude_it_is_ready_to_export() {
        for name in ["sample-workspace", "starter-workspace"] {
            let ws = repo(name);
            for rel in SHIPPED {
                for tool in ["Write", "Edit"] {
                    let out = hook(&payload(tool, &ws.join(rel), &ws));
                    assert_eq!((out.code, out.stdout.as_str(), out.stderr.as_str()), (0, ready(rel).as_str(), ""), "{name} {rel} {tool}");
                }
            }
            // From a session started elsewhere, and with the path written a roundabout way.
            let out = hook(&payload("Write", &ws.join("playbook/skills/../rules.md"), &std::env::temp_dir()));
            assert_eq!((out.code, out.stdout.as_str()), (0, ready("playbook/rules.md").as_str()), "{name}");
        }
        assert_eq!(ready("playbook/rules.md"), "{\"hookSpecificOutput\":{\"hookEventName\":\"PostToolUse\",\"additionalContext\":\"Chief of Staff for Managers checked playbook/rules.md: ready to export.\"}}\n");
    }

    #[test]
    fn what_the_check_finds_in_the_saved_playbook_file_exits_2_with_the_lines_for_claude() {
        let dir = scratch("playbook-findings");
        copy(&repo("sample-workspace"), &dir);
        let rules = dir.join("playbook/rules.md");
        fs::write(&rules, fs::read_to_string(&rules).unwrap() + "4. Ask Dana before a release.\n5. Or write to release-team@example.com.\n").unwrap();
        let skill = dir.join("playbook/skills/handover-note/SKILL.md");
        fs::write(&skill, fs::read_to_string(&skill).unwrap().replace("Last reviewed: 2026-09-15", "Last reviewed: soon")).unwrap();
        let before = snapshot(&dir);
        for tool in ["Write", "Edit"] {
            let out = hook(&payload(tool, &rules, &dir));
            assert_eq!((out.code, out.stdout.as_str()), (2, ""), "{tool}");
            assert_eq!(out.stderr, "Chief of Staff for Managers found 2 things in playbook/rules.md that block the team playbook's export:\n\
                playbook/rules.md: line 10: the name \"Dana\", from people.md\n\
                playbook/rules.md: line 11: an email address: release-team@example.com\n\
                Fix these in the file and save it again.\n");
            // Only the saved file's: the skill's own finding is the skill's.
            let out = hook(&payload(tool, &skill, &dir));
            assert_eq!((out.code, out.stdout.as_str()), (2, ""));
            assert_eq!(out.stderr, "Chief of Staff for Managers found 1 thing in playbook/skills/handover-note/SKILL.md that blocks the team playbook's export:\n\
                playbook/skills/handover-note/SKILL.md: \"Last reviewed:\" date could not read (\"soon\")\n\
                Fix these in the file and save it again.\n");
            // And a file with nothing in it is ready, whatever the others hold.
            let out = hook(&payload(tool, &dir.join("playbook/hooks/block-destructive.sh"), &dir));
            assert_eq!((out.code, out.stdout.as_str(), out.stderr.as_str()), (0, ready("playbook/hooks/block-destructive.sh").as_str(), ""));
        }
        // The same lines as the whole playbook's check gives for those files.
        let whole = check::run(Ok(check::Args { folder: dir.clone(), file: None, json: false, playbook: true }));
        assert_eq!(whole.code, 1);
        assert_eq!(whole.stdout.lines().skip(1).collect::<Vec<_>>(), ["playbook/skills/handover-note/SKILL.md: \"Last reviewed:\" date could not read (\"soon\")",
            "playbook/rules.md: line 10: the name \"Dana\", from people.md", "playbook/rules.md: line 11: an email address: release-team@example.com"]);
        assert_eq!(snapshot(&dir), before);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn a_link_in_the_playbook_is_reported_for_a_save_of_it_or_through_it() {
        let dir = scratch("playbook-link");
        copy(&repo("sample-workspace"), &dir);
        std::os::unix::fs::symlink(dir.join("meeting-notes"), dir.join("playbook/skills/notes")).unwrap();
        std::os::unix::fs::symlink(dir.join("people.md"), dir.join("playbook/skills/handover-note/who.md")).unwrap();
        for (rel, link) in [("playbook/skills/handover-note/who.md", "playbook/skills/handover-note/who.md"), ("playbook/skills/notes/SKILL.md", "playbook/skills/notes")] {
            fs::write(dir.join("meeting-notes/SKILL.md"), "x\n").unwrap();
            let out = hook(&payload("Write", &dir.join(rel), &dir));
            assert_eq!((out.code, out.stdout.as_str()), (2, ""), "{rel}");
            assert_eq!(out.stderr, format!("Chief of Staff for Managers found 1 thing in {rel} that blocks the team playbook's export:\n{link}: is a link, not a file\nFix these in the file and save it again.\n"));
        }
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_file_under_playbook_that_an_export_leaves_out_is_said_to_be_left_out_not_ready() {
        let dir = scratch("playbook-left-out");
        copy(&repo("starter-workspace"), &dir);
        // A skill saved as a loose file, an agent that is not a .md file, and notes beside the rules.
        for rel in ["playbook/skills/on-call-swap.md", "playbook/agents/release-notes.txt", "playbook/README.md", "playbook/hooks/notes.txt"] {
            fs::create_dir_all(dir.join(rel).parent().unwrap()).unwrap();
            fs::write(dir.join(rel), "Purpose: p\n").unwrap();
            let out = hook(&payload("Write", &dir.join(rel), &dir));
            assert_eq!((out.code, out.stderr.as_str()), (0, ""), "{rel}");
            let said: Value = serde_json::from_str(&out.stdout).unwrap();
            assert_eq!(said.pointer("/hookSpecificOutput/additionalContext").and_then(Value::as_str), Some(format!("Chief of Staff for Managers checked {rel}: an export leaves this file out. \
                An export carries playbook/rules.md, playbook/CHANGELOG.md, each folder in playbook/skills/ that has a SKILL.md, each .md file in playbook/agents/ and each .sh file in playbook/hooks/.").as_str()), "{rel}");
        }
        // Once the skill has a folder of its own with a SKILL.md, a file beside it is carried, and checked.
        fs::create_dir_all(dir.join("playbook/skills/on-call-swap")).unwrap();
        fs::write(dir.join("playbook/skills/on-call-swap/SKILL.md"), "---\nname: on-call-swap\ndescription: d\n---\nPurpose: p\nSources: s\nLast reviewed: 2026-11-01\n\n1. One.\n").unwrap();
        fs::write(dir.join("playbook/skills/on-call-swap/template.md"), "A template.\n").unwrap();
        let out = hook(&payload("Write", &dir.join("playbook/skills/on-call-swap/template.md"), &dir));
        assert_eq!((out.code, out.stdout.as_str()), (0, ready("playbook/skills/on-call-swap/template.md").as_str()));
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn people_md_that_could_not_be_read_is_said_and_the_file_is_not_called_ready() {
        let dir = scratch("playbook-people");
        copy(&repo("sample-workspace"), &dir);
        fs::write(dir.join("people.md"), "# People\n\nNo table here.\n").unwrap();
        let out = hook(&payload("Edit", &dir.join("playbook/rules.md"), &dir));
        assert_eq!((out.code, out.stderr.as_str()), (0, ""));
        let said: Value = serde_json::from_str(&out.stdout).unwrap();
        assert_eq!(said.pointer("/hookSpecificOutput/additionalContext").and_then(Value::as_str),
            Some("Chief of Staff for Managers checked playbook/rules.md, but not all of the export check could be done: people.md: the table could not read, so its names can't be looked for."));
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_playbook_folder_that_is_not_a_workspaces_is_passed_over_in_silence() {
        let dir = scratch("playbook-elsewhere");
        // A folder named playbook somewhere else, with nothing of a workspace beside it.
        fs::create_dir_all(dir.join("docs/playbook")).unwrap();
        fs::write(dir.join("docs/playbook/rules.md"), "Ask Dana.\n").unwrap();
        let out = hook(&payload("Write", &dir.join("docs/playbook/rules.md"), &dir));
        assert_eq!((out.code, out.stdout.as_str(), out.stderr.as_str()), (0, "", ""));
        // A skill named playbook, in a workspace's playbook/: the workspace is the one that looks like a workspace.
        copy(&repo("sample-workspace"), &dir.join("ws"));
        fs::create_dir_all(dir.join("ws/playbook/skills/playbook")).unwrap();
        let skill = dir.join("ws/playbook/skills/playbook/SKILL.md");
        fs::write(&skill, "---\nname: playbook\ndescription: d\n---\nPurpose: p\nSources: s\nLast reviewed: 2026-09-15\n\n1. One.\n").unwrap();
        let out = hook(&payload("Write", &skill, &dir.join("ws")));
        assert_eq!((out.code, out.stdout.as_str()), (0, ready("playbook/skills/playbook/SKILL.md").as_str()));
        // A workspace kept inside a folder named playbook: its own playbook/ is the one checked.
        copy(&repo("sample-workspace"), &dir.join("playbook/ws"));
        let out = hook(&payload("Write", &dir.join("playbook/ws/playbook/rules.md"), &dir));
        assert_eq!((out.code, out.stdout.as_str()), (0, ready("playbook/rules.md").as_str()));
        // And a summary in it is a summary, as before.
        let out = hook(&payload("Write", &dir.join("playbook/ws/meeting-notes/2026-09-15_kevin-sam_1on1.md"), &dir));
        assert_eq!((out.code, out.stdout.as_str()), (0, PASSED));
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_playbook_file_that_is_not_there_exits_0_with_one_line() {
        let ws = repo("sample-workspace");
        for rel in ["playbook/gone.md", "playbook/skills/none/SKILL.md"] {
            let out = hook(&payload("Write", &ws.join(rel), &ws));
            assert_eq!((out.code, out.stdout.as_str(), out.stderr.lines().count()), (0, "", 1), "{rel}: {}", out.stderr);
            assert!(out.stderr.starts_with(&format!("Chief of Staff for Managers: {rel}: the file can't be opened: ")), "{}", out.stderr);
        }
    }

    #[test]
    fn a_relative_path_is_read_against_cwd() {
        let dir = scratch("relative");
        fs::create_dir_all(dir.join("meeting-notes")).unwrap();
        fs::write(dir.join("meeting-notes/2026-10-02_b.md"), "# B\n").unwrap();
        let out = hook(&payload("Write", Path::new("meeting-notes/2026-10-02_b.md"), &dir));
        assert_eq!(out.code, 2, "{}", out.stderr);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn input_it_cannot_read_exits_0_with_one_line() {
        let ws = repo("sample-workspace");
        let missing = payload("Write", &ws.join("meeting-notes/2026-01-01_gone.md"), &ws);
        let no_folder = payload("Write", Path::new("/nowhere/at/all/meeting-notes/2026-01-01_x.md"), &ws);
        let mut no_cwd: Value = serde_json::from_str(&payload("Write", Path::new("meeting-notes/x.md"), &ws)).unwrap();
        no_cwd.as_object_mut().unwrap().remove("cwd");
        for input in ["", "not json", "{", "[]", "{}", "{\"tool_input\":{}}", "{\"tool_input\":{\"file_path\":7}}",
            "{\"tool_input\":{\"file_path\":\"\"}}", &missing, &no_folder, &no_cwd.to_string()] {
            let out = hook(input);
            assert_eq!(out.code, 0, "{input}");
            assert_eq!(out.stdout, "");
            assert_eq!(out.stderr.lines().count(), 1, "{input}: {}", out.stderr);
            assert!(out.stderr.ends_with('\n'));
        }
        // Anything after --hook is refused the same way.
        let out = run(&[OsString::from("--hook"), OsString::from("extra")], &payload("Write", &ws.join("people.md"), &ws));
        assert_eq!((out.code, out.stderr.lines().count()), (0, 1));
    }
}
