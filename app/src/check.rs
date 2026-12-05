// Check mode: `chief-of-staff --check <workspace folder> [--file meeting-notes/<name>.md] [--json]` reports what the
// Meetings page lists as could not be read, then exits. main.rs runs it before Tauri starts, so there is no window, menu
// or Dock icon, and no server. It reads the workspace through the core, as the window does, and writes nothing anywhere:
// not the workspace, not the settings file, not a log. The workspace the app opens is never changed.
//
// Exit codes: 0 when nothing could not be read, 1 when something could not be read, 2 when the folder or file can't be
// opened or isn't a workspace (with one line on stderr).
//
// `--check <workspace folder> --playbook [--json]` (0.5.0 step 3) is the team playbook's export check in its place, for
// the whole of playbook/: "Ready to export", or each thing the check found, as the Playbook page lists them. Exit
// codes: 0 when it is ready, 1 when the check found something, 2 when the folder can't be opened or has no playbook/.
// It reads and writes as little as the other: playbook/ and people.md are read, and nothing is written.
//
// `--check <workspace folder> --file shared/<name>.md [--json]` (0.6.0 step 1) is the shared notes' check on that one
// note, in place of the summaries' check: "Ready to share", or each thing the check found with the note's own line
// under it, then the colleagues the note names who were not in the meeting. Exit codes as for the playbook's check: 0
// when the note is ready to share, 1 when the check found something, 2 when the folder can't be opened or shared/ has
// no such note. It reads the note, people.md, the summaries and notes/notes.json, and writes nothing.
use std::ffi::OsString;
use std::path::{Path, PathBuf};

use chief_of_staff_core::playbook::{Checked, Finding};
use chief_of_staff_core::shared::SharedNote;
use chief_of_staff_core::{group_warnings, meetings, Core, Error, Policy, Warning, Workspace};
use serde_json::json;

use crate::workspace::looks_like_workspace;
use crate::ORIGIN;

pub const USAGE: &str = "usage: chief-of-staff --check <workspace folder> [--file meeting-notes/<name>.md | --file shared/<name>.md | --playbook] [--json]";
const MEETINGS_DIR: &str = "meeting-notes/";
const SHARED_DIR: &str = "shared/";

#[derive(Debug, PartialEq, Clone)]
pub struct Args {
    pub folder: PathBuf,
    pub file: Option<File>,
    pub json: bool,
    /// The team playbook's export check, in place of the summaries' check.
    pub playbook: bool,
}

/// The summary, or the shared note, --file names.
#[derive(Debug, PartialEq, Clone)]
pub enum File {
    /// A summary: its name in meeting-notes/, without the folder.
    Name(String),
    /// A shared note: its name in shared/, without the folder.
    Shared(String),
    /// An absolute path, which must be in the workspace's meeting-notes/ or its shared/.
    Path(PathBuf),
}

/// None when the arguments don't ask for the check, so the app starts as usual. Err holds the line for stderr.
pub fn parse(args: &[OsString]) -> Option<Result<Args, String>> {
    if !args.iter().any(|a| a == "--check") { return None; }
    Some(parse_check(args))
}

fn parse_check(args: &[OsString]) -> Result<Args, String> {
    let (mut folder, mut file, mut json, mut playbook) = (None, None, false, false);
    let mut rest = args.iter();
    while let Some(arg) = rest.next() {
        match arg.to_str() {
            Some("--check") if folder.is_none() => folder = Some(PathBuf::from(rest.next().filter(|f| !f.is_empty()).ok_or(USAGE)?)),
            Some("--file") if file.is_none() => {
                let path = rest.next().ok_or(USAGE)?.to_str().ok_or("--file: the name is not valid UTF-8")?;
                if Path::new(path).is_absolute() {
                    file = Some(File::Path(PathBuf::from(path)));
                    continue;
                }
                let named = |dir: &str| path.strip_prefix(dir).filter(|n| !n.is_empty() && !n.contains('/')).map(str::to_string);
                file = Some(match (named(MEETINGS_DIR), named(SHARED_DIR)) {
                    (Some(name), _) => File::Name(name),
                    (None, Some(name)) => File::Shared(name),
                    (None, None) => return Err(format!("--file {path}: give a summary as meeting-notes/<name>.md, or a shared note as shared/<name>.md")),
                });
            }
            Some("--json") if !json => json = true,
            Some("--playbook") if !playbook => playbook = true,
            _ => return Err(USAGE.to_string()),
        }
    }
    // --file names a summary, and the playbook's check is of the whole playbook.
    if playbook && file.is_some() { return Err("--file and --playbook don't go together: --playbook checks the whole of playbook/".to_string()); }
    Ok(Args { folder: folder.ok_or(USAGE)?, file, json, playbook })
}

/// What the check prints and the code it exits with.
#[derive(Debug)]
pub struct Outcome {
    pub code: i32,
    pub stdout: String,
    pub stderr: String,
}

fn cannot(line: String) -> Outcome {
    Outcome { code: 2, stdout: String::new(), stderr: line + "\n" }
}

/// Runs the check: reads only.
pub fn run(args: Result<Args, String>) -> Outcome {
    let args = match args {
        Ok(a) => a,
        Err(line) => return cannot(line),
    };
    if args.playbook { return run_playbook(&args); }
    if let Some(name) = shared_name(&args.folder, args.file.as_ref()) { return run_shared(&args, &name); }
    let warnings = match could_not_read(&args.folder, args.file.as_ref()) {
        Ok(w) => w,
        Err(line) => return cannot(line),
    };
    let groups = group_warnings(&warnings);
    let stdout = if args.json {
        let out = json!({ "total": warnings.len(), "groups": groups.iter().map(|g| g.to_json()).collect::<Vec<_>>() });
        serde_json::to_string_pretty(&out).unwrap() + "\n"
    } else {
        let mut out = match warnings.len() {
            0 => "Nothing could not be read\n".to_string(),
            1 => "1 thing could not be read\n".to_string(),
            n => format!("{n} things could not be read\n"),
        };
        for line in lines(&warnings) { out += &line; out.push('\n'); }
        out
    };
    Outcome { code: if warnings.is_empty() { 0 } else { 1 }, stdout, stderr: String::new() }
}

/// Runs the playbook's export check: reads only.
fn run_playbook(args: &Args) -> Outcome {
    let found = match playbook_check(&args.folder) {
        Ok(checked) => checked.findings,
        Err(line) => return cannot(line),
    };
    let stdout = if args.json {
        // As the Playbook page's answer gives it, under "exportCheck".
        serde_json::to_string_pretty(&json!({ "ready": found.is_empty(), "findings": found })).unwrap() + "\n"
    } else if found.is_empty() {
        "Ready to export\n".to_string()
    } else {
        let n = found.len();
        let mut out = format!("Not ready to export: the check found {n} thing{}\n", if n == 1 { "" } else { "s" });
        for f in &found { out += &finding_line(f); out.push('\n'); }
        out
    };
    Outcome { code: if found.is_empty() { 0 } else { 1 }, stdout, stderr: String::new() }
}

/// The shared note --file names, when it names one: its name in shared/. An absolute path names one when it sits
/// directly in the workspace's shared/.
fn shared_name(folder: &Path, file: Option<&File>) -> Option<String> {
    match file? {
        File::Shared(name) => Some(name.clone()),
        File::Path(path) => name_in(&std::path::absolute(folder).ok()?, SHARED_DIR, path),
        File::Name(_) => None,
    }
}

/// Runs the shared notes' check on one note: reads only.
fn run_shared(args: &Args, name: &str) -> Outcome {
    let note = match shared_check(&args.folder, name) {
        Ok(note) => note,
        Err(line) => return cannot(line),
    };
    let stdout = if args.json {
        serde_json::to_string_pretty(&note.to_json()).unwrap() + "\n"
    } else {
        let n = note.findings.len();
        let mut out = match n {
            0 => "Ready to share\n".to_string(),
            _ => format!("Not ready to share: the check found {n} thing{}\n", if n == 1 { "" } else { "s" }),
        };
        for line in shared_lines(&note) { out += &line; out.push('\n'); }
        if let Some(named) = colleagues_named(&note) { out += &format!("Listed, not blocking: {named}\n"); }
        out
    };
    Outcome { code: if note.ready() { 0 } else { 1 }, stdout, stderr: String::new() }
}

/// A shared note's findings as the check prints them: the file, the line and what was found, then, under it, that
/// line as the note has it. Only ever the note's own line: nothing from the summary or from a note of mine.
pub fn shared_lines(note: &SharedNote) -> Vec<String> {
    note.findings.iter().flat_map(|f| {
        let first = match f.line {
            Some(line) => format!("{}: line {line}: {}", f.file, f.found),
            None => format!("{}: {}", f.file, f.found),
        };
        std::iter::once(first).chain(f.quote.as_ref().map(|quote| format!("  > {quote}")))
    }).collect()
}

/// The colleagues a shared note names who were not in the meeting, as one sentence; none when it names none.
pub fn colleagues_named(note: &SharedNote) -> Option<String> {
    let each: Vec<String> = note.colleagues.iter().map(|c| format!("{} ({} line{})", c.name, c.lines, if c.lines == 1 { "" } else { "s" })).collect();
    let list = match each.as_slice() {
        [] => return None,
        [one] => one.clone(),
        [most @ .., last] => format!("{} and {last}", most.join(", ")),
    };
    Some(format!("it names {} colleague{} who {} not in the meeting: {list}.", each.len(), if each.len() == 1 { "" } else { "s" }, if each.len() == 1 { "was" } else { "were" }))
}

/// The shared notes' check on shared/<name> in the folder at `folder`. Err holds the line for stderr when the folder
/// can't be opened or shared/ has no such note.
pub fn shared_check(folder: &Path, name: &str) -> Result<SharedNote, String> {
    let shown = folder.display().to_string();
    let folder = std::path::absolute(folder).map_err(|e| format!("{shown}: the folder can't be opened: {e}"))?;
    if let Err(e) = std::fs::read_dir(&folder) { return Err(format!("{shown}: the folder can't be opened: {e}")); }
    let core = Core::new(Workspace::new(&folder), Policy::app_scheme(ORIGIN), |_| {});
    match core.shared_check(name) {
        Ok(Some(note)) => Ok(note),
        Ok(None) => Err(format!("{SHARED_DIR}{name}: there is no such shared note in {shown}")),
        Err(e) => Err(format!("{shown}: {}", describe(&e))),
    }
}

/// A finding as the check prints it: the file, the line when it is in the file's text, and what was found.
pub fn finding_line(f: &Finding) -> String {
    match f.line {
        Some(line) => format!("{}: line {line}: {}", f.file, f.found),
        None => format!("{}: {}", f.file, f.found),
    }
}

/// The export check on the playbook/ of the folder at `folder`: what it found, none when the playbook is ready to
/// export, and the files an export would carry. Err holds the line for stderr when the folder can't be opened or has
/// no playbook/.
pub fn playbook_check(folder: &Path) -> Result<Checked, String> {
    let shown = folder.display().to_string();
    let folder = std::path::absolute(folder).map_err(|e| format!("{shown}: the folder can't be opened: {e}"))?;
    if let Err(e) = std::fs::read_dir(&folder) { return Err(format!("{shown}: the folder can't be opened: {e}")); }
    let core = Core::new(Workspace::new(&folder), Policy::app_scheme(ORIGIN), |_| {});
    match core.playbook_check() {
        Ok(Some(checked)) => Ok(checked),
        Ok(None) => Err(format!("{shown}: there is no playbook/ folder in it")),
        Err(e) => Err(format!("{shown}: {}", describe(&e))),
    }
}

/// The warnings as the check prints them, one "<file>: <message>" each, grouped by kind, most first.
pub fn lines(warnings: &[Warning]) -> Vec<String> {
    group_warnings(warnings).iter().flat_map(|g| &g.warnings).map(|w| format!("{}: {}", w.file, w.message)).collect()
}

/// What could not be read in the workspace at `folder`, or in one summary there. Err holds the line for stderr when the
/// folder or the summary can't be opened.
pub fn could_not_read(folder: &Path, file: Option<&File>) -> Result<Vec<Warning>, String> {
    let shown = folder.display().to_string();
    let folder = std::path::absolute(folder).map_err(|e| format!("{shown}: the folder can't be opened: {e}"))?;
    if let Err(e) = std::fs::read_dir(&folder) { return Err(format!("{shown}: the folder can't be opened: {e}")); }
    if !looks_like_workspace(&folder) {
        return Err(format!("{shown}: not a {} workspace (no meeting-notes, CLAUDE.md, library or corrections)", *chief_of_staff_core::APP_NAME));
    }
    let name = match file {
        None => None,
        Some(File::Name(name)) => Some(name.clone()),
        Some(File::Path(path)) => Some(name_in(&folder, MEETINGS_DIR, path)
            .ok_or_else(|| format!("--file {}: give a summary in {shown}/{MEETINGS_DIR}", path.display()))?),
        // A shared note has its own check (run_shared); it is never read as a summary.
        Some(File::Shared(name)) => return Err(format!("{SHARED_DIR}{name}: a shared note is not a summary")),
    };
    let core = Core::new(Workspace::new(&folder), Policy::app_scheme(ORIGIN), |_| {});
    if let Some(name) = &name {
        // Only a summary listed from meeting-notes/, as on Meetings; the name is never resolved as a path.
        match meetings::summary_files(core.workspace()) {
            Ok(files) if files.iter().any(|f| f == name) => {}
            Ok(_) => return Err(format!("{MEETINGS_DIR}{name}: there is no such summary in {shown}")),
            Err(e) => return Err(format!("{shown}: {}", describe(&e))),
        }
    }
    match core.could_not_read() {
        Ok(w) => Ok(w.into_iter().filter(|w| name.as_ref().is_none_or(|f| &w.file == f)).collect()),
        Err(e) => Err(format!("{shown}: {}", describe(&e))),
    }
}

/// The name of an absolute path's file when it sits directly in the workspace's `dir` (meeting-notes/ or shared/):
/// compared as written, or else as the disk resolves both (/tmp and /private/tmp are one folder on a Mac).
fn name_in(folder: &Path, dir: &str, path: &Path) -> Option<String> {
    let name = path.file_name()?.to_str()?.to_string();
    let parent = path.parent()?;
    let within = folder.join(dir.trim_end_matches('/'));
    let same = parent == within || matches!((parent.canonicalize(), within.canonicalize()), (Ok(a), Ok(b)) if a == b);
    same.then_some(name)
}

fn describe(e: &Error) -> String {
    match e {
        Error::Status(_, m) | Error::Path(m) | Error::Internal(m) => m.clone(),
        Error::NotFound => "a file could not be found".into(),
        Error::NoSummary(name) => format!("there is no summary named \"{name}\" in meeting-notes/"),
        Error::NoSharedNote(name) => format!("there is no shared note named \"{name}\" in shared/"),
        Error::NoPerson(_, m) => m.clone(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::Path;

    fn args(list: &[&str]) -> Vec<OsString> {
        list.iter().map(OsString::from).collect()
    }

    fn check(list: &[&str]) -> Outcome {
        run(parse(&args(list)).expect("check mode"))
    }

    fn repo(name: &str) -> String {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join(name).to_string_lossy().into_owned()
    }

    fn scratch(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("mc-check-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn without_check_the_app_starts_as_usual() {
        assert_eq!(parse(&args(&[])), None);
        assert_eq!(parse(&args(&["--json"])), None);
        assert_eq!(parse(&args(&["-psn_0_12345"])), None);
        assert_eq!(parse(&args(&["/some/folder", "--file", "meeting-notes/x.md"])), None);
    }

    #[test]
    fn the_arguments_are_read_in_any_order() {
        let want = Args { folder: "/ws".into(), file: Some(File::Name("2026-10-01_x.md".into())), json: true, playbook: false };
        for list in [
            ["--check", "/ws", "--file", "meeting-notes/2026-10-01_x.md", "--json"],
            ["--json", "--check", "/ws", "--file", "meeting-notes/2026-10-01_x.md"],
            ["--file", "meeting-notes/2026-10-01_x.md", "--json", "--check", "/ws"],
        ] {
            assert_eq!(parse(&args(&list)), Some(Ok(want.clone())), "{list:?}");
        }
        assert_eq!(parse(&args(&["--check", "rel/ws"])), Some(Ok(Args { folder: "rel/ws".into(), file: None, json: false, playbook: false })));
        for list in [["--check", "/ws", "--file", "shared/2026-10-01_x.md", "--json"], ["--json", "--file", "shared/2026-10-01_x.md", "--check", "/ws"]] {
            assert_eq!(parse(&args(&list)), Some(Ok(Args { folder: "/ws".into(), file: Some(File::Shared("2026-10-01_x.md".into())), json: true, playbook: false })), "{list:?}");
        }
        for list in [["--check", "/ws", "--playbook", "--json"], ["--playbook", "--json", "--check", "/ws"], ["--json", "--check", "/ws", "--playbook"]] {
            assert_eq!(parse(&args(&list)), Some(Ok(Args { folder: "/ws".into(), file: None, json: true, playbook: true })), "{list:?}");
        }
    }

    #[test]
    fn anything_else_with_check_is_refused() {
        for list in [
            &["--check"][..],
            &["--check", ""],
            &["--check", "/ws", "--file"],
            &["--check", "/ws", "--file", "x.md"],
            &["--check", "/ws", "--file", "meeting-notes/"],
            &["--check", "/ws", "--file", "meeting-notes/sub/x.md"],
            &["--check", "/ws", "--file", "shared/"],
            &["--check", "/ws", "--file", "shared/sub/x.md"],
            &["--check", "/ws", "--file", "shared"],
            &["--check", "/ws", "--file", "playbook/rules.md"],
            &["--check", "/ws", "--playbook", "--file", "shared/x.md"],
            &["--check", "/ws", "--file", "shared/x.md", "--file", "shared/y.md"],
            &["--check", "/ws", "--json", "--json"],
            &["--check", "/ws", "--check", "/other"],
            &["--check", "/ws", "extra"],
            &["--check", "/ws", "--verbose"],
            &["--check", "/ws", "--playbook", "--playbook"],
            &["--check", "/ws", "--playbook", "--file", "meeting-notes/x.md"],
            &["--check", "/ws", "--file", "meeting-notes/x.md", "--playbook", "--json"],
        ] {
            assert!(matches!(parse(&args(list)), Some(Err(_))), "{list:?}");
            let out = check(list);
            assert_eq!(out.code, 2, "{list:?}");
            assert_eq!(out.stdout, "");
            assert_eq!(out.stderr.lines().count(), 1, "{list:?}: {}", out.stderr);
        }
    }

    #[test]
    fn the_sample_and_the_starter_have_nothing_that_could_not_be_read() {
        for ws in [repo("sample-workspace"), repo("starter-workspace")] {
            let out = check(&["--check", &ws]);
            assert_eq!((out.code, out.stdout.as_str(), out.stderr.as_str()), (0, "Nothing could not be read\n", ""), "{ws}");
            let out = check(&["--check", &ws, "--json"]);
            assert_eq!(out.code, 0);
            assert_eq!(serde_json::from_str::<serde_json::Value>(&out.stdout).unwrap(), json!({ "total": 0, "groups": [] }));
        }
    }

    fn copy(from: &Path, to: &Path) {
        fs::create_dir_all(to).unwrap();
        for entry in fs::read_dir(from).unwrap() {
            let p = entry.unwrap().path();
            let t = to.join(p.file_name().unwrap());
            if p.is_dir() { copy(&p, &t); } else { fs::copy(&p, &t).unwrap(); }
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

    // 0.5.0 step 3: --playbook, the team playbook's export check for the whole of playbook/.
    #[test]
    fn playbook_the_sample_and_the_starter_are_ready_to_export_as_shipped() {
        for ws in [repo("sample-workspace"), repo("starter-workspace")] {
            let out = check(&["--check", &ws, "--playbook"]);
            assert_eq!((out.code, out.stdout.as_str(), out.stderr.as_str()), (0, "Ready to export\n", ""), "{ws}");
            let out = check(&["--check", &ws, "--json", "--playbook"]);
            assert_eq!((out.code, out.stderr.as_str()), (0, ""));
            assert_eq!(serde_json::from_str::<serde_json::Value>(&out.stdout).unwrap(), json!({ "ready": true, "findings": [] }));
        }
    }

    #[test]
    fn playbook_findings_exit_1_with_the_file_the_line_and_what_was_found_and_nothing_is_written() {
        let dir = scratch("playbook-findings");
        copy(Path::new(&repo("sample-workspace")), &dir);
        let rules = dir.join("playbook/rules.md");
        fs::write(&rules, fs::read_to_string(&rules).unwrap() + "4. Ask Dana before a release.\n5. Or write to release-team@example.com.\n").unwrap();
        fs::remove_file(dir.join("playbook/CHANGELOG.md")).unwrap();
        let before = snapshot(&dir);
        let ws = dir.to_string_lossy().into_owned();
        let out = check(&["--check", &ws, "--playbook"]);
        assert_eq!((out.code, out.stderr.as_str()), (1, ""));
        assert_eq!(out.stdout, "Not ready to export: the check found 3 things\n\
            playbook/CHANGELOG.md: not found, so the playbook has no version\n\
            playbook/rules.md: line 10: the name \"Dana\", from people.md\n\
            playbook/rules.md: line 11: an email address: release-team@example.com\n");
        let out = check(&["--check", &ws, "--playbook", "--json"]);
        assert_eq!((out.code, out.stderr.as_str()), (1, ""));
        assert_eq!(serde_json::from_str::<serde_json::Value>(&out.stdout).unwrap(), json!({ "ready": false, "findings": [
            { "file": "playbook/CHANGELOG.md", "found": "not found, so the playbook has no version" },
            { "file": "playbook/rules.md", "found": "the name \"Dana\", from people.md", "line": 10 },
            { "file": "playbook/rules.md", "found": "an email address: release-team@example.com", "line": 11 },
        ] }));
        // One thing: no "s".
        fs::write(&rules, fs::read_to_string(repo("sample-workspace") + "/playbook/rules.md").unwrap()).unwrap();
        assert_eq!(check(&["--check", &ws, "--playbook"]).stdout, "Not ready to export: the check found 1 thing\nplaybook/CHANGELOG.md: not found, so the playbook has no version\n");
        fs::write(&rules, fs::read_to_string(&rules).unwrap() + "4. Ask Dana before a release.\n5. Or write to release-team@example.com.\n").unwrap();
        // Plain --check is as it was: it reports the summaries, and says nothing of the playbook.
        let plain = check(&["--check", &ws]);
        assert_eq!((plain.code, plain.stdout.as_str(), plain.stderr.as_str()), (0, "Nothing could not be read\n", ""));
        assert_eq!(snapshot(&dir), before);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn playbook_a_folder_that_cannot_be_opened_or_has_no_playbook_exits_2() {
        let dir = scratch("playbook-none");
        copy(Path::new(&repo("starter-workspace")), &dir.join("ws"));
        fs::remove_dir_all(dir.join("ws/playbook")).unwrap();
        // A file named playbook is not a playbook.
        copy(&dir.join("ws"), &dir.join("file"));
        fs::write(dir.join("file/playbook"), "not a folder").unwrap();
        fs::write(dir.join("a-file"), "x").unwrap();
        for folder in ["ws", "file", "missing", "a-file"] {
            let path = dir.join(folder).to_string_lossy().into_owned();
            for list in [vec!["--check", path.as_str(), "--playbook"], vec!["--check", path.as_str(), "--playbook", "--json"]] {
                let out = check(&list);
                assert_eq!((out.code, out.stdout.as_str(), out.stderr.lines().count()), (2, "", 1), "{folder}: {}", out.stderr);
            }
        }
        let ws = dir.join("ws").to_string_lossy().into_owned();
        assert_eq!(check(&["--check", &ws, "--playbook"]).stderr, format!("{ws}: there is no playbook/ folder in it\n"));
        // A folder with a playbook/ and nothing else of a workspace is checked: the check is of the playbook.
        fs::create_dir_all(dir.join("only/playbook")).unwrap();
        fs::write(dir.join("only/playbook/CHANGELOG.md"), "## 1.0.0 · 2026-11-01\n").unwrap();
        let only = dir.join("only").to_string_lossy().into_owned();
        assert_eq!(check(&["--check", &only, "--playbook"]).stdout, "Ready to export\n");
        assert_eq!(check(&["--check", &only]).code, 2, "and plain --check still wants a workspace");
        fs::remove_dir_all(&dir).unwrap();
    }

    fn broken_workspace(name: &str) -> PathBuf {
        let dir = scratch(name);
        fs::create_dir_all(dir.join("meeting-notes")).unwrap();
        fs::write(dir.join("meeting-notes/2026-10-01_a.md"), "# A\n\n## Action Items\n\n| ID | Action Item | Owner | Status |\n|---|---|---|---|\n| A-2610-1 | x | | Open |\n").unwrap();
        fs::write(dir.join("meeting-notes/2026-10-02_b.md"), "# B\n").unwrap();
        dir
    }

    #[test]
    fn warnings_exit_1_and_file_narrows_them() {
        let dir = broken_workspace("warnings");
        let ws = dir.to_string_lossy().into_owned();
        let all = check(&["--check", &ws]);
        assert_eq!(all.code, 1);
        let first = all.stdout.lines().next().unwrap();
        let n: usize = first.strip_suffix(" things could not be read").unwrap().parse().unwrap();
        assert_eq!(all.stdout.lines().count(), n + 1);
        assert!(all.stdout.contains("2026-10-01_a.md: ID \"A-2610-1\" is not in the form A-YYMMDD-n\n"), "{}", all.stdout);
        assert!(all.stdout.contains("2026-10-02_b.md: no \"Action Items\" section\n"), "{}", all.stdout);

        let one = check(&["--check", &ws, "--file", "meeting-notes/2026-10-02_b.md"]);
        assert_eq!(one.code, 1);
        assert!(one.stdout.lines().skip(1).all(|l| l.starts_with("2026-10-02_b.md: ")), "{}", one.stdout);
        assert!(one.stdout.lines().count() > 1);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn file_takes_an_absolute_path_in_the_workspace_meeting_notes() {
        let ws = repo("sample-workspace");
        let file = format!("{ws}/meeting-notes/2026-09-15_kevin-sam_1on1.md");
        assert_eq!(parse(&args(&["--check", &ws, "--file", &file])), Some(Ok(Args { folder: ws.clone().into(), file: Some(File::Path(file.clone().into())), json: false, playbook: false })));
        let by_name = check(&["--check", &ws, "--file", "meeting-notes/2026-09-15_kevin-sam_1on1.md"]);
        let by_path = check(&["--check", &ws, "--file", &file]);
        assert_eq!((by_path.code, by_path.stdout.as_str(), by_path.stderr.as_str()), (0, "Nothing could not be read\n", ""));
        assert_eq!((by_name.code, by_name.stdout), (by_path.code, by_path.stdout));
        // Written another way that names the same folder.
        let roundabout = format!("{ws}/meeting-notes/../meeting-notes/2026-09-15_kevin-sam_1on1.md");
        assert_eq!(check(&["--check", &ws, "--file", &roundabout]).code, 0);

        let dir = broken_workspace("absolute");
        let other = dir.to_string_lossy().into_owned();
        let one = check(&["--check", &other, "--file", &format!("{other}/meeting-notes/2026-10-02_b.md")]);
        assert_eq!(one.code, 1);
        assert!(one.stdout.lines().skip(1).all(|l| l.starts_with("2026-10-02_b.md: ")), "{}", one.stdout);
        // Outside the workspace's meeting-notes/, or not there at all: exit 2.
        for f in [format!("{other}/meeting-notes/2026-10-02_b.md"), format!("{ws}/people.md"), format!("{ws}/meeting-notes/nope.md"),
            format!("{ws}/meeting-notes"), format!("{ws}/templates/meeting-summary-template.md")] {
            let out = check(&["--check", &ws, "--file", &f]);
            assert_eq!((out.code, out.stdout.as_str(), out.stderr.lines().count()), (2, "", 1), "{f}: {}", out.stderr);
        }
        fs::remove_dir_all(&dir).unwrap();
    }

    // ---- 0.6.0 step 1: --file shared/<name>.md ----

    const SHARED_READY: &str = "shared/2026-11-03_morgan-priya_1on1.md";
    const SHARED_FOUND: &str = "\
Not ready to share: the check found 21 things
shared/not-ready.md: line 11: 11 words in a row that also stand in the source summary's Other Insights section: \"Morgan tends to leave requests to other teams open ended, and\"
  > - Morgan tends to leave requests to other teams open ended, and you noticed.
shared/not-ready.md: line 12: the words \"Manager-only\"
  > - Manager-only: you are interviewing for a role on the billing team.
shared/not-ready.md: line 12: 8 words in a row that also stand in the source summary's Other Insights section: \"interviewing for a role on the billing team\"
  > - Manager-only: you are interviewing for a role on the billing team.
shared/not-ready.md: line 16: 18 words in a row that also stand in another person's entry under the source summary's Goals Review: \"The sweep will take fifteen minutes a day out of the hours he has left for the audit\"
  > - You run the sweep with Tomas. The sweep will take fifteen minutes a day out of the hours he has left for the audit.
shared/not-ready.md: line 17: 8 words in a row that also stand in a row of the source summary a shared note may not take: \"the escalation rota redesign as a stretch project\"
  > - Offer you the escalation rota redesign as a stretch project (suggested).
shared/not-ready.md: line 17: the mark \"(suggested)\"
  > - Offer you the escalation rota redesign as a stretch project (suggested).
shared/not-ready.md: line 24: the action item ID A-261105-1: it is defined in a meeting the \"For:\" person did not attend
  > | A-261105-1 | Finish the macro audit | Tomas | Friday |
shared/not-ready.md: line 25: the action item ID A-261199-1: no summary defines it
  > | A-261199-1 | Order the new headsets | Morgan | Not set |
shared/not-ready.md: line 29: 10 words in a row that also stand in a note in notes/notes.json: \"worried the sweep will slip once the holiday queue starts\"
  > - You are worried the sweep will slip once the holiday queue starts.
shared/not-ready.md: line 30: a path under a home folder: ~/Documents/refunds
  > - The export is in ~/Documents/refunds, or write to refunds@fennick.example.
shared/not-ready.md: line 30: an email address: refunds@fennick.example
  > - The export is in ~/Documents/refunds, or write to refunds@fennick.example.
shared/not-ready.md: line 31: 12 words in a row that also stand in the source summary's Other Insights section: \"ask finance whether a second approver can cover the Friday refund queue\"
  > - Next: ask finance whether a second approver can cover the Friday refund queue.
shared/not-ready.md: line 31: 12 words in a row that also stand in a row of the source summary a shared note may not take: \"ask finance whether a second approver can cover the Friday refund queue\"
  > - Next: ask finance whether a second approver can cover the Friday refund queue.
shared/not-ready.md: line 32: 10 words in a row that also stand in the source summary's Other Insights section: \"sit in on one finance approval call before month end\"
  > - You will sit in on one finance approval call before month end.
shared/not-ready.md: line 32: 10 words in a row that also stand in a row of the source summary a shared note may not take: \"sit in on one finance approval call before month end\"
  > - You will sit in on one finance approval call before month end.
shared/not-ready.md: line 33: 10 words in a row that also stand in the source summary's Other Insights section: \"move the audit's export job off the shared reporting server\"
  > - Still to do: move the audit's export job off the shared reporting server.
shared/not-ready.md: line 33: 10 words in a row that also stand in a row of the source summary a shared note may not take: \"move the audit's export job off the shared reporting server\"
  > - Still to do: move the audit's export job off the shared reporting server.
shared/not-ready.md: line 34: 10 words in a row that also stand in the source summary's Other Insights section: \"Finance takes more than a week to answer refund questions\"
  > - Finance takes more than a week to answer refund questions.
shared/not-ready.md: line 35: 7 words in a row that also stand in a row of the source summary a shared note may not take: \"with the billing lead for one afternoon\"
  > - I will pair you with the billing lead for one afternoon.
shared/not-ready.md: line 36: 8 words in a row that also stand in a row of the source summary a shared note may not take: \"draft a one-page guide to refund reason codes\"
  > - You will draft a one-page guide to refund reason codes.
shared/not-ready.md: line 37: 8 words in a row that also stand in a row of the source summary a shared note may not take: \"archive the retired macros before the audit closes\"
  > - Still to do: archive the retired macros before the audit closes.
Listed, not blocking: it names 1 colleague who was not in the meeting: Tomas Reyes (2 lines).
";

    /// A scratch copy of the shared notes' fixture workspace.
    fn shared_rules(name: &str) -> PathBuf {
        let dir = scratch(name);
        copy(Path::new(&repo("test/fixtures/shared-rules")), &dir);
        dir
    }

    #[test]
    fn shared_a_note_with_nothing_found_is_ready_to_share_and_lists_who_it_names() {
        let ws = repo("test/fixtures/shared-rules");
        let out = check(&["--check", &ws, "--file", SHARED_READY]);
        assert_eq!((out.code, out.stdout.as_str(), out.stderr.as_str()),
            (0, "Ready to share\nListed, not blocking: it names 1 colleague who was not in the meeting: Tomas Reyes (3 lines).\n", ""));
        let out = check(&["--check", &ws, "--file", SHARED_READY, "--json"]);
        assert_eq!((out.code, out.stderr.as_str()), (0, ""));
        assert_eq!(serde_json::from_str::<serde_json::Value>(&out.stdout).unwrap(), json!({ "file": SHARED_READY, "for": "Priya Nair",
            "source": "meeting-notes/2026-11-03_morgan-priya_1on1.md", "ready": true, "findings": [], "colleagues": [{ "name": "Tomas Reyes", "lines": 3 }] }));
        // So is the note whose every run the summary also states where a shared note may take it from; it names no one.
        let out = check(&["--check", &ws, "--file", "shared/also-stated.md"]);
        assert_eq!((out.code, out.stdout.as_str(), out.stderr.as_str()), (0, "Ready to share\n", ""));
        // A note that names no one else says only that it is ready.
        let dir = shared_rules("shared-alone");
        fs::write(dir.join("shared/alone.md"), "# Priya\n\n**For:** Priya Nair\n**Source:** meeting-notes/2026-11-03_morgan-priya_1on1.md\n\n## What we covered\n\n- The refund backlog.\n").unwrap();
        let out = check(&["--check", dir.to_str().unwrap(), "--file", "shared/alone.md"]);
        assert_eq!((out.code, out.stdout.as_str(), out.stderr.as_str()), (0, "Ready to share\n", ""));
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn shared_findings_exit_1_with_the_line_and_the_notes_own_line_and_nothing_is_written() {
        let dir = shared_rules("shared-found");
        let ws = dir.to_string_lossy().into_owned();
        let before = snapshot(&dir);
        let out = check(&["--check", &ws, "--file", "shared/not-ready.md"]);
        assert_eq!((out.code, out.stdout.as_str(), out.stderr.as_str()), (1, SHARED_FOUND, ""));
        let out = check(&["--check", &ws, "--file", "shared/not-ready.md", "--json"]);
        assert_eq!((out.code, out.stderr.as_str()), (1, ""));
        let said: serde_json::Value = serde_json::from_str(&out.stdout).unwrap();
        assert_eq!((said["ready"].clone(), said["findings"].as_array().unwrap().len(), said["colleagues"].clone()), (json!(false), 21, json!([{ "name": "Tomas Reyes", "lines": 2 }])));
        assert_eq!(said["findings"][5], json!({ "file": "shared/not-ready.md", "line": 17, "found": "the mark \"(suggested)\"",
            "quote": "- Offer you the escalation rota redesign as a stretch project (suggested)." }));
        // One thing found is counted as one; a line that is missing has no line to quote.
        fs::write(dir.join("shared/one.md"), "# Priya\n\n**For:** Priya Nair\n\n## What we covered\n\n- The refund backlog.\n").unwrap();
        let out = check(&["--check", &ws, "--file", "shared/one.md"]);
        assert_eq!((out.code, out.stdout.as_str()), (1, "Not ready to share: the check found 1 thing\nshared/one.md: no \"Source:\" line\n"));
        fs::remove_file(dir.join("shared/one.md")).unwrap();
        // The summaries' check is the same with shared/ there: a file in shared/ is never read as a meeting.
        let all = check(&["--check", &ws]);
        assert_eq!((all.code, all.stdout.as_str()), (0, "Nothing could not be read\n"));
        assert_eq!(snapshot(&dir), before);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn shared_file_takes_an_absolute_path_in_the_workspace_shared() {
        let ws = repo("test/fixtures/shared-rules");
        let by_name = check(&["--check", &ws, "--file", "shared/not-ready.md"]);
        for file in [format!("{ws}/shared/not-ready.md"), format!("{ws}/shared/../shared/not-ready.md")] {
            let by_path = check(&["--check", &ws, "--file", &file]);
            assert_eq!((by_path.code, by_path.stdout.as_str()), (1, SHARED_FOUND), "{file}");
            assert_eq!(by_path.stdout, by_name.stdout);
        }
        // A summary named by its path is still the summaries' check.
        let out = check(&["--check", &ws, "--file", &format!("{ws}/meeting-notes/2026-11-03_morgan-priya_1on1.md")]);
        assert_eq!((out.code, out.stdout.as_str()), (0, "Nothing could not be read\n"));
    }

    #[test]
    fn shared_a_folder_that_cannot_be_opened_or_has_no_such_note_exits_2() {
        let dir = shared_rules("shared-cannot");
        let ws = dir.to_string_lossy().into_owned();
        fs::write(dir.join("shared/notes.txt"), "x").unwrap();
        fs::create_dir_all(dir.join("shared/sub")).unwrap();
        let missing = dir.join("missing").to_string_lossy().into_owned();
        let sample = repo("sample-workspace");
        for list in [
            vec!["--check", missing.as_str(), "--file", "shared/not-ready.md"],
            vec!["--check", ws.as_str(), "--file", "shared/nope.md"],
            vec!["--check", ws.as_str(), "--file", "shared/notes.txt"],
            vec!["--check", ws.as_str(), "--file", "shared/sub"],
            vec!["--check", ws.as_str(), "--file", "shared/.."],
            // The sample ships no shared/ at all.
            vec!["--check", sample.as_str(), "--file", "shared/2026-09-15_kevin-sam_1on1.md"],
            vec!["--check", sample.as_str(), "--file", "shared/2026-09-15_kevin-sam_1on1.md", "--json"],
        ] {
            let out = check(&list);
            assert_eq!((out.code, out.stdout.as_str(), out.stderr.lines().count()), (2, "", 1), "{list:?}: {}", out.stderr);
        }
        let out = check(&["--check", &ws, "--file", "shared/nope.md"]);
        assert_eq!(out.stderr, format!("shared/nope.md: there is no such shared note in {ws}\n"));
        let out = check(&["--check", &ws, "--file", "notes.md"]);
        assert_eq!(out.stderr.lines().next().unwrap(), "--file notes.md: give a summary as meeting-notes/<name>.md, or a shared note as shared/<name>.md");
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_folder_or_file_that_cannot_be_opened_exits_2() {
        let dir = scratch("cannot");
        let missing = dir.join("missing").to_string_lossy().into_owned();
        let empty = dir.to_string_lossy().into_owned();
        let a_file = dir.join("a-file");
        fs::write(&a_file, "x").unwrap();
        for list in [
            vec!["--check", missing.as_str()],
            vec!["--check", empty.as_str()],
            vec!["--check", a_file.to_str().unwrap()],
            vec!["--check", &repo("starter-workspace"), "--file", "meeting-notes/nope.md"],
            vec!["--check", &repo("starter-workspace"), "--file", "meeting-notes/README.txt"],
        ] {
            let out = check(&list);
            assert_eq!(out.code, 2, "{list:?}");
            assert_eq!(out.stdout, "");
            assert_eq!(out.stderr.lines().count(), 1, "{list:?}: {}", out.stderr);
        }
        fs::remove_dir_all(&dir).unwrap();
    }
}
