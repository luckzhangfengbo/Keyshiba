/**
 * Opt-in on-disk debug logging.
 *
 * Turn logging ON with either:
 *   - `?debug=1` in the window URL (sticky: remembered in localStorage)
 *   - launching the app with the `KEYSHIBA_DEBUG=1` environment variable
 * Turn OFF again with `?debug=0`.
 *
 * When enabled, `debugLog(tag, msg)` writes one line per event to
 * `<app_data_dir>/logs/keyshiba-debug.log` (rotated at 2 MB) and mirrors it
 * to the console. Only low-frequency events (skin swaps, audio edges,
 * render-engine switches) should be logged to keep the file readable.
 */
import { invoke } from '@tauri-apps/api/core';

const FLAG_KEY = 'keyshiba-debug-log';

function inTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function readUrlFlag(): boolean | null {
  try {
    const q = new URLSearchParams(window.location.search);
    if (q.get('debug') === '1') return true;
    if (q.get('debug') === '0') return false;
  } catch {
    // ignore malformed URLs
  }
  return null;
}

let enabled: boolean | null = null;
let envCheckStarted = false;

function resolveEnabled(): boolean {
  if (enabled !== null) return enabled;
  const urlFlag = readUrlFlag();
  if (urlFlag !== null) {
    try {
      if (urlFlag) localStorage.setItem(FLAG_KEY, '1');
      else localStorage.removeItem(FLAG_KEY);
    } catch {
      // storage may be unavailable; flag still applies for this session
    }
    enabled = urlFlag;
    return enabled;
  }
  try {
    if (localStorage.getItem(FLAG_KEY) === '1') {
      enabled = true;
      return enabled;
    }
  } catch {
    // ignore
  }
  // Ask the shell once whether it was launched with KEYSHIBA_DEBUG=1; the
  // async answer flips `enabled` for subsequent calls in this session.
  if (inTauri() && !envCheckStarted) {
    envCheckStarted = true;
    invoke<boolean>('debug_log_active')
      .then((on) => {
        if (on) enabled = true;
      })
      .catch(() => {});
  }
  return false;
}

export function isDebugLogEnabled(): boolean {
  return resolveEnabled();
}

export function debugLog(tag: string, message: string): void {
  if (!resolveEnabled()) return;
  const line = `[${tag}] ${message}`;
  try {
    console.log(line);
  } catch {
    // console can be unavailable in exotic webviews
  }
  if (!inTauri()) return;
  void invoke('append_debug_log', { message: line }).catch(() => {});
}

/** Absolute path of the current log file, for "open logs folder" flows. */
export async function getDebugLogPath(): Promise<string | null> {
  if (!inTauri()) return null;
  try {
    return await invoke<string>('get_debug_log_path');
  } catch {
    return null;
  }
}
