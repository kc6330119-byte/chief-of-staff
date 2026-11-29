// The data root, and every file access kept inside it.
use std::fs;
use std::io;
use std::path::{Component, Path, PathBuf};

use crate::Error;

/// What a path in the data root is, when no link is followed to find out.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Missing,
    File,
    Dir,
    /// A symbolic link, or something reached only through one.
    Link,
    /// Neither a file, a folder nor a link: a pipe or a socket, say.
    Other,
}

/// A file read without following a link.
#[derive(Debug, PartialEq)]
pub enum Plain {
    Bytes(Vec<u8>),
    /// Larger than the limit given; nothing was read.
    TooLarge,
    /// Not a regular file, or reached through a link; nothing was read.
    Not(Kind),
}

#[derive(Debug, Clone)]
pub struct Workspace {
    root: PathBuf,
    /// A fixed "today", set only by the test server; the app never sets it.
    today: Option<String>,
}

impl Workspace {
    /// `root` must be absolute. It is not created if missing.
    pub fn new(root: impl Into<PathBuf>) -> Self {
        let root = normalize(&root.into());
        Workspace { root, today: None }
    }

    /// The same workspace with "today" fixed at `date` (YYYY-MM-DD), so nothing read from it depends on the real date.
    /// Only the test server calls this.
    pub fn with_today(mut self, date: impl Into<String>) -> Self {
        self.today = Some(date.into());
        self
    }

    /// Today as YYYY-MM-DD: this computer's calendar date, unless it was fixed. Every reader takes its "today" from here.
    pub fn today(&self) -> String {
        self.today.clone().unwrap_or_else(|| chrono::Local::now().format("%Y-%m-%d").to_string())
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    /// Resolves a path relative to the data root. Anything outside it is refused, including
    /// symlinks that point outside.
    pub fn resolve(&self, rel: &str) -> Result<PathBuf, Error> {
        if rel.contains('\0') { return Err(Error::Path("Invalid path".into())); }
        let abs = normalize(&self.root.join(rel));
        let refused = || Error::Path(format!("Refused: {rel} is outside the data root"));
        if !abs.starts_with(&self.root) { return Err(refused()); }
        if abs.exists() {
            let real = fs::canonicalize(&abs)?;
            if !real.starts_with(fs::canonicalize(&self.root)?) { return Err(refused()); }
        }
        Ok(abs)
    }

    pub fn exists(&self, rel: &str) -> Result<bool, Error> {
        Ok(self.resolve(rel)?.exists())
    }

    /// The file as text. Bytes that aren't valid UTF-8 become U+FFFD.
    pub fn read_text(&self, rel: &str) -> Result<String, Error> {
        Ok(String::from_utf8_lossy(&fs::read(self.resolve(rel)?)?).into_owned())
    }

    /// What is at `rel`, without following a link: a link at `rel`, or at any folder between the data root and it, is
    /// `Kind::Link`. Folders above the data root are not looked at.
    pub fn kind(&self, rel: &str) -> Result<Kind, Error> {
        if rel.contains('\0') { return Err(Error::Path("Invalid path".into())); }
        let abs = normalize(&self.root.join(rel));
        let Ok(inside) = abs.strip_prefix(&self.root) else { return Err(Error::Path(format!("Refused: {rel} is outside the data root"))) };
        let parts: Vec<_> = inside.components().collect();
        let mut at = self.root.clone();
        let mut kind = Kind::Dir;
        for (i, part) in parts.iter().enumerate() {
            at.push(part);
            let file_type = match fs::symlink_metadata(&at) {
                Ok(meta) => meta.file_type(),
                Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(Kind::Missing),
                Err(e) => return Err(e.into()),
            };
            kind = if file_type.is_symlink() { Kind::Link } else if file_type.is_dir() { Kind::Dir } else if file_type.is_file() { Kind::File } else { Kind::Other };
            if kind == Kind::Link { return Ok(Kind::Link); }
            // Nothing is inside a file.
            if kind != Kind::Dir && i + 1 < parts.len() { return Ok(Kind::Missing); }
        }
        Ok(kind)
    }

    /// The names in a folder with what each is, sorted, and no link followed: a link is listed as `Kind::Link` and never
    /// opened. Empty when `rel` is not a folder, or is reached through a link.
    pub fn entries(&self, rel: &str) -> Result<Vec<(String, Kind)>, Error> {
        if self.kind(rel)? != Kind::Dir { return Ok(Vec::new()); }
        let mut out = Vec::new();
        for entry in fs::read_dir(normalize(&self.root.join(rel)))? {
            let entry = entry?;
            // The entry's own type: read_dir does not follow a link to say what it is.
            let file_type = entry.file_type()?;
            let kind = if file_type.is_symlink() { Kind::Link } else if file_type.is_dir() { Kind::Dir } else if file_type.is_file() { Kind::File } else { Kind::Other };
            out.push((entry.file_name().to_string_lossy().into_owned(), kind));
        }
        out.sort_by(|a, b| crate::js::cmp_utf16(&a.0, &b.0));
        Ok(out)
    }

    /// A regular file's bytes, read only when no link is on the way to it and it is no larger than `max` bytes.
    pub fn read_plain(&self, rel: &str, max: u64) -> Result<Plain, Error> {
        use io::Read;
        match self.kind(rel)? {
            Kind::File => {}
            other => return Ok(Plain::Not(other)),
        }
        let file = fs::File::open(normalize(&self.root.join(rel)))?;
        let mut bytes = Vec::new();
        file.take(max + 1).read_to_end(&mut bytes)?;
        Ok(if bytes.len() as u64 > max { Plain::TooLarge } else { Plain::Bytes(bytes) })
    }

    /// Sorted names in a folder that end with `ext`, or `None` if the folder is missing.
    pub fn list_dir(&self, rel: &str, ext: &str) -> Result<Option<Vec<String>>, Error> {
        let abs = self.resolve(rel)?;
        if !abs.exists() { return Ok(None); }
        let mut names = Vec::new();
        for entry in fs::read_dir(abs)? {
            let name = entry?.file_name().to_string_lossy().into_owned();
            if name.ends_with(ext) { names.push(name); }
        }
        names.sort_by(|a, b| crate::js::cmp_utf16(a, b));
        Ok(Some(names))
    }
}

/// Lexical normalisation: "." and ".." are folded away without touching the disk.
fn normalize(p: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for c in p.components() {
        match c {
            Component::ParentDir => { out.pop(); }
            Component::CurDir => {}
            other => out.push(other.as_os_str()),
        }
    }
    out
}

impl From<io::Error> for Error {
    fn from(e: io::Error) -> Self {
        if e.kind() == io::ErrorKind::NotFound { Error::NotFound } else { Error::Internal(e.to_string()) }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn outside_paths_are_refused() {
        let ws = Workspace::new("/tmp/ws");
        assert!(ws.resolve("../etc/passwd").is_err());
        assert!(ws.resolve("/etc/passwd").is_err());
        assert!(ws.resolve("a/../../x").is_err());
        assert_eq!(ws.resolve("a/../b.md").unwrap(), PathBuf::from("/tmp/ws/b.md"));
    }

    #[cfg(unix)]
    #[test]
    fn a_link_is_named_and_never_followed() {
        use std::os::unix::fs::symlink;
        let dir = std::env::temp_dir().join(format!("mc-core-kind-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let root = dir.join("ws");
        fs::create_dir_all(root.join("a/b")).unwrap();
        fs::write(root.join("a/b/file.md"), "inside").unwrap();
        fs::write(root.join("people.md"), "people").unwrap();
        fs::write(dir.join("outside.md"), "outside").unwrap();
        symlink(root.join("people.md"), root.join("a/to-file.md")).unwrap();
        symlink(root.join("a/b"), root.join("a/to-folder")).unwrap();
        symlink(dir.join("outside.md"), root.join("a/to-outside.md")).unwrap();
        symlink(root.join("nowhere"), root.join("a/dangling")).unwrap();
        let ws = Workspace::new(&root);
        for (rel, kind) in [("", Kind::Dir), ("a", Kind::Dir), ("a/b", Kind::Dir), ("a/b/file.md", Kind::File), ("a/none", Kind::Missing),
            ("a/b/file.md/inside", Kind::Missing), ("a/none/deeper", Kind::Missing), ("a/to-file.md", Kind::Link), ("a/to-folder", Kind::Link),
            ("a/to-outside.md", Kind::Link), ("a/dangling", Kind::Link), ("a/to-folder/file.md", Kind::Link), ("a/b/../to-folder/file.md", Kind::Link)] {
            assert_eq!(ws.kind(rel).unwrap(), kind, "{rel}");
        }
        assert!(ws.kind("../outside.md").is_err());
        assert_eq!(ws.entries("a").unwrap(), [("b".to_string(), Kind::Dir), ("dangling".into(), Kind::Link), ("to-file.md".into(), Kind::Link),
            ("to-folder".into(), Kind::Link), ("to-outside.md".into(), Kind::Link)]);
        // A folder reached through a link has no entries, and a file reached through one is not read.
        assert_eq!(ws.entries("a/to-folder").unwrap(), []);
        assert_eq!(ws.entries("a/b/file.md").unwrap(), []);
        assert_eq!(ws.read_plain("a/b/file.md", 100).unwrap(), Plain::Bytes(b"inside".to_vec()));
        assert_eq!(ws.read_plain("a/b/file.md", 6).unwrap(), Plain::Bytes(b"inside".to_vec()));
        assert_eq!(ws.read_plain("a/b/file.md", 5).unwrap(), Plain::TooLarge);
        for rel in ["a/to-file.md", "a/to-outside.md", "a/to-folder/file.md", "a/dangling"] {
            assert_eq!(ws.read_plain(rel, 100).unwrap(), Plain::Not(Kind::Link), "{rel}");
        }
        assert_eq!(ws.read_plain("a/b", 100).unwrap(), Plain::Not(Kind::Dir));
        assert_eq!(ws.read_plain("a/none", 100).unwrap(), Plain::Not(Kind::Missing));
        // The data root itself may be reached through a link (as /tmp is on a Mac): only what is inside it is looked at.
        symlink(&root, dir.join("ws-link")).unwrap();
        let through = Workspace::new(dir.join("ws-link"));
        assert_eq!(through.kind("a/b/file.md").unwrap(), Kind::File);
        assert_eq!(through.kind("a/to-file.md").unwrap(), Kind::Link);
        fs::remove_dir_all(&dir).unwrap();
    }
}
