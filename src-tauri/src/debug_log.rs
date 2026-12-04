//! Lightweight on-disk debug log for diagnosing pet behaviour in the field.
//!
//! Opt-in only: enabled via the `KEYSHIBA_DEBUG=1` environment variable, the
//! `?debug=1` URL flag, or the `keyshiba-debug-log` localStorage flag (the
//! frontend decides and only calls `append_debug_log` when enabled).
//! Files live under `<app_data_dir>/logs/`:
//!   - `keyshiba-debug.log`      current log
//!   - `keyshiba-debug.old.log`  previous log (simple 2 MB size rotation)

use std::fs::OpenOptions;
use std::io::Write;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Manager};

const MAX_LOG_BYTES: u64 = 2 * 1024 * 1024;
static WRITE_LOCK: Mutex<()> = Mutex::new(());

fn is_env_enabled() -> bool {
    match std::env::var("KEYSHIBA_DEBUG") {
        Ok(v) => v == "1" || v.eq_ignore_ascii_case("true"),
        Err(_) => false,
    }
}

fn log_dir(app: &AppHandle) -> Option<PathBuf> {
    let dir = app.path().app_data_dir().ok()?.join("logs");
    std::fs::create_dir_all(&dir).ok()?;
    Some(dir)
}

fn log_file(app: &AppHandle) -> Option<PathBuf> {
    Some(log_dir(app)?.join("keyshiba-debug.log"))
}

/// UTC timestamp without pulling in chrono: civil-from-days
/// (Howard Hinnant's algorithm) + time-of-day split.
fn utc_timestamp() -> String {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default();
    let secs = now.as_secs();
    let ms = now.subsec_millis();
    let days = (secs / 86_400) as i64;
    let rem = secs % 86_400;
    let (h, m, s) = (rem / 3_600, (rem % 3_600) / 60, rem % 60);

    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let mth = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if mth <= 2 { y + 1 } else { y };
    format!("{y:04}-{mth:02}-{d:02} {h:02}:{m:02}:{s:02}.{ms:03}")
}

/// Whether the shell was launched with KEYSHIBA_DEBUG=1 (frontend reads this
/// once so `?debug=1` is not the only way to turn logging on).
#[tauri::command]
pub async fn debug_log_active() -> Result<bool, String> {
    Ok(is_env_enabled())
}

/// Absolute path of the current debug log file (shown in diagnostics UIs).
#[tauri::command]
pub async fn get_debug_log_path(app: AppHandle) -> Result<String, String> {
    log_file(&app)
        .map(|p| p.to_string_lossy().into_owned())
        .ok_or_else(|| "app data dir unavailable".to_string())
}

/// Append one line to the debug log. Called only from opted-in frontends.
#[tauri::command]
pub async fn append_debug_log(app: AppHandle, message: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = WRITE_LOCK
            .lock()
            .map_err(|_| "debug log lock poisoned".to_string())?;
        let path = log_file(&app).ok_or_else(|| "app data dir unavailable".to_string())?;
        if let Ok(meta) = std::fs::metadata(&path) {
            if meta.len() > MAX_LOG_BYTES {
                let old = path.with_extension("old.log");
                let _ = std::fs::remove_file(&old);
                let _ = std::fs::rename(&path, &old);
            }
        }
        let mut file = OpenOptions::new()
            .create(true)
            .append(true)
            .open(&path)
            .map_err(|e| format!("open debug log failed: {e}"))?;
        // Keep every event on a single line: collapse newlines the frontend sent.
        let _ = writeln!(file, "{} {}", utc_timestamp(), message.replace('\n', " | "));
        Ok(())
    })
    .await
    .map_err(|e| format!("debug log task failed: {e}"))?
}
