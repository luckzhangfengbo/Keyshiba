import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import {
  CURSOR_CHARACTERS,
  DEFAULT_CURSOR_CONFIG,
  findCharacter,
  parseManifest,
  placeholderAvatarSvg,
  type CursorCharacter,
  type CursorPetConfig,
  type CursorSheetManifest,
} from './cursorCatalog';

interface MousePayload {
  x: number;
  y: number;
  idle: boolean;
}

interface SheetAsset {
  data_url: string;
  manifest: string;
}

type PetState = 'walk' | 'idle' | 'sleep';

const petEl = document.getElementById('cursor-pet') as HTMLDivElement;
const avatarEl = document.getElementById('cursor-avatar') as HTMLDivElement;

let config: CursorPetConfig = { ...DEFAULT_CURSOR_CONFIG };
let character: CursorCharacter = CURSOR_CHARACTERS[0];
let targetX = 0;
let targetY = 0;
let hasTarget = false;
let mouseIdle = false;
let lastMoveAt = performance.now();
let frameIndex = 0;
let state: PetState = 'idle';

let sheetImg: string | null = null;
let sheetManifest: CursorSheetManifest | null = null;
let tileW = 192;
let tileH = 208;
let columns = 8;
let fps = 8;
let frameTimer: number | null = null;

function startFrameTimer(): void {
  if (frameTimer !== null) window.clearInterval(frameTimer);
  let rate = 8;
  if (sheetImg) {
    rate = fps;
  } else if (character.kind === 'frames') {
    rate = character.fps ?? 8;
  } else if (character.kind === 'sheet') {
    rate = character.sheet?.fps ?? 8;
  } else {
    return; // states / svg 不需要切帧
  }
  frameTimer = window.setInterval(() => {
    frameIndex += 1;
    if (sheetImg || character.kind === 'frames' || character.kind === 'sheet') renderFrame();
  }, 1000 / Math.max(1, rate));
}

function applySize(): void {
  const scale = config.scale;
  avatarEl.style.opacity = String(config.opacity);
  if (character.kind === 'frames' || character.kind === 'states' || character.kind === 'sheet') {
    const base = character.baseSize ?? 120;
    const w = base * scale;
    petEl.style.width = `${w}px`;
    petEl.style.height = `${w}px`;
    avatarEl.style.width = '100%';
    avatarEl.style.height = '100%';
    avatarEl.style.transformOrigin = 'center bottom';
    if (character.kind === 'sheet' && character.sheet) {
      const s = character.sheet;
      avatarEl.style.backgroundSize = `${s.tileWidth * s.columns * scale}px ${s.tileHeight * s.rows * scale}px`;
    } else {
      avatarEl.style.backgroundSize = '100% 100%';
    }
    return;
  }
  if (sheetImg) {
    avatarEl.style.backgroundSize = `${tileW * scale}px ${tileH * scale}px`;
    return;
  }
  avatarEl.style.transformOrigin = 'center bottom';
  avatarEl.style.width = `${76 * scale}px`;
  avatarEl.style.height = `${88 * scale}px`;
  petEl.style.width = `${76 * scale}px`;
  petEl.style.height = `${88 * scale}px`;
  avatarEl.style.backgroundSize = '';
}

function renderFrame(): void {
  const sleeping = state === 'sleep';
  if (sheetImg) {
    const frames = sheetManifest?.frames;
    const list =
      (sleeping ? frames?.sleep : state === 'walk' ? frames?.walk : frames?.idle) ??
      frames?.idle ??
      frames?.walk ??
      [0];
    const safeList = list.length > 0 ? list : [0];
    const cell = safeList[frameIndex % safeList.length];
    const col = cell % columns;
    const row = Math.floor(cell / columns);
    avatarEl.style.backgroundImage = `url("${sheetImg}")`;
    avatarEl.style.backgroundPosition = `${-col * tileW * config.scale}px ${-row * tileH * config.scale}px`;
    avatarEl.innerHTML = '';
    return;
  }
  if (character.kind === 'frames' && character.frames) {
    const list =
      (sleeping ? character.frames.sleep : state === 'walk' ? character.frames.walk : character.frames.idle) ??
      character.frames.idle ??
      [];
    if (list.length > 0) {
      const file = list[frameIndex % list.length];
      avatarEl.style.backgroundImage = `url("${character.basePath}/${file}")`;
      avatarEl.style.backgroundPosition = '0 0';
      avatarEl.innerHTML = '';
      return;
    }
  }
  if (character.kind === 'states' && character.states) {
    const file =
      (sleeping ? character.states.sleep : state === 'walk' ? character.states.walk : character.states.idle) ??
      character.states.idle;
    if (file) {
      avatarEl.style.backgroundImage = `url("${character.basePath}/${file}")`;
      avatarEl.style.backgroundPosition = '0 0';
      avatarEl.innerHTML = '';
      return;
    }
  }
  if (character.kind === 'sheet' && character.sheet) {
    const s = character.sheet;
    const row = sleeping ? s.sleepRow : state === 'walk' ? s.walkRow : s.idleRow;
    const count = sleeping ? s.counts.sleep : state === 'walk' ? s.counts.walk : s.counts.idle;
    const col = frameIndex % Math.max(1, count);
    avatarEl.style.backgroundImage = `url("${character.basePath}/${s.file}")`;
    avatarEl.style.backgroundPosition = `${-col * s.tileWidth * config.scale}px ${-row * s.tileHeight * config.scale}px`;
    avatarEl.innerHTML = '';
    return;
  }
  const char = findCharacter(config.character) ?? CURSOR_CHARACTERS[0];
  const svg = placeholderAvatarSvg(char, sleeping);
  if (avatarEl.dataset.svg !== svg) {
    avatarEl.innerHTML = svg;
    avatarEl.dataset.svg = svg;
  }
  avatarEl.style.backgroundImage = '';
}

async function loadCharacter(): Promise<void> {
  sheetImg = null;
  sheetManifest = null;
  delete avatarEl.dataset.svg;
  frameIndex = 0;
  character = findCharacter(config.character) ?? CURSOR_CHARACTERS[0];
  if (config.character.startsWith('custom:')) {
    const slug = config.character.slice('custom:'.length);
    try {
      const asset = await invoke<SheetAsset>('cursor_pet_read_asset', { slug });
      sheetImg = asset.data_url;
      sheetManifest = parseManifest(asset.manifest);
      tileW = Math.max(8, sheetManifest?.tileWidth ?? 192);
      tileH = Math.max(8, sheetManifest?.tileHeight ?? 208);
      columns = Math.max(1, sheetManifest?.columns ?? 8);
      fps = Math.max(1, Math.min(30, sheetManifest?.fps ?? 8));
    } catch {
      sheetImg = null;
    }
  }
  applySize();
  renderFrame();
  startFrameTimer();
}

function setState(next: PetState): void {
  if (state === next) return;
  state = next;
  frameIndex = 0;
  petEl.classList.remove('state-walk', 'state-idle', 'state-sleep');
  petEl.classList.add(`state-${next}`);
  renderFrame();
}

/** 角色直接锚定在鼠标位置：水平居中、脚底贴在光标处，指针箭身露在下方，不做任何滞后插值。 */
function applyPosition(): void {
  const w = petEl.offsetWidth || 76;
  const h = petEl.offsetHeight || 88;
  petEl.style.transform = `translate3d(${(targetX - w / 2).toFixed(1)}px, ${(targetY - h * 0.92).toFixed(1)}px, 0)`;
}

function tick(now: number): void {
  if (hasTarget) {
    if (!mouseIdle && state === 'walk' && now - lastMoveAt > 180) {
      setState('idle');
    } else if (mouseIdle && state !== 'sleep') {
      setState('sleep');
    }
    applyPosition();
  }
  requestAnimationFrame(tick);
}

async function boot(): Promise<void> {
  await listen<MousePayload>('cursor-pet-mouse', (event) => {
    const payload = event.payload;
    const moved =
      !hasTarget ||
      Math.abs(payload.x - targetX) > 0.01 ||
      Math.abs(payload.y - targetY) > 0.01;
    targetX = payload.x;
    targetY = payload.y;
    mouseIdle = payload.idle;
    if (!hasTarget) {
      hasTarget = true;
      renderFrame();
    }
    if (moved) {
      lastMoveAt = performance.now();
      setState(payload.idle ? 'sleep' : 'walk');
    } else if (payload.idle) {
      setState('sleep');
    }
    applyPosition();
  });

  await listen<CursorPetConfig>('cursor-pet-config', (event) => {
    const prev = config.character;
    const prevScale = config.scale;
    const prevOpacity = config.opacity;
    config = { ...DEFAULT_CURSOR_CONFIG, ...event.payload };
    if (prev !== config.character) {
      void loadCharacter();
    } else if (prevScale !== config.scale || prevOpacity !== config.opacity) {
      applySize();
      renderFrame();
    }
  });

  try {
    config = { ...DEFAULT_CURSOR_CONFIG, ...(await invoke<CursorPetConfig>('cursor_pet_get_config')) };
  } catch {
    config = { ...DEFAULT_CURSOR_CONFIG };
  }
  await loadCharacter();
  requestAnimationFrame(tick);
  try {
    await invoke('cursor_pet_overlay_ready');
  } catch (err) {
    console.error('cursor overlay ready failed', err);
  }
}

void boot();
