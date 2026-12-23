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

    fn u16_at(b: &[u8], o: usize) -> Option<u16> {
        let raw = b.get(o..o + 2)?;
        Some(u16::from_le_bytes([raw[0], raw[1]]))
    }

    fn u32_at(b: &[u8], o: usize) -> Option<u32> {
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

    fn iter_chunks(data: &[u8], start: usize, end: usize, mut f: impl FnMut(&[u8; 4], &[u8])) {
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

fn files_dir() -> PathBuf {
    app_data_dir().join("files")
}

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
struct CursorSkinState {
    active: Option<String>,
    backup: Option<HashMap<String, Option<String>>>,
    size: Option<u16>,
    size_backup: Option<CursorSizeBackup>,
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
        supported: cfg!(windows),
        active: state.active,
        has_backup: state.backup.is_some(),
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

#[tauri::command]
pub fn cursor_skin_apply(skin: String, size: Option<u16>) -> Result<(), String> {
    #[cfg(windows)]
    {
        let size = size.map(normalize_size).unwrap_or_else(|| {
            load_state().size.map(normalize_size).unwrap_or(DEFAULT_SIZE)
        });
        win::apply(&skin, size)
    }
    #[cfg(not(windows))]
    {
        let _ = (skin, size);
        Err("系统鼠标指针皮肤目前仅支持 Windows。".into())
    }
}

#[tauri::command]
pub fn cursor_skin_restore() -> Result<(), String> {
    #[cfg(windows)]
    {
        win::restore()
    }
    #[cfg(not(windows))]
    {
        Err("系统鼠标指针皮肤目前仅支持 Windows。".into())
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
}
