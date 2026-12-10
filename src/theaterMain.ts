/**
 * dev-only「桌面小剧场」POC 驱动器。
 *
 * 三个独立 KeyShibaEngine（2D）横向排布为舞台槽位，按固定编排播放三场小戏。
 * 仅通过引擎公开 API 驱动动作，不监听、不派发任何真实的全局键盘输入。
 */

import { KeyShibaEngine } from './catEngine.ts';
import { BUILTIN_WEB_CATS } from './builtinCats.ts';
import { catAudio } from './audio.ts';
import { getSkinSet } from './petOutfits.ts';
import type { CatSkinConfig } from './catSkins.ts';

type SlotIndex = 0 | 1 | 2;

interface TheaterLogEntry {
  t: number;
  scene: string;
  slot: number;
  action: string;
}

interface AuditResult {
  pass: boolean;
  checks: Record<string, boolean>;
  values: Record<string, unknown>;
}

interface SceneStep {
  at: number;
  slot: number;
  action: string;
  line?: string;
  run?: () => void;
}

interface SceneDef {
  id: string;
  label: string;
  duration: number;
  enterRight?: boolean;
  lines: [string, string, string];
  steps: SceneStep[];
}

/**
 * 本页专用的 window 扩展。刻意不使用 `declare global`，避免与其它 dev 页面
 * （collectionMain / tryonMain）的同名全局声明发生类型合并冲突。
 */
interface TheaterWindowApi {
  __ready: boolean;
  __play: (sceneId: string) => void;
  __freeze: (seconds: number) => void;
  __audit: () => AuditResult;
  __theaterLog: TheaterLogEntry[];
}

const theaterWindow = window as unknown as TheaterWindowApi;

// ---------------------------------------------------------------------------
// 舞台配置：3 只不同内置猫，各自不同套装
// ---------------------------------------------------------------------------

const CAST: ReadonlyArray<{ catId: string; outfit: string }> = [
  { catId: 'black', outfit: 'classic' },
  { catId: 'ragdoll', outfit: 'olivia' },
  { catId: 'orange-tabby', outfit: 'striker' },
];

const OUTFIT_LABEL: Record<string, string> = {
  classic: '经典套装',
  olivia: '奥莉薇套装',
  striker: '水手套装',
};

function findCat(id: string): CatSkinConfig {
  return BUILTIN_WEB_CATS.find((cat) => cat.id === id) ?? BUILTIN_WEB_CATS[0];
}

function mustCanvas(id: string): HTMLCanvasElement {
  const el = document.getElementById(id);
  if (!(el instanceof HTMLCanvasElement)) throw new Error(`missing canvas #${id}`);
  return el;
}

const stageEl = document.getElementById('stage') as HTMLElement;
const flashEl = document.getElementById('flash') as HTMLElement;
const frozenBadge = document.getElementById('frozenBadge') as HTMLElement;
const sceneLabelEl = document.getElementById('sceneLabel') as HTMLElement;
const logEl = document.getElementById('log') as HTMLOListElement;
const slotEls = Array.from(document.querySelectorAll<HTMLElement>('.slot'));
const lineEls = slotEls.map((slot) => slot.querySelector<HTMLElement>('[data-line]'));

if (slotEls.length !== 3) throw new Error(`theater expects 3 slots, got ${slotEls.length}`);

// 音频彻底禁用：先静音、清空音量，再关闭事件音。
catAudio.setMuted(true);
catAudio.setMasterVolume(0);
catAudio.setEnabled(false);

// ---------------------------------------------------------------------------
// 引擎实例化
// ---------------------------------------------------------------------------

const engines: KeyShibaEngine[] = CAST.map((entry, index) => {
  const canvas = mustCanvas(`cat-${index}`);
  const engine = new KeyShibaEngine(canvas, { embedded: true });
  engine.setFpsCap(30);
  engine.setCatAppearance(entry.catId, findCat(entry.catId));
  engine.setPetOutfit(entry.outfit, true);
  engine.start();

  const skin = findCat(entry.catId);
  const set = getSkinSet(entry.outfit);
  const nameEl = slotEls[index].querySelector<HTMLElement>('[data-name]');
  const outfitEl = slotEls[index].querySelector<HTMLElement>('[data-outfit]');
  if (nameEl) nameEl.textContent = skin.name;
  if (outfitEl) outfitEl.textContent = set ? (OUTFIT_LABEL[set.id] ?? set.id) : '无装扮';

  return engine;
});

// ---------------------------------------------------------------------------
// 时间线 / 日志状态
// ---------------------------------------------------------------------------

let sceneId = 'keyboard-war';
let sceneStart = performance.now();
let frozen = false;
let sceneToken = 0;
let timers: number[] = [];
let freezeTimer: number | null = null;
let typingTimer: number | null = null;
let typingGeneration = 0;
let log: TheaterLogEntry[] = [];
theaterWindow.__theaterLog = log;

const TYPING_VKS = [0x41, 0x53, 0x44, 0x46, 0x47, 0x4a, 0x4b, 0x20, 0x08, 0x0d, 0x31, 0x32];

function logAction(slot: number, action: string): void {
  log.push({ t: Math.round(performance.now() - sceneStart), scene: sceneId, slot, action });
  if (log.length > 500) log.shift();
  renderLogTail();
}

function renderLogTail(): void {
  const tail = log.slice(-8);
  logEl.replaceChildren(
    ...tail.map((entry) => {
      const li = document.createElement('li');
      const who = entry.slot >= 0 ? `cat${entry.slot + 1}` : 'stage';
      li.textContent = `${entry.t}ms ${who} ${entry.action}`;
      return li;
    }),
  );
}

function clearFreeze(): void {
  if (freezeTimer !== null) {
    window.clearTimeout(freezeTimer);
    freezeTimer = null;
  }
}

function clearSchedule(): void {
  sceneToken += 1;
  for (const id of timers) window.clearTimeout(id);
  timers = [];
  stopTyping();
}

function schedule(fn: () => void, ms: number): void {
  const token = sceneToken;
  const id = window.setTimeout(() => {
    if (token !== sceneToken || frozen) return;
    fn();
  }, ms);
  timers.push(id);
}

function stopTyping(): void {
  typingGeneration += 1;
  if (typingTimer !== null) {
    window.clearTimeout(typingTimer);
    typingTimer = null;
  }
}

function startTyping(slot: SlotIndex): void {
  stopTyping();
  const generation = typingGeneration;
  const engine = engines[slot];
  let index = 0;

  const tick = (): void => {
    if (frozen || generation !== typingGeneration) return;
    const vk = TYPING_VKS[index % TYPING_VKS.length];
    index += 1;
    engine.onKeyDown(vk, false);
    // 只影响该引擎内部的按键动画，不派发任何 DOM/系统键盘事件。
    window.setTimeout(() => engine.onKeyUp(vk), 58);
    logAction(slot, `type vk=0x${vk.toString(16)}`);
    typingTimer = window.setTimeout(tick, 115 + Math.random() * 55);
  };

  tick();
}

// ---------------------------------------------------------------------------
// 舞台表现辅助
// ---------------------------------------------------------------------------

function say(slot: SlotIndex, text: string): void {
  const lineEl = lineEls[slot];
  if (!lineEl) return;
  lineEl.textContent = text;
  const card = lineEl.closest('.caption-card');
  if (card instanceof HTMLElement) {
    card.classList.remove('bump');
    void card.offsetWidth;
    card.classList.add('bump');
  }
}

function setAllLines(lines: [string, string, string]): void {
  for (let i = 0; i < lineEls.length; i++) {
    const lineEl = lineEls[i];
    if (lineEl) lineEl.textContent = lines[i];
  }
}

function resetSlots(): void {
  for (const slot of slotEls) {
    slot.classList.add('instant');
    slot.classList.remove('offstage-right');
  }
  void slotEls[0].offsetWidth;
  for (const slot of slotEls) slot.classList.remove('instant');
}

function hideOffstageRight(slot: SlotIndex): void {
  const el = slotEls[slot];
  el.classList.add('instant', 'offstage-right');
  void el.offsetWidth;
  el.classList.remove('instant');
}

function slideInRight(slot: SlotIndex): void {
  slotEls[slot].classList.remove('offstage-right');
}

const suppressFlash = new URLSearchParams(window.location.search).get('flash') === '0';

function flashScreen(): void {
  logAction(-1, 'camera flash');
  if (suppressFlash) return;
  flashEl.classList.remove('fire');
  void flashEl.offsetWidth;
  flashEl.classList.add('fire');
}

function updateSceneChrome(): void {
  sceneLabelEl.textContent = sceneId;
  document.querySelectorAll<HTMLButtonElement>('.scene-btn').forEach((btn) => {
    btn.setAttribute('aria-pressed', btn.dataset.scene === sceneId ? 'true' : 'false');
  });
}

// ---------------------------------------------------------------------------
// 三场编排
// ---------------------------------------------------------------------------

const SCENES: Record<string, SceneDef> = {
  'keyboard-war': {
    id: 'keyboard-war',
    label: '键盘大战',
    duration: 5.2,
    enterRight: true,
    lines: ['在旁边围观，等待开场', '键盘就位，准备输出', '还没上场……'],
    steps: [
      {
        at: 0,
        slot: 1,
        action: 'typing start',
        line: '哒哒哒哒……',
        run: () => startTyping(1),
      },
      {
        at: 700,
        slot: 2,
        action: 'slide-in right',
        line: '咦？隔壁好吵。',
        run: () => slideInRight(2),
      },
      {
        at: 1300,
        slot: 1,
        action: 'triggerCrossDemo',
        line: '别、别敲了！耳朵都麻了。',
        run: () => {
          stopTyping();
          engines[1].triggerCrossDemo();
        },
      },
      {
        at: 1900,
        slot: 2,
        action: 'triggerTailPokeDemo',
        line: '就戳一下下，嘿嘿。',
        run: () => engines[2].triggerTailPokeDemo(),
      },
      {
        at: 2200,
        slot: 0,
        action: 'triggerCuriousDemo',
        line: '什么声音？',
        run: () => engines[0].triggerCuriousDemo(2000),
      },
      {
        at: 3100,
        slot: 1,
        action: 'annoyed pose hold',
        line: '（气鼓鼓）',
      },
      {
        at: 4000,
        slot: 2,
        action: 'side-eye hold',
        line: '尾巴会记仇的。',
      },
    ],
  },

  'steal-sleep': {
    id: 'steal-sleep',
    label: '偷睡惊魂',
    duration: 5.6,
    enterRight: true,
    lines: ['还没睡着……', '安静看戏', '准备偷袭'],
    steps: [
      {
        at: 0,
        slot: 0,
        action: 'triggerSleepDemo',
        line: '呼……呼……',
        run: () => engines[0].triggerSleepDemo(),
      },
      {
        at: 800,
        slot: 2,
        action: 'slide-in right',
        line: '悄悄靠近……',
        run: () => slideInRight(2),
      },
      {
        at: 1500,
        slot: 2,
        action: 'triggerBoopDemo',
        line: '啾！',
        run: () => engines[2].triggerBoopDemo(),
      },
      {
        at: 2500,
        slot: 0,
        action: 'triggerWakeDemo',
        line: '谁戳我鼻子！',
        run: () => engines[0].triggerWakeDemo(),
      },
      {
        at: 3000,
        slot: 2,
        action: 'triggerHappyDemo',
        line: '不是我～',
        run: () => engines[2].triggerHappyDemo(2100),
      },
      {
        at: 4000,
        slot: 0,
        action: 'settle down',
        line: '……算了，继续睡。',
      },
      {
        at: 4600,
        slot: 1,
        action: 'silent witness',
        line: '我什么都没看见。',
      },
    ],
  },

  'cast-photo': {
    id: 'cast-photo',
    label: '合影留念',
    duration: 4.6,
    lines: ['看镜头！', '三、二、一', '茄子！'],
    steps: [
      {
        at: 0,
        slot: 0,
        action: 'triggerHappyDemo',
        line: '看镜头！',
        run: () => engines[0].triggerHappyDemo(3000),
      },
      {
        at: 450,
        slot: 1,
        action: 'triggerHappyDemo',
        line: '三、二、一',
        run: () => engines[1].triggerHappyDemo(3000),
      },
      {
        at: 900,
        slot: 2,
        action: 'triggerHappyDemo',
        line: '茄子！',
        run: () => engines[2].triggerHappyDemo(3000),
      },
      {
        at: 1500,
        slot: -1,
        action: 'camera flash',
        run: () => flashScreen(),
      },
      {
        at: 1600,
        slot: -1,
        action: 'group caption',
        run: () => {
          say(0, '合影留念 📸');
          say(1, '三只猫，一张照片。');
          say(2, 'KeyShiba 桌面小剧场');
        },
      },
      {
        at: 2900,
        slot: 1,
        action: 'triggerHappyDemo',
        line: '再来一张！',
        run: () => engines[1].triggerHappyDemo(2600),
      },
    ],
  },
};

// ---------------------------------------------------------------------------
// 播放 / 冻结 / 审计
// ---------------------------------------------------------------------------

function play(id: string): void {
  const scene = SCENES[id];
  if (!scene) {
    console.warn(`[theater] unknown scene: ${id}`, Object.keys(SCENES));
    return;
  }

  clearFreeze();
  clearSchedule();
  frozen = false;
  stageEl.classList.remove('frozen');
  for (const engine of engines) engine.start();

  sceneId = id;
  sceneStart = performance.now();
  log = [];
  theaterWindow.__theaterLog = log;
  renderLogTail();

  resetSlots();
  if (scene.enterRight) hideOffstageRight(2);
  setAllLines(scene.lines);
  updateSceneChrome();
  logAction(-1, `scene:${id}`);

  for (const step of scene.steps) {
    schedule(() => {
      if (step.line !== undefined && step.slot >= 0) say(step.slot as SlotIndex, step.line);
      logAction(step.slot, step.action);
      step.run?.();
    }, step.at);
  }
}

function freezeNow(secondsLabel: number): void {
  clearSchedule();
  frozen = true;
  for (const engine of engines) engine.stop();
  stageEl.classList.add('frozen');
  frozenBadge.textContent = `FROZEN @ ${secondsLabel.toFixed(1)}s`;
  logAction(-1, `freeze:${secondsLabel.toFixed(1)}s`);
}

function freeze(seconds: number): void {
  clearFreeze();
  const sec = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const target = sceneStart + sec * 1000;
  const delay = Math.max(0, target - performance.now());
  freezeTimer = window.setTimeout(() => {
    freezeTimer = null;
    freezeNow(sec);
  }, delay);
  logAction(-1, `freeze queued:${sec.toFixed(1)}s`);
}

function countPaintedPixels(canvas: HTMLCanvasElement): number {
  const ctx = canvas.getContext('2d');
  if (!ctx || canvas.width === 0 || canvas.height === 0) return 0;
  try {
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let painted = 0;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > 8) painted += 1;
    }
    return painted;
  } catch {
    return 0;
  }
}

function audit(): AuditResult {
  const checks: Record<string, boolean> = {};
  const values: Record<string, unknown> = {};

  const fills = engines.map((_, index) => countPaintedPixels(mustCanvas(`cat-${index}`)));
  values.canvasPaintedPixels = fills;
  checks.threeCanvasesNonEmpty = fills.length === 3 && fills.every((n) => n > 800);

  checks.slotCount = slotEls.length === 3;
  values.slotCount = slotEls.length;

  const captions = lineEls.map((el) => (el?.textContent ?? '').trim());
  values.captions = captions;
  checks.captionsPresent = captions.length === 3 && captions.every((text) => text.length > 0);

  const logLength = theaterWindow.__theaterLog.length;
  values.logLength = logLength;
  checks.actionLog = logLength >= 3;

  values.scene = sceneId;
  values.sceneLabel = SCENES[sceneId]?.label ?? '';
  values.frozen = frozen;
  values.devicePixelRatio = window.devicePixelRatio || 1;
  checks.sceneKnown = Boolean(SCENES[sceneId]);

  const pass = Object.values(checks).every(Boolean);
  return { pass, checks, values };
}

// ---------------------------------------------------------------------------
// 对外 API + 启动
// ---------------------------------------------------------------------------

theaterWindow.__ready = false;
theaterWindow.__play = play;
theaterWindow.__freeze = freeze;
theaterWindow.__audit = audit;

document.querySelectorAll<HTMLButtonElement>('.scene-btn').forEach((btn) => {
  btn.addEventListener('click', () => play(btn.dataset.scene ?? ''));
});

// 支持 ?scene=...&motion=0 以便截图复现（motion=0 关闭槽位滑入过渡，避免半透明瞬间）；
// 默认播放 keyboard-war。
const params = new URLSearchParams(window.location.search);
if (params.get('motion') === '0') document.body.classList.add('no-motion');
const requestedScene = params.get('scene') || 'keyboard-war';
play(requestedScene in SCENES ? requestedScene : 'keyboard-war');

// 连续两帧后再就绪，保证审计读取画布时已有内容。
let readyFrames = 0;
const markReady = (): void => {
  readyFrames += 1;
  if (readyFrames >= 2) {
    theaterWindow.__ready = true;
    return;
  }
  requestAnimationFrame(markReady);
};
requestAnimationFrame(markReady);
