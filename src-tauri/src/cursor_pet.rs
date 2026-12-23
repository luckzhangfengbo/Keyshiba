//! 独立桌面光标模块：透明点击穿透 overlay + 全局光标坐标跟随。
//! 与宠物主引擎完全解耦，只通过 Tauri command / event 与菜单、overlay 通信。

use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::{Deserialize, Serialize};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow, WebviewWindowBuilder, WebviewUrl};

const OVERLAY_LABEL: &str = "cursor-overlay";
const MOUSE_EVENT: &str = "cursor-pet-mouse";
const CONFIG_EVENT: &str = "cursor-pet-config";
const MAX_SHEET_BYTES: usize = 8 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct CursorPetConfig {
    pub enabled: bool,
    pub character: String,
    pub scale: f64,
    pub opacity: f64,
    pub speed: f64,
    pub distance: f64,
    pub smoothness: f64,
    pub sleep_after_secs: u64,
}

impl Default for CursorPetConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            character: "nailong-3d".into(),
            scale: 0.85,
            opacity: 1.0,
            speed: 220.0,
            distance: 70.0,
            smoothness: 160.0,
            sleep_after_secs: 6,
        }
    }
}

impl CursorPetConfig {
    fn normalized(mut self) -> Self {
        self.scale = self.scale.clamp(0.3, 2.5);
        self.opacity = self.opacity.clamp(0.2, 1.0);
        self.speed = self.speed.clamp(60.0, 1200.0);
        self.distance = self.distance.clamp(0.0, 300.0);
        self.smoothness = self.smoothness.clamp(20.0, 800.0);
        self.sleep_after_secs = self.sleep_after_secs.clamp(2, 120);
        if self.character.len() > 64 || self.character.is_empty() {
            self.character = "nailong-3d".into();
        }
        self
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CursorMousePayload {
    pub x: f64,
    pub y: f64,
    pub idle: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CursorSheetAsset {
    pub data_url: String,
    pub manifest: String,
}

#[derive(Default, Clone)]
pub struct CursorRuntime {
    shared: Arc<CursorRuntimeInner>,
}

fn trace(line: &str) {
    let dir = app_data_dir();
    if fs::create_dir_all(&dir).is_err() {
        return;
    }
    let path = dir.join("debug.log");
    if let Ok(meta) = fs::metadata(&path) {
        if meta.len() > 256 * 1024 {
            let _ = fs::write(&path, "");
        }
    }
    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(path) {
        let secs = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let _ = writeln!(file, "[{secs}] {line}");
    }
}

#[derive(Default)]
struct CursorRuntimeInner {
    config: Mutex<CursorPetConfig>,
    last_payload: Mutex<Option<CursorMousePayload>>,
    running: AtomicBool,
    creating: AtomicBool,
}

/// Windows 上 DWM / 壁纸引擎等可能让悬浮窗丢失 WS_EX_TRANSPARENT，
/// 那样全屏透明窗口会吞掉鼠标事件（表现为点不到东西或按住鼠标脱不开）。
#[cfg(windows)]
fn force_overlay_click_through(win: &WebviewWindow) {
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        SetWindowPos, GWL_EXSTYLE, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
        SWP_NOZORDER, WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TRANSPARENT,
    };
    let Ok(raw_hwnd) = win.hwnd() else {
        return;
    };
    let hwnd = raw_hwnd.0 as windows_sys::Win32::Foundation::HWND;
    unsafe {
        let ex = super::win_get_window_long_ptr_w(hwnd, GWL_EXSTYLE);
        let want = ex
            | (WS_EX_TRANSPARENT as isize)
            | (WS_EX_LAYERED as isize)
            | (WS_EX_NOACTIVATE as isize)
            | (WS_EX_TOOLWINDOW as isize);
        if want != ex {
            super::win_set_window_long_ptr_w(hwnd, GWL_EXSTYLE, want);
            let _ = SetWindowPos(
                hwnd,
                std::ptr::null_mut(),
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
            );
        }
    }
}

fn enforce_overlay_click_through(win: &WebviewWindow) {
    let _ = win.set_ignore_cursor_events(true);
    #[cfg(windows)]
    force_overlay_click_through(win);
}

fn app_data_dir() -> PathBuf {
    if let Some(appdata) = std::env::var_os("APPDATA") {
        PathBuf::from(appdata).join("com.keyshiba.pet").join("cursor-pet")
    } else if let Some(home) = std::env::var_os("HOME") {
        PathBuf::from(home).join(".keyshiba").join("cursor-pet")
    } else {
        PathBuf::from("cursor-pet")
    }
}

fn config_path() -> PathBuf {
    app_data_dir().join("config.json")
}

fn packs_dir() -> PathBuf {
    app_data_dir().join("cursor-packs")
}

#[allow(dead_code)]
fn load_config() -> CursorPetConfig {
    fs::read_to_string(config_path())
        .ok()
        .and_then(|raw| serde_json::from_str::<CursorPetConfig>(&raw).ok())
        .unwrap_or_default()
        .normalized()
}

fn save_config(config: &CursorPetConfig) {
    let dir = app_data_dir();
    if fs::create_dir_all(&dir).is_ok() {
        if let Ok(json) = serde_json::to_string_pretty(config) {
            let _ = fs::write(config_path(), json);
        }
    }
}

fn safe_slug(name: &str) -> Option<String> {
    let slug: String = name
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c.to_ascii_lowercase()
            } else {
                '-'
            }
        })
        .collect();
    let slug = slug.trim_matches('-');
    if slug.is_empty() || slug.len() > 48 {
        None
    } else {
        Some(slug.to_string())
    }
}

fn virtual_screen_bounds(app: &AppHandle) -> (f64, f64, f64, f64) {
    let main = app.get_webview_window("main");
    let monitors = main
        .as_ref()
        .and_then(|w| w.available_monitors().ok())
        .unwrap_or_default();
    let sf = main
        .as_ref()
        .and_then(|w| w.scale_factor().ok())
        .unwrap_or(1.0)
        .max(0.25);
    if monitors.is_empty() {
        return (0.0, 0.0, 1280.0, 720.0);
    }
    let mut min_x = i32::MAX;
    let mut min_y = i32::MAX;
    let mut max_x = i32::MIN;
    let mut max_y = i32::MIN;
    for monitor in monitors {
        let pos = monitor.position();
        let size = monitor.size();
        let (px, py) = (pos.x, pos.y);
        let (sw, sh) = (size.width as i32, size.height as i32);
        min_x = min_x.min(px);
        min_y = min_y.min(py);
        max_x = max_x.max(px + sw);
        max_y = max_y.max(py + sh);
    }
    (
        min_x as f64 / sf,
        min_y as f64 / sf,
        (max_x - min_x).max(1) as f64 / sf,
        (max_y - min_y).max(1) as f64 / sf,
    )
}

fn ensure_overlay(app: &AppHandle) -> Result<WebviewWindow, String> {
    if let Some(existing) = app.get_webview_window(OVERLAY_LABEL) {
        return Ok(existing);
    }
    let shared = app.state::<CursorRuntime>().inner().shared.clone();
    if shared
        .creating
        .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
        .is_err()
    {
        return Err("cursor overlay is being created".into());
    }
    struct ResetGuard(Arc<CursorRuntimeInner>);
    impl Drop for ResetGuard {
        fn drop(&mut self) {
            self.0.creating.store(false, Ordering::Release);
        }
    }
    let _guard = ResetGuard(shared);
    if let Some(existing) = app.get_webview_window(OVERLAY_LABEL) {
        return Ok(existing);
    }
    let (x, y, w, h) = virtual_screen_bounds(app);
    let win = WebviewWindowBuilder::new(
        app,
        OVERLAY_LABEL,
        WebviewUrl::App("cursor-overlay.html".into()),
    )
    .title("KeyShiba Cursor Overlay")
    .position(x, y)
    .inner_size(w, h)
    .decorations(false)
    .resizable(false)
    .transparent(true)
    .shadow(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .focused(false)
    .focusable(false)
    .visible(false)
    .additional_browser_args(super::WEBVIEW_BROWSER_ARGS)
    .build()
    .map_err(|e| {
        trace(&format!("ensure_overlay build failed: {e}"));
        e.to_string()
    })?;
    enforce_overlay_click_through(&win);
    let handle = app.clone();
    win.on_window_event(move |event| {
        if let tauri::WindowEvent::CloseRequested { api, .. } = event {
            api.prevent_close();
            if let Some(w) = handle.get_webview_window(OVERLAY_LABEL) {
                let _ = w.hide();
            }
        }
    });
    trace("ensure_overlay created");
    Ok(win)
}

fn sync_overlay_bounds(app: &AppHandle) {
    let Some(win) = app.get_webview_window(OVERLAY_LABEL) else {
        return;
    };
    let (x, y, w, h) = virtual_screen_bounds(app);
    let _ = win.set_position(tauri::LogicalPosition::new(x, y));
    let _ = win.set_size(tauri::LogicalSize::new(w, h));
    enforce_overlay_click_through(&win);
}

/// 全局物理像素坐标（Windows 下 GetCursorPos，macOS 下 NSEvent 并翻转 Y 轴）。
fn read_cursor_pos(primary_h: f64) -> Option<(i32, i32)> {
    #[cfg(windows)]
    {
        let _ = primary_h;
        use windows_sys::Win32::Foundation::POINT;
        use windows_sys::Win32::UI::WindowsAndMessaging::GetCursorPos;
        let mut pt = POINT { x: 0, y: 0 };
        if unsafe { GetCursorPos(&mut pt) } != 0 {
            return Some((pt.x, pt.y));
        }
        None
    }
    #[cfg(target_os = "macos")]
    {
        use objc2_app_kit::NSEvent;
        let mouse = NSEvent::mouseLocation();
        if !mouse.x.is_finite() || !mouse.y.is_finite() {
            return None;
        }
        // primary_h 由主线程通过 drag_snapshot 取得，用于把 AppKit Y-up 翻成物理 Y-down。
        Some((mouse.x.round() as i32, (primary_h - mouse.y).round() as i32))
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        let _ = primary_h;
        None
    }
}

fn start_mouse_loop(app: AppHandle, runtime: CursorRuntime) {
    if runtime.shared.running.swap(true, Ordering::AcqRel) {
        return;
    }
    trace("mouse loop started");
    #[cfg(target_os = "macos")]
    let mut primary_h = crate::macos_window::drag_snapshot(&app)
        .map(|s| s.primary_height)
        .unwrap_or(900.0);
    thread::spawn(move || {
        let mut last_pos: Option<(i32, i32)> = None;
        let mut last_activity = Instant::now();
        let mut last_idle = false;
        let mut last_emit = Instant::now() - Duration::from_secs(1);
        let mut last_heal = Instant::now() - Duration::from_secs(1);
        while runtime.shared.running.load(Ordering::Acquire) {
            let win_opt = app.get_webview_window(OVERLAY_LABEL);
            if last_heal.elapsed() >= Duration::from_millis(400) {
                last_heal = Instant::now();
                #[cfg(target_os = "macos")]
                {
                    if let Some(h) = crate::macos_window::drag_snapshot(&app).map(|s| s.primary_height) {
                        primary_h = h;
                    }
                }
                if let Some(win) = win_opt.as_ref() {
                    enforce_overlay_click_through(win);
                }
            }
            #[cfg(target_os = "macos")]
            let pos = read_cursor_pos(primary_h);
            #[cfg(not(target_os = "macos"))]
            let pos = read_cursor_pos(0.0);
            if let Some((phys_x, phys_y)) = pos {
                let sf = win_opt
                    .as_ref()
                    .and_then(|w| w.scale_factor().ok())
                    .unwrap_or(1.0)
                    .max(0.25);
                let origin = win_opt
                    .as_ref()
                    .and_then(|w| w.outer_position().ok())
                    .map(|p| (p.x, p.y))
                    .unwrap_or((0, 0));
                let moved = last_pos != Some((phys_x, phys_y));
                if moved {
                    last_pos = Some((phys_x, phys_y));
                    last_activity = Instant::now();
                }
                let sleep_after = runtime
                    .shared
                    .config
                    .lock()
                    .map(|c| c.sleep_after_secs)
                    .unwrap_or(6);
                let idle = last_activity.elapsed().as_secs() >= sleep_after;
                let heartbeat = last_emit.elapsed() >= Duration::from_millis(150);
                if moved || idle != last_idle || heartbeat {
                    last_idle = idle;
                    last_emit = Instant::now();
                    let payload = CursorMousePayload {
                        x: (phys_x - origin.0) as f64 / sf,
                        y: (phys_y - origin.1) as f64 / sf,
                        idle,
                    };
                    if let Ok(mut guard) = runtime.shared.last_payload.lock() {
                        *guard = Some(payload.clone());
                    }
                    let _ = app.emit_to(OVERLAY_LABEL, MOUSE_EVENT, payload);
                }
            }
            thread::sleep(Duration::from_millis(16));
        }
        trace("mouse loop stopped");
    });
}

fn stop_mouse_loop(runtime: &CursorRuntime) {
    if runtime.shared.running.swap(false, Ordering::AcqRel) {
        // 线程在最多 16ms 内自行退出，无需 JoinHandle 阻塞主线程。
    }
}

fn show_overlay(app: &AppHandle, runtime: &CursorRuntime) -> Result<WebviewWindow, String> {
    let win = ensure_overlay(app)?;
    sync_overlay_bounds(app);
    let _ = win.show();
    enforce_overlay_click_through(&win);
    if let Ok(cfg) = runtime.shared.config.lock() {
        let _ = app.emit_to(OVERLAY_LABEL, CONFIG_EVENT, cfg.clone());
    }
    start_mouse_loop(app.clone(), runtime.clone());
    Ok(win)
}

#[allow(dead_code)]
pub fn init(app: &AppHandle) {
    let runtime = app.state::<CursorRuntime>().inner().clone();
    *runtime.shared.config.lock().unwrap() = load_config();
    let cfg = runtime.shared.config.lock().unwrap().clone();
    trace(&format!(
        "init enabled={} character={}",
        cfg.enabled, cfg.character
    ));
    if cfg.enabled {
        if let Err(err) = show_overlay(app, &runtime) {
            trace(&format!("init show_overlay failed: {err}"));
        }
    }
}

#[tauri::command]
pub fn cursor_pet_get_config(runtime: tauri::State<'_, CursorRuntime>) -> CursorPetConfig {
    runtime.shared.config.lock().unwrap().clone()
}

#[tauri::command]
pub fn cursor_pet_set_config(
    app: AppHandle,
    runtime: tauri::State<'_, CursorRuntime>,
    config: CursorPetConfig,
) -> Result<(), String> {
    let config = config.normalized();
    save_config(&config);
    *runtime.shared.config.lock().unwrap() = config.clone();
    trace(&format!(
        "set_config enabled={} character={} scale={}",
        config.enabled, config.character, config.scale
    ));
    if config.enabled {
        show_overlay(&app, runtime.inner())?;
    } else {
        stop_mouse_loop(runtime.inner());
        let _ = app.emit_to(OVERLAY_LABEL, CONFIG_EVENT, config.clone());
        if let Some(win) = app.get_webview_window(OVERLAY_LABEL) {
            let _ = win.hide();
            enforce_overlay_click_through(&win);
        }
    }
    Ok(())
}

#[tauri::command]
pub fn cursor_pet_overlay_ready(
    app: AppHandle,
    runtime: tauri::State<'_, CursorRuntime>,
) -> Result<(), String> {
    let enabled = runtime.shared.config.lock().map(|c| c.enabled).unwrap_or(false);
    if !enabled {
        return Ok(());
    }
    let win = ensure_overlay(&app)?;
    sync_overlay_bounds(&app);
    let _ = win.show();
    enforce_overlay_click_through(&win);
    if let Ok(cfg) = runtime.shared.config.lock() {
        let _ = app.emit_to(OVERLAY_LABEL, CONFIG_EVENT, cfg.clone());
    }
    let last = runtime.shared.last_payload.lock().ok().and_then(|g| g.clone());
    if let Some(payload) = last {
        let _ = app.emit_to(OVERLAY_LABEL, MOUSE_EVENT, payload);
    }
    start_mouse_loop(app, runtime.inner().clone());
    trace("overlay_ready");
    Ok(())
}

#[tauri::command]
pub fn cursor_pet_import_sheet(
    name: String,
    png_base64: String,
    manifest_json: Option<String>,
) -> Result<String, String> {
    let slug = safe_slug(&name).ok_or("角色名只能包含字母、数字、- 和 _".to_string())?;
    let bytes = STANDARD
        .decode(png_base64.trim())
        .map_err(|_| "精灵图 Base64 解码失败".to_string())?;
    if bytes.is_empty() || bytes.len() > MAX_SHEET_BYTES {
        return Err("精灵图大小需在 1B ~ 8MB 之间".into());
    }
    if let Some(manifest) = manifest_json.as_deref() {
        if manifest.len() > 64 * 1024 {
            return Err("manifest 不能超过 64KB".into());
        }
        serde_json::from_str::<serde_json::Value>(manifest)
            .map_err(|_| "manifest 不是合法 JSON".to_string())?;
    }
    let dir = packs_dir().join(&slug);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    fs::write(dir.join("sheet.png"), &bytes).map_err(|e| e.to_string())?;
    if let Some(manifest) = manifest_json {
        fs::write(dir.join("manifest.json"), manifest).map_err(|e| e.to_string())?;
    }
    Ok(slug)
}

#[tauri::command]
pub fn cursor_pet_read_asset(slug: String) -> Result<CursorSheetAsset, String> {
    let slug = safe_slug(&slug).ok_or("无效角色包 ID".to_string())?;
    let dir = packs_dir().join(&slug);
    let png = fs::read(dir.join("sheet.png")).map_err(|_| "未找到角色精灵图".to_string())?;
    let manifest = fs::read_to_string(dir.join("manifest.json")).unwrap_or_default();
    Ok(CursorSheetAsset {
        data_url: format!("data:image/png;base64,{}", STANDARD.encode(png)),
        manifest,
    })
}

#[tauri::command]
pub fn cursor_pet_list_assets() -> Vec<String> {
    let dir = packs_dir();
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut names: Vec<String> = entries
        .filter_map(|e| e.ok())
        .filter(|e| e.path().join("sheet.png").is_file())
        .filter_map(|e| e.file_name().to_str().map(String::from))
        .collect();
    names.sort();
    names
}
