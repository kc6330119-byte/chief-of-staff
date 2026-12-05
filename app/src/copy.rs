// Copy on a shared note (0.6.0 step 2): "Copy" in a meeting's Shared note block and on the note's own page, whose link
// is action:copy-shared-note:<the note's file name> (actions.rs hands it here).
//
//   1. The app asks the core for the note's content for copying. The core runs the check again, there and then, and
//      hands the content over only when it finds nothing: otherwise the app gets what the check found and no content.
//      There is no other way to the content, and no way past the check.
//   2. The content goes on the clipboard as one item in two forms: the formatted text (HTML, the note drawn as the app
//      draws it), and the plain text, which is the note's Markdown exactly as the check read it. Where it is pasted
//      takes the form it prefers: a mail or a document the formatted text, a plain text box the Markdown.
//   3. The page is told how it went, in one line it shows beside the button.
//
// Nothing is written anywhere: not in the workspace, and no file outside it. The pages have no way to the clipboard
// or to the app; the click is an address the window catches, as for the other actions.
//
// Everything outside the app goes through the Outside trait, so the tests record what would be put on the clipboard.
// The app check's probe build puts it on a pasteboard of its own, never the clipboard, and prints what that holds.
use std::sync::atomic::{AtomicBool, Ordering};

use chief_of_staff_core::Core;
use tauri::{AppHandle, Manager};

use crate::{State, WINDOW};

/// Before the note's file name in Copy's address. The page writes the name percent-encoded.
pub const COPY: &str = "action:copy-shared-note:";

pub const COPIED: &str = "Copied. Paste it into a message or a document.";
pub const NO_WORKSPACE: &str = "Nothing was copied: no workspace is open.";

/// Everything a copy does outside the app.
pub trait Outside {
    /// Puts one item on the clipboard in two forms, the formatted text and the plain text, in place of what it held.
    fn put(&self, html: &str, plain: &str) -> Result<(), String>;
    /// Tells the page how it went.
    fn say(&self, ok: bool, message: &str);
}

#[derive(Debug, PartialEq)]
pub enum Outcome {
    Copied,
    /// The check found this many things: the core handed over no content, and the clipboard was not touched.
    NotReady(usize),
    /// shared/ has no note by that name.
    NoNote,
    /// The note could not be read, or the clipboard refused it.
    Failed,
}

/// What the page is told when the check found something.
pub fn not_ready(found: usize) -> String {
    format!("Nothing was copied. The check found {found} thing{} in this note: fix {} in the note, then copy.",
        if found == 1 { "" } else { "s" }, if found == 1 { "it" } else { "them" })
}

/// The note an address names: what follows "action:copy-shared-note:", with its percent-encoding undone. None for any
/// other address, and for a name that doesn't decode. The name is only ever compared with the names the core lists
/// from shared/; it is never opened as a path and never goes into a command.
pub fn named(address: &str) -> Option<String> {
    let encoded = address.strip_prefix(COPY)?;
    let bytes = encoded.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            out.push(u8::from_str_radix(encoded.get(i + 1..i + 3)?, 16).ok()?);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok().filter(|name| !name.is_empty())
}

/// Asks the core for the note's content and, if it hands it over, puts it on the clipboard.
pub fn copy(core: &Core, name: &str, out: &dyn Outside) -> Outcome {
    match core.shared_copy(name) {
        Ok(Some(Ok(content))) => match out.put(&content.html, &content.markdown) {
            Ok(()) => {
                out.say(true, COPIED);
                Outcome::Copied
            }
            Err(e) => {
                out.say(false, &format!("Nothing was copied: the clipboard could not be used ({e})."));
                Outcome::Failed
            }
        },
        Ok(Some(Err(findings))) => {
            out.say(false, &not_ready(findings.len()));
            Outcome::NotReady(findings.len())
        }
        Ok(None) => {
            out.say(false, "Nothing was copied: shared/ has no note by that name.");
            Outcome::NoNote
        }
        Err(_) => {
            out.say(false, "Nothing was copied: the note could not be read.");
            Outcome::Failed
        }
    }
}

/// Tells the page in the main window something, in one line: the page shows it where it has a place for it. The message
/// is the app's own words, sent as data; nothing read from a workspace is ever run as script.
pub fn say(app: &AppHandle, ok: bool, message: &str) {
    let detail = serde_json::json!({ "ok": ok, "message": message });
    #[cfg(feature = "probe")]
    crate::probe::log(&format!("said {detail}"));
    if let Some(window) = app.get_webview_window(WINDOW) {
        let _ = window.eval(format!("window.dispatchEvent(new CustomEvent('app-said', {{ detail: {detail} }}));"));
    }
}

/// Tells the page in the main window that the window has become active again, as it does when the manager comes back
/// from Terminal. The page reads its shared-note parts again (the Meetings list's lines, a meeting's Shared note block
/// or the note on View) and draws the ones that changed. Only the event goes: it carries nothing, and nothing is written.
pub fn active(app: &AppHandle) {
    #[cfg(feature = "probe")]
    crate::probe::log("active");
    if let Some(window) = app.get_webview_window(WINDOW) {
        let _ = window.eval("window.dispatchEvent(new CustomEvent('app-active'));");
    }
}

/// One copy at a time, however many times the button is clicked.
static COPYING: AtomicBool = AtomicBool::new(false);

/// "Copy" on a shared note. Off the main thread, as the other actions are.
pub fn start(app: &AppHandle, name: String) {
    if COPYING.swap(true, Ordering::SeqCst) { return; }
    let app = app.clone();
    std::thread::spawn(move || {
        let core = app.state::<State>().core.read().unwrap().clone();
        match core {
            Some(core) => {
                let outcome = copy(&core, &name, &mac::Mac { app: app.clone() });
                #[cfg(feature = "probe")]
                crate::probe::log(&format!("copy outcome {}", serde_json::json!(format!("{outcome:?}"))));
                let _ = outcome;
            }
            None => say(&app, false, NO_WORKSPACE),
        }
        COPYING.store(false, Ordering::SeqCst);
    });
}

/// The Mac's pasteboards. The clipboard is the general one.
#[cfg(target_os = "macos")]
pub mod pasteboard {
    use objc2_app_kit::{NSPasteboard, NSPasteboardTypeHTML, NSPasteboardTypeString};
    use objc2_foundation::NSString;

    /// Empties `board` and gives it one item in two forms: `html` as its HTML (public.html) and `plain` as its plain
    /// text (public.utf8-plain-text).
    pub fn put(board: &NSPasteboard, html: &str, plain: &str) -> Result<(), String> {
        // The two type names are constants of AppKit.
        let (html_type, plain_type) = unsafe { (NSPasteboardTypeHTML, NSPasteboardTypeString) };
        board.clearContents();
        if !board.setString_forType(&NSString::from_str(html), html_type) { return Err("it did not take the formatted text".into()); }
        if !board.setString_forType(&NSString::from_str(plain), plain_type) { return Err("it did not take the plain text".into()); }
        Ok(())
    }

    /// The clipboard. Not in the probe build, which never uses it.
    #[cfg(not(feature = "probe"))]
    pub fn put_on_clipboard(html: &str, plain: &str) -> Result<(), String> {
        put(&NSPasteboard::generalPasteboard(), html, plain)
    }

    #[cfg(any(test, feature = "probe"))]
    /// What `board` holds: the names of its types, and its HTML and plain text.
    pub struct Held {
        pub types: Vec<String>,
        pub html: Option<String>,
        pub plain: Option<String>,
    }

    #[cfg(any(test, feature = "probe"))]
    pub fn held(board: &NSPasteboard) -> Held {
        let (html_type, plain_type) = unsafe { (NSPasteboardTypeHTML, NSPasteboardTypeString) };
        Held {
            types: board.types().map(|types| types.iter().map(|t| t.to_string()).collect()).unwrap_or_default(),
            html: board.stringForType(html_type).map(|s| s.to_string()),
            plain: board.stringForType(plain_type).map(|s| s.to_string()),
        }
    }

    #[cfg(any(test, feature = "probe"))]
    /// Puts both forms on a new pasteboard that nothing else uses, reads back what it then holds, and lets it go. The
    /// same calls as for the clipboard, which is left alone: for the tests and the app check's probe build.
    pub fn put_on_a_board_of_its_own(html: &str, plain: &str) -> Result<Held, String> {
        let board = NSPasteboard::pasteboardWithUniqueName();
        let result = put(&board, html, plain).map(|()| held(&board));
        board.clearContents();
        // -[NSPasteboard releaseGlobally]: the pasteboard server forgets this board. The bindings leave the method out.
        let _: () = unsafe { objc2::msg_send![&*board, releaseGlobally] };
        result
    }
}

/// The Outside that does it: the clipboard, and the page in the main window.
mod mac {
    use tauri::AppHandle;

    pub struct Mac {
        pub app: AppHandle,
    }

    impl super::Outside for Mac {
        #[cfg(all(target_os = "macos", not(feature = "probe")))]
        fn put(&self, html: &str, plain: &str) -> Result<(), String> {
            super::pasteboard::put_on_clipboard(html, plain)
        }
        // The probe build never touches the clipboard: a pasteboard of its own, and what it held is printed.
        #[cfg(all(target_os = "macos", feature = "probe"))]
        fn put(&self, html: &str, plain: &str) -> Result<(), String> {
            let held = super::pasteboard::put_on_a_board_of_its_own(html, plain)?;
            crate::probe::log(&format!("copy put {}", serde_json::json!({ "types": held.types, "html": held.html, "plain": held.plain })));
            Ok(())
        }
        #[cfg(not(target_os = "macos"))]
        fn put(&self, _: &str, _: &str) -> Result<(), String> {
            Err("copying formatted text is only built for the Mac".into())
        }
        fn say(&self, ok: bool, message: &str) { super::say(&self.app, ok, message); }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chief_of_staff_core::{Policy, Workspace};
    use std::fs;
    use std::path::{Path, PathBuf};
    use std::sync::Mutex;

    const READY: &str = "2026-11-03_morgan-priya_1on1.md";
    const NOT_READY: &str = "not-ready.md";

    #[derive(Default)]
    struct Recorder {
        fails: bool,
        put: Mutex<Vec<(String, String)>>,
        said: Mutex<Vec<(bool, String)>>,
    }

    impl Outside for Recorder {
        fn put(&self, html: &str, plain: &str) -> Result<(), String> {
            self.put.lock().unwrap().push((html.into(), plain.into()));
            if self.fails { Err("no clipboard".into()) } else { Ok(()) }
        }
        fn say(&self, ok: bool, message: &str) { self.said.lock().unwrap().push((ok, message.into())); }
    }

    fn fixture() -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../test/fixtures/shared-rules")
    }

    fn core(folder: &Path) -> Core {
        Core::new(Workspace::new(folder).with_today("2026-11-10"), Policy::app_scheme(crate::ORIGIN), |_| {})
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

    #[test]
    fn a_ready_note_is_copied_as_formatted_text_with_its_markdown_as_the_plain_text() {
        let before = snapshot(&fixture());
        let out = Recorder::default();
        assert_eq!(copy(&core(&fixture()), READY, &out), Outcome::Copied);
        let put = out.put.lock().unwrap();
        assert_eq!(put.len(), 1);
        let (html, plain) = &put[0];
        // The plain text is the note's file, byte for byte, less its "Source:" line (0.6.0 step 3): the person who
        // gets the note has no use for the name of a file in the manager's workspace. Neither form has it.
        let written = fs::read_to_string(fixture().join("shared").join(READY)).unwrap();
        let source = "**Source:** meeting-notes/2026-11-03_morgan-priya_1on1.md\n";
        assert_eq!(written.matches(source).count(), 1);
        assert_eq!(plain, &written.replace(source, ""));
        assert!(!plain.contains("Source") && !html.contains("Source") && !html.contains("meeting-notes/"), "{html}");
        // The formatted text is the note drawn: its title a heading, its fields bold, its sections headings.
        assert!(html.starts_with("<meta charset=\"utf-8\"><h1>"), "{html}");
        assert!(html.contains("<strong>For:</strong> Priya Nair") && html.contains("<h2>What we covered</h2>"), "{html}");
        assert!(!html.contains("**") && !html.contains("## "), "no Markdown marks are left in it: {html}");
        // Nothing of the app's pages comes with it: no class, no script, no link to an action.
        assert!(!html.contains("class=") && !html.contains("<script") && !html.contains("action:"), "{html}");
        assert_eq!(*out.said.lock().unwrap(), [(true, COPIED.to_string())]);
        assert_eq!(snapshot(&fixture()), before, "nothing in the workspace is written");
    }

    #[test]
    fn a_note_the_check_finds_something_in_is_never_put_on_the_clipboard() {
        let before = snapshot(&fixture());
        let out = Recorder::default();
        assert_eq!(copy(&core(&fixture()), NOT_READY, &out), Outcome::NotReady(21));
        assert!(out.put.lock().unwrap().is_empty(), "the clipboard was not touched");
        assert_eq!(*out.said.lock().unwrap(), [(false, "Nothing was copied. The check found 21 things in this note: fix them in the note, then copy.".to_string())]);
        assert_eq!(not_ready(1), "Nothing was copied. The check found 1 thing in this note: fix it in the note, then copy.");
        // The core itself hands over no content for it, whoever asks.
        let refused = core(&fixture()).shared_copy(NOT_READY).unwrap().unwrap();
        assert_eq!(refused.unwrap_err().len(), 21);
        assert_eq!(snapshot(&fixture()), before);
    }

    #[test]
    fn a_name_that_is_not_a_note_in_shared_copies_nothing() {
        for name in ["", "nope.md", "../people.md", "../meeting-notes/2026-11-03_morgan-priya_1on1.md", "/etc/hosts", "shared/not-ready.md",
            "2026-11-03_morgan-priya_1on1", "README.txt"] {
            let out = Recorder::default();
            assert_eq!(copy(&core(&fixture()), name, &out), Outcome::NoNote, "{name:?}");
            assert!(out.put.lock().unwrap().is_empty(), "{name:?}");
            assert_eq!(out.said.lock().unwrap().len(), 1, "{name:?}");
        }
    }

    #[test]
    fn a_clipboard_that_fails_is_said_on_the_page() {
        let out = Recorder { fails: true, ..Recorder::default() };
        assert_eq!(copy(&core(&fixture()), READY, &out), Outcome::Failed);
        assert_eq!(*out.said.lock().unwrap(), [(false, "Nothing was copied: the clipboard could not be used (no clipboard).".to_string())]);
    }

    #[test]
    fn the_address_names_the_note_and_nothing_else_is_a_copy() {
        assert_eq!(named("action:copy-shared-note:2026-11-03_morgan-priya_1on1.md").as_deref(), Some(READY));
        // The page encodes the name, so a space, an ampersand, a "#", a "?" and an accented letter arrive whole.
        assert_eq!(named("action:copy-shared-note:kevin%20%26%20sam's%20caf%C3%A9%20%231%3F.md").as_deref(), Some("kevin & sam's café #1?.md"));
        for address in ["action:copy-shared-note:", "action:copy-shared-note", "action:copy-shared-notes:a.md", "action:copy:a.md", "copy-shared-note:a.md",
            "action:copy-shared-note:a%2", "action:copy-shared-note:a%zz.md", "action:copy-shared-note:%ff.md", "action:export-playbook", "action:share-notes:a.md"] {
            assert_eq!(named(address), None, "{address:?}");
        }
        // No address skips the check: whatever is added to the name only makes it a name shared/ does not hold.
        for address in ["action:copy-shared-note:not-ready.md?force=1", "action:copy-shared-note:not-ready.md#ready", "action:copy-shared-note:not-ready.md/..%2F2026-11-03_morgan-priya_1on1.md"] {
            let out = Recorder::default();
            assert_eq!(copy(&core(&fixture()), &named(address).unwrap(), &out), Outcome::NoNote, "{address}");
            assert!(out.put.lock().unwrap().is_empty(), "{address}");
        }
    }

    /// The real calls, on a pasteboard of its own: the clipboard is not touched by the tests.
    #[cfg(target_os = "macos")]
    #[test]
    fn both_forms_land_on_a_pasteboard_as_html_and_plain_text() {
        let content = core(&fixture()).shared_copy(READY).unwrap().unwrap().unwrap();
        let held = pasteboard::put_on_a_board_of_its_own(&content.html, &content.markdown).unwrap();
        assert!(held.types.iter().any(|t| t == "public.html"), "{:?}", held.types);
        assert!(held.types.iter().any(|t| t == "public.utf8-plain-text"), "{:?}", held.types);
        assert_eq!(held.html.as_deref(), Some(content.html.as_str()));
        assert_eq!(held.plain.as_deref(), Some(content.markdown.as_str()));
        // Letters outside ASCII and an emoji come back as they went in, in both forms.
        let held = pasteboard::put_on_a_board_of_its_own("<p>caf\u{e9} \u{2014} \u{201c}ok\u{201d} \u{1f44d}</p>", "caf\u{e9} \u{2014} \u{201c}ok\u{201d} \u{1f44d}").unwrap();
        assert_eq!(held.html.as_deref(), Some("<p>caf\u{e9} \u{2014} \u{201c}ok\u{201d} \u{1f44d}</p>"));
        assert_eq!(held.plain.as_deref(), Some("caf\u{e9} \u{2014} \u{201c}ok\u{201d} \u{1f44d}"));
    }
}
