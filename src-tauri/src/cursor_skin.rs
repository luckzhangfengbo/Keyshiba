//! 内置角色鼠标指针套装：把生成的 CUR/ANI 写入应用数据目录并应用到 Windows 指针方案，支持一键还原。

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;

const ANIMATED: [&str; 4] = ["Help", "AppStarting", "Wait", "Crosshair"];
const MIN_SIZE: u16 = 32;
const MAX_SIZE: u16 = 128;
const DEFAULT_SIZE: u16 = 128;

fn normalize_size(size: u16) -> u16 {
    size.clamp(MIN_SIZE, MAX_SIZE)
}

macro_rules! define_skin_assets {
    ($name:ident, $dir:literal) => {
        static $name: &[(&str, &str, &[u8])] = &[
            ("Arrow", "Arrow.cur", include_bytes!(concat!("../cursor-skins-z/", $dir, "/Arrow.cur.z")) as &[u8]),
            ("Help", "Help.ani", include_bytes!(concat!("../cursor-skins-z/", $dir, "/Help.ani.z")) as &[u8]),
            ("AppStarting", "AppStarting.ani", include_bytes!(concat!("../cursor-skins-z/", $dir, "/AppStarting.ani.z")) as &[u8]),
            ("Wait", "Wait.ani", include_bytes!(concat!("../cursor-skins-z/", $dir, "/Wait.ani.z")) as &[u8]),
            ("Crosshair", "Crosshair.ani", include_bytes!(concat!("../cursor-skins-z/", $dir, "/Crosshair.ani.z")) as &[u8]),
            ("IBeam", "IBeam.cur", include_bytes!(concat!("../cursor-skins-z/", $dir, "/IBeam.cur.z")) as &[u8]),
            ("NWPen", "NWPen.cur", include_bytes!(concat!("../cursor-skins-z/", $dir, "/NWPen.cur.z")) as &[u8]),
            ("No", "No.cur", include_bytes!(concat!("../cursor-skins-z/", $dir, "/No.cur.z")) as &[u8]),
            ("SizeNS", "SizeNS.cur", include_bytes!(concat!("../cursor-skins-z/", $dir, "/SizeNS.cur.z")) as &[u8]),
            ("SizeWE", "SizeWE.cur", include_bytes!(concat!("../cursor-skins-z/", $dir, "/SizeWE.cur.z")) as &[u8]),
            ("SizeNWSE", "SizeNWSE.cur", include_bytes!(concat!("../cursor-skins-z/", $dir, "/SizeNWSE.cur.z")) as &[u8]),
            ("SizeNESW", "SizeNESW.cur", include_bytes!(concat!("../cursor-skins-z/", $dir, "/SizeNESW.cur.z")) as &[u8]),
            ("SizeAll", "SizeAll.cur", include_bytes!(concat!("../cursor-skins-z/", $dir, "/SizeAll.cur.z")) as &[u8]),
            ("UpArrow", "UpArrow.cur", include_bytes!(concat!("../cursor-skins-z/", $dir, "/UpArrow.cur.z")) as &[u8]),
            ("Hand", "Hand.cur", include_bytes!(concat!("../cursor-skins-z/", $dir, "/Hand.cur.z")) as &[u8]),
        ];
    };
}

define_skin_assets!(SKIN_GONGSUN_LI, "gongsun-li");
define_skin_assets!(SKIN_NAILONG, "nailong");
define_skin_assets!(SKIN_NAILONG_2D, "nailong-2d");
define_skin_assets!(SKIN_DONGFANG_YAO, "dongfang-yao");
define_skin_assets!(SKIN_SANG_QI, "sang-qi");
define_skin_assets!(SKIN_WANG_ZHAOJUN, "wang-zhaojun");
define_skin_assets!(SKIN_DA_QIAO, "da-qiao");
define_skin_assets!(SKIN_DORIA, "doria");
// 同角色第二版：yt-cursor-skin 手绘 15 态，素材由 scripts/import-cursor-skin.mjs 接入
define_skin_assets!(SKIN_WANG_ZHAOJUN_2, "wang-zhaojun-2");
define_skin_assets!(SKIN_DA_QIAO_2, "da-qiao-2");
define_skin_assets!(SKIN_DORIA_2, "doria-2");
define_skin_assets!(SKIN_FENG_BAOBAO_PIXEL, "feng-baobao-pixel");
define_skin_assets!(SKIN_FENG_BAOBAO, "feng-baobao");
define_skin_assets!(SKIN_ZHANG_CHULAN, "zhang-chulan");
define_skin_assets!(SKIN_WANG_YE, "wang-ye");
define_skin_assets!(SKIN_ZHUGE_QING, "zhuge-qing");
define_skin_assets!(SKIN_XIA_HE, "xia-he");
define_skin_assets!(SKIN_XUE_FAN, "xue-fan");
define_skin_assets!(SKIN_ZHANG_ZHIWEI, "zhang-zhiwei");

fn assets_for(skin: &str) -> Option<&'static [(&'static str, &'static str, &'static [u8])]> {
    match skin {
        "gongsun-li" => Some(SKIN_GONGSUN_LI),
        "nailong" => Some(SKIN_NAILONG),
        "nailong-2d" => Some(SKIN_NAILONG_2D),
        "dongfang-yao" => Some(SKIN_DONGFANG_YAO),
        "sang-qi" => Some(SKIN_SANG_QI),
        "wang-zhaojun" => Some(SKIN_WANG_ZHAOJUN),
        "da-qiao" => Some(SKIN_DA_QIAO),
        "doria" => Some(SKIN_DORIA),
        "wang-zhaojun-2" => Some(SKIN_WANG_ZHAOJUN_2),
        "da-qiao-2" => Some(SKIN_DA_QIAO_2),
        "doria-2" => Some(SKIN_DORIA_2),
        "feng-baobao-pixel" => Some(SKIN_FENG_BAOBAO_PIXEL),
        "feng-baobao" => Some(SKIN_FENG_BAOBAO),
        "zhang-chulan" => Some(SKIN_ZHANG_CHULAN),
        "wang-ye" => Some(SKIN_WANG_YE),
        "zhuge-qing" => Some(SKIN_ZHUGE_QING),
        "xia-he" => Some(SKIN_XIA_HE),
        "xue-fan" => Some(SKIN_XUE_FAN),
        "zhang-zhiwei" => Some(SKIN_ZHANG_ZHIWEI),
        _ => None,
    }
}

/// 运行时把内置的多尺寸 CUR/ANI 缩放到用户选择的单一尺寸。
/// 内置素材为 32bpp BGRA（自底向上）+ 1bpp AND mask，热点按设计画布等比缩放。
mod scale {
    pub fn unpack(raw: &[u8]) -> Result<Vec<u8>, String> {
        use flate2::read::ZlibDecoder;
        use std::io::Read;
        let mut out = Vec::new();
        ZlibDecoder::new(raw)
            .read_to_end(&mut out)
            .map_err(|e| format!("解压指针素材失败: {e}"))?;
        Ok(out)
    }

    pub(super) fn u16_at(b: &[u8], o: usize) -> Option<u16> {
        let raw = b.get(o..o + 2)?;
        Some(u16::from_le_bytes([raw[0], raw[1]]))
    }

    pub(super) fn u32_at(b: &[u8], o: usize) -> Option<u32> {
        let raw = b.get(o..o + 4)?;
        Some(u32::from_le_bytes([raw[0], raw[1], raw[2], raw[3]]))
    }

    fn write_chunk(out: &mut Vec<u8>, id: &[u8; 4], data: &[u8]) {
        out.extend_from_slice(id);
        out.extend_from_slice(&(data.len() as u32).to_le_bytes());
        out.extend_from_slice(data);
        if data.len() % 2 != 0 {
            out.push(0);
        }
    }

    pub(super) fn iter_chunks(data: &[u8], start: usize, end: usize, mut f: impl FnMut(&[u8; 4], &[u8])) {
        let mut pos = start;
        while pos + 8 <= end {
            let Some(len) = u32_at(data, pos + 4).map(|v| v as usize) else {
                break;
            };
            let body_end = pos + 8 + len;
            if body_end > end {
                break;
            }
            let mut id = [0u8; 4];
            id.copy_from_slice(&data[pos..pos + 4]);
            f(&id, &data[pos + 8..body_end]);
            pos = body_end + (len % 2);
        }
    }

    fn scale_dib(dib: &[u8], target: u16) -> Option<Vec<u8>> {
        if dib.len() < 40 || u32_at(dib, 0)? != 40 {
            return None;
        }
        let w = u32_at(dib, 4)? as usize;
        let h = (u32_at(dib, 8)? as usize) / 2;
        if u16_at(dib, 12)? != 1 || u16_at(dib, 14)? != 32 || u32_at(dib, 16)? != 0 {
            return None;
        }
        if w == 0 || h == 0 || w > 512 || h > 512 || dib.len() < 40 + w * h * 4 {
            return None;
        }
        let src = &dib[40..40 + w * h * 4];
        let tw = target as usize;
        let th = target as usize;
        let mut pixels = vec![0u8; tw * th * 4];
        for dy in 0..th {
            let sy0 = dy * h / th;
            let sy1 = ((dy + 1) * h + th - 1) / th;
            for dx in 0..tw {
                let sx0 = dx * w / tw;
                let sx1 = ((dx + 1) * w + tw - 1) / tw;
                let mut br = 0u64;
                let mut bg = 0u64;
                let mut bb = 0u64;
                let mut ba = 0u64;
                let mut n = 0u64;
                for sy in sy0..sy1.min(h) {
                    let row = (h - 1 - sy) * w * 4;
                    for sx in sx0..sx1.min(w) {
                        let o = row + sx * 4;
                        let a = src[o + 3] as u64;
                        br += src[o + 2] as u64 * a;
                        bg += src[o + 1] as u64 * a;
                        bb += src[o] as u64 * a;
                        ba += a;
                        n += 1;
                    }
                }
                let dst = ((th - 1 - dy) * tw + dx) * 4;
                if ba > 0 {
                    pixels[dst] = (bb / ba).min(255) as u8;
                    pixels[dst + 1] = (bg / ba).min(255) as u8;
                    pixels[dst + 2] = (br / ba).min(255) as u8;
                    pixels[dst + 3] = (ba / n).min(255) as u8;
                }
            }
        }
        let mask_stride = ((tw + 31) / 32) * 4;
        let mut mask = vec![0u8; mask_stride * th];
        for dy in 0..th {
            for dx in 0..tw {
                let o = ((th - 1 - dy) * tw + dx) * 4;
                if pixels[o + 3] < 8 {
                    mask[dy * mask_stride + (dx >> 3)] |= 0x80 >> (dx & 7);
                }
            }
        }
        let mut out = Vec::with_capacity(40 + pixels.len() + mask.len());
        out.extend_from_slice(&40u32.to_le_bytes());
        out.extend_from_slice(&(tw as u32).to_le_bytes());
        out.extend_from_slice(&((th * 2) as u32).to_le_bytes());
        out.extend_from_slice(&1u16.to_le_bytes());
        out.extend_from_slice(&32u16.to_le_bytes());
        out.extend_from_slice(&0u32.to_le_bytes());
        out.extend_from_slice(&((pixels.len() + mask.len()) as u32).to_le_bytes());
        out.extend_from_slice(&0u32.to_le_bytes());
        out.extend_from_slice(&0u32.to_le_bytes());
        out.extend_from_slice(&0u32.to_le_bytes());
        out.extend_from_slice(&0u32.to_le_bytes());
        out.extend_from_slice(&pixels);
        out.extend_from_slice(&mask);
        Some(out)
    }

    pub fn cur(data: &[u8], size: u16) -> Result<Vec<u8>, String> {
        if data.len() < 6 || data[2] != 2 {
            return Err("无效的 CUR 指针文件".into());
        }
        let count = u16_at(data, 4).ok_or("无效的 CUR 目录")? as usize;
        if count == 0 || data.len() < 6 + 16 * count {
            return Err("无效的 CUR 目录".into());
        }
        // 精确命中内置尺寸档时直接直通，避免二次缩放导致发糊；否则优先从更大的档缩小。
        let mut exact: Option<(usize, u16, u16, usize, usize)> = None;
        let mut above: Option<(usize, u16, u16, usize, usize)> = None;
        let mut below: Option<(usize, u16, u16, usize, usize)> = None;
        for i in 0..count {
            let j = 6 + i * 16;
            let w = data[j] as usize;
            let h = data[j + 1] as usize;
            let hot_x = u16_at(data, j + 4).ok_or("无效的 CUR 热点")?;
            let hot_y = u16_at(data, j + 6).ok_or("无效的 CUR 热点")?;
            let len = u32_at(data, j + 8).ok_or("无效的 CUR 图像长度")? as usize;
            let off = u32_at(data, j + 12).ok_or("无效的 CUR 图像偏移")? as usize;
            if w == 0 || h == 0 || off + len > data.len() {
                continue;
            }
            let entry = (w, hot_x, hot_y, len, off);
            if w == size as usize {
                exact = Some(entry);
                break;
            } else if w > size as usize {
                if above.map_or(true, |(bw, ..)| w < bw) {
                    above = Some(entry);
                }
            } else if below.map_or(true, |(bw, ..)| w > bw) {
                below = Some(entry);
            }
        }
        let (src_w, hot_x, hot_y, len, off) = exact.or(above).or(below).ok_or("CUR 中没有可用图像")?;
        let native = src_w == size as usize;
        let dib = if native {
            data[off..off + len].to_vec()
        } else {
            scale_dib(&data[off..off + len], size).ok_or("无法缩放 CUR 图像")?
        };
        let (hx, hy) = if native {
            (hot_x, hot_y)
        } else {
            (
                ((hot_x as u32 * size as u32 + src_w as u32 / 2) / src_w as u32)
                    .min(size as u32 - 1) as u16,
                ((hot_y as u32 * size as u32 + src_w as u32 / 2) / src_w as u32)
                    .min(size as u32 - 1) as u16,
            )
        };

        let mut out = Vec::with_capacity(22 + dib.len());
        out.extend_from_slice(&[0, 0, 2, 0]);
        out.extend_from_slice(&1u16.to_le_bytes());
        out.push(size as u8);
        out.push(size as u8);
        out.push(0);
        out.push(0);
        out.extend_from_slice(&hx.to_le_bytes());
        out.extend_from_slice(&hy.to_le_bytes());
        out.extend_from_slice(&(dib.len() as u32).to_le_bytes());
        out.extend_from_slice(&22u32.to_le_bytes());
        out.extend_from_slice(&dib);
        Ok(out)
    }

    pub fn ani(data: &[u8], size: u16) -> Result<Vec<u8>, String> {
        if data.len() < 12 || &data[0..4] != b"RIFF" || &data[8..12] != b"ACON" {
            return Err("无效的 ANI 指针文件".into());
        }
        let mut anih = None;
        let mut frames = Vec::new();
        iter_chunks(data, 12, data.len(), |id, body| {
            if id == b"anih" && body.len() >= 36 {
                anih = Some(body[..36].to_vec());
            } else if id == b"LIST" && body.len() >= 4 && &body[..4] == b"fram" {
                iter_chunks(body, 4, body.len(), |sub_id, frame| {
                    if sub_id == b"icon" {
                        if let Ok(scaled) = cur(frame, size) {
                            frames.push(scaled);
                        }
                    }
                });
            }
        });
        let mut anih = anih.ok_or("ANI 缺少帧头")?;
        if frames.is_empty() || anih.len() < 36 {
            return Err("ANI 没有可用帧".into());
        }
        anih[4..8].copy_from_slice(&(frames.len() as u32).to_le_bytes());
        anih[8..12].copy_from_slice(&(frames.len() as u32).to_le_bytes());
        let mut body = b"ACON".to_vec();
        write_chunk(&mut body, b"anih", &anih);
        let mut list = b"fram".to_vec();
        for frame in &frames {
            write_chunk(&mut list, b"icon", frame);
        }
        write_chunk(&mut body, b"LIST", &list);
        let mut out = Vec::with_capacity(body.len() + 8);
        write_chunk(&mut out, b"RIFF", &body);
        Ok(out)
    }
}

fn app_data_dir() -> PathBuf {
    if let Some(appdata) = std::env::var_os("APPDATA") {
        PathBuf::from(appdata).join("com.keyshiba.pet").join("cursor-skins")
    } else if let Some(home) = std::env::var_os("HOME") {
        PathBuf::from(home).join(".keyshiba").join("cursor-skins")
    } else {
        PathBuf::from("cursor-skins")
    }
}

fn state_path() -> PathBuf {
    app_data_dir().join("state.json")
}

#[cfg(windows)]
fn files_dir() -> PathBuf {
    app_data_dir().join("files")
}

#[cfg(windows)]
fn skin_files_dir(skin: &str) -> PathBuf {
    files_dir().join(skin)
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct CursorSkinStatus {
    pub supported: bool,
    pub active: Option<String>,
    pub has_backup: bool,
    pub size: u16,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct CursorSizeBackup {
    base_size: Option<u32>,
    accessibility_size: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct MacBackupMeta {
    file: String,
    scale: f32,
    entries: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct CursorSkinState {
    active: Option<String>,
    backup: Option<HashMap<String, Option<String>>>,
    size: Option<u16>,
    size_backup: Option<CursorSizeBackup>,
    #[serde(default)]
    mac_backup: Option<MacBackupMeta>,
}

fn load_state() -> CursorSkinState {
    fs::read_to_string(state_path())
        .ok()
        .and_then(|raw| serde_json::from_str::<CursorSkinState>(&raw).ok())
        .unwrap_or_default()
}

fn save_state(state: &CursorSkinState) -> Result<(), String> {
    let dir = app_data_dir();
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let raw = serde_json::to_string_pretty(state).map_err(|e| e.to_string())?;
    fs::write(state_path(), raw).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn cursor_skin_status() -> CursorSkinStatus {
    let state = load_state();
    CursorSkinStatus {
        supported: cfg!(windows) || cfg!(target_os = "macos"),
        active: state.active,
        has_backup: state.backup.is_some() || state.mac_backup.is_some(),
        size: state.size.map(normalize_size).unwrap_or(DEFAULT_SIZE),
    }
}

#[cfg(windows)]
mod win {
    use super::*;
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::System::Registry::{
        RegCloseKey, RegDeleteValueW, RegOpenKeyExW, RegQueryValueExW, RegSetValueExW, HKEY,
        HKEY_CURRENT_USER, KEY_QUERY_VALUE, KEY_SET_VALUE, REG_DWORD, REG_SZ,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        SystemParametersInfoW, SPIF_SENDCHANGE, SPIF_UPDATEINIFILE, SPI_SETCURSORS,
    };

    const CURSORS_KEY: &str = "Control Panel\\Cursors";
    const ACCESSIBILITY_KEY: &str = "Software\\Microsoft\\Accessibility";
    /// 未公开的系统光标像素尺寸设置：pvParam 直接传像素值，会重建当前会话的光标缓存。
    /// 仅改注册表 + SPI_SETCURSORS 不会让已登录会话的光标大小变化。
    const SPI_SETCURSORSIZE: u32 = 0x2029;

    fn to_wide(s: &str) -> Vec<u16> {
        OsStr::new(s)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    fn open_reg_key(subkey: &str) -> Result<HKEY, String> {
        let subkey = to_wide(subkey);
        let mut hkey: HKEY = std::ptr::null_mut();
        let status = unsafe {
            RegOpenKeyExW(
                HKEY_CURRENT_USER,
                subkey.as_ptr(),
                0,
                KEY_QUERY_VALUE | KEY_SET_VALUE,
                &mut hkey,
            )
        };
        if status != 0 {
            return Err(format!("打开系统指针设置失败（错误码 {status}）"));
        }
        Ok(hkey)
    }

    fn open_key() -> Result<HKEY, String> {
        open_reg_key(CURSORS_KEY)
    }

    fn open_accessibility_key() -> Result<HKEY, String> {
        open_reg_key(ACCESSIBILITY_KEY)
    }

    fn read_dword(hkey: HKEY, name: &str) -> Option<u32> {
        let wname = to_wide(name);
        unsafe {
            let mut typ = 0u32;
            let mut value = 0u32;
            let mut size = std::mem::size_of::<u32>() as u32;
            let st = RegQueryValueExW(
                hkey,
                wname.as_ptr(),
                std::ptr::null_mut(),
                &mut typ,
                &mut value as *mut u32 as *mut u8,
                &mut size,
            );
            if st == 0 && typ == REG_DWORD && size == 4 {
                Some(value)
            } else {
                None
            }
        }
    }

    fn write_dword(hkey: HKEY, name: &str, value: u32) -> Result<(), String> {
        let wname = to_wide(name);
        let st = unsafe {
            RegSetValueExW(
                hkey,
                wname.as_ptr(),
                0,
                REG_DWORD,
                &value as *const u32 as *const u8,
                std::mem::size_of::<u32>() as u32,
            )
        };
        if st == 0 {
            Ok(())
        } else {
            Err(format!("写入指针尺寸设置失败（错误码 {st}）"))
        }
    }

    fn read_value(hkey: HKEY, name: &str) -> Option<String> {
        let wname = to_wide(name);
        unsafe {
            let mut typ = 0u32;
            let mut size = 0u32;
            let probe = RegQueryValueExW(
                hkey,
                wname.as_ptr(),
                std::ptr::null_mut(),
                &mut typ,
                std::ptr::null_mut(),
                &mut size,
            );
            if probe != 0 || typ != REG_SZ || size < 2 {
                return None;
            }
            let mut buf = vec![0u16; (size as usize) / 2];
            let st = RegQueryValueExW(
                hkey,
                wname.as_ptr(),
                std::ptr::null_mut(),
                &mut typ,
                buf.as_mut_ptr() as *mut u8,
                &mut size,
            );
            if st != 0 {
                return None;
            }
            let len = (size as usize) / 2;
            let trimmed = &buf[..len.saturating_sub(1)];
            Some(String::from_utf16_lossy(trimmed))
        }
    }

    fn write_value(hkey: HKEY, name: &str, value: &str) -> Result<(), String> {
        let wname = to_wide(name);
        let data = to_wide(value);
        let bytes = (data.len() * std::mem::size_of::<u16>()) as u32;
        let st = unsafe {
            RegSetValueExW(
                hkey,
                wname.as_ptr(),
                0,
                REG_SZ,
                data.as_ptr() as *const u8,
                bytes,
            )
        };
        if st == 0 {
            Ok(())
        } else {
            Err(format!("写入系统指针设置失败（错误码 {st}）"))
        }
    }

    fn delete_value(hkey: HKEY, name: &str) {
        let wname = to_wide(name);
        unsafe {
            let _ = RegDeleteValueW(hkey, wname.as_ptr());
        }
    }

    pub fn refresh_cursors() {
        unsafe {
            // SPI_SETCURSORS 不能带 SPIF_UPDATEINIFILE（会返回 FALSE 并放弃刷新），
            // 只广播 SPIF_SENDCHANGE 即可让系统重新加载方案并通知已打开的窗口。
            SystemParametersInfoW(SPI_SETCURSORS, 0, std::ptr::null_mut(), SPIF_SENDCHANGE);
        }
    }

    fn accessibility_step(size: u16) -> u32 {
        // 设置界面档位：1 档 = 32 px，每档 +16 px，最高 15 档（256 px）
        ((size as u32 - 16) / 16).clamp(1, 15)
    }

    pub fn backup_cursor_size() -> CursorSizeBackup {
        let base_size = open_key().ok().and_then(|hkey| {
            let value = read_dword(hkey, "CursorBaseSize");
            unsafe { RegCloseKey(hkey); }
            value
        });
        let accessibility_size = open_accessibility_key().ok().and_then(|hkey| {
            let value = read_dword(hkey, "CursorSize");
            unsafe { RegCloseKey(hkey); }
            value
        });
        CursorSizeBackup { base_size, accessibility_size }
    }

    fn apply_cursor_size_api(px: u32) {
        unsafe {
            SystemParametersInfoW(
                SPI_SETCURSORSIZE,
                0,
                px as *mut std::ffi::c_void,
                SPIF_UPDATEINIFILE | SPIF_SENDCHANGE,
            );
        }
    }

    pub fn set_cursor_size(size: u16) {
        let px = normalize_size(size) as u32;
        if let Ok(hkey) = open_key() {
            let _ = write_dword(hkey, "CursorBaseSize", px);
            unsafe { RegCloseKey(hkey); }
        }
        if let Ok(hkey) = open_accessibility_key() {
            if read_dword(hkey, "CursorSize").is_some() {
                let _ = write_dword(hkey, "CursorSize", accessibility_step(size));
            }
            unsafe { RegCloseKey(hkey); }
        }
        apply_cursor_size_api(px);
        refresh_cursors();
    }

    pub fn restore_cursor_size(backup: &CursorSizeBackup) {
        if let Some(base) = backup.base_size {
            if let Ok(hkey) = open_key() {
                let _ = write_dword(hkey, "CursorBaseSize", base);
                unsafe { RegCloseKey(hkey); }
            }
            apply_cursor_size_api(base);
        }
        if let Ok(hkey) = open_accessibility_key() {
            match backup.accessibility_size {
                Some(step) => { let _ = write_dword(hkey, "CursorSize", step); }
                None => delete_value(hkey, "CursorSize"),
            }
            unsafe { RegCloseKey(hkey); }
        }
        refresh_cursors();
    }

    pub fn backup_current(hkey: HKEY, roles: &[&str]) -> HashMap<String, Option<String>> {
        let mut map = HashMap::new();
        for role in roles {
            map.insert((*role).to_string(), read_value(hkey, role));
        }
        map
    }

    pub fn apply_values(
        hkey: HKEY,
        values: &[(&str, String)],
    ) -> Result<(), String> {
        for (role, path) in values {
            write_value(hkey, role, path)?;
        }
        refresh_cursors();
        Ok(())
    }

    pub fn restore_values(hkey: HKEY, backup: &HashMap<String, Option<String>>) {
        for (role, original) in backup {
            match original {
                Some(value) if !value.is_empty() => {
                    let _ = write_value(hkey, role, value);
                }
                _ => delete_value(hkey, role),
            }
        }
        refresh_cursors();
    }

    pub fn apply(skin: &str, size: u16) -> Result<(), String> {
        let assets = assets_for(skin).ok_or_else(|| "未知的光标皮肤".to_string())?;
        let size = normalize_size(size);
        let mut scaled = Vec::with_capacity(assets.len());
        for (role, file_name, bytes) in assets {
            let raw = scale::unpack(bytes)?;
            let data = if file_name.ends_with(".ani") {
                scale::ani(&raw, size)?
            } else {
                scale::cur(&raw, size)?
            };
            scaled.push((*role, *file_name, data));
        }
        let dir = skin_files_dir(skin);
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;

        let mut state = load_state();
        let hkey = open_key()?;
        let roles: Vec<&str> = assets.iter().map(|(role, _, _)| *role).collect();
        if state.backup.is_none() {
            state.backup = Some(backup_current(hkey, &roles));
        }
        if state.size_backup.is_none() {
            state.size_backup = Some(backup_cursor_size());
        }

        let mut values: Vec<(&str, String)> = Vec::with_capacity(scaled.len());
        for (role, file_name, bytes) in &scaled {
            let path = dir.join(file_name);
            fs::write(&path, bytes).map_err(|e| e.to_string())?;
            values.push((*role, path.to_string_lossy().to_string()));
        }

        let result = apply_values(hkey, &values);
        unsafe {
            RegCloseKey(hkey);
        }
        result?;
        set_cursor_size(size);
        state.active = Some(skin.to_string());
        state.size = Some(size);
        save_state(&state)
    }

    pub fn restore() -> Result<(), String> {
        let mut state = load_state();
        let Some(backup) = state.backup.clone() else {
            // 没有备份时至少刷新一次，保证当前指针状态可用
            refresh_cursors();
            return Ok(());
        };
        let hkey = open_key()?;
        restore_values(hkey, &backup);
        unsafe {
            RegCloseKey(hkey);
        }
        if let Some(size_backup) = state.size_backup.clone() {
            restore_cursor_size(&size_backup);
        }
        state.backup = None;
        state.size_backup = None;
        state.active = None;
        save_state(&state)?;
        let _ = fs::remove_dir_all(files_dir());
        Ok(())
    }
}

/// macOS 系统光标适配：复用内置 CUR/ANI 帧，经 CoreGraphics 注册到 WindowServer 全局光标表。
/// CGS 私有符号通过 dlsym 动态解析，避免直接链接导致系统版本差异时启动失败。
#[cfg(target_os = "macos")]
mod mac {
    use super::*;
    use std::ffi::{c_char, c_void, CString};
    use std::ptr;
    use std::sync::OnceLock;

    /// kCGBitmapByteOrder32Little (0x2000) | kCGImageAlphaPremultipliedFirst (0x2)，内存字节序 BGRA。
    /// 之前写成 0x8001 会被 CoreGraphics 当成大端 RGBA 解读，红蓝通道互换（奶龙变蓝）；
    /// 写成 0x2001 则会被当成 ABGR，同样错位。
    const BGRA_PRE_MUL_LAST: u32 = 0x2002;

    #[repr(C)]
    #[derive(Clone, Copy, Default)]
    struct CGSize {
        width: f64,
        height: f64,
    }

    #[repr(C)]
    #[derive(Clone, Copy, Default)]
    struct CGPoint {
        x: f64,
        y: f64,
    }

    #[repr(C)]
    #[derive(Clone, Copy, Default)]
    struct CGRect {
        origin: CGPoint,
        size: CGSize,
    }

    type CGSConnectionID = i32;
    type CGError = i32;
    type Ref = *mut c_void;
    type CFArrayRef = *const c_void;

    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGColorSpaceCreateDeviceRGB() -> Ref;
        fn CGColorSpaceRelease(cs: Ref);
        fn CGBitmapContextCreate(
            data: *mut c_void,
            width: usize,
            height: usize,
            bits_per_component: usize,
            bytes_per_row: usize,
            cs: Ref,
            bitmap_info: u32,
        ) -> Ref;
        fn CGContextDrawImage(ctx: Ref, rect: CGRect, image: Ref);
        fn CGContextRelease(ctx: Ref);
        fn CGDataProviderCreateWithData(
            info: *mut c_void,
            data: *const c_void,
            size: usize,
            release: Option<unsafe extern "C" fn(*mut c_void, *const c_void, usize)>,
        ) -> Ref;
        fn CGDataProviderRelease(provider: Ref);
        fn CGImageCreate(
            width: usize,
            height: usize,
            bits_per_component: usize,
            bits_per_pixel: usize,
            bytes_per_row: usize,
            cs: Ref,
            bitmap_info: u32,
            provider: Ref,
            decode: *const f64,
            should_interpolate: bool,
            intent: u32,
        ) -> Ref;
        fn CGImageRelease(image: Ref);
        fn CGImageGetWidth(image: Ref) -> usize;
        fn CGImageGetHeight(image: Ref) -> usize;
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        static kCFTypeArrayCallBacks: c_void;
        fn CFArrayCreate(
            allocator: *const c_void,
            values: *const *const c_void,
            count: isize,
            callbacks: *const c_void,
        ) -> CFArrayRef;
        fn CFArrayGetCount(array: CFArrayRef) -> isize;
        fn CFArrayGetValueAtIndex(array: CFArrayRef, index: isize) -> *const c_void;
        fn CFRelease(obj: *const c_void);
    }

    #[link(name = "dl")]
    extern "C" {
        fn dlopen(path: *const c_char, mode: i32) -> *mut c_void;
        fn dlsym(handle: *mut c_void, symbol: *const c_char) -> *mut c_void;
    }

    type FnMainConnectionID = unsafe extern "C" fn() -> CGSConnectionID;
    type FnCopyRegisteredCursorImages = unsafe extern "C" fn(
        CGSConnectionID,
        *mut c_char,
        *mut CGSize,
        *mut CGPoint,
        *mut usize,
        *mut f64,
        *mut CFArrayRef,
    ) -> CGError;
    type FnRegisterCursorWithImages = unsafe extern "C" fn(
        CGSConnectionID,
        *mut c_char,
        bool,
        bool,
        CGSize,
        CGPoint,
        usize,
        f64,
        CFArrayRef,
        *mut i32,
    ) -> CGError;
    type FnRemoveRegisteredCursor =
        unsafe extern "C" fn(CGSConnectionID, *mut c_char, bool) -> CGError;
    type FnGetCursorScale = unsafe extern "C" fn(CGSConnectionID, *mut f32) -> CGError;
    type FnSetCursorScale = unsafe extern "C" fn(CGSConnectionID, f32) -> CGError;
    type FnSetDockCursorOverride = unsafe extern "C" fn(CGSConnectionID, bool);
    type FnCursorNameForSystemCursor = unsafe extern "C" fn(i32) -> *const c_char;
    type FnSetRegisteredCursor =
        unsafe extern "C" fn(CGSConnectionID, *mut c_char, *mut i32) -> CGError;
    type FnSetSystemDefinedCursor = unsafe extern "C" fn(CGSConnectionID, i32) -> CGError;

    struct Cgs {
        main_connection_id: FnMainConnectionID,
        copy_registered_cursor_images: FnCopyRegisteredCursorImages,
        register_cursor_with_images: FnRegisterCursorWithImages,
        remove_registered_cursor: FnRemoveRegisteredCursor,
        get_cursor_scale: FnGetCursorScale,
        set_cursor_scale: FnSetCursorScale,
        set_dock_cursor_override: FnSetDockCursorOverride,
        cursor_name_for_system_cursor: FnCursorNameForSystemCursor,
        set_registered_cursor: FnSetRegisteredCursor,
        set_system_defined_cursor: FnSetSystemDefinedCursor,
    }

    fn cgs() -> Result<&'static Cgs, String> {
        static CGS: OnceLock<Result<Cgs, String>> = OnceLock::new();
        CGS.get_or_init(|| {
            let path = CString::new(
                "/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics",
            )
            .map_err(|_| "无效的 CoreGraphics 路径".to_string())?;
            let handle = unsafe { dlopen(path.as_ptr(), 0x2) };
            if handle.is_null() {
                return Err("无法加载 CoreGraphics 框架".into());
            }
            let lookup = |name: &str| -> Result<*mut c_void, String> {
                let sym = CString::new(name).map_err(|_| "无效的符号名".to_string())?;
                let addr = unsafe { dlsym(handle, sym.as_ptr()) };
                if addr.is_null() {
                    Err(format!("当前 macOS 缺少系统光标接口 {name}"))
                } else {
                    Ok(addr)
                }
            };
            // 这些是 CoreGraphics 转发自 SkyLight 的私有符号，在 macOS 10.8+ 长期保持稳定。
            unsafe {
                Ok(Cgs {
                    main_connection_id: std::mem::transmute(lookup("CGSMainConnectionID")?),
                    copy_registered_cursor_images: std::mem::transmute(
                        lookup("CGSCopyRegisteredCursorImages")?,
                    ),
                    register_cursor_with_images: std::mem::transmute(
                        lookup("CGSRegisterCursorWithImages")?,
                    ),
                    remove_registered_cursor: std::mem::transmute(
                        lookup("CGSRemoveRegisteredCursor")?,
                    ),
                    get_cursor_scale: std::mem::transmute(lookup("CGSGetCursorScale")?),
                    set_cursor_scale: std::mem::transmute(lookup("CGSSetCursorScale")?),
                    set_dock_cursor_override: std::mem::transmute(
                        lookup("CGSSetDockCursorOverride")?,
                    ),
                    cursor_name_for_system_cursor: std::mem::transmute(
                        lookup("CGSCursorNameForSystemCursor")?,
                    ),
                    set_registered_cursor: std::mem::transmute(
                        lookup("CGSSetRegisteredCursor")?,
                    ),
                    set_system_defined_cursor: std::mem::transmute(
                        lookup("CGSSetSystemDefinedCursor")?,
                    ),
                })
            }
        })
        .as_ref()
        .map_err(|e| e.clone())
    }

    /// Windows 角色 → macOS 系统光标注册名（含少量高频别名）。
    const ROLE_MAP: &[(&str, &str)] = &[
        ("Arrow", "com.apple.coregraphics.Arrow"),
        ("IBeam", "com.apple.coregraphics.IBeam"),
        ("Wait", "com.apple.coregraphics.Wait"),
        ("AppStarting", "com.apple.cursor.4"),
        ("Help", "com.apple.cursor.40"),
        ("Crosshair", "com.apple.cursor.7"),
        ("NWPen", "com.apple.cursor.8"),
        ("No", "com.apple.cursor.3"),
        ("SizeNS", "com.apple.cursor.23"),
        ("SizeWE", "com.apple.cursor.19"),
        ("SizeNWSE", "com.apple.cursor.34"),
        ("SizeNESW", "com.apple.cursor.30"),
        ("SizeAll", "com.apple.cursor.39"),
        ("UpArrow", "com.apple.cursor.31"),
        ("Hand", "com.apple.cursor.2"),
        ("Hand", "com.apple.cursor.13"),
        ("SizeAll", "com.apple.coregraphics.Move"),
        ("Arrow", "com.apple.coregraphics.Copy"),
        ("Arrow", "com.apple.coregraphics.Alias"),
    ];

    #[derive(Clone)]
    pub(super) struct ImageData {
        width: usize,
        height: usize,
        /// 顶向下、预乘 alpha 的 BGRA 像素。
        pixels: Vec<u8>,
    }

    pub(super) struct CursorFrames {
        pub(super) width: usize,
        pub(super) height: usize,
        pub(super) hotspot: CGPoint,
        pub(super) frame_count: usize,
        pub(super) frame_duration: f64,
        /// 所有帧纵向拼接后的像素缓冲（顶向下 BGRA）。
        pub(super) pixels: Vec<u8>,
    }

    #[derive(Clone)]
    struct BackupEntry {
        name: String,
        size: CGSize,
        hotspot: CGPoint,
        frame_count: usize,
        frame_duration: f64,
        /// 空列表表示该标识原先未注册，还原时直接移除覆盖。
        reps: Vec<ImageData>,
    }

    unsafe extern "C" fn release_pixels(info: *mut c_void, _data: *const c_void, _size: usize) {
        drop(Box::from_raw(info as *mut Vec<u8>));
    }

    impl ImageData {
        fn to_cg_image(&self) -> Result<Ref, String> {
            let boxed = Box::new(self.pixels.clone());
            let raw = Box::into_raw(boxed);
            let data = unsafe { (*raw).as_ptr() } as *const c_void;
            let len = unsafe { (*raw).len() };
            let provider = unsafe {
                CGDataProviderCreateWithData(raw as *mut c_void, data, len, Some(release_pixels))
            };
            if provider.is_null() {
                unsafe { drop(Box::from_raw(raw)) };
                return Err("创建光标数据源失败".into());
            }
            let cs = unsafe { CGColorSpaceCreateDeviceRGB() };
            let image = unsafe {
                CGImageCreate(
                    self.width,
                    self.height,
                    8,
                    32,
                    self.width * 4,
                    cs,
                    BGRA_PRE_MUL_LAST,
                    provider,
                    ptr::null(),
                    true,
                    0,
                )
            };
            unsafe {
                CGColorSpaceRelease(cs);
                CGDataProviderRelease(provider);
            }
            if image.is_null() {
                Err("创建 CGImage 失败".into())
            } else {
                Ok(image)
            }
        }

        fn from_cg_image(image: Ref) -> Option<Self> {
            let width = unsafe { CGImageGetWidth(image) };
            let height = unsafe { CGImageGetHeight(image) };
            if width == 0 || height == 0 || width > 1024 || height > 4096 {
                return None;
            }
            let bytes = width * height * 4;
            let mut pixels = vec![0u8; bytes];
            let cs = unsafe { CGColorSpaceCreateDeviceRGB() };
            let ctx = unsafe {
                CGBitmapContextCreate(
                    pixels.as_mut_ptr() as *mut c_void,
                    width,
                    height,
                    8,
                    width * 4,
                    cs,
                    BGRA_PRE_MUL_LAST,
                )
            };
            unsafe { CGColorSpaceRelease(cs) };
            if ctx.is_null() {
                return None;
            }
            let rect = CGRect {
                origin: CGPoint { x: 0.0, y: 0.0 },
                size: CGSize {
                    width: width as f64,
                    height: height as f64,
                },
            };
            unsafe {
                CGContextDrawImage(ctx, rect, image);
                CGContextRelease(ctx);
            }
            Some(Self { width, height, pixels })
        }
    }

    impl CursorFrames {
        pub(super) fn images(&self) -> Vec<ImageData> {
            let frame_bytes = self.width * self.height * 4;
            (0..self.frame_count)
                .map(|i| {
                    let start = i * frame_bytes;
                    let end = (start + frame_bytes).min(self.pixels.len());
                    ImageData {
                        width: self.width,
                        height: self.height,
                        pixels: self.pixels[start..end].to_vec(),
                    }
                })
                .filter(|img| img.pixels.len() == frame_bytes)
                .collect()
        }
    }

    fn dib_to_image(dib: &[u8]) -> Result<ImageData, String> {
        if dib.len() < 40 || scale::u32_at(dib, 0).ok_or("无效的 DIB 头")? != 40 {
            return Err("无效的 DIB 头".into());
        }
        let width = scale::u32_at(dib, 4).ok_or("无效的 DIB 宽度")? as usize;
        let height = (scale::u32_at(dib, 8).ok_or("无效的 DIB 高度")? as usize) / 2;
        if scale::u16_at(dib, 12).ok_or("无效的 DIB 平面数")? != 1
            || scale::u16_at(dib, 14).ok_or("无效的 DIB 位深")? != 32
            || scale::u32_at(dib, 16).ok_or("无效的 DIB 压缩格式")? != 0
        {
            return Err("光标 DIB 不是 32 位 BGRA".into());
        }
        if width == 0 || height == 0 || width > 512 || height > 512 {
            return Err("光标尺寸异常".into());
        }
        let src = dib
            .get(40..40 + width * height * 4)
            .ok_or("光标像素数据不完整")?;
        let mut pixels = vec![0u8; width * height * 4];
        for y in 0..height {
            let row = (height - 1 - y) * width * 4;
            for x in 0..width {
                let s = row + x * 4;
                let d = (y * width + x) * 4;
                let a = src[s + 3] as u32;
                pixels[d] = (src[s] as u32 * a / 255) as u8;
                pixels[d + 1] = (src[s + 1] as u32 * a / 255) as u8;
                pixels[d + 2] = (src[s + 2] as u32 * a / 255) as u8;
                pixels[d + 3] = a as u8;
            }
        }
        Ok(ImageData { width, height, pixels })
    }

    pub(super) fn frames_from_cur(cur: &[u8]) -> Result<CursorFrames, String> {
        if cur.len() < 22 || cur[2] != 2 {
            return Err("无效的 CUR 指针文件".into());
        }
        let hot_x = scale::u16_at(cur, 10).ok_or("无效的 CUR 热点")? as f64;
        let hot_y = scale::u16_at(cur, 12).ok_or("无效的 CUR 热点")? as f64;
        let dib_len = scale::u32_at(cur, 14).ok_or("无效的 CUR 图像长度")? as usize;
        let dib_off = scale::u32_at(cur, 18).ok_or("无效的 CUR 图像偏移")? as usize;
        let dib = cur
            .get(dib_off..dib_off + dib_len)
            .ok_or("CUR 图像偏移越界")?;
        let img = dib_to_image(dib)?;
        Ok(CursorFrames {
            width: img.width,
            height: img.height,
            hotspot: CGPoint { x: hot_x, y: hot_y },
            frame_count: 1,
            frame_duration: 0.0,
            pixels: img.pixels,
        })
    }

    pub(super) fn frames_from_ani(ani: &[u8]) -> Result<CursorFrames, String> {
        if ani.len() < 12 || &ani[0..4] != b"RIFF" || &ani[8..12] != b"ACON" {
            return Err("无效的 ANI 指针文件".into());
        }
        let mut jiffies = 0u32;
        let mut frames = Vec::new();
        scale::iter_chunks(ani, 12, ani.len(), |id, body| {
            if id == b"anih" && body.len() >= 32 {
                jiffies = scale::u32_at(body, 28).unwrap_or(0);
            } else if id == b"LIST" && body.len() >= 4 && &body[..4] == b"fram" {
                scale::iter_chunks(body, 4, body.len(), |sub, frame| {
                    if sub == b"icon" {
                        if let Ok(parsed) = frames_from_cur(frame) {
                            frames.push(parsed);
                        }
                    }
                });
            }
        });
        let first = frames.first().ok_or("ANI 没有可用帧")?;
        let frame_bytes = first.width * first.height * 4;
        let mut pixels = Vec::with_capacity(frame_bytes * frames.len());
        for frame in &frames {
            if frame.width != first.width || frame.height != first.height {
                continue;
            }
            pixels.extend_from_slice(&frame.pixels);
        }
        let frame_count = (pixels.len() / frame_bytes.max(1)).min(24);
        if frame_count == 0 {
            return Err("ANI 帧尺寸不一致".into());
        }
        pixels.truncate(frame_count * frame_bytes);
        let frame_duration = if jiffies > 0 {
            (jiffies as f64 / 60.0).clamp(0.02, 0.5)
        } else {
            0.08
        };
        Ok(CursorFrames {
            width: first.width,
            height: first.height,
            hotspot: first.hotspot,
            frame_count,
            frame_duration,
            pixels,
        })
    }

    fn register_cursor(
        cgs: &Cgs,
        cid: CGSConnectionID,
        name: &str,
        size: CGSize,
        hotspot: CGPoint,
        frame_count: usize,
        frame_duration: f64,
        images: &[ImageData],
    ) -> Result<(), String> {
        if images.is_empty() || frame_count == 0 {
            return Err("没有可注册的光标图像".into());
        }
        let c_name = CString::new(name).map_err(|_| "无效的光标标识".to_string())?;
        let mut cg_images = Vec::with_capacity(images.len());
        for img in images {
            cg_images.push(img.to_cg_image()?);
        }
        let values: Vec<*const c_void> = cg_images.iter().map(|p| *p as *const c_void).collect();
        let array = unsafe {
            CFArrayCreate(
                ptr::null(),
                values.as_ptr(),
                values.len() as isize,
                &kCFTypeArrayCallBacks,
            )
        };
        let result = if array.is_null() {
            Err("创建光标图像数组失败".into())
        } else {
            let mut seed = 0i32;
            let err = unsafe {
                (cgs.register_cursor_with_images)(
                    cid,
                    c_name.as_ptr() as *mut c_char,
                    true,
                    true,
                    size,
                    hotspot,
                    frame_count,
                    frame_duration,
                    array,
                    &mut seed,
                )
            };
            if err == 0 {
                // 注册后显式设为当前光标，确保 WindowServer 立即采用新图像。
                let _ = unsafe {
                    (cgs.set_registered_cursor)(cid, c_name.as_ptr() as *mut c_char, &mut seed)
                };
                Ok(())
            } else {
                Err(format!("注册光标 {name} 失败（错误码 {err}）"))
            }
        };
        if !array.is_null() {
            unsafe { CFRelease(array) };
        }
        for img in cg_images {
            unsafe { CGImageRelease(img) };
        }
        result
    }

    /// 微调一次光标缩放再恢复，并重新选中系统箭头，迫使 WindowServer 重绘当前指针。
    fn refresh(cgs: &Cgs, cid: CGSConnectionID) {
        let mut scale = 1.0f32;
        let _ = unsafe { (cgs.get_cursor_scale)(cid, &mut scale) };
        unsafe {
            let _ = (cgs.set_cursor_scale)(cid, scale + 0.1);
            let _ = (cgs.set_cursor_scale)(cid, scale);
            let _ = (cgs.set_system_defined_cursor)(cid, 0);
        }
    }

    /// macOS 新版（如 Sequoia/Tahoe）会为 Arrow/IBeam 增加 `com.apple.coregraphics.ArrowS`、
    /// `IBeamS` 等系统定义别名，浏览器还会请求 `com.apple.cursor.0/.1`；只覆盖旧名字
    /// 会在离开应用窗口后回落到系统默认光标。
    fn discovered_synonyms(cgs: &Cgs) -> (Vec<String>, Vec<String>) {
        let mut arrows: Vec<String> = [
            "com.apple.coregraphics.Arrow",
            "com.apple.coregraphics.ArrowS",
            "com.apple.coregraphics.ArrowCtx",
            "com.apple.cursor.0",
        ]
        .iter()
        .map(|s| (*s).to_string())
        .collect();
        let mut ibeams: Vec<String> = [
            "com.apple.coregraphics.IBeam",
            "com.apple.coregraphics.IBeamS",
            "com.apple.coregraphics.IBeamXOR",
            "com.apple.cursor.1",
        ]
        .iter()
        .map(|s| (*s).to_string())
        .collect();
        for id in 0..128 {
            let ptr = unsafe { (cgs.cursor_name_for_system_cursor)(id) };
            if ptr.is_null() {
                continue;
            }
            let Ok(name) = unsafe { std::ffi::CStr::from_ptr(ptr) }.to_str() else {
                continue;
            };
            let lower = name.to_ascii_lowercase();
            if lower.contains("arrow") && !arrows.iter().any(|s| s == name) {
                arrows.push(name.to_string());
            }
            if lower.contains("ibeam") && !ibeams.iter().any(|s| s == name) {
                ibeams.push(name.to_string());
            }
        }
        (arrows, ibeams)
    }

    fn capture_backup(
        cgs: &Cgs,
        cid: CGSConnectionID,
        targets: &[String],
    ) -> Vec<BackupEntry> {
        let mut entries = Vec::new();
        for ident in targets {
            if entries.iter().any(|e: &BackupEntry| &e.name == ident) {
                continue;
            }
            let c_name = match CString::new(ident.as_str()) {
                Ok(s) => s,
                Err(_) => continue,
            };
            let mut size = CGSize::default();
            let mut hotspot = CGPoint::default();
            let mut frame_count = 0usize;
            let mut frame_duration = 0.0f64;
            let mut arr: CFArrayRef = ptr::null();
            let err = unsafe {
                (cgs.copy_registered_cursor_images)(
                    cid,
                    c_name.as_ptr() as *mut c_char,
                    &mut size,
                    &mut hotspot,
                    &mut frame_count,
                    &mut frame_duration,
                    &mut arr,
                )
            };
            // WindowServer 最多接受 24 帧动画光标（系统原版 Wait 为 30 帧），
            // 备份与还原时统一裁剪到前 24 帧，避免还原时被拒绝。
            let original_frames = frame_count.max(1);
            let keep_frames = original_frames.min(24);
            let mut reps = Vec::new();
            if err == 0 && !arr.is_null() {
                let count = unsafe { CFArrayGetCount(arr) };
                for i in 0..count {
                    let img = unsafe { CFArrayGetValueAtIndex(arr, i) as Ref };
                    if let Some(mut data) = ImageData::from_cg_image(img) {
                        let frame_height = data.height / original_frames;
                        if keep_frames < original_frames
                            && frame_height > 0
                            && data.height == frame_height * original_frames
                        {
                            let keep_bytes = frame_height * keep_frames * data.width * 4;
                            data.pixels.truncate(keep_bytes);
                            data.height = frame_height * keep_frames;
                        }
                        reps.push(data);
                    }
                }
                unsafe { CFRelease(arr) };
            }
            entries.push(BackupEntry {
                name: ident.clone(),
                size,
                hotspot,
                frame_count: keep_frames,
                frame_duration: if frame_duration > 0.0 { frame_duration } else { 0.08 },
                reps,
            });
        }
        entries
    }

    /// 备份格式版本：v2 起图像像素统一为顶向下 BGRA；v1 是旧构建按大端 RGBA 写入的，
    /// 读取时需要把红蓝通道换回来。
    const BACKUP_VERSION: u32 = 2;

    fn write_backup(meta: &MacBackupMeta, entries: &[BackupEntry]) -> Result<(), String> {
        let mut out = Vec::new();
        out.extend_from_slice(b"KSMB");
        out.extend_from_slice(&BACKUP_VERSION.to_le_bytes());
        out.extend_from_slice(&meta.scale.to_le_bytes());
        out.extend_from_slice(&(entries.len() as u32).to_le_bytes());
        for entry in entries {
            let name = entry.name.as_bytes();
            out.extend_from_slice(&(name.len() as u16).to_le_bytes());
            out.extend_from_slice(name);
            out.extend_from_slice(&entry.size.width.to_le_bytes());
            out.extend_from_slice(&entry.size.height.to_le_bytes());
            out.extend_from_slice(&entry.hotspot.x.to_le_bytes());
            out.extend_from_slice(&entry.hotspot.y.to_le_bytes());
            out.extend_from_slice(&(entry.frame_count as u64).to_le_bytes());
            out.extend_from_slice(&entry.frame_duration.to_le_bytes());
            out.extend_from_slice(&(entry.reps.len() as u32).to_le_bytes());
            for rep in &entry.reps {
                out.extend_from_slice(&(rep.width as u32).to_le_bytes());
                out.extend_from_slice(&(rep.height as u32).to_le_bytes());
                out.extend_from_slice(&(rep.pixels.len() as u32).to_le_bytes());
                out.extend_from_slice(&rep.pixels);
            }
        }
        let path = app_data_dir().join(&meta.file);
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        fs::write(path, out).map_err(|e| e.to_string())
    }

    fn read_backup(meta: &MacBackupMeta) -> Result<Vec<BackupEntry>, String> {
        let raw = fs::read(app_data_dir().join(&meta.file)).map_err(|e| e.to_string())?;
        let mut r = Reader { data: &raw, pos: 0 };
        if r.take(4)? != b"KSMB" {
            return Err("系统指针备份格式无效".into());
        }
        let version = r.u32()?;
        if version != 1 && version != BACKUP_VERSION {
            return Err("系统指针备份格式无效".into());
        }
        let _scale = r.f32()?;
        let count = r.u32()? as usize;
        let mut entries = Vec::with_capacity(count.min(256));
        for _ in 0..count {
            let name_len = r.u16()? as usize;
            let name = String::from_utf8(r.take(name_len)?.to_vec())
                .map_err(|_| "系统指针备份名称无效".to_string())?;
            let size = CGSize {
                width: r.f64()?,
                height: r.f64()?,
            };
            let hotspot = CGPoint {
                x: r.f64()?,
                y: r.f64()?,
            };
            let frame_count = r.u64()? as usize;
            let frame_duration = r.f64()?;
            let reps_count = r.u32()? as usize;
            let mut reps = Vec::with_capacity(reps_count.min(64));
            for _ in 0..reps_count {
                let width = r.u32()? as usize;
                let height = r.u32()? as usize;
                let len = r.u32()? as usize;
                if width > 1024 || height > 4096 || len > width * height * 4 {
                    return Err("系统指针备份图像异常".into());
                }
                let mut pixels = r.take(len)?.to_vec();
                if version == 1 {
                    for px in pixels.chunks_exact_mut(4) {
                        px.swap(0, 2);
                    }
                }
                reps.push(ImageData {
                    width,
                    height,
                    pixels,
                });
            }
            entries.push(BackupEntry {
                name,
                size,
                hotspot,
                frame_count,
                frame_duration,
                reps,
            });
        }
        Ok(entries)
    }

    struct Reader<'a> {
        data: &'a [u8],
        pos: usize,
    }

    impl<'a> Reader<'a> {
        fn take(&mut self, n: usize) -> Result<&'a [u8], String> {
            let end = self.pos.checked_add(n).ok_or("备份数据越界")?;
            let slice = self.data.get(self.pos..end).ok_or("系统指针备份不完整")?;
            self.pos = end;
            Ok(slice)
        }
        fn u16(&mut self) -> Result<u16, String> {
            Ok(u16::from_le_bytes(self.take(2)?.try_into().unwrap()))
        }
        fn u32(&mut self) -> Result<u32, String> {
            Ok(u32::from_le_bytes(self.take(4)?.try_into().unwrap()))
        }
        fn u64(&mut self) -> Result<u64, String> {
            Ok(u64::from_le_bytes(self.take(8)?.try_into().unwrap()))
        }
        fn f32(&mut self) -> Result<f32, String> {
            Ok(f32::from_le_bytes(self.take(4)?.try_into().unwrap()))
        }
        fn f64(&mut self) -> Result<f64, String> {
            Ok(f64::from_le_bytes(self.take(8)?.try_into().unwrap()))
        }
    }

    pub fn apply(skin: &str, size: u16) -> Result<(), String> {
        let assets = assets_for(skin).ok_or_else(|| "未知的光标皮肤".to_string())?;
        let size = normalize_size(size);
        let cgs = cgs()?;
        let cid = unsafe { (cgs.main_connection_id)() };
        if cid == 0 {
            return Err("无法连接系统光标服务".into());
        }

        let (arrows, ibeams) = discovered_synonyms(cgs);
        let mut targets: Vec<String> = ROLE_MAP.iter().map(|(_, ident)| (*ident).to_string()).collect();
        targets.extend(arrows.iter().cloned());
        targets.extend(ibeams.iter().cloned());

        let mut state = load_state();
        let mut orig_scale = 1.0f32;
        let _ = unsafe { (cgs.get_cursor_scale)(cid, &mut orig_scale) };
        match state.mac_backup.clone() {
            Some(meta) => {
                // 旧备份可能没有覆盖新增别名（如 Tahoe 的 ArrowS / IBeamS），
                // 补齐缺失项，避免还原后这些名字仍残留自定义光标。
                if let Ok(mut entries) = read_backup(&meta) {
                    let missing: Vec<String> = targets
                        .iter()
                        .filter(|t| !entries.iter().any(|e| &e.name == *t))
                        .cloned()
                        .collect();
                    if !missing.is_empty() {
                        let mut captured = capture_backup(cgs, cid, &missing);
                        // 若旧备份缺少 ArrowS/IBeamS 等别名，而此时注册表里这些名字已被
                        // 旧版应用覆盖成自定义图，不能直接当成系统原图备份，改从对应的
                        // 基础条目（Arrow/IBeam）复制原图。
                        for entry in &mut captured {
                            let base_name = match entry.name.as_str() {
                                "com.apple.coregraphics.ArrowS" | "com.apple.cursor.0" => {
                                    Some("com.apple.coregraphics.Arrow")
                                }
                                "com.apple.coregraphics.IBeamS" | "com.apple.cursor.1" => {
                                    Some("com.apple.coregraphics.IBeam")
                                }
                                _ => None,
                            };
                            if let Some(base_name) = base_name {
                                if let Some(base) =
                                    entries.iter().find(|e| e.name == base_name && !e.reps.is_empty())
                                {
                                    *entry = BackupEntry {
                                        name: entry.name.clone(),
                                        ..base.clone()
                                    };
                                }
                            }
                        }
                        entries.extend(captured);
                        let new_meta = MacBackupMeta {
                            entries: entries.len(),
                            ..meta
                        };
                        write_backup(&new_meta, &entries)?;
                        state.mac_backup = Some(new_meta);
                    }
                }
            }
            None => {
                let entries = capture_backup(cgs, cid, &targets);
                let meta = MacBackupMeta {
                    file: "mac-backup.bin".into(),
                    scale: orig_scale,
                    entries: entries.len(),
                };
                write_backup(&meta, &entries)?;
                state.mac_backup = Some(meta);
            }
        }

        let mut frames_by_role: HashMap<&str, CursorFrames> = HashMap::new();
        for (role, file_name, bytes) in assets {
            let raw = scale::unpack(bytes)?;
            let scaled = if file_name.ends_with(".ani") {
                scale::ani(&raw, size)?
            } else {
                scale::cur(&raw, size)?
            };
            let frames = if file_name.ends_with(".ani") {
                frames_from_ani(&scaled)?
            } else {
                frames_from_cur(&scaled)?
            };
            frames_by_role.insert(*role, frames);
        }

        let mut plan: Vec<(String, &CursorFrames)> = Vec::new();
        for (role, ident) in ROLE_MAP {
            if let Some(frames) = frames_by_role.get(*role) {
                plan.push(((*ident).to_string(), frames));
            }
        }
        for alias in &arrows {
            if !plan.iter().any(|(name, _)| name == alias) {
                if let Some(frames) = frames_by_role.get("Arrow") {
                    plan.push((alias.clone(), frames));
                }
            }
        }
        for alias in &ibeams {
            if !plan.iter().any(|(name, _)| name == alias) {
                if let Some(frames) = frames_by_role.get("IBeam") {
                    plan.push((alias.clone(), frames));
                }
            }
        }

        let mut ok = 0usize;
        let mut last_err = None;
        for (ident, frames) in &plan {
            let images = frames.images();
            let size_arg = CGSize {
                width: frames.width as f64,
                height: frames.height as f64,
            };
            match register_cursor(
                cgs,
                cid,
                ident,
                size_arg,
                frames.hotspot,
                frames.frame_count,
                frames.frame_duration,
                &images,
            ) {
                Ok(()) => ok += 1,
                Err(e) => last_err = Some(e),
            }
        }
        if ok == 0 {
            return Err(last_err.unwrap_or_else(|| "系统光标注册失败".into()));
        }
        // 开启本连接的光标覆盖，否则鼠标离开应用窗口（进入 Dock/其他窗口）时
        // WindowServer 会让 Dock 把指针强制改回系统默认。
        unsafe { (cgs.set_dock_cursor_override)(cid, true) };
        refresh(cgs, cid);
        state.active = Some(skin.to_string());
        state.size = Some(size);
        save_state(&state)?;
        Ok(())
    }

    pub fn restore() -> Result<(), String> {
        let mut state = load_state();
        let Some(meta) = state.mac_backup.clone() else {
            return Ok(());
        };
        let entries = read_backup(&meta)?;
        let cgs = cgs()?;
        let cid = unsafe { (cgs.main_connection_id)() };
        let mut errors = Vec::new();
        for entry in &entries {
            if entry.reps.is_empty() {
                // 原先未注册的名称只需尽力移除覆盖；系统定义光标可能拒绝 remove，不视为失败。
                if let Ok(c_name) = CString::new(entry.name.as_str()) {
                    let _ = unsafe {
                        (cgs.remove_registered_cursor)(cid, c_name.as_ptr() as *mut c_char, false)
                    };
                }
                continue;
            }
            if let Err(e) = register_cursor(
                cgs,
                cid,
                &entry.name,
                entry.size,
                entry.hotspot,
                entry.frame_count,
                entry.frame_duration,
                &entry.reps,
            ) {
                errors.push(e);
            }
        }
        let _ = unsafe { (cgs.set_cursor_scale)(cid, meta.scale) };
        unsafe { (cgs.set_dock_cursor_override)(cid, false) };
        refresh(cgs, cid);
        if !errors.is_empty() {
            return Err(format!("部分系统指针还原失败：{}", errors.join("；")));
        }
        state.mac_backup = None;
        state.active = None;
        state.size = None;
        save_state(&state)?;
        let _ = fs::remove_file(app_data_dir().join(&meta.file));
        Ok(())
    }
}

#[tauri::command]
pub fn cursor_skin_apply(skin: String, size: Option<u16>) -> Result<(), String> {
    let size = size.map(normalize_size).unwrap_or_else(|| {
        load_state().size.map(normalize_size).unwrap_or(DEFAULT_SIZE)
    });
    #[cfg(windows)]
    {
        win::apply(&skin, size)
    }
    #[cfg(target_os = "macos")]
    {
        mac::apply(&skin, size)
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        let _ = (skin, size);
        Err("当前系统暂不支持鼠标指针皮肤。".into())
    }
}

#[tauri::command]
pub fn cursor_skin_restore() -> Result<(), String> {
    #[cfg(windows)]
    {
        win::restore()
    }
    #[cfg(target_os = "macos")]
    {
        mac::restore()
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        Err("当前系统暂不支持鼠标指针皮肤。".into())
    }
}

#[allow(dead_code)]
fn _assert_animated_roles() -> [&'static str; 4] {
    ANIMATED
}

#[cfg(test)]
mod tests {
    use super::{assets_for, scale, DEFAULT_SIZE, MAX_SIZE, MIN_SIZE};

    #[test]
    fn scaled_cur_matches_requested_size() {
        for skin in [
            "gongsun-li", "nailong", "nailong-2d", "dongfang-yao", "sang-qi", "wang-zhaojun", "da-qiao", "doria",
            "wang-zhaojun-2", "da-qiao-2", "doria-2",
            "feng-baobao-pixel", "feng-baobao", "zhang-chulan", "wang-ye", "zhuge-qing",
            "xia-he", "xue-fan", "zhang-zhiwei",
        ] {
            let assets = assets_for(skin).unwrap();
            for (role, file_name, raw) in assets {
                if !file_name.ends_with(".cur") {
                    continue;
                }
                for size in [MIN_SIZE, DEFAULT_SIZE, MAX_SIZE] {
                    let raw = scale::unpack(raw).unwrap_or_else(|e| panic!("{skin} {role}: {e}"));
                    let out = scale::cur(&raw, size).unwrap_or_else(|e| panic!("{skin} {role}: {e}"));
                    assert_eq!(out[6] as u16, size, "{skin} {role} width");
                    assert_eq!(out[7] as u16, size, "{skin} {role} height");
                    assert_eq!(u16::from_le_bytes([out[4], out[5]]), 1, "single entry");
                    let dib_len = u32::from_le_bytes(out[14..18].try_into().unwrap()) as usize;
                    assert_eq!(22 + dib_len, out.len(), "{skin} {role} length");
                    assert_eq!(u32::from_le_bytes(out[22..26].try_into().unwrap()), 40);
                    assert_eq!(u32::from_le_bytes(out[26..30].try_into().unwrap()), size as u32);
                    assert_eq!(u32::from_le_bytes(out[30..34].try_into().unwrap()), (size as u32) * 2);
                }
            }
        }
    }

    #[test]
    fn scaled_ani_keeps_frames_and_reports_size() {
        for skin in [
            "gongsun-li", "nailong", "nailong-2d", "dongfang-yao", "sang-qi", "wang-zhaojun", "da-qiao", "doria",
            "wang-zhaojun-2", "da-qiao-2", "doria-2",
            "feng-baobao-pixel", "feng-baobao", "zhang-chulan", "wang-ye", "zhuge-qing",
            "xia-he", "xue-fan", "zhang-zhiwei",
        ] {
            let assets = assets_for(skin).unwrap();
            for (role, file_name, raw) in assets {
                if !file_name.ends_with(".ani") {
                    continue;
                }
                let raw = scale::unpack(raw).unwrap_or_else(|e| panic!("{skin} {role}: {e}"));
                let out = scale::ani(&raw, 96).unwrap_or_else(|e| panic!("{skin} {role}: {e}"));
                assert_eq!(&out[0..4], b"RIFF");
                assert_eq!(&out[8..12], b"ACON");
                let mut found = 0;
                let mut pos = 12;
                while pos + 8 <= out.len() {
                    let len = u32::from_le_bytes(out[pos + 4..pos + 8].try_into().unwrap()) as usize;
                    let body = &out[pos + 8..pos + 8 + len];
                    if &out[pos..pos + 4] == b"anih" {
                        let frames = u32::from_le_bytes(body[4..8].try_into().unwrap());
                        assert!(frames >= 6, "{skin} {role} frames");
                    } else if &out[pos..pos + 4] == b"LIST" && &body[..4] == b"fram" {
                        let mut ipos = 4;
                        while ipos + 8 <= body.len() {
                            let ilen = u32::from_le_bytes(
                                body[ipos + 4..ipos + 8].try_into().unwrap(),
                            ) as usize;
                            let cur = &body[ipos + 8..ipos + 8 + ilen];
                            assert_eq!(cur[6], 96, "{skin} {role} frame size");
                            found += 1;
                            ipos += 8 + ilen + (ilen % 2);
                        }
                    }
                    pos += 8 + len + (len % 2);
                }
                assert!(found >= 6, "{skin} {role} frame count");
            }
        }
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn mac_frames_decode_all_skins() {
        use super::mac::{frames_from_ani, frames_from_cur};
        for skin in [
            "gongsun-li", "nailong", "nailong-2d", "dongfang-yao", "sang-qi", "wang-zhaojun", "da-qiao", "doria",
            "wang-zhaojun-2", "da-qiao-2", "doria-2",
            "feng-baobao-pixel", "feng-baobao", "zhang-chulan", "wang-ye", "zhuge-qing",
            "xia-he", "xue-fan", "zhang-zhiwei",
        ] {
            for (role, file_name, raw) in assets_for(skin).unwrap() {
                let unpacked = scale::unpack(raw).unwrap();
                let frames = if file_name.ends_with(".ani") {
                    let scaled = scale::ani(&unpacked, 96).unwrap();
                    frames_from_ani(&scaled).unwrap()
                } else {
                    let scaled = scale::cur(&unpacked, 96).unwrap();
                    frames_from_cur(&scaled).unwrap()
                };
                assert_eq!(frames.width, 96, "{skin} {role} width");
                assert_eq!(frames.height, 96, "{skin} {role} height");
                assert!(frames.frame_count >= 1 && frames.frame_count <= 24);
                assert_eq!(frames.pixels.len(), 96 * 96 * 4 * frames.frame_count);
                assert_eq!(frames.images().len(), frames.frame_count);
            }
        }
    }
}


