// Export Team Playbook… (0.5.0 step 2): File > Export Team Playbook…, and "Export…" on the Playbook page, whose link
// is action:export-playbook (actions.rs hands it here). Both do the same thing:
//
//   1. The core's export check runs. If it found anything, the app says what and stops: nothing is exported, and
//      there is no way past the check.
//   2. A save panel picks where. The app makes a new folder there named team-playbook-<version>, the kit.
//   3. The kit's files are written into it: the ones from playbook/ as the check read them, byte for byte, and the
//      ones the core wrote (the plugin's files, the hooks files and the README).
//   4. The app says where the kit is and how many of each kind it holds.
//
// It never replaces anything: a place that already has that name is refused, and so is a place inside the open
// workspace. Nothing in the workspace is written. If a write fails, only the folder this export made is removed.
//
// Everything outside the app goes through the Outside trait, as actions go through System, so the tests write into a
// temporary folder and the app check's probe build is told where to save instead of asking.
use std::collections::BTreeSet;
use std::io;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

use chief_of_staff_core::kit::Kit;
use chief_of_staff_core::playbook::Finding;
use chief_of_staff_core::Core;
use tauri::{AppHandle, Manager};

use crate::State;

/// Everything an export does outside the app.
pub trait Outside {
    /// The save panel: the folder the kit's folder, named `folder`, is to be made in. None when it was cancelled.
    fn choose_place(&self, folder: &str) -> Option<PathBuf>;
    /// Makes one new folder. It fails if anything is already there.
    fn make_folder(&self, path: &Path) -> io::Result<()>;
    /// Writes one new file. It fails if anything is already there.
    fn write_file(&self, path: &Path, bytes: &[u8]) -> io::Result<()>;
    /// Removes the folder this export made, after a write into it failed.
    fn remove_folder(&self, path: &Path);
    /// Says how it went.
    fn tell(&self, message: &str);
    /// Says why nothing was exported.
    fn warn(&self, message: &str);
}

#[derive(Debug, PartialEq)]
pub enum Outcome {
    /// The check found this many things: nothing was asked and nothing was written.
    NotReady(usize),
    Cancelled,
    /// The place was refused, or a write failed: nothing is left behind.
    Refused,
    /// The kit's folder.
    Exported(PathBuf),
}

pub const NO_WORKSPACE: &str = "No workspace is open\n\nOpen a workspace with a playbook/ folder first: File > Choose Workspace…";

/// What the app says when the check found something: how many, and the first few, as the Playbook page lists them.
pub fn not_ready(findings: &[Finding]) -> String {
    const SHOWN: usize = 8;
    let n = findings.len();
    let mut out = format!("The playbook is not ready to export\n\nNothing was exported. The check found {n} thing{}:\n", if n == 1 { "" } else { "s" });
    for f in findings.iter().take(SHOWN) {
        let line = f.line.map(|l| format!("line {l}: ")).unwrap_or_default();
        out.push_str(&format!("\n{}: {line}{}", f.file, f.found));
    }
    if n > SHOWN { out.push_str(&format!("\n… and {} more.", n - SHOWN)); }
    out.push_str("\n\nThe Playbook page lists them, grouped by file. Fix them in the playbook's files, then export again.");
    out
}

/// A path as the kit may hold it: folders and a file name, with nothing that leaves the kit's folder.
fn inside(path: &str) -> Option<PathBuf> {
    if path.is_empty() || path.contains(['\\', '\0']) { return None; }
    let parts: Vec<&str> = path.split('/').collect();
    if parts.iter().any(|p| p.is_empty() || *p == "." || *p == "..") { return None; }
    let rel: PathBuf = parts.iter().collect();
    rel.components().all(|c| matches!(c, Component::Normal(_))).then_some(rel)
}

/// The folder as a person reads it, with the home folder shown as "~".
fn shown(path: &Path) -> String {
    crate::workspace::shown(path)
}

/// Runs the check and, if the playbook is ready, asks where and writes the kit.
pub fn export(core: &Core, out: &dyn Outside) -> Outcome {
    let kit = match core.playbook_kit() {
        Ok(Ok(kit)) => kit,
        Ok(Err(findings)) => {
            out.warn(&not_ready(&findings));
            return Outcome::NotReady(findings.len());
        }
        Err(e) => {
            out.warn(&format!("Nothing was exported\n\nThe playbook could not be read: {e:?}"));
            return Outcome::Refused;
        }
    };
    let Some(place) = out.choose_place(&kit.folder) else { return Outcome::Cancelled };
    write(&kit, &place, core.workspace().root(), out)
}

/// Writes the kit as a new folder in `place`. Refused, with nothing written, when the place is inside the workspace,
/// when the kit's folder already exists there, or when the kit names a path that would leave its folder.
pub fn write(kit: &Kit, place: &Path, workspace: &Path, out: &dyn Outside) -> Outcome {
    let refuse = |message: String| {
        out.warn(&message);
        Outcome::Refused
    };
    // The kit's own names first: nothing is made for a kit that would write outside its folder.
    let folder = inside(&kit.folder).filter(|f| f.components().count() == 1);
    let files: Option<Vec<(PathBuf, &[u8])>> = kit.files.iter().map(|f| Some((inside(&f.path)?, f.bytes.as_slice()))).collect();
    let (Some(folder), Some(files)) = (folder, files) else {
        return refuse("Nothing was exported\n\nThe kit names a file outside its own folder, so it was not written.".into());
    };
    // Where the place really is, with every link on the way followed, against where the workspace really is.
    let Ok(real_place) = std::fs::canonicalize(place).and_then(|p| if p.is_dir() { Ok(p) } else { Err(io::ErrorKind::NotADirectory.into()) }) else {
        return refuse(format!("Nothing was exported\n\nThis is not a folder the kit can be saved in:\n\n{}", shown(place)));
    };
    let Ok(real_workspace) = std::fs::canonicalize(workspace) else {
        return refuse("Nothing was exported\n\nThe open workspace's folder could not be found.".into());
    };
    if real_place.starts_with(&real_workspace) {
        return refuse(format!("Nothing was exported\n\nThis place is inside the open workspace:\n\n{}\n\nA kit is never written inside a workspace. Choose a place outside it.", shown(place)));
    }
    let target = real_place.join(&folder);
    // Anything by that name, even a link that points nowhere.
    if std::fs::symlink_metadata(&target).is_ok() {
        return refuse(format!("Nothing was exported, because this already exists:\n\n{}\n\nAn export never replaces a file or folder. Move it away, or choose another place.", shown(&target)));
    }
    if let Err(e) = out.make_folder(&target) {
        return refuse(format!("Nothing was exported\n\nThe kit's folder could not be made:\n\n{}\n\n{e}", shown(&target)));
    }
    let mut made: BTreeSet<PathBuf> = BTreeSet::new();
    let written = files.iter().try_for_each(|(rel, bytes)| {
        let mut at = target.clone();
        for part in rel.parent().into_iter().flat_map(Path::components) {
            at.push(part);
            if made.insert(at.clone()) { out.make_folder(&at)?; }
        }
        out.write_file(&target.join(rel), bytes)
    });
    if let Err(e) = written {
        out.remove_folder(&target);
        return refuse(format!("Nothing was exported\n\nA file could not be written, so the kit's folder was removed again:\n\n{}\n\n{e}", shown(&target)));
    }
    out.tell(&format!("The team playbook kit is ready\n\n{}\n\nIt holds {}, with a README.md that says how to install it.", shown(&target), kit.holds()));
    Outcome::Exported(target)
}

/// One export at a time, however many times the button or the menu item is clicked.
static EXPORTING: AtomicBool = AtomicBool::new(false);

/// File > Export Team Playbook…, or "Export…" on the Playbook page. Off the main thread: the panel and the messages wait.
pub fn start(app: &AppHandle) {
    if EXPORTING.swap(true, Ordering::SeqCst) { return; }
    let app = app.clone();
    std::thread::spawn(move || {
        let core = app.state::<State>().core.read().unwrap().clone();
        let out = mac::Mac { app: app.clone() };
        match core {
            Some(core) => {
                let outcome = export(&core, &out);
                #[cfg(feature = "probe")]
                crate::probe::log(&format!("export outcome {}", serde_json::json!(format!("{outcome:?}"))));
                let _ = outcome;
            }
            None => out.warn(NO_WORKSPACE),
        }
        EXPORTING.store(false, Ordering::SeqCst);
    });
}

/// The files, written for real: each call makes one new thing and never replaces one.
pub mod disk {
    use std::io::{self, Write};
    use std::path::Path;

    pub fn make_folder(path: &Path) -> io::Result<()> {
        std::fs::create_dir(path)
    }

    pub fn write_file(path: &Path, bytes: &[u8]) -> io::Result<()> {
        let mut file = std::fs::OpenOptions::new().write(true).create_new(true).open(path)?;
        file.write_all(bytes)
    }

    pub fn remove_folder(path: &Path) {
        let _ = std::fs::remove_dir_all(path);
    }
}

/// The Outside that does it: the save panel, the disk and the app's dialogs. The probe build is told where to save
/// (MC_PROBE_EXPORT) and prints its messages instead of showing them.
mod mac {
    use std::io;
    use std::path::{Path, PathBuf};

    use tauri::AppHandle;

    use super::disk;

    pub struct Mac {
        pub app: AppHandle,
    }

    impl super::Outside for Mac {
        #[cfg(not(feature = "probe"))]
        fn choose_place(&self, folder: &str) -> Option<PathBuf> {
            use tauri_plugin_dialog::DialogExt;
            // The panel offers the kit's own name; the kit always gets that name, in the folder that was chosen.
            let mut panel = self.app.dialog().file().set_title("Choose where to save the team playbook kit")
                .set_file_name(folder).set_can_create_directories(true);
            if let Some(w) = crate::workspace::front(&self.app) { panel = panel.set_parent(&w); }
            let chosen = panel.blocking_save_file()?.into_path().ok()?;
            chosen.parent().map(Path::to_path_buf)
        }
        #[cfg(feature = "probe")]
        fn choose_place(&self, folder: &str) -> Option<PathBuf> {
            crate::probe::log(&format!("export panel {}", serde_json::json!(folder)));
            let _ = &self.app;
            crate::probe::export_place()
        }
        fn make_folder(&self, path: &Path) -> io::Result<()> { disk::make_folder(path) }
        fn write_file(&self, path: &Path, bytes: &[u8]) -> io::Result<()> { disk::write_file(path, bytes) }
        fn remove_folder(&self, path: &Path) { disk::remove_folder(path) }
        #[cfg(not(feature = "probe"))]
        fn tell(&self, message: &str) { crate::workspace::tell(&self.app, tauri_plugin_dialog::MessageDialogKind::Info, message); }
        #[cfg(not(feature = "probe"))]
        fn warn(&self, message: &str) { crate::workspace::tell(&self.app, tauri_plugin_dialog::MessageDialogKind::Warning, message); }
        #[cfg(feature = "probe")]
        fn tell(&self, message: &str) { crate::probe::log(&format!("export told {}", serde_json::json!(message))); }
        #[cfg(feature = "probe")]
        fn warn(&self, message: &str) { crate::probe::log(&format!("export warned {}", serde_json::json!(message))); }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chief_of_staff_core::kit::KitFile;
    use chief_of_staff_core::{Policy, Workspace};
    use std::collections::BTreeMap;
    use std::fs;
    use std::sync::Mutex;

    /// An Outside for the tests: the "panel" answers with a folder made for the test, the writes are real and go there,
    /// and the messages are kept. `fail_at` makes the nth file written fail, as a full disk would.
    struct Scratch {
        place: Option<PathBuf>,
        fail_at: Option<usize>,
        asked: Mutex<Vec<String>>,
        told: Mutex<Vec<String>>,
        warned: Mutex<Vec<String>>,
        written: Mutex<usize>,
    }

    impl Scratch {
        fn saving_in(place: &Path) -> Scratch {
            Scratch { place: Some(place.to_path_buf()), fail_at: None, asked: Default::default(), told: Default::default(), warned: Default::default(), written: Default::default() }
        }
        fn told(&self) -> Vec<String> { self.told.lock().unwrap().clone() }
        fn warned(&self) -> Vec<String> { self.warned.lock().unwrap().clone() }
        fn asked(&self) -> Vec<String> { self.asked.lock().unwrap().clone() }
    }

    impl Outside for Scratch {
        fn choose_place(&self, folder: &str) -> Option<PathBuf> {
            self.asked.lock().unwrap().push(folder.to_string());
            self.place.clone()
        }
        fn make_folder(&self, path: &Path) -> io::Result<()> { disk::make_folder(path) }
        fn write_file(&self, path: &Path, bytes: &[u8]) -> io::Result<()> {
            let mut n = self.written.lock().unwrap();
            *n += 1;
            if self.fail_at == Some(*n) { return Err(io::Error::other("the disk is full")); }
            disk::write_file(path, bytes)
        }
        fn remove_folder(&self, path: &Path) { disk::remove_folder(path) }
        fn tell(&self, message: &str) { self.told.lock().unwrap().push(message.to_string()); }
        fn warn(&self, message: &str) { self.warned.lock().unwrap().push(message.to_string()); }
    }

    fn scratch(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("mc-export-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        // As the save panel gives it: /private/var/…, not /var/….
        fs::canonicalize(dir).unwrap()
    }

    fn repo(name: &str) -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join(name)
    }

    /// Every file under a folder, by its path from there, with its bytes. A link is listed as what it points at.
    fn tree(root: &Path) -> BTreeMap<String, Vec<u8>> {
        fn walk(root: &Path, dir: &Path, out: &mut BTreeMap<String, Vec<u8>>) {
            for entry in fs::read_dir(dir).unwrap() {
                let entry = entry.unwrap();
                let kind = entry.file_type().unwrap();
                let rel = entry.path().strip_prefix(root).unwrap().to_string_lossy().into_owned();
                if kind.is_symlink() { out.insert(format!("{rel} ->"), fs::read_link(entry.path()).unwrap().to_string_lossy().into_owned().into_bytes()); }
                else if kind.is_dir() { out.insert(format!("{rel}/"), Vec::new()); walk(root, &entry.path(), out); }
                else { out.insert(rel, fs::read(entry.path()).unwrap()); }
            }
        }
        let mut out = BTreeMap::new();
        walk(root, root, &mut out);
        out
    }

    const PEOPLE: &str = "# People\n\n| Name | Role | Relationship | Also called |\n|---|---|---|---|\n| Kevin Collins | SRE Manager | me | Kevin |\n| Dana Whitfield | Kevin's manager | manager | Dana |\n";

    /// A workspace: a copy of the sample (meeting notes, people.md, a ledger and the rest) with the tests' full
    /// playbook in it, then whatever `more` changes in playbook/. Beside it, an empty folder to save in.
    fn workspace(name: &str, more: impl FnOnce(&Path)) -> (PathBuf, PathBuf, Core) {
        let dir = scratch(name);
        let (ws, place) = (dir.join("My Workspace"), dir.join("Exports"));
        crate::workspace::copy_new_folder(&repo("sample-workspace"), &ws).unwrap();
        // The tests' full playbook, in place of the one the sample ships (0.5.0 step 3).
        fs::remove_dir_all(ws.join("playbook")).unwrap();
        crate::workspace::copy_new_folder(&repo("test/fixtures/playbook-full/playbook"), &ws.join("playbook")).unwrap();
        fs::write(ws.join("people.md"), PEOPLE).unwrap();
        fs::create_dir(&place).unwrap();
        more(&ws.join("playbook"));
        let core = Core::new(Workspace::new(&ws), Policy::app_scheme(crate::ORIGIN), |_| {});
        (dir, place, core)
    }

    const MADE: [&str; 5] = [".claude-plugin/marketplace.json", ".claude-plugin/plugin.json", "README.md", "hooks/hooks.json", "settings-hooks.json"];

    #[test]
    fn a_clean_playbook_exports_to_a_new_folder_named_for_its_version_and_the_workspace_is_unchanged() {
        let (dir, place, core) = workspace("clean", |playbook| {
            fs::write(playbook.join("skills/handoff-note/example.md"), "An example.\r\nNo newline at the end").unwrap();
        });
        let ws = core.workspace().root().to_path_buf();
        let before = tree(&ws);
        let out = Scratch::saving_in(&place);
        let kit = place.join("team-playbook-1.2.0");
        assert_eq!(export(&core, &out), Outcome::Exported(kit.clone()));
        assert_eq!(out.asked(), ["team-playbook-1.2.0"]);
        assert!(out.warned().is_empty());

        // The place holds the kit's folder and nothing else; the workspace is as it was, file for file.
        assert_eq!(fs::read_dir(&place).unwrap().count(), 1);
        assert_eq!(tree(&ws), before);
        let files = tree(&kit);
        assert_eq!(files.keys().map(String::as_str).collect::<Vec<_>>(), [
            ".claude-plugin/", ".claude-plugin/marketplace.json", ".claude-plugin/plugin.json", "CHANGELOG.md", "README.md", "agents/", "agents/release-notes.md",
            "hooks/", "hooks/block-force-push.sh", "hooks/hooks.json", "hooks/keep-secrets-out.sh", "rules.md", "settings-hooks.json",
            "skills/", "skills/decision-record/", "skills/decision-record/SKILL.md", "skills/handoff-note/", "skills/handoff-note/SKILL.md", "skills/handoff-note/example.md",
        ]);
        // Byte for byte what playbook/ holds, apart from the five files the app writes; and every file of playbook/ is there.
        let playbook = tree(&ws.join("playbook"));
        for (path, bytes) in files.iter().filter(|(p, _)| !p.ends_with('/')) {
            if MADE.contains(&path.as_str()) { assert!(!playbook.contains_key(path), "{path}"); } else { assert_eq!(Some(bytes), playbook.get(path), "{path}"); }
        }
        for path in playbook.keys() { assert!(files.contains_key(path), "{path}"); }
        // Nothing from the rest of the workspace: none of its meeting notes, its people or its ledger.
        let kit_text: String = files.values().map(|b| String::from_utf8_lossy(b).into_owned()).collect();
        for outside in ["Whitfield", "Praveen", "Harborline", "A-260505-1", "Manager-only", &*dir.to_string_lossy()] { assert!(!kit_text.contains(outside), "{outside}"); }

        // Afterwards: where the kit is, and how many of each kind it holds.
        let told = out.told();
        assert_eq!(told.len(), 1);
        assert!(told[0].starts_with("The team playbook kit is ready\n\n") && told[0].contains("team-playbook-1.2.0\n"), "{}", told[0]);
        assert!(told[0].ends_with("It holds 4 standing rules, 2 skills, 1 agent and 2 guardrails, with a README.md that says how to install it."), "{}", told[0]);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn while_the_check_finds_anything_nothing_is_asked_and_nothing_is_written() {
        let cases: Vec<(&str, Box<dyn Fn(&Path)>, &str)> = vec![
            ("could-not-read", Box::new(|p| fs::write(p.join("rules.md"), "Purpose:\nLast reviewed: 2026-10-01\n\n1. One.\n").unwrap()), "playbook/rules.md: \"Purpose:\" line could not read"),
            ("no-tool", Box::new(|p| fs::write(p.join("hooks/x.sh"), "#!/bin/sh\n# Purpose: p\n# Blocks: b\n# Last reviewed: 2026-10-01\n").unwrap()), "playbook/hooks/x.sh: \"Tool:\" line could not read"),
            ("not-text", Box::new(|p| fs::write(p.join("skills/handoff-note/logo.png"), [0x89u8, 0, 0xff]).unwrap()), "playbook/skills/handoff-note/logo.png: is not text"),
            ("no-version", Box::new(|p| fs::remove_file(p.join("CHANGELOG.md")).unwrap()), "playbook/CHANGELOG.md: not found, so the playbook has no version"),
            ("a-name", Box::new(|p| fs::write(p.join("skills/handoff-note/who.md"), "First line.\nAsk Dana.\n").unwrap()), "playbook/skills/handoff-note/who.md: line 2: the name \"Dana\", from people.md"),
            ("a-home-path", Box::new(|p| fs::write(p.join("skills/handoff-note/where.md"), "In ~/handoffs\n").unwrap()), "playbook/skills/handoff-note/where.md: line 1: a path under a home folder: ~/handoffs"),
            ("an-email", Box::new(|p| fs::write(p.join("skills/handoff-note/mail.md"), "Write to team@example.com\n").unwrap()), "playbook/skills/handoff-note/mail.md: line 1: an email address: team@example.com"),
            ("manager-only", Box::new(|p| fs::write(p.join("skills/handoff-note/note.md"), "From a Manager-only note.\n").unwrap()), "playbook/skills/handoff-note/note.md: line 1: the words \"Manager-only\""),
            #[cfg(unix)]
            ("a-link", Box::new(|p| std::os::unix::fs::symlink(p.join("../people.md"), p.join("agents/people.md")).unwrap()), "playbook/agents/people.md: is a link, not a file"),
        ];
        for (name, change, line) in cases {
            let (dir, place, core) = workspace(name, |p| change(p));
            let before = tree(&dir);
            let out = Scratch::saving_in(&place);
            assert!(matches!(export(&core, &out), Outcome::NotReady(n) if n >= 1), "{name}");
            assert!(out.asked().is_empty() && out.told().is_empty(), "{name}: no panel and no success");
            let warned = out.warned();
            assert_eq!(warned.len(), 1, "{name}");
            assert!(warned[0].starts_with("The playbook is not ready to export\n\nNothing was exported. The check found ") && warned[0].contains(&format!("\n{line}")), "{name}: {}", warned[0]);
            assert_eq!(tree(&dir), before, "{name}: nothing was written anywhere");
            fs::remove_dir_all(&dir).unwrap();
        }
    }

    // 0.5.0 step 3: the sample and the starter ship a starter playbook, and each exports as shipped.
    #[test]
    fn the_sample_and_the_starter_export_their_own_playbook_as_shipped() {
        for name in ["sample-workspace", "starter-workspace"] {
            let dir = scratch(&format!("shipped-{name}"));
            let (ws, place) = (dir.join("ws"), dir.join("Exports"));
            crate::workspace::copy_new_folder(&repo(name), &ws).unwrap();
            fs::create_dir(&place).unwrap();
            let core = Core::new(Workspace::new(&ws), Policy::app_scheme(crate::ORIGIN), |_| {});
            let before = tree(&ws);
            let out = Scratch::saving_in(&place);
            let kit = place.join("team-playbook-1.0.0");
            assert_eq!(export(&core, &out), Outcome::Exported(kit.clone()), "{name}: {:?}", out.warned());
            assert!(out.told()[0].ends_with("It holds 3 standing rules, 2 skills, 0 agents and 1 guardrail, with a README.md that says how to install it."), "{}", out.told()[0]);
            assert_eq!(tree(&ws), before, "{name}");
            let files = tree(&kit);
            assert_eq!(files.keys().map(String::as_str).collect::<Vec<_>>(), [
                ".claude-plugin/", ".claude-plugin/marketplace.json", ".claude-plugin/plugin.json", "CHANGELOG.md", "README.md",
                "hooks/", "hooks/block-destructive.sh", "hooks/hooks.json", "rules.md", "settings-hooks.json",
                "skills/", "skills/handover-note/", "skills/handover-note/SKILL.md", "skills/incident-summary/", "skills/incident-summary/SKILL.md",
            ], "{name}");
            // The guardrail is connected to Bash, and the README says what it blocks in the script's own words.
            let hooks: serde_json::Value = serde_json::from_slice(&files["hooks/hooks.json"]).unwrap();
            assert_eq!(hooks, serde_json::json!({ "hooks": { "PreToolUse": [{ "matcher": "Bash", "hooks": [{ "type": "command", "command": "sh \"${CLAUDE_PLUGIN_ROOT}/hooks/block-destructive.sh\"" }] }] } }));
            let readme = String::from_utf8(files["README.md"].clone()).unwrap();
            assert!(readme.contains("- `block-destructive.sh`, before the Bash tool.\n  Blocks: `rm -rf` on `/` or a home folder, `git push --force`, `git reset --hard`, and `DROP DATABASE` or `DROP TABLE`.\n"), "{readme}");
            // No one from the sample is in the kit, and nothing of this computer.
            let kit_text: String = files.values().map(|b| String::from_utf8_lossy(b).into_owned()).collect();
            for outside in ["Kevin", "Collins", "Dana", "Praveen", "Riley", "Torres", "Harborline", &*dir.to_string_lossy()] { assert!(!kit_text.contains(outside), "{name}: {outside}"); }
            fs::remove_dir_all(&dir).unwrap();
        }
    }

    #[test]
    fn a_workspace_with_no_playbook_has_nothing_to_export() {
        let dir = scratch("none");
        let ws = dir.join("ws");
        crate::workspace::copy_new_folder(&repo("starter-workspace"), &ws).unwrap();
        fs::remove_dir_all(ws.join("playbook")).unwrap();
        let core = Core::new(Workspace::new(&ws), Policy::app_scheme(crate::ORIGIN), |_| {});
        let before = tree(&dir);
        let out = Scratch::saving_in(&dir);
        assert_eq!(export(&core, &out), Outcome::NotReady(1));
        assert!(out.warned()[0].contains("\nplaybook: not found: this workspace has no playbook/ folder to export"), "{}", out.warned()[0]);
        assert_eq!(tree(&dir), before);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn cancelling_the_panel_writes_nothing() {
        let (dir, _, core) = workspace("cancel", |_| {});
        let before = tree(&dir);
        let out = Scratch { place: None, ..Scratch::saving_in(&dir) };
        assert_eq!(export(&core, &out), Outcome::Cancelled);
        assert!(out.told().is_empty() && out.warned().is_empty());
        assert_eq!(tree(&dir), before);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn an_existing_folder_file_or_link_of_that_name_is_never_replaced() {
        let (dir, place, core) = workspace("exists", |_| {});
        let kit = place.join("team-playbook-1.2.0");
        // A folder with something in it, an empty folder, a file, and a link that points nowhere.
        let cases: Vec<Box<dyn Fn()>> = vec![
            Box::new(|| { fs::create_dir(&kit).unwrap(); fs::write(kit.join("README.md"), "mine").unwrap(); }),
            Box::new(|| fs::create_dir(&kit).unwrap()),
            Box::new(|| fs::write(&kit, "a file").unwrap()),
            #[cfg(unix)]
            Box::new(|| std::os::unix::fs::symlink(place.join("nowhere"), &kit).unwrap()),
        ];
        for (i, make) in cases.iter().enumerate() {
            make();
            let before = tree(&dir);
            let out = Scratch::saving_in(&place);
            assert_eq!(export(&core, &out), Outcome::Refused, "case {i}");
            assert!(out.warned()[0].starts_with("Nothing was exported, because this already exists:\n\n") && out.warned()[0].contains("An export never replaces a file or folder."), "{}", out.warned()[0]);
            assert!(out.told().is_empty());
            assert_eq!(tree(&dir), before, "case {i}: left exactly as it was");
            if kit.is_dir() { fs::remove_dir_all(&kit).unwrap(); } else { fs::remove_file(&kit).unwrap(); }
        }
        // With the name free again, the export goes through.
        assert_eq!(export(&core, &Scratch::saving_in(&place)), Outcome::Exported(kit.clone()));
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_place_inside_the_open_workspace_is_refused() {
        let (dir, place, core) = workspace("inside", |_| {});
        let ws = core.workspace().root().to_path_buf();
        fs::create_dir_all(ws.join("exports/deep")).unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(&ws, place.join("link-to-workspace")).unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(ws.join("playbook"), dir.join("link-to-playbook")).unwrap();
        let before = tree(&dir);
        let mut places = vec![ws.clone(), ws.join("exports"), ws.join("exports/deep"), ws.join("playbook"), ws.join("exports/../playbook/skills")];
        // Reached through a link, it is still inside the workspace.
        if cfg!(unix) { places.extend([place.join("link-to-workspace"), place.join("link-to-workspace/exports"), dir.join("link-to-playbook")]); }
        for inside in places {
            let out = Scratch::saving_in(&inside);
            assert_eq!(export(&core, &out), Outcome::Refused, "{}", inside.display());
            assert!(out.warned()[0].contains("is inside the open workspace") && out.warned()[0].contains("A kit is never written inside a workspace."), "{}", out.warned()[0]);
            assert_eq!(tree(&dir), before, "{}", inside.display());
        }
        // A place that is not there, or is a file, is refused too.
        for bad in [dir.join("nowhere"), ws.join("people.md")] {
            let out = Scratch::saving_in(&bad);
            assert_eq!(export(&core, &out), Outcome::Refused);
            assert_eq!(tree(&dir), before);
        }
        // Beside the workspace, in the folder that holds it, is outside it.
        assert_eq!(export(&core, &Scratch::saving_in(&dir)), Outcome::Exported(dir.join("team-playbook-1.2.0")));
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn if_a_write_fails_the_folder_the_export_made_is_removed_and_nothing_else() {
        let (dir, place, core) = workspace("fails", |_| {});
        fs::write(place.join("keep.txt"), "mine").unwrap();
        let before = tree(&dir);
        for nth in [1, 4, 12] {
            let out = Scratch { fail_at: Some(nth), ..Scratch::saving_in(&place) };
            assert_eq!(export(&core, &out), Outcome::Refused, "file {nth}");
            assert!(out.warned()[0].contains("A file could not be written, so the kit's folder was removed again") && out.warned()[0].ends_with("the disk is full"), "{}", out.warned()[0]);
            assert!(out.told().is_empty());
            assert_eq!(tree(&dir), before, "file {nth}");
        }
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_kit_that_names_a_path_outside_its_folder_is_not_written_at_all() {
        let dir = scratch("names");
        let (ws, place) = (dir.join("ws"), dir.join("place"));
        fs::create_dir_all(&ws).unwrap();
        fs::create_dir_all(&place).unwrap();
        let kit = |folder: &str, path: &str| Kit {
            version: "1.0".into(), folder: folder.into(), rules: None, skills: vec![], agents: vec![], guardrails: vec![],
            files: vec![KitFile { path: "README.md".into(), bytes: b"ok".to_vec(), from: None }, KitFile { path: path.into(), bytes: b"escaped".to_vec(), from: None }],
        };
        let before = tree(&dir);
        for path in ["../outside.md", "skills/../../outside.md", "/tmp/outside.md", "skills//x.md", "./x.md", "skills/./x.md", "", "skills\\..\\x.md", "a\0b", "..", "skills/.."] {
            let out = Scratch::saving_in(&place);
            assert_eq!(write(&kit("team-playbook-1.0", path), &place, &ws, &out), Outcome::Refused, "{path:?}");
            assert!(out.warned()[0].contains("names a file outside its own folder"), "{}", out.warned()[0]);
            assert_eq!(tree(&dir), before, "{path:?}");
        }
        for folder in ["..", "../team-playbook-1.0", "a/b", "/tmp/kit", "", "."] {
            let out = Scratch::saving_in(&place);
            assert_eq!(write(&kit(folder, "rules.md"), &place, &ws, &out), Outcome::Refused, "{folder:?}");
            assert_eq!(tree(&dir), before, "{folder:?}");
        }
        assert_eq!(write(&kit("team-playbook-1.0", "skills/a/SKILL.md"), &place, &ws, &Scratch::saving_in(&place)), Outcome::Exported(place.join("team-playbook-1.0")));
        assert_eq!(fs::read(place.join("team-playbook-1.0/skills/a/SKILL.md")).unwrap(), b"escaped");
        fs::remove_dir_all(&dir).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn nothing_behind_a_link_reaches_a_kit_even_from_inside_the_workspace() {
        use std::os::unix::fs::symlink;
        // Each of these alone blocks the export (above). Here the check is asked nothing: with each link in place, the
        // playbook has no kit to give, so there is no way for what the link points at to be written.
        let (dir, place, core) = workspace("links", |playbook| {
            let root = playbook.parent().unwrap();
            fs::remove_file(playbook.join("rules.md")).unwrap();
            symlink(root.join("people.md"), playbook.join("rules.md")).unwrap();
            symlink(root.join("meeting-notes"), playbook.join("skills/notes")).unwrap();
        });
        let before = tree(&dir);
        let out = Scratch::saving_in(&place);
        assert_eq!(export(&core, &out), Outcome::NotReady(2));
        assert!(out.warned()[0].contains("\nplaybook/rules.md: is a link, not a file\nplaybook/skills/notes: is a link, not a file"), "{}", out.warned()[0]);
        assert!(core.playbook_kit().unwrap().is_err());
        assert_eq!(tree(&dir), before);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn the_message_for_a_playbook_that_is_not_ready_lists_the_first_findings_and_counts_the_rest() {
        let finding = |i: usize| Finding { file: format!("playbook/skills/s{i}/SKILL.md"), found: "an email address: a@b.co".into(), line: Some(i) };
        let one = not_ready(&[Finding { file: "playbook/CHANGELOG.md".into(), found: "not found, so the playbook has no version".into(), line: None }]);
        assert_eq!(one, "The playbook is not ready to export\n\nNothing was exported. The check found 1 thing:\n\nplaybook/CHANGELOG.md: not found, so the playbook has no version\n\nThe Playbook page lists them, grouped by file. Fix them in the playbook's files, then export again.");
        let many = not_ready(&(1..=11).map(finding).collect::<Vec<_>>());
        assert!(many.contains("The check found 11 things:\n\nplaybook/skills/s1/SKILL.md: line 1: an email address: a@b.co\n"), "{many}");
        assert!(many.contains("\nplaybook/skills/s8/SKILL.md: line 8: an email address: a@b.co\n… and 3 more.\n\n") && !many.contains("s9/"), "{many}");
    }
}
