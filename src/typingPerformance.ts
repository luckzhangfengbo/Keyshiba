/**
 * 打字即表演：只接收已经通过隐私/模式守卫的真实按键事件，不保存原始按键序列。
 * 2D 引擎使用毫秒，3D 引擎使用秒；本模块统一在这里换算。
 */

import type { TypingMemorySample } from './companionMemory';

export type TypingAction = 'wake' | 'happy' | 'cross' | 'dizzy' | 'curious' | 'doze' | 'tailPoke';

export interface TypingPerformanceTarget {
  triggerWakeDemo?(): void;
  triggerHappyDemo?(duration?: number): void;
  triggerCrossDemo(): void;
  triggerDizzyDemo?(duration?: number): void;
  triggerCuriousDemo(duration?: number): void;
  triggerSleepDemo(): void;
  triggerTailPokeDemo?(): void;
}

export interface TypingKeyDownInput {
  vk: number;
  repeat?: boolean;
  privacyActive?: boolean;
  /** 钓鱼/零食/尾巴选择器/暂停等外部模式守卫。 */
  blocked?: boolean;
}

export interface TypingAgentEventLike {
  status?: string;
  kind?: string;
}

export interface TypingPerformanceOptions {
  is3d: () => boolean;
  now?: () => number;
  getTarget?: () => TypingPerformanceTarget | null;
  emit?: (action: TypingAction, duration: number) => void;
  recordSample?: (sample: TypingMemorySample) => void;
  isNight?: (date: Date) => boolean;
  isWeekend?: (date: Date) => boolean;
  schedule?: (fn: () => void, ms: number) => number;
  cancel?: (id: number) => void;
}

export interface TypingAuditEntry {
  action: TypingAction;
  at: number;
  duration: number;
}

export interface TypingPerformanceController {
  onRealKeyDown(input: TypingKeyDownInput): boolean;
  onKeyUp(vk: number): void;
  onAgentEvent(ev: TypingAgentEventLike): void;
  pause(): void;
  resume(): void;
  getAuditState(): {
    paused: boolean;
    recentKeys: number;
    heldKeys: number[];
    lastKeyAt: number;
    continuousMs: number;
    lastAction: TypingAction | null;
    actions: TypingAuditEntry[];
  };
}

const VK_BACK = 0x08;
const VK_RETURN = 0x0d;
const VK_SHIFT = 0x10;
const VK_CONTROL = 0x11;
const VK_MENU = 0x12;
const VK_ESCAPE = 0x1b;
const VK_SPACE = 0x20;
const VK_LWIN = 0x5b;
const VK_RWIN = 0x5c;

const BURST_WINDOW_MS = 1200;
const BURST_KEYS = 8;
const BURST_REARM_MS = 5000;
const PAUSE_AFTER_BURST_MS = 1200;
const SESSION_GAP_MS = 90_000;
const DOZE_AFTER_MS = 45 * 60_000;
const REST_AFTER_MS = 60 * 60_000;
const REST_COOLDOWN_MS = 10 * 60_000;
const ACTION_COOLDOWN_MS = 900;
const GLOBAL_COOLDOWN_MS = 300;

const ACTION_COOLDOWNS: Record<TypingAction, number> = {
  wake: ACTION_COOLDOWN_MS,
  happy: ACTION_COOLDOWN_MS,
  cross: ACTION_COOLDOWN_MS,
  dizzy: ACTION_COOLDOWN_MS,
  curious: ACTION_COOLDOWN_MS,
  doze: REST_COOLDOWN_MS,
  tailPoke: REST_COOLDOWN_MS,
};

const ACTION_DURATIONS: Partial<Record<TypingAction, number>> = {
  wake: 900,
  happy: 900,
  dizzy: 1200,
  curious: 1200,
  doze: 1800,
  tailPoke: 1400,
};

function isModifier(vk: number): boolean {
  return vk === VK_SHIFT || vk === VK_CONTROL || vk === VK_MENU || vk === VK_LWIN || vk === VK_RWIN;
}

function defaultSchedule(fn: () => void, ms: number): number {
  const scope = globalThis as unknown as {
    setTimeout?: (cb: () => void, delay: number) => unknown;
  };
  if (typeof scope.setTimeout !== 'function') return 0;
  return scope.setTimeout(fn, ms) as unknown as number;
}

function defaultCancel(id: number): void {
  const scope = globalThis as unknown as {
    clearTimeout?: (id: unknown) => void;
  };
  if (typeof scope.clearTimeout === 'function' && id) scope.clearTimeout(id);
}

export function createTypingPerformance(options: TypingPerformanceOptions): TypingPerformanceController {
  const now = options.now ?? (() => Date.now());
  const schedule = options.schedule ?? defaultSchedule;
  const cancel = options.cancel ?? defaultCancel;
  const isNight =
    options.isNight ??
    ((date) => {
      const h = date.getHours();
      return h >= 22 || h < 5;
    });
  const isWeekend =
    options.isWeekend ??
    ((date) => {
      const d = date.getDay();
      return d === 0 || d === 6;
    });

  let paused = false;
  let recentKeyTimes: number[] = [];
  const heldKeys = new Set<number>();
  let lastKeyAt = 0;
  let lastBurstAt = -Infinity;
  let lastActionAt = -Infinity;
  let lastActionByType: Partial<Record<TypingAction, number>> = {};
  let lastAction: TypingAction | null = null;
  let sessionStartAt: number | null = null;
  let dozeNotified = false;
  let restNotified = false;
  let pendingPauseTimer: number | null = null;
  const actionLog: TypingAuditEntry[] = [];

  function clearPendingPause(): void {
    if (pendingPauseTimer !== null) {
      cancel(pendingPauseTimer);
      pendingPauseTimer = null;
    }
  }

  function emitAction(action: TypingAction): void {
    if (paused) return;
    const t = now();
    if (t - lastActionAt < GLOBAL_COOLDOWN_MS) return;
    if (t - (lastActionByType[action] ?? -Infinity) < ACTION_COOLDOWNS[action]) return;

    const ms = ACTION_DURATIONS[action] ?? 0;
    const duration = options.is3d() ? ms / 1000 : ms;
    const target = options.getTarget?.() ?? null;
    switch (action) {
      case 'wake':
        target?.triggerWakeDemo?.();
        break;
      case 'happy':
        target?.triggerHappyDemo?.(duration);
        break;
      case 'cross':
        target?.triggerCrossDemo();
        break;
      case 'dizzy':
        target?.triggerDizzyDemo?.(duration);
        break;
      case 'curious':
        target?.triggerCuriousDemo(duration);
        break;
      case 'doze':
        target?.triggerSleepDemo();
        break;
      case 'tailPoke':
        target?.triggerTailPokeDemo?.();
        break;
    }

    lastActionAt = t;
    lastActionByType[action] = t;
    lastAction = action;
    actionLog.push({ action, at: t, duration });
    if (actionLog.length > 24) actionLog.shift();
    options.emit?.(action, duration);
  }

  function resetSession(): void {
    sessionStartAt = null;
    dozeNotified = false;
    restNotified = false;
  }

  function schedulePauseCheck(): void {
    clearPendingPause();
    pendingPauseTimer = schedule(() => {
      pendingPauseTimer = null;
      if (paused) return;
      if (now() - lastKeyAt >= PAUSE_AFTER_BURST_MS) emitAction('happy');
    }, PAUSE_AFTER_BURST_MS);
  }

  return {
    onRealKeyDown(input) {
      if (paused) return false;
      if (input.repeat || input.privacyActive || input.blocked) return false;
      const vk = input.vk;
      if (!Number.isFinite(vk) || vk <= 0 || isModifier(vk)) return false;

      const t = now();
      clearPendingPause();
      heldKeys.add(vk);
      recentKeyTimes.push(t);
      recentKeyTimes = recentKeyTimes.filter((item) => t - item <= BURST_WINDOW_MS);
      const hadKeyRecently = lastKeyAt > 0 && t - lastKeyAt <= SESSION_GAP_MS;
      if (!hadKeyRecently) resetSession();
      if (sessionStartAt === null) sessionStartAt = t;
      lastKeyAt = t;

      const date = new Date();
      options.recordSample?.({
        count: 1,
        isNight: isNight(date),
        isWeekend: isWeekend(date),
        continuousMs: t - sessionStartAt,
      });

      if (vk === VK_SPACE) emitAction('wake');
      else if (vk === VK_RETURN) emitAction('happy');
      else if (vk === VK_BACK) emitAction('cross');
      else if (vk === VK_ESCAPE) emitAction('dizzy');

      if (recentKeyTimes.length >= BURST_KEYS && t - lastBurstAt >= BURST_REARM_MS) {
        lastBurstAt = t;
        emitAction('curious');
        schedulePauseCheck();
      }

      const continuousMs = t - sessionStartAt;
      if (continuousMs >= REST_AFTER_MS && !restNotified) {
        restNotified = true;
        emitAction('tailPoke');
      } else if (continuousMs >= DOZE_AFTER_MS && !dozeNotified) {
        dozeNotified = true;
        emitAction('doze');
      }

      return true;
    },

    onKeyUp(vk) {
      heldKeys.delete(vk);
    },

    onAgentEvent(ev) {
      const status = (ev.status || '').toLowerCase();
      if (status === 'done' || status === 'error' || status === 'idle') {
        recentKeyTimes = [];
        clearPendingPause();
      }
      if (status === 'done' || status === 'error') resetSession();
    },

    pause() {
      paused = true;
      recentKeyTimes = [];
      heldKeys.clear();
      clearPendingPause();
      resetSession();
    },

    resume() {
      paused = false;
    },

    getAuditState() {
      const t = now();
      return {
        paused,
        recentKeys: recentKeyTimes.length,
        heldKeys: Array.from(heldKeys),
        lastKeyAt,
        continuousMs: sessionStartAt === null ? 0 : Math.max(0, t - sessionStartAt),
        lastAction,
        actions: actionLog.slice(),
      };
    },
  };
}
