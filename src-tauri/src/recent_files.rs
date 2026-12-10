//! Reopening files from the Recent files list.
//!
//! The Mac builds are sandboxed: the app may read a file only while the user
//! has granted it, by picking it in the Open dialog or opening it from Finder,
//! and that grant ends when the app quits. To reopen the file in a later
//! session, a security-scoped bookmark is created while the grant is active,
//! stored by the frontend, and resolved again here when the file is reopened.
//! Bookmarks are read-only and app-scoped: they only resolve for this app, and
//! never give write access.
//!
//! Elsewhere there's no sandbox, so the stored path is read directly.

use serde::Serialize;
use std::path::Path;
#[cfg(not(target_os = "macos"))]
use std::path::PathBuf;

/// Same cap as `read_file_content`.
const MAX_FILE_SIZE: u64 = 500 * 1024 * 1024;

/// File types the app can open; nothing else is ever read through here.
const ALLOWED_EXTENSIONS: &[&str] = &["pdf", "lpdf", "md", "markdown", "png", "jpg", "jpeg", "webp"];

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResolvedRecentFile {
    /// Where the file is now (it may have been moved or renamed since).
    path: String,
    /// A fresh bookmark when the stored one was stale, to replace it.
    refreshed_bookmark: Option<Vec<u8>>,
}

fn has_allowed_extension(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| ALLOWED_EXTENSIONS.contains(&ext.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

fn read_checked(path: &Path) -> Result<Vec<u8>, String> {
    if !path.is_absolute() || !has_allowed_extension(path) {
        return Err("Unsupported file type".to_string());
    }
    let metadata = std::fs::metadata(path).map_err(|_| "File not found".to_string())?;
    if !metadata.is_file() {
        return Err("Not a regular file".to_string());
    }
    if metadata.len() > MAX_FILE_SIZE {
        return Err("File too large".to_string());
    }
    std::fs::read(path).map_err(|e| format!("Failed to read file: {}", e))
}

#[cfg(target_os = "macos")]
mod bookmarks {
    use objc2::rc::Retained;
    use objc2::runtime::Bool;
    use objc2_foundation::{
        NSData, NSString, NSURLBookmarkCreationOptions, NSURLBookmarkResolutionOptions, NSURL,
    };
    use std::path::PathBuf;

    pub fn create(path: &str) -> Result<Vec<u8>, String> {
        let url = NSURL::fileURLWithPath(&NSString::from_str(path));
        url.bookmarkDataWithOptions_includingResourceValuesForKeys_relativeToURL_error(
            NSURLBookmarkCreationOptions::WithSecurityScope
                | NSURLBookmarkCreationOptions::SecurityScopeAllowOnlyReadAccess,
            None,
            None,
        )
        .map(|data| data.to_vec())
        .map_err(|e| format!("Could not remember this file: {}", e.localizedDescription()))
    }

    /// A resolved bookmark with its security scope open; closed on drop, so
    /// every early return still gives the access back.
    pub struct ScopedFile {
        url: Retained<NSURL>,
        accessing: bool,
        pub path: PathBuf,
        pub is_stale: bool,
    }

    impl Drop for ScopedFile {
        fn drop(&mut self) {
            if self.accessing {
                // SAFETY: balances the successful start in `resolve`.
                unsafe { self.url.stopAccessingSecurityScopedResource() };
            }
        }
    }

    pub fn resolve(bookmark: &[u8]) -> Result<ScopedFile, String> {
        let data = NSData::with_bytes(bookmark);
        let mut is_stale = Bool::NO;
        // SAFETY: `is_stale` is a valid pointer for the duration of the call.
        let url = unsafe {
            NSURL::URLByResolvingBookmarkData_options_relativeToURL_bookmarkDataIsStale_error(
                &data,
                NSURLBookmarkResolutionOptions::WithSecurityScope
                    | NSURLBookmarkResolutionOptions::WithoutUI,
                None,
                &mut is_stale,
            )
        }
        .map_err(|_| "File not found".to_string())?;

        let path = url
            .path()
            .map(|p| PathBuf::from(p.to_string()))
            .ok_or_else(|| "File not found".to_string())?;
        // SAFETY: plain Objective-C call on a valid URL; balanced in `Drop`.
        let accessing = unsafe { url.startAccessingSecurityScopedResource() };

        Ok(ScopedFile {
            url,
            accessing,
            path,
            is_stale: is_stale.as_bool(),
        })
    }
}

/// Remember a file the user just opened, while the app still has access to
/// it. Returns `None` where no bookmark is needed (outside the Mac sandbox).
#[tauri::command]
pub fn create_file_bookmark(path: String) -> Result<Option<Vec<u8>>, String> {
    if !Path::new(&path).is_absolute() || !has_allowed_extension(Path::new(&path)) {
        return Err("Unsupported file".to_string());
    }
    #[cfg(target_os = "macos")]
    {
        bookmarks::create(&path).map(Some)
    }
    #[cfg(not(target_os = "macos"))]
    {
        Ok(None)
    }
}

/// Where a recent file is now, and a replacement bookmark if the stored one
/// went stale (the file was moved or renamed).
#[tauri::command]
pub fn resolve_recent_file(
    path: String,
    bookmark: Option<Vec<u8>>,
) -> Result<ResolvedRecentFile, String> {
    #[cfg(target_os = "macos")]
    {
        let _ = path;
        let bookmark = bookmark.ok_or_else(|| "File not found".to_string())?;
        let file = bookmarks::resolve(&bookmark)?;
        if !file.path.is_file() {
            return Err("File not found".to_string());
        }
        let current = file.path.to_string_lossy().into_owned();
        let refreshed_bookmark = if file.is_stale {
            // Still inside the scope opened by `resolve`, so this succeeds
            bookmarks::create(&current).ok()
        } else {
            None
        };
        Ok(ResolvedRecentFile {
            path: current,
            refreshed_bookmark,
        })
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = bookmark;
        if !PathBuf::from(&path).is_file() {
            return Err("File not found".to_string());
        }
        Ok(ResolvedRecentFile {
            path,
            refreshed_bookmark: None,
        })
    }
}

/// The bytes of a file, sent as raw binary rather than a JSON array. With a
/// bookmark (a recent file, possibly from an earlier session) it's read through
/// the bookmark; without one (a file just picked in the Open dialog) by path,
/// which the sandbox allows for the rest of the session it was picked in.
#[tauri::command]
pub fn read_recent_file(
    path: String,
    bookmark: Option<Vec<u8>>,
) -> Result<tauri::ipc::Response, String> {
    #[cfg(target_os = "macos")]
    let bytes = match bookmark {
        Some(bookmark) => {
            let file = bookmarks::resolve(&bookmark)?;
            read_checked(&file.path)?
        }
        None => read_checked(Path::new(&path))?,
    };
    #[cfg(not(target_os = "macos"))]
    let bytes = {
        let _ = bookmark;
        read_checked(Path::new(&path))?
    };
    Ok(tauri::ipc::Response::new(bytes))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allows_only_openable_file_types() {
        assert!(has_allowed_extension(Path::new("/a/Report.PDF")));
        assert!(has_allowed_extension(Path::new("/a/notes.lpdf")));
        assert!(has_allowed_extension(Path::new("/a/photo.jpeg")));
        assert!(!has_allowed_extension(Path::new("/a/secrets.txt")));
        assert!(!has_allowed_extension(Path::new("/a/.ssh/id_rsa")));
        assert!(!has_allowed_extension(Path::new("/a/no-extension")));
    }

    #[test]
    fn refuses_to_read_other_file_types() {
        let dir = std::env::temp_dir().join(format!("leedpdf-recent-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let text = dir.join("notes.txt");
        std::fs::write(&text, b"hello").unwrap();
        assert!(read_checked(&text).is_err());

        let pdf = dir.join("doc.pdf");
        std::fs::write(&pdf, b"%PDF-1.4").unwrap();
        assert_eq!(read_checked(&pdf).unwrap(), b"%PDF-1.4");

        assert!(read_checked(&dir).is_err());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn bookmark_round_trip() {
        let dir = std::env::temp_dir().join(format!("leedpdf-bookmark-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let pdf = dir.join("doc.pdf");
        std::fs::write(&pdf, b"%PDF-1.4").unwrap();
        let path = pdf.to_string_lossy().into_owned();

        let bookmark = create_file_bookmark(path.clone()).unwrap().unwrap();
        let resolved = resolve_recent_file(String::new(), Some(bookmark.clone())).unwrap();
        assert_eq!(
            std::fs::canonicalize(&resolved.path).unwrap(),
            std::fs::canonicalize(&pdf).unwrap()
        );

        // Follows the file when it's renamed
        let renamed = dir.join("renamed.pdf");
        std::fs::rename(&pdf, &renamed).unwrap();
        let resolved = resolve_recent_file(String::new(), Some(bookmark)).unwrap();
        assert!(resolved.path.ends_with("renamed.pdf"));

        std::fs::remove_dir_all(&dir).unwrap();
    }
}
