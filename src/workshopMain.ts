import './workshop.css';

import { KeyShibaEngine, type PartTextureState } from './catEngine';
import type { KeyShibaEngine3D } from './catEngine3d';
import { DEFAULT_BUILTIN_CATS, type CatSkinConfig, type CatStickerAnchor } from './catSkins';
import { ACCESSORIES, type AccessoryEntry } from './accessoryCatalog';
import { forgetSticker, registerStickerPng, stickerEntry } from './accessoryArt';
import { makeAccessoryFromFile } from './accessoryMaker';
import { buildKspet, parseKspet, serializeKspet, type KspetFile, type PetAccessory } from './kspet';
import { kurocatToSkin, validateKurocat, type KurocatRaw } from './kurocatSpec';
import { WORKSHOP_PRESETS } from './workshopPresets';
import { COMMUNITY_PRESETS } from './communityIndex';
import { AccessoryLayer } from './workshopAccessories';
import { createActionTrial } from './workshopActions';
import { DESK_SKIN_ORDER, deskSkins, normalizeDeskSkinId, type DeskSkinId } from './deskSkins';
import { disposeCatThumbs, observeCatThumb, requestCatThumb } from './workshopCards';
import { drawDeskLookThumb, drawDeskSkinThumb } from './skinSetThumb';
import {
  REFERENCE_LOOK,
  loadCustomDesks,
  lookFromDeskSkin,
  makeCustomDeskId,
  randomDeskLook,
  registerCustomDesk,
  sanitizeLook,
  saveCustomDesks,
  unregisterCustomDesk,
  type CustomDeskRecord,
  type DeskLook,
} from './customDeskSkins';
import { createPaintStudio } from './workshopPaint';
import { createPhotoStudio } from './workshopPhoto';
import { createExplodeStudio } from './workshopExplode';
import { lookSignature } from './partLook';
import {
  addSubmission,
  deleteCustomAccessory,
  deleteSubmission,
  listCustomAccessories,
  listSubmissions,
  saveCustomAccessory,
  type SubmissionRecord,
} from './workshopSubmissions';
import { createRigStudio, type RigStudio } from './workshopRig';
import { maybeStartWorkshopTour, startWorkshopTour } from './workshopTour';
import { getLang, initLangDom, onLangChange, toggleLang, translateDom, tr } from './workshopI18n';
import { buildSubmissionPack } from './workshopPack';

type SkinKey = keyof CatSkinConfig;

interface SegOption {
  value: string;
  label: string;
}

type Field =
  | { kind: 'color'; key: SkinKey; label: string }
  | { kind: 'range'; key: SkinKey; label: string; min: number; max: number; step: number; digits?: number }
  | { kind: 'seg'; key: SkinKey; label: string; options: SegOption[] }
  | { kind: 'switch'; key: SkinKey; label: string };

interface Group {
  title?: string;
  fields: Field[];
}

interface Tab {
  id: string;
  label: string;
  build: () => Group[];
}

const DEFAULT_SKIN: CatSkinConfig = {
  id: 'custom-draft',
  name: '我的小猫',
  builtin: false,
  furColor: '#f4efe4',
  furSecondaryColor: '#e6dccb',
  bellyBibColor: '#fdfbf5',
  outlineColor: '#b6a48d',
  earOuterColor: '#efe6d6',
  earInnerColor: '#e9b7ae',
  noseColor: '#e2a2a2',
  mouthColor: '#8a6a5c',
  blushColor: '#f0aaa2',
  whiskerColor: '#9c8b77',
  eyeColorTop: '#7cb6ef',
  eyeColorBottom: '#2f5f9e',
  pupilColor: '#1b1d22',
  accentColor: '#f0a45c',
  accentSideColor: '#cf7c34',
  pattern: 'bicolor',
  faceShape: 'round',
  earShape: 'cat',
  tailShape: 'default',
  eyeCatchlight: true,
};

const PATTERN_OPTIONS: SegOption[] = [
  { value: 'solid', label: '纯色' },
  { value: 'bicolor', label: '双色' },
  { value: 'tuxedo', label: '燕尾' },
  { value: 'tabby', label: '虎斑' },
  { value: 'calico', label: '三花' },
  { value: 'siamese', label: '重点色' },
];

const FACE_OPTIONS: SegOption[] = [
  { value: 'round', label: '圆脸' },
  { value: 'square', label: '方脸' },
  { value: 'wide', label: '宽脸' },
  { value: 'fox', label: '狐狸' },
  { value: 'oval', label: '鹅蛋' },
];

const EAR_OPTIONS: SegOption[] = [
  { value: 'cat', label: '尖耳' },
  { value: 'round', label: '圆耳' },
  { value: 'tall', label: '高耳' },
  { value: 'small', label: '小耳' },
  { value: 'wide', label: '宽耳' },
  { value: 'folded', label: '折耳' },
  { value: 'floppy', label: '垂耳' },
];

const PUPIL_OPTIONS: SegOption[] = [
  { value: 'oval', label: '椭圆' },
  { value: 'round', label: '圆瞳' },
  { value: 'slit', label: '竖瞳' },
  { value: 'dot', label: '点瞳' },
  { value: 'star', label: '星瞳' },
];

const TAIL_OPTIONS: SegOption[] = [
  { value: 'default', label: '常规' },
  { value: 'curl', label: '卷尾' },
  { value: 'plume', label: '蓬松' },
  { value: 'stub', label: '短尾' },
];

const TABS: Tab[] = [
  {
    id: 'fur',
    label: '毛色',
    build: () => [
      {
        fields: [
          { kind: 'color', key: 'furColor', label: '主毛色' },
          { kind: 'color', key: 'furSecondaryColor', label: '次毛色' },
          { kind: 'color', key: 'bellyBibColor', label: '胸腹' },
          { kind: 'color', key: 'outlineColor', label: '描边' },
        ],
      },
      {
        title: '耳朵',
        fields: [
          { kind: 'color', key: 'earOuterColor', label: '耳背' },
          { kind: 'color', key: 'earInnerColor', label: '耳内' },
        ],
      },
      {
        title: '四肢与爪',
        fields: [
          { kind: 'color', key: 'armColor', label: '手臂' },
          { kind: 'color', key: 'pawColor', label: '爪尖' },
        ],
      },
      {
        title: '五官',
        fields: [
          { kind: 'color', key: 'noseColor', label: '鼻子' },
          { kind: 'color', key: 'mouthColor', label: '嘴' },
          { kind: 'color', key: 'blushColor', label: '腮红' },
          { kind: 'color', key: 'whiskerColor', label: '胡须' },
        ],
      },
    ],
  },
  {
    id: 'pattern',
    label: '花纹',
    build: () => [
      {
        fields: [{ kind: 'seg', key: 'pattern', label: '款式', options: PATTERN_OPTIONS }],
      },
      {
        title: '斑块位置',
        fields: [
          { kind: 'color', key: 'maskColor', label: '面罩' },
          { kind: 'color', key: 'foreheadBridgeColor', label: '额桥' },
          { kind: 'color', key: 'flankColor', label: '侧腹' },
          { kind: 'color', key: 'stripeColor', label: '条纹' },
          { kind: 'color', key: 'calicoPatchColor', label: '三花块' },
        ],
      },
      {
        title: '尾巴花纹',
        fields: [
          { kind: 'switch', key: 'tailStripes', label: '尾巴条纹' },
          { kind: 'switch', key: 'tailFluffy', label: '尾尖毛球' },
        ],
      },
    ],
  },
  {
    id: 'shape',
    label: '脸型',
    build: () => [
      {
        fields: [
          { kind: 'seg', key: 'faceShape', label: '脸型', options: FACE_OPTIONS },
          { kind: 'range', key: 'headWidth', label: '头宽', min: 0.78, max: 1.32, step: 0.01 },
          { kind: 'range', key: 'jawSquareness', label: '下颌方度', min: 0, max: 1, step: 0.01 },
          { kind: 'range', key: 'bodyChubbiness', label: '体型', min: 0.8, max: 1.25, step: 0.01 },
        ],
      },
      {
        title: '耳朵',
        fields: [
          { kind: 'seg', key: 'earShape', label: '耳型', options: EAR_OPTIONS },
          { kind: 'range', key: 'earScale', label: '耳大小', min: 0.55, max: 1.55, step: 0.01 },
          { kind: 'range', key: 'earSpacing', label: '耳距', min: 0.7, max: 1.35, step: 0.01 },
          { kind: 'range', key: 'earTilt', label: '耳倾', min: -0.45, max: 0.65, step: 0.01 },
        ],
      },
      {
        title: '坐姿',
        fields: [{ kind: 'range', key: 'legLengthScale', label: '腿长', min: 0.45, max: 1.2, step: 0.01 }],
      },
    ],
  },
  {
    id: 'eyes',
    label: '眼睛',
    build: () => [
      {
        fields: [
          { kind: 'color', key: 'eyeColorTop', label: '瞳色上' },
          { kind: 'color', key: 'eyeColorBottom', label: '瞳色下' },
          { kind: 'color', key: 'pupilColor', label: '瞳孔' },
          { kind: 'seg', key: 'pupilShape', label: '瞳孔形状', options: PUPIL_OPTIONS },
        ],
      },
      {
        title: '大小与位置',
        fields: [
          { kind: 'range', key: 'eyeScale', label: '眼睛大小', min: 0.55, max: 1.45, step: 0.01 },
          { kind: 'range', key: 'eyeSpacing', label: '眼距', min: 0.72, max: 1.35, step: 0.01 },
          { kind: 'range', key: 'eyeTilt', label: '眼倾', min: -0.5, max: 0.5, step: 0.01 },
          { kind: 'range', key: 'eyeSquint', label: '半眯', min: 0, max: 0.75, step: 0.01 },
          { kind: 'switch', key: 'eyeCatchlight', label: '眼中高光' },
        ],
      },
    ],
  },
  {
    id: 'tail',
    label: '尾巴',
    build: () => [
      {
        fields: [
          { kind: 'seg', key: 'tailShape', label: '尾型', options: TAIL_OPTIONS },
          { kind: 'color', key: 'tailColor', label: '尾色' },
          { kind: 'color', key: 'tailTipColor', label: '尾尖色' },
          { kind: 'range', key: 'tailLengthScale', label: '尾长', min: 0.6, max: 1.4, step: 0.01 },
        ],
      },
    ],
  },
  { id: 'accessories', label: '饰品', build: () => [] },
  { id: 'rig', label: '骨架', build: () => [] },
  { id: 'explode', label: '拆件', build: () => [] },
  { id: 'paint', label: '画板', build: () => [] },
  { id: 'photo', label: '猫照', build: () => [] },
  { id: 'gallery', label: '广场', build: () => [] },
  { id: 'keyboards', label: '键盘', build: () => [] },
  { id: 'preset', label: '模板', build: () => [] },
  { id: 'pack', label: '投稿包', build: () => [] },
];

function readSkin(skin: CatSkinConfig, key: SkinKey): unknown {
  return (skin as unknown as Record<string, unknown>)[key as string];
}

function writeSkin(skin: CatSkinConfig, key: SkinKey, value: unknown): void {
  (skin as unknown as Record<string, unknown>)[key as string] = value;
}

function cloneSkin(skin: CatSkinConfig): CatSkinConfig {
  return JSON.parse(JSON.stringify(skin)) as CatSkinConfig;
}

function hexToInput(value: unknown, fallback: string): string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value.trim()) ? value.trim() : fallback;
}

function toNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

const $ = <T extends HTMLElement>(selector: string): T => {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`workshop: missing ${selector}`);
  return el;
};

const nameInput = $<HTMLInputElement>('#pet-name');
const authorInput = $<HTMLInputElement>('#pet-author');
const canvas = $<HTMLCanvasElement>('#ws-canvas');
const canvas3d = $<HTMLCanvasElement>('#ws-canvas3d');
const frame = $<HTMLDivElement>('#canvas-frame');
const tabpanels = $<HTMLDivElement>('#tabpanels');
const undoBtn = $<HTMLButtonElement>('#btn-undo');
const redoBtn = $<HTMLButtonElement>('#btn-redo');
const toastEl = $<HTMLDivElement>('#toast');
const stageSize = $<HTMLSpanElement>('#stage-size');
const wsMain = $<HTMLDivElement>('#ws-main');
const panelTitle = $<HTMLHeadingElement>('#panel-title');
const panelSub = $<HTMLSpanElement>('#panel-sub');
const sidebarToggle = $<HTMLButtonElement>('#btn-sidebar-toggle');
const sidebarBackdrop = $<HTMLDivElement>('#ws-sidebar-backdrop');
const importBtn = $<HTMLButtonElement>('#btn-import-pet');
const fileInput = $<HTMLInputElement>('#ws-file-input');
const paintHost = $<HTMLDivElement>('#ws-paint-host');

const engine = new KeyShibaEngine(canvas, { embedded: true, allowDeepSleepFreeze: false });

type RenderMode = '2d' | '3d';
let renderMode: RenderMode = '2d';
let engine3d: KeyShibaEngine3D | null = null;
let engine3dLoading = false;

let skin: CatSkinConfig = cloneSkin(DEFAULT_SKIN);
let worn: PetAccessory[] = [];
let currentTab = 'fur';
let history: string[] = [JSON.stringify({ skin, worn })];
let cursor = 0;
let accessoriesLayer: AccessoryLayer | null = null;
let accessoryCommitTimer = 0;
let accessoryLiveTimer = 0;
let accessoryEditor: HTMLElement | null = null;
let selectedAccessoryId: string | null = null;
let galleryQuery = '';
let galleryPureOnly = false;
let gallerySort: 'default' | 'title' = 'default';
let galleryTag: string | null = null;
let keyboardQuery = '';
let keyboardTag: string | null = null;
let keyboardSort: 'default' | 'title' | 'active' = 'default';
let activePresetSlug: string | null = null;

// 自捏键鼠在启动时先注册，下面的 localStorage 恢复才能命中自定义 id。
let customDeskRecords = loadCustomDesks();
for (const record of customDeskRecords) registerCustomDesk(record);

const KEYBOARD_KEY = 'keyshiba.workshop.keyboard';
let keyboardSkin: DeskSkinId = 'classic';
try {
  keyboardSkin = normalizeDeskSkinId(localStorage.getItem(KEYBOARD_KEY));
} catch {
  // 隐私模式读不到，就用默认黑白
}
let accessoryCategory: 'all' | 'headTop' | 'face' | 'neck' | 'tailTip' = 'all';
let accessoryQuery = '';
let customAccessories: AccessoryEntry[] = [];
let customAccGrid: HTMLDivElement | null = null;

let paintStarted = false;
let paintStartPromise: Promise<void> = Promise.resolve();
let bakedLookSig = '';
let rigStudio: RigStudio | null = null;
const paintStudio = createPaintStudio({
  getSkin: () => skin,
  toast: (message) => toast(message),
  onRestoreSkin: (saved) => {
    skin = { ...cloneSkin(saved as unknown as CatSkinConfig), id: 'custom-draft', builtin: false };
    if (skin.name) nameInput.value = skin.name;
    applySkin();
    pushHistory();
    syncHistory();
  },
});
paintHost.appendChild(paintStudio.root);

const explodeHost = $<HTMLDivElement>('#ws-explode-host');
const explodeStudio = createExplodeStudio({
  engine: paintStudio.engine,
  getSkin: () => skin,
  toast: (message) => toast(message),
  onPick: (key) => {
    ensurePaintStarted();
    paintStudio.selectPart(key);
    currentTab = 'paint';
    revealGroupFor('paint');
    setSidebarOpen(false);
    renderPanel();
  },
});
explodeHost.appendChild(explodeStudio.root);

const photoStudio = createPhotoStudio({
  engine: paintStudio.engine,
  toast: (message) => toast(message),
  ensureEngine: async () => {
    ensurePaintStarted();
    await paintStartPromise;
  },
  onApplied: (part) => {
    paintStudio.selectPart(part);
    currentTab = 'paint';
    revealGroupFor('paint');
    renderPanel();
  },
});

const actionTrial = createActionTrial({
  getSkin: () => skin,
  getPartTextures: () => currentPartTextureState(),
  getDeskSkin: () => keyboardSkin,
  getAuthor: () => authorInput.value.trim(),
  getShareUrl: () => {
    const url = new URL(window.location.href);
    url.hash = `/${currentTab}`;
    if (activePresetSlug) url.searchParams.set('preset', activePresetSlug);
    return url.toString();
  },
  toast: (message) => toast(message),
});
$<HTMLButtonElement>('#btn-trial')?.addEventListener('click', () => actionTrial.open());
$<HTMLButtonElement>('#btn-explode')?.addEventListener('click', () => switchView('explode'));

function ensurePaintStarted(): void {
  if (paintStarted) return;
  paintStarted = true;
  bakedLookSig = lookSignature(skin);
  paintStartPromise = paintStudio.start().then(() => syncPartTextures());
}

/** 导入带手绘贴图的宠物：把贴图装进图层引擎，预览与画板都能接着改。 */
async function applyImportedPetTextures(pet: KspetFile): Promise<void> {
  const textures = pet.partTextures;
  if (!textures || !Object.keys(textures).length) return;
  ensurePaintStarted();
  await paintStartPromise;
  paintStudio.engine.rasterizeFromSkin(skin);
  const loaded = await paintStudio.engine.loadPartTextures(textures);
  const options = pet.partTextureOptions;
  if (options) {
    if (typeof options.hideDefaultPupil === 'boolean') {
      paintStudio.engine.setOption('hideDefaultPupil', options.hideDefaultPupil);
    }
    if (typeof options.hideDefaultNose === 'boolean') {
      paintStudio.engine.setOption('hideDefaultNose', options.hideDefaultNose);
    }
    if (typeof options.hideDefaultMouth === 'boolean') {
      paintStudio.engine.setOption('hideDefaultMouth', options.hideDefaultMouth);
    }
  }
  syncPartTextures();
  paintStudio.refresh();
  if (loaded) toast(`带进来 ${loaded} 张手绘贴图，可以去画板接着改`);
}

paintStudio.engine.onChange(() => syncPartTextures());

type WorkshopTheme = 'cream' | 'night' | 'mint';
const THEME_STORAGE_KEY = 'keyshiba.workshop.theme';

function applyWorkshopTheme(theme: WorkshopTheme): void {
  if (theme === 'cream') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // 隐私模式下写不了 localStorage，本次会话照样生效
  }
  for (const btn of Array.from(document.querySelectorAll<HTMLButtonElement>('.ws-theme-btn'))) {
    btn.classList.toggle('active', btn.dataset.themeSet === theme);
  }
}

function readWorkshopTheme(): WorkshopTheme {
  const fromUrl = new URLSearchParams(window.location.search).get('theme');
  if (fromUrl === 'night' || fromUrl === 'mint') return fromUrl;
  const applied = document.documentElement.dataset.theme;
  if (applied === 'night' || applied === 'mint') return applied;
  return 'cream';
}

const TAB_LABELS: Record<string, string> = {
  fur: '毛色',
  pattern: '花纹',
  shape: '脸型',
  eyes: '眼睛',
  tail: '尾巴',
  paint: '画板',
  photo: '猫照',
  explode: '拆件',
  rig: '骨架',
  gallery: '广场',
  keyboards: '键盘广场',
  accessories: '饰品',
  preset: '模板',
  pack: '投稿包',
};
const ANCHOR_LABELS: Record<string, string> = {
  headTop: '头顶',
  face: '脸部',
  neck: '颈部',
  tailTip: '尾尖',
};
const TAB_SUBS: Record<string, string> = {
  fur: '主色 · 耳朵 · 五官',
  pattern: '斑块 · 条纹 · 分布',
  shape: '脸型 · 耳朵 · 体型',
  eyes: '瞳色 · 瞳孔 · 大小',
  tail: '尾型 · 尾色 · 长度',
  paint: '逐块上色 · 图层 · 对称',
  photo: '照片铺到画板 · 去白底',
  explode: '拆成 12 块 · 点哪改哪',
  rig: '拖点调比例 · 转头三视图',
  gallery: '社区作品 · 点开即用',
  keyboards: '键帽配色 · 搜索筛选 · 点一下换上',
  accessories: '四个挂点 · 点戴再点取',
  preset: '内置角色 · 一键换装',
  pack: '打包当前这只 · 生成可分享的 .zip',
};

function isPlazaView(tab: string): boolean {
  return tab === 'gallery' || tab === 'accessories' || tab === 'preset' || tab === 'keyboards';
}

function syncViewChrome(): void {
  wsMain.classList.toggle('is-plaza', isPlazaView(currentTab));
  wsMain.classList.toggle('is-paint', currentTab === 'paint');
  wsMain.classList.toggle('is-explode', currentTab === 'explode');
  panelTitle.textContent = tr(TAB_LABELS[currentTab] ?? '调整小猫');
  panelSub.textContent = tr(TAB_SUBS[currentTab] ?? '');
  for (const item of Array.from(document.querySelectorAll<HTMLButtonElement>('.ws-nav-item[data-view]'))) {
    item.classList.toggle('active', item.dataset.view === currentTab);
  }
}

function setSidebarOpen(open: boolean): void {
  document.querySelector('.studio-shell')?.classList.toggle('is-sidebar-open', open);
  if (sidebarBackdrop) sidebarBackdrop.hidden = !open;
  sidebarToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function syncCounts(): void {
  const presetCount = WORKSHOP_PRESETS.length + COMMUNITY_PRESETS.length;
  const accessoryCount = ACCESSORIES.length;
  const templateCount = DEFAULT_BUILTIN_CATS.filter(
    (cat) => cat.id !== 'dafeiyu' && cat.morphology !== 'dog',
  ).length;
  const apply = (id: string, value: number): void => {
    const node = document.querySelector<HTMLElement>(`#${id}`);
    if (node) node.textContent = String(value);
  };
  apply('nav-count-gallery', presetCount);
  apply('nav-count-accessories', accessoryCount);
  apply('nav-count-preset', templateCount);
  apply('nav-count-keyboards', DESK_SKIN_ORDER.length + customDeskRecords.length);
  apply('stat-preset', presetCount);
  apply('stat-accessories', accessoryCount);
  apply('stat-preset-template', templateCount);
}

function applySkin(): void {
  engine.setCatAppearance('black', skin);
  engine3d?.setCatSkin({ ...skin, accessories: worn });
  refreshBakedLook();
  syncPartTextures();
  updateStageSize();
  rigStudio?.refresh();
}

/** 毛色 / 花纹变了就重烘拆件底图（只动没画过的部位），让拆件始终是这只猫。 */
function refreshBakedLook(): void {
  if (!paintStarted) return;
  const sig = lookSignature(skin);
  if (sig === bakedLookSig) return;
  bakedLookSig = sig;
  if (paintStudio.engine.refreshBakedLook(skin)) explodeStudio.refresh();
}

/** 把画板当前合成图推给 2D/3D 预览（同一批 canvas，零拷贝）。 */
function currentPartTextureState(): PartTextureState | null {
  if (!paintStarted) return null;
  const pixel = paintStudio.engine;
  return { textures: pixel.getLiveTextures(), options: pixel.getOptions() };
}

function syncPartTextures(): void {
  const state = currentPartTextureState();
  if (!state) return;
  engine.setPartTextures(state);
  engine3d?.setPartTextures(state);
}

function updateStageSize(): void {
  if (renderMode === '3d') {
    stageSize.textContent = `3D · ${Math.round(frame.clientWidth)} × ${Math.round(frame.clientHeight)}`;
    return;
  }
  const size = engine.getLogicalSize();
  stageSize.textContent = `${Math.round(size.w)} × ${Math.round(size.h)}`;
}

function paintRenderMode(mode: RenderMode): void {
  renderMode = mode;
  for (const btn of Array.from(document.querySelectorAll<HTMLButtonElement>('.ws-render-btn'))) {
    btn.classList.toggle('active', btn.dataset.render === mode);
  }
  frame.classList.toggle('is-3d', mode === '3d');
  canvas.hidden = mode === '3d';
  canvas3d.hidden = mode !== '3d';
  updateStageSize();
}

async function ensureEngine3d(): Promise<KeyShibaEngine3D | null> {
  if (engine3d) return engine3d;
  if (engine3dLoading) return null;
  engine3dLoading = true;
  try {
    const mod = await import('./catEngine3d');
    const next = new mod.KeyShibaEngine3D(canvas3d, { embedded: true });
    next.setCatSkin({ ...skin, accessories: worn });
    next.setPartTextures(currentPartTextureState());
    next.setDeskSkin(keyboardSkin, keyboardSkin, true);
    engine3d = next;
    return next;
  } catch (error) {
    console.error('workshop: 3D engine failed', error);
    return null;
  } finally {
    engine3dLoading = false;
  }
}

async function setRenderMode(mode: RenderMode): Promise<void> {
  if (mode === renderMode) return;
  paintRenderMode(mode);
  if (mode === '3d') {
    const next = await ensureEngine3d();
    if (!next) {
      paintRenderMode('2d');
      toast('3D 预览没启动起来，先用 2D 继续捏');
      return;
    }
    if (renderMode !== '3d') return;
    requestAnimationFrame(() => {
      next.resize();
      next.start();
    });
    return;
  }
  engine3d?.stop();
  requestAnimationFrame(() => engine.resize());
}

function snapshotState(): string {
  return JSON.stringify({ skin, worn });
}

function syncHistory(): void {
  undoBtn.disabled = cursor <= 0;
  redoBtn.disabled = cursor >= history.length - 1;
}

function pushHistory(): void {
  const snap = snapshotState();
  if (snap === history[cursor]) return;
  history = history.slice(0, cursor + 1);
  history.push(snap);
  cursor = history.length - 1;
  syncHistory();
}

function onAccessoriesChanged(): void {
  worn = accessoriesLayer?.getItems() ?? [];
  if (selectedAccessoryId && !worn.some((item) => item.id === selectedAccessoryId)) {
    selectedAccessoryId = null;
  }
  engine3d?.setStickerAccessories(worn);
  for (const card of Array.from(document.querySelectorAll<HTMLElement>('.ws-acc-card'))) {
    card.classList.toggle('is-worn', worn.some((item) => item.id === card.dataset.id));
  }
  refreshWornChips();
  refreshAccessoryEditor();
  window.clearTimeout(accessoryCommitTimer);
  accessoryCommitTimer = window.setTimeout(() => {
    pushHistory();
    syncHistory();
  }, 400);
}

/** 拖动滑杆时只重绘 2D DOM 层，稍后再推 3D，避免每个 input 都重建贴纸精灵。 */
function syncAccessoriesTo3d(): void {
  if (!accessoriesLayer) return;
  worn = accessoriesLayer.getItems();
  engine3d?.setStickerAccessories(worn);
}

function selectAccessory(id: string | null): void {
  selectedAccessoryId = id;
  accessoriesLayer?.setSelected(id);
  refreshAccessoryEditor();
  refreshWornChips();
}

function nudgeSelectedAccessory(
  patch: Partial<Pick<PetAccessory, 'offsetX' | 'offsetY' | 'scale' | 'rotation'>>,
  commit: boolean,
): void {
  if (!selectedAccessoryId || !accessoriesLayer) return;
  accessoriesLayer.update(selectedAccessoryId, patch);
  window.clearTimeout(accessoryLiveTimer);
  accessoryLiveTimer = window.setTimeout(syncAccessoriesTo3d, 90);
  if (commit) onAccessoriesChanged();
}

function formatAccessoryValue(key: 'offsetX' | 'offsetY' | 'scale' | 'rotation', value: number): string {
  if (key === 'scale') return value.toFixed(2);
  return String(Math.round(value));
}

function refreshAccessoryEditor(): void {
  const host = accessoryEditor;
  if (!host) return;
  host.textContent = '';
  const item = selectedAccessoryId ? accessoriesLayer?.get(selectedAccessoryId) : undefined;
  if (!item) {
    selectedAccessoryId = null;
    const hint = document.createElement('span');
    hint.className = 'ws-hint';
    hint.textContent = '点画面上的贴纸选中：拖动移动 · 顶部圆点旋转 · 右下圆点缩放 · 方向键微调';
    host.appendChild(hint);
    return;
  }
  const entry = stickerEntry(item.id);
  const title = document.createElement('div');
  title.className = 'ws-group-title';
  title.textContent = `调一调 · ${entry?.title ?? item.title ?? '饰品'}`;
  host.appendChild(title);

  if (renderMode === '3d') {
    const note = document.createElement('span');
    note.className = 'ws-hint';
    note.textContent = '3D 里拖动是转视角：精确调整用下面滑杆，或切回 2D 拖手柄。';
    host.appendChild(note);
  }

  const sliders: {
    key: 'offsetX' | 'offsetY' | 'scale' | 'rotation';
    label: string;
    min: number;
    max: number;
    step: number;
    unit: string;
  }[] = [
    { key: 'offsetX', label: '左右', min: -120, max: 120, step: 1, unit: '' },
    { key: 'offsetY', label: '上下', min: -120, max: 120, step: 1, unit: '' },
    { key: 'scale', label: '大小', min: 0.2, max: 3, step: 0.01, unit: '×' },
    { key: 'rotation', label: '角度', min: -180, max: 180, step: 1, unit: '°' },
  ];

  for (const spec of sliders) {
    const row = document.createElement('div');
    row.className = 'ws-row';
    const label = document.createElement('span');
    label.className = 'ws-row-label';
    label.textContent = spec.label;
    const control = document.createElement('div');
    control.className = 'ws-row-control ws-acc-slider';
    const range = document.createElement('input');
    range.type = 'range';
    range.className = 'ws-range';
    range.min = String(spec.min);
    range.max = String(spec.max);
    range.step = String(spec.step);
    range.value = String(item[spec.key]);
    range.setAttribute('aria-label', `饰品${spec.label}`);
    const readout = document.createElement('span');
    readout.className = 'ws-range-val';
    readout.textContent = `${formatAccessoryValue(spec.key, item[spec.key])}${spec.unit}`;
    range.addEventListener('input', () => {
      const value = Number(range.value);
      readout.textContent = `${formatAccessoryValue(spec.key, value)}${spec.unit}`;
      nudgeSelectedAccessory({ [spec.key]: value }, false);
    });
    range.addEventListener('change', () => {
      nudgeSelectedAccessory({ [spec.key]: Number(range.value) }, true);
    });
    control.append(range, readout);
    row.append(label, control);
    host.appendChild(row);
  }

  const actions = document.createElement('div');
  actions.className = 'ws-acc-editor-actions';
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'ws-btn ws-btn-ghost';
  reset.textContent = '归位';
  reset.addEventListener('click', () => {
    nudgeSelectedAccessory({ offsetX: 0, offsetY: 0, scale: 1, rotation: 0 }, true);
  });
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'ws-btn ws-btn-ghost';
  remove.textContent = '取下';
  remove.addEventListener('click', () => {
    if (!selectedAccessoryId) return;
    accessoriesLayer?.remove(selectedAccessoryId);
  });
  actions.append(reset, remove);
  host.appendChild(actions);
}

function renderPanel(): void {
  renderPanelInner();
  translateDom(tabpanels);
  for (const host of Array.from(document.querySelectorAll<HTMLElement>('.wp-host, .we-host'))) translateDom(host);
}

function renderPanelInner(): void {
  syncViewChrome();
  tabpanels.textContent = '';
  accessoryEditor = null;
  customAccGrid = null;
  rigStudio?.setActive(false);
  const tab = TABS.find((t) => t.id === currentTab);
  if (!tab) return;

  if (tab.id === 'rig') {
    if (rigStudio) {
      tabpanels.appendChild(rigStudio.root);
      rigStudio.setActive(true);
    }
    return;
  }

  if (tab.id === 'paint') {
    ensurePaintStarted();
    paintStudio.refresh();
    return;
  }

  if (tab.id === 'explode') {
    ensurePaintStarted();
    void paintStartPromise.then(() => explodeStudio.refresh());
    return;
  }

  if (tab.id === 'keyboards') {
    tabpanels.appendChild(buildKeyboardPanel());
    return;
  }

  if (tab.id === 'photo') {
    tabpanels.appendChild(photoStudio.root);
    photoStudio.refresh();
    return;
  }

  if (tab.id === 'gallery') {
    tabpanels.appendChild(buildGalleryPanel());
    return;
  }

  if (tab.id === 'accessories') {
    tabpanels.appendChild(buildAccessoryPanel());
    return;
  }

  if (tab.id === 'pack') {
    tabpanels.appendChild(buildPackPanel());
    return;
  }

  if (tab.id === 'preset') {
    const grid = document.createElement('div');
    grid.className = 'ws-presets';
    for (const cat of DEFAULT_BUILTIN_CATS) {
      if (cat.id === 'dafeiyu' || cat.morphology === 'dog') continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ws-preset';
      const media = document.createElement('span');
      media.className = 'ws-preset-media is-loading';
      const thumb = document.createElement('img');
      observeCatThumb(thumb, cat);
      thumb.addEventListener('load', () => media.classList.remove('is-loading'), { once: true });
      media.appendChild(thumb);
      const body = document.createElement('span');
      body.className = 'ws-preset-body';
      const label = document.createElement('span');
      label.className = 'ws-preset-name';
      label.textContent = cat.name;
      const meta = document.createElement('span');
      meta.className = 'ws-card-meta';
      meta.textContent = FACE_OPTIONS.find((option) => option.value === cat.faceShape)?.label ?? '内置';
      body.append(label, meta);
      btn.append(media, body);
      btn.addEventListener('click', () => {
        const next = cloneSkin(cat);
        next.id = 'custom-draft';
        next.builtin = false;
        skin = next;
        pushHistory();
        applySkin();
        renderPanel();
        toast(`换成「${cat.name}」了，接着调就行`);
      });
      grid.appendChild(btn);
    }
    tabpanels.appendChild(grid);
    return;
  }

  for (const group of tab.build()) {
    if (group.title) {
      const title = document.createElement('div');
      title.className = 'ws-group-title';
      title.textContent = group.title;
      tabpanels.appendChild(title);
    }
    for (const field of group.fields) {
      tabpanels.appendChild(renderField(field));
    }
  }
}

/** 社区仓库：投稿 issue、审核队列与 Pages 广场都在这里。 */
const COMMUNITY_REPO = 'https://github.com/luckzhangfengbo/Keyshiba';
const COMMUNITY_API = 'https://api.github.com/repos/luckzhangfengbo/Keyshiba';
const SUBMISSION_ISSUE_URL = `${COMMUNITY_REPO}/issues/new?template=submit-skin.yml`;

/** 把投稿信息拼进 Issue 正文，表单里已预填 title/body，用户补上附件即可。 */
function buildIssueBody(info: { title: string; author: string; description: string; tags: string[]; packFile: string }): string {
  const lines = [
    `### 作品名\n${info.title}`,
    `### 作者昵称\n${info.author}`,
    `### 一句话简介\n${info.description || '（未填写）'}`,
    `### 标签\n${info.tags.join(', ') || '（未填写）'}`,
    `### 投稿包附件\n请把工坊下载的 \`${info.packFile}\` 拖到下方输入框，或贴网盘链接。`,
    `### 原创确认\n我是原创作者 / 已获得二创授权`,
  ];
  return lines.join('\n\n');
}

function openSubmissionIssue(info: { title: string; author: string; description: string; tags: string[]; packFile: string }): string {
  const params = new URLSearchParams({
    title: `[投稿] ${info.title}`,
    body: buildIssueBody(info),
  });
  const url = `${SUBMISSION_ISSUE_URL}&${params.toString()}`;
  window.open(url, '_blank', 'noopener,noreferrer');
  return url;
}

// —— 投稿审核状态（读 GitHub 公开 API，无需登录） ——
type IssueReviewState = 'pending' | 'approved' | 'published' | 'closed' | 'unknown';

const ISSUE_STATE_TEXT: Record<IssueReviewState, string> = {
  pending: '已提交 · 等待管理员审核',
  approved: '审核通过 · 即将上架',
  published: '已上架广场 · 可在广场找到',
  closed: '已关闭 · 未上架',
  unknown: '已提交 · 打开链接查看审核进度',
};

const issueStateCache = new Map<string, { at: number; state: IssueReviewState }>();
const ISSUE_STATE_TTL = 5 * 60 * 1000;

function parseIssueNumber(url: string): string | null {
  const match = /^https:\/\/github\.com\/[^/]+\/[^/]+\/issues\/(\d+)/i.exec(url.trim());
  return match ? match[1]! : null;
}

async function fetchIssueState(issueUrl: string): Promise<IssueReviewState> {
  const num = parseIssueNumber(issueUrl);
  if (!num) return 'unknown';
  const cached = issueStateCache.get(num);
  if (cached && Date.now() - cached.at < ISSUE_STATE_TTL) return cached.state;
  try {
    const response = await fetch(`${COMMUNITY_API}/issues/${num}`, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (!response.ok) return 'unknown';
    const data = (await response.json()) as { state?: string; labels?: Array<{ name?: string }> };
    const labels = new Set((data.labels ?? []).map((label) => String(label.name ?? '')));
    let state: IssueReviewState;
    if (labels.has('submission:published')) state = 'published';
    else if (labels.has('submission:approved')) state = 'approved';
    else if (data.state === 'closed') state = 'closed';
    else state = 'pending';
    issueStateCache.set(num, { at: Date.now(), state });
    return state;
  } catch {
    // 断网、限流或跨域失败时退回通用文案，不影响本地投稿库。
    return 'unknown';
  }
}

/** 写入中文原文后立即扫一遍，让动态追加的状态文案在英文模式下也能翻译。 */
function setLocalizedText(element: HTMLElement, zh: string): void {
  element.textContent = zh;
  translateDom(element);
}

async function applyIssueStatus(statusEl: HTMLElement, issueUrl: string, force = false): Promise<void> {
  if (force) {
    const num = parseIssueNumber(issueUrl);
    if (num) issueStateCache.delete(num);
    setLocalizedText(statusEl, '正在读取审核状态…');
  }
  const state = await fetchIssueState(issueUrl);
  if (!statusEl.isConnected) return;
  setLocalizedText(statusEl, ISSUE_STATE_TEXT[state]);
}

function plazaDate(iso?: string): string {
  if (!iso) return '2026-12-06';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '2026-12-06';
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function plazaLikes(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return 8 + (hash % 260);
}

function downloadPresetKspet(preset: (typeof WORKSHOP_PRESETS)[number]): void {
  try {
    const pet = buildKspet({
      name: preset.title,
      author: preset.author,
      skin: { ...preset.skin, id: preset.id, name: preset.title, builtin: false },
    });
    downloadText(serializeKspet(pet), `${preset.slug || preset.id || 'preset'}.kspet`);
    toast(`「${preset.title}」已保存为 .kspet`);
  } catch (error) {
    toast(error instanceof Error ? error.message : '下载失败，请重试');
  }
}

async function downloadAccessoryPng(entry: AccessoryEntry): Promise<void> {
  try {
    const response = await fetch(entry.sourceUrl, { mode: 'cors' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${entry.slug || entry.id}.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast(`「${entry.title}」PNG 已下载`);
  } catch {
    window.open(entry.sourceUrl, '_blank', 'noopener,noreferrer');
    toast('已在新标签打开 PNG，可手动保存');
  }
}

function loadPreset(preset: (typeof WORKSHOP_PRESETS)[number]): void {
  const next = cloneSkin(preset.skin);
  next.id = 'custom-draft';
  next.name = preset.title;
  next.builtin = false;
  skin = next;
  activePresetSlug = preset.slug ?? preset.id ?? null;
  nameInput.value = preset.title;
  if (preset.author) authorInput.value = preset.author;
  pushHistory();
  applySkin();
  renderPanel();
  toast(`已载入「${preset.title}」`);
}

function buildGalleryPanel(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'ws-gallery ws-plaza ws-skin-plaza';

  // 审核通过的社区投稿排在最前，和 KuroCat 预设共用同一张卡片与筛选逻辑。
  const plazaPresets = [...COMMUNITY_PRESETS, ...WORKSHOP_PRESETS];

  const subbar = document.createElement('div');
  subbar.className = 'ws-plaza-subbar';
  const tabs = document.createElement('div');
  tabs.className = 'ws-plaza-tabs';
  for (const [view, label, total] of [
    ['gallery', '皮肤广场', plazaPresets.length],
    ['accessories', '饰品广场', ACCESSORIES.length],
    ['keyboards', '键盘广场', DESK_SKIN_ORDER.length + customDeskRecords.length],
  ] as const) {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = `ws-plaza-tab${view === 'gallery' ? ' active' : ''}`;
    const labelNode = document.createElement('span');
    labelNode.textContent = label;
    const countNode = document.createElement('span');
    countNode.textContent = String(total);
    tab.append(labelNode, document.createTextNode(' '), countNode);
    tab.addEventListener('click', () => switchView(view));
    tabs.appendChild(tab);
  }
  const guide = document.createElement('button');
  guide.type = 'button';
  guide.className = 'ws-plaza-guide-link js-open-guide';
  guide.dataset.guide = 'publish';
  guide.textContent = '投稿指南';
  subbar.append(tabs, guide);

  const tools = document.createElement('div');
  tools.className = 'ws-gallery-tools';

  const search = document.createElement('input');
  search.type = 'search';
  search.className = 'ws-search';
  search.placeholder = '搜名字、作者或标签…';
  search.value = galleryQuery;

  const pureLabel = document.createElement('label');
  pureLabel.className = 'ws-pure-toggle';
  const pure = document.createElement('input');
  pure.type = 'checkbox';
  pure.checked = galleryPureOnly;
  const pureText = document.createElement('span');
  pureText.textContent = '只看纯参数型';
  pureLabel.append(pure, pureText);

  const count = document.createElement('span');
  count.className = 'ws-gallery-count';

  const sort = document.createElement('select');
  sort.className = 'ws-sort';
  sort.setAttribute('aria-label', '广场排序');
  for (const [value, label] of [['default', '默认顺序'], ['title', '名称 A→Z']] as const) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    sort.appendChild(option);
  }
  sort.value = gallerySort;

  tools.append(search, pureLabel, sort, count);

  const grid = document.createElement('div');
  grid.className = 'ws-gallery-grid';

  const mineBox = document.createElement('div');
  mineBox.className = 'ws-mine';
  const mineHead = document.createElement('div');
  mineHead.className = 'ws-mine-head';
  const mineTitle = document.createElement('span');
  mineTitle.className = 'ws-group-title';
  mineTitle.textContent = '我的投稿';
  const mineHint = document.createElement('span');
  mineHint.className = 'ws-hint';
  mineHint.textContent = '投稿走 GitHub 审核，通过后才会上架广场';
  const publishBtn = document.createElement('button');
  publishBtn.type = 'button';
  publishBtn.className = 'ws-btn ws-btn-primary';
  publishBtn.textContent = '投稿当前这只';
  publishBtn.addEventListener('click', () => void publishPet());
  mineHead.append(mineTitle, mineHint, publishBtn);
  const mineGrid = document.createElement('div');
  mineGrid.className = 'ws-mine-grid';
  mineBox.append(mineHead, mineGrid);

  const cards: {
    node: HTMLElement;
    haystack: string;
    approx: boolean;
    title: string;
    tags: string[];
  }[] = [];
  for (const preset of plazaPresets) {
    const isCommunity = 'previewUrl' in preset || 'issueUrl' in preset;
    const card = document.createElement('article');
    card.className = 'ws-card ws-plaza-card';
    card.title = preset.description || preset.title;
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', `应用「${preset.title}」`);

    const media = document.createElement('div');
    media.className = 'ws-card-media is-loading';
    const thumb = document.createElement('img');
    thumb.className = 'ws-card-thumb';
    const previewUrl = (preset as { previewUrl?: string }).previewUrl;
    if (previewUrl) {
      thumb.src = previewUrl;
      thumb.addEventListener('load', () => media.classList.remove('is-loading'), { once: true });
      thumb.addEventListener('error', () => media.classList.remove('is-loading'), { once: true });
    } else {
      observeCatThumb(thumb, preset.skin);
      thumb.addEventListener('load', () => media.classList.remove('is-loading'), { once: true });
    }
    const keyboard = document.createElement('canvas');
    keyboard.width = 480;
    keyboard.height = 220;
    keyboard.className = 'ws-card-keyboard';
    drawDeskLookThumb(keyboard, lookFromDeskSkin(keyboardSkin));
    const palette = document.createElement('span');
    palette.className = 'ws-card-palette';
    for (const color of preset.swatches) {
      const dot = document.createElement('i');
      dot.style.background = color;
      palette.appendChild(dot);
    }
    const badgeLeft = document.createElement('span');
    badgeLeft.className = 'ws-card-badge ws-card-badge-left';
    badgeLeft.textContent = isCommunity ? '社区投稿' : '2.50 互动';
    const badgeRight = document.createElement('span');
    badgeRight.className = 'ws-card-badge ws-card-badge-right';
    badgeRight.textContent = `有 ${preset.tags.length} 种搭配`;
    media.append(thumb, keyboard, palette, badgeLeft, badgeRight);

    const body = document.createElement('div');
    body.className = 'ws-card-body';
    const head = document.createElement('div');
    head.className = 'ws-card-head';
    const title = document.createElement('span');
    title.className = 'ws-card-title';
    title.textContent = preset.title;
    const date = document.createElement('span');
    date.className = 'ws-card-date';
    date.textContent = plazaDate(preset.createdAt);
    head.append(title, date);
    const byline = document.createElement('div');
    byline.className = 'ws-card-byline';
    const author = document.createElement('span');
    author.textContent = `制作人：${preset.author}`;
    const likes = document.createElement('span');
    likes.textContent = `♥ ${plazaLikes(preset.id)}`;
    byline.append(author, likes);
    const desc = document.createElement('p');
    desc.className = 'ws-card-desc';
    desc.textContent = preset.description || preset.title;
    const tags = document.createElement('div');
    tags.className = 'ws-card-tags';
    for (const tag of preset.tags.slice(0, 5)) {
      const chip = document.createElement('span');
      chip.className = 'ws-card-tag';
      chip.textContent = `#${tag}`;
      tags.appendChild(chip);
    }
    const actions = document.createElement('div');
    actions.className = 'ws-card-actions';
    const download = document.createElement('button');
    download.type = 'button';
    download.className = 'ws-card-action is-primary';
    download.textContent = '下载 .kspet';
    download.addEventListener('click', (event) => {
      event.stopPropagation();
      downloadPresetKspet(preset);
    });
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'ws-card-action';
    open.textContent = '工坊打开';
    open.addEventListener('click', (event) => {
      event.stopPropagation();
      loadPreset(preset);
    });
    const trial = document.createElement('button');
    trial.type = 'button';
    trial.className = 'ws-card-action';
    trial.textContent = '动作试玩';
    trial.addEventListener('click', (event) => {
      event.stopPropagation();
      loadPreset(preset);
      actionTrial.open();
    });
    actions.append(download, open, trial);
    body.append(head, byline, desc, tags, actions);
    card.append(media, body);
    card.addEventListener('click', () => loadPreset(preset));
    card.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        loadPreset(preset);
      }
    });
    grid.appendChild(card);
    cards.push({
      node: card,
      haystack: `${preset.title} ${preset.author} ${preset.tags.join(' ')}`.toLowerCase(),
      approx: preset.approx,
      title: preset.title,
      tags: preset.tags,
    });
  }

  const tagRow = document.createElement('div');
  tagRow.className = 'ws-tag-chips';
  const tagCounts = new Map<string, number>();
  for (const preset of plazaPresets) {
    for (const tag of preset.tags) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
  }
  const topTags = Array.from(tagCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([tag]) => tag);
  const tagButtons: HTMLButtonElement[] = [];
  for (const tag of [null, ...topTags] as (string | null)[]) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ws-tag-chip';
    btn.textContent = tag ?? '全部标签';
    btn.classList.toggle('active', galleryTag === tag);
    btn.addEventListener('click', () => {
      galleryTag = tag;
      for (const other of tagButtons) other.classList.remove('active');
      btn.classList.add('active');
      applyFilter();
    });
    tagButtons.push(btn);
    tagRow.appendChild(btn);
  }

  const applyFilter = (): void => {
    const query = galleryQuery.trim().toLowerCase();
    let visible = 0;
    for (const card of cards) {
      const matchQuery = !query || card.haystack.includes(query);
      const matchPure = !galleryPureOnly || !card.approx;
      const matchTag = !galleryTag || card.tags.includes(galleryTag);
      const show = matchQuery && matchPure && matchTag;
      card.node.hidden = !show;
      if (show) visible += 1;
    }
    if (gallerySort === 'title') {
      const sorted = [...cards].sort((a, b) => a.title.localeCompare(b.title, 'zh-Hans-CN'));
      for (const card of sorted) grid.appendChild(card.node);
    } else {
      for (const card of cards) grid.appendChild(card.node);
    }
    count.textContent = `${visible} / ${cards.length} 款`;
  };

  search.addEventListener('input', () => {
    galleryQuery = search.value;
    applyFilter();
  });
  pure.addEventListener('change', () => {
    galleryPureOnly = pure.checked;
    applyFilter();
  });
  sort.addEventListener('change', () => {
    gallerySort = sort.value === 'title' ? 'title' : 'default';
    applyFilter();
  });

  wrap.append(subbar, tools, tagRow, mineBox, grid);
  applyFilter();
  void refreshMineSubmissions(mineGrid);
  return wrap;
}

const KEYBOARD_META: Record<DeskSkinId, { name: string; desc: string; tags: string[] }> = {
  classic: { name: '原味黑白', desc: '黑白键帽配白色鼠标，最耐看的一套', tags: ['日常'] },
  christmas: { name: '圣诞诺埃尔', desc: '奶白键帽 + 正红修饰，礼物盒鼠标', tags: ['节日', '红色'] },
  halloween: { name: '万圣夜', desc: '南瓜鼠标配蛛网桌垫', tags: ['节日', '暗色'] },
  cny: { name: '新春红包', desc: '红金键帽，红包造型鼠标', tags: ['节日', '红色'] },
  olivia: { name: 'Olivia', desc: '粉白键帽 + 玫瑰点缀', tags: ['粉色', '日常'] },
  striker: { name: 'Striker', desc: '黑金撞色，篮球鼠标', tags: ['暗色', '金色'] },
  retro: { name: '复古 9009', desc: '米灰键帽 + 复古球鼠标', tags: ['日常', '米色'] },
  bento: { name: 'Bento', desc: '便当配色，饭团鼠标', tags: ['日常', '绿色'] },
  analog: { name: 'Analog Dreams', desc: '蓝紫渐变，磁带鼠标', tags: ['蓝紫'] },
  abyss: { name: '深渊', desc: '深海蓝黑，深色桌垫', tags: ['暗色', '蓝紫'] },
  grape: { name: '葡萄汽水', desc: '紫葡萄配色，清清爽爽', tags: ['蓝紫', '粉色'] },
};

function applyKeyboardSkin(id: DeskSkinId, persist = true): void {
  keyboardSkin = id;
  engine.setDeskSkin(id, id, true);
  engine3d?.setDeskSkin(id, id, true);
  if (persist) {
    try {
      localStorage.setItem(KEYBOARD_KEY, id);
    } catch {
      // 隐私模式写不了 localStorage，本次会话照样生效
    }
  }
  for (const card of Array.from(document.querySelectorAll<HTMLElement>('.wk-card'))) {
    const active = card.dataset.id === id;
    card.classList.toggle('is-active', active);
    const badge = card.querySelector<HTMLElement>('.wk-badge');
    if (badge) badge.hidden = !active;
    const apply = card.querySelector<HTMLButtonElement>('.wk-apply');
    if (apply) {
      apply.textContent = active ? '已换上' : '换上这套';
      apply.disabled = active;
    }
  }
}

function saveCustomDeskList(): void {
  saveCustomDesks(customDeskRecords);
}

function createCustomDeskCard(record: CustomDeskRecord): HTMLElement {
  const card = document.createElement('article');
  card.className = 'wk-card wk-custom-card';
  card.dataset.id = record.id;
  card.setAttribute('role', 'button');
  card.tabIndex = 0;
  card.setAttribute('aria-label', `换上自捏键鼠「${record.name}」`);

  const media = document.createElement('div');
  media.className = 'wk-media';
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 220;
  canvas.className = 'wk-preview';
  drawDeskLookThumb(canvas, record.look);
  media.appendChild(canvas);

  const body = document.createElement('div');
  body.className = 'wk-body';
  const head = document.createElement('div');
  head.className = 'wk-head';
  const name = document.createElement('h3');
  name.className = 'wk-name';
  name.textContent = record.name;
  const badge = document.createElement('span');
  badge.className = 'wk-badge';
  badge.textContent = '已换上';
  badge.hidden = record.id !== keyboardSkin;
  head.append(name, badge);
  const byline = document.createElement('div');
  byline.className = 'wk-byline';
  byline.textContent = '制作：你 · 自捏键鼠';
  const desc = document.createElement('p');
  desc.className = 'wk-desc';
  desc.textContent = '8 色键鼠方案，键帽、底壳、鼠标滚轮都能改。';
  const tags = document.createElement('div');
  tags.className = 'ws-card-tags';
  for (const tag of ['自捏', '键鼠', '可改']) {
    const chip = document.createElement('span');
    chip.className = 'ws-card-tag';
    chip.textContent = `#${tag}`;
    tags.appendChild(chip);
  }
  const actions = document.createElement('div');
  actions.className = 'wk-actions';
  const apply = document.createElement('button');
  apply.type = 'button';
  apply.className = 'wk-apply';
  apply.textContent = record.id === keyboardSkin ? '已换上' : '换上这套';
  apply.disabled = record.id === keyboardSkin;
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'wk-delete';
  remove.textContent = '删除';
  actions.append(apply, remove);
  body.append(head, byline, desc, tags, actions);
  card.append(media, body);
  if (record.id === keyboardSkin) card.classList.add('is-active');

  const applySkin = (): void => {
    applyKeyboardSkin(record.id);
    toast(`键盘换成「${record.name}」了`);
  };
  apply.addEventListener('click', (event) => {
    event.stopPropagation();
    applySkin();
  });
  remove.addEventListener('click', (event) => {
    event.stopPropagation();
    unregisterCustomDesk(record.id);
    customDeskRecords = customDeskRecords.filter((item) => item.id !== record.id);
    saveCustomDeskList();
    if (keyboardSkin === record.id) applyKeyboardSkin('classic', false);
    renderPanel();
    toast(`已删除「${record.name}」`);
  });
  card.addEventListener('click', applySkin);
  card.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      applySkin();
    }
  });
  return card;
}

type DeskColorKey = Exclude<keyof DeskLook, 'darkText'>;

function buildDeskEditor(): { root: HTMLElement; open: () => void } {
  const root = document.createElement('section');
  root.className = 'ws-desk-editor';
  root.hidden = true;

  const head = document.createElement('div');
  head.className = 'ws-desk-editor-head';
  const title = document.createElement('h3');
  title.textContent = '自捏键盘鼠标';
  const hint = document.createElement('span');
  hint.className = 'ws-hint';
  hint.textContent = '按参考站的 8 色模型调，改一处预览立刻更新。';
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'ws-btn ws-btn-ghost';
  close.textContent = '收起';
  head.append(title, hint, close);

  const nameRow = document.createElement('label');
  nameRow.className = 'ws-desk-editor-name';
  const nameText = document.createElement('span');
  nameText.textContent = '方案名';
  const name = document.createElement('input');
  name.type = 'text';
  name.maxLength = 32;
  name.value = '我的键鼠配色';
  name.setAttribute('aria-label', '键鼠方案名');
  nameRow.append(nameText, name);

  const body = document.createElement('div');
  body.className = 'ws-desk-editor-body';
  const controls = document.createElement('div');
  controls.className = 'ws-desk-editor-controls';
  const preview = document.createElement('canvas');
  preview.width = 480;
  preview.height = 220;
  preview.className = 'wk-preview';
  body.append(controls, preview);

  let look: DeskLook = sanitizeLook(REFERENCE_LOOK);
  const colorInputs = new Map<DeskColorKey, HTMLInputElement>();
  const refresh = (): void => drawDeskLookThumb(preview, look);
  const fields: { key: DeskColorKey; label: string }[] = [
    { key: 'base', label: '键盘底壳' },
    { key: 'deck', label: '定位板' },
    { key: 'key', label: '键帽' },
    { key: 'accent', label: '强调键' },
    { key: 'mouseBody', label: '鼠标外壳' },
    { key: 'mouseBorder', label: '鼠标描边' },
    { key: 'wheel', label: '滚轮' },
  ];
  for (const field of fields) {
    const label = document.createElement('label');
    label.className = 'ws-desk-editor-color';
    const text = document.createElement('span');
    text.textContent = field.label;
    const input = document.createElement('input');
    input.type = 'color';
    input.value = look[field.key];
    input.setAttribute('aria-label', field.label);
    input.addEventListener('input', () => {
      look = { ...look, [field.key]: input.value };
      refresh();
    });
    colorInputs.set(field.key, input);
    label.append(input, text);
    controls.appendChild(label);
  }
  const inkLabel = document.createElement('label');
  inkLabel.className = 'ws-desk-editor-color ws-desk-editor-ink';
  const ink = document.createElement('input');
  ink.type = 'checkbox';
  ink.checked = look.darkText;
  ink.setAttribute('aria-label', '键帽使用深色字符');
  const inkText = document.createElement('span');
  inkText.textContent = '深色字符';
  ink.addEventListener('change', () => {
    look = { ...look, darkText: ink.checked };
    refresh();
  });
  inkLabel.append(ink, inkText);
  controls.appendChild(inkLabel);

  const actions = document.createElement('div');
  actions.className = 'ws-desk-editor-actions';
  const random = document.createElement('button');
  random.type = 'button';
  random.className = 'ws-btn ws-btn-ghost';
  random.textContent = '随机配色';
  random.addEventListener('click', () => {
    look = randomDeskLook();
    for (const [key, input] of colorInputs) input.value = look[key];
    ink.checked = look.darkText;
    refresh();
  });
  const save = document.createElement('button');
  save.type = 'button';
  save.className = 'ws-btn ws-btn-primary';
  save.textContent = '保存并换上';
  save.addEventListener('click', () => {
    const now = new Date().toISOString();
    const record: CustomDeskRecord = {
      id: makeCustomDeskId(),
      name: name.value.trim() || '我的键鼠配色',
      look: sanitizeLook(look),
      createdAt: now,
    };
    registerCustomDesk(record);
    customDeskRecords.unshift(record);
    saveCustomDeskList();
    applyKeyboardSkin(record.id, true);
    toast(`「${record.name}」已保存并换上`);
    renderPanel();
  });
  actions.append(random, save);
  root.append(head, nameRow, body, actions);

  close.addEventListener('click', () => {
    root.hidden = true;
  });
  refresh();
  return {
    root,
    open: () => {
      root.hidden = false;
      root.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    },
  };
}

function buildKeyboardPanel(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'ws-gallery ws-plaza';

  // 参考站广场页的胶囊导航：三个广场在同一个视图里切换
  const subbar = document.createElement('div');
  subbar.className = 'ws-plaza-subbar';
  const tabs = document.createElement('div');
  tabs.className = 'ws-plaza-tabs';
  for (const [view, label, count] of [
    ['gallery', '皮肤广场', WORKSHOP_PRESETS.length + COMMUNITY_PRESETS.length],
    ['accessories', '饰品广场', ACCESSORIES.length],
    ['keyboards', '键盘广场', DESK_SKIN_ORDER.length + customDeskRecords.length],
  ] as const) {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = `ws-plaza-tab${view === 'keyboards' ? ' active' : ''}`;
    const labelNode = document.createElement('span');
    labelNode.textContent = tr(label);
    const countNode = document.createElement('span');
    countNode.textContent = String(count);
    tab.append(labelNode, document.createTextNode(' '), countNode);
    tab.addEventListener('click', () => switchView(view));
    tabs.appendChild(tab);
  }
  const editor = buildDeskEditor();
  const create = document.createElement('button');
  create.type = 'button';
  create.className = 'ws-plaza-create-desk';
  create.textContent = '自捏键鼠';
  create.addEventListener('click', editor.open);
  const guideLink = document.createElement('button');
  guideLink.type = 'button';
  guideLink.className = 'ws-plaza-guide-link js-open-guide';
  guideLink.textContent = '投稿指南';
  guideLink.dataset.guide = 'keyboard';
  subbar.append(tabs, create, guideLink);

  const tools = document.createElement('div');
  tools.className = 'ws-gallery-tools';
  const search = document.createElement('input');
  search.type = 'search';
  search.className = 'ws-search';
  search.placeholder = '搜索名称、简介或标签…';
  search.value = keyboardQuery;
  const sort = document.createElement('select');
  sort.className = 'ws-sort';
  sort.setAttribute('aria-label', '键盘广场排序');
  for (const [value, label] of [['default', '默认顺序'], ['title', '名称 A→Z'], ['active', '已换上优先']] as const) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    sort.appendChild(option);
  }
  sort.value = keyboardSort;
  const count = document.createElement('span');
  count.className = 'ws-gallery-count';
  tools.append(search, sort, count);

  const tagRow = document.createElement('div');
  tagRow.className = 'ws-tag-chips';
  const tagCounts = new Map<string, number>();
  for (const id of DESK_SKIN_ORDER) {
    for (const tag of KEYBOARD_META[id].tags) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
  }
  const topTags = [...tagCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([tag]) => tag);
  const tagButtons: HTMLButtonElement[] = [];
  for (const tag of [null, ...topTags] as (string | null)[]) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ws-tag-chip';
    btn.textContent = tag ? `#${tag}` : `全部 (${DESK_SKIN_ORDER.length})`;
    btn.classList.toggle('active', keyboardTag === tag);
    btn.addEventListener('click', () => {
      keyboardTag = keyboardTag === tag && tag !== null ? null : tag;
      for (const other of tagButtons) other.classList.toggle('active', other === btn && keyboardTag === tag);
      applyFilter();
    });
    tagButtons.push(btn);
    tagRow.appendChild(btn);
  }

  const grid = document.createElement('div');
  grid.className = 'ws-keyboard-grid';
  const empty = document.createElement('div');
  empty.className = 'ws-empty';
  empty.textContent = '没有找到匹配的键帽配色，试试清空搜索或切换标签。';
  empty.hidden = true;
  const cards: { node: HTMLElement; haystack: string; title: string; tags: string[]; id: DeskSkinId }[] = [];

  for (const id of DESK_SKIN_ORDER) {
    const skin = deskSkins[id];
    const meta = KEYBOARD_META[id];
    const card = document.createElement('article');
    card.className = 'wk-card';
    card.dataset.id = id;
    card.setAttribute('role', 'button');
    card.tabIndex = 0;
    card.title = meta.desc;
    card.setAttribute('aria-label', `换上键盘「${meta.name}」`);

    const media = document.createElement('div');
    media.className = 'wk-media';
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 220;
    canvas.className = 'wk-preview';
    drawDeskSkinThumb(canvas, id);
    const swatches = document.createElement('div');
    swatches.className = 'wk-swatches';
    for (const color of skin.kbPreview) {
      const dot = document.createElement('i');
      dot.style.background = color;
      swatches.appendChild(dot);
    }
    media.append(canvas, swatches);

    const body = document.createElement('div');
    body.className = 'wk-body';
    const head = document.createElement('div');
    head.className = 'wk-head';
    const name = document.createElement('h3');
    name.className = 'wk-name';
    name.textContent = meta.name;
    const badge = document.createElement('span');
    badge.className = 'wk-badge';
    badge.textContent = '已换上';
    badge.hidden = id !== keyboardSkin;
    head.append(name, badge);
    const byline = document.createElement('div');
    byline.className = 'wk-byline';
    byline.textContent = '制作：KeyShiba · 内置配色';
    const desc = document.createElement('p');
    desc.className = 'wk-desc';
    desc.textContent = meta.desc;
    const tags = document.createElement('div');
    tags.className = 'ws-card-tags';
    for (const tag of meta.tags) {
      const chip = document.createElement('span');
      chip.className = 'ws-card-tag';
      chip.textContent = `#${tag}`;
      tags.appendChild(chip);
    }
    const actions = document.createElement('div');
    actions.className = 'wk-actions';
    const apply = document.createElement('button');
    apply.type = 'button';
    apply.className = 'wk-apply';
    apply.textContent = id === keyboardSkin ? '已换上' : '换上这套';
    apply.disabled = id === keyboardSkin;
    const howto = document.createElement('button');
    howto.type = 'button';
    howto.className = 'wk-howto js-open-guide';
    howto.dataset.guide = 'keyboard';
    howto.textContent = '怎么投稿';
    actions.append(apply, howto);
    body.append(head, byline, desc, tags, actions);
    card.append(media, body);
    if (id === keyboardSkin) card.classList.add('is-active');

    const applySkin = (): void => {
      applyKeyboardSkin(id);
      toast(`键盘换成「${meta.name}」了`);
      apply.textContent = '已换上';
      apply.disabled = true;
    };
    apply.addEventListener('click', (event) => {
      event.stopPropagation();
      applySkin();
    });
    card.addEventListener('click', (event) => {
      if (event.target instanceof Element && event.target.closest('.wk-howto')) return;
      applySkin();
    });
    card.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        applySkin();
      }
    });
    grid.appendChild(card);
    cards.push({
      node: card,
      haystack: `${meta.name} ${meta.desc} ${meta.tags.join(' ')}`.toLowerCase(),
      title: meta.name,
      tags: meta.tags,
      id,
    });
  }

  for (const record of customDeskRecords) {
    const card = createCustomDeskCard(record);
    grid.appendChild(card);
    cards.push({
      node: card,
      haystack: `${record.name} 自捏 键鼠 可改`.toLowerCase(),
      title: record.name,
      tags: ['自捏', '键鼠', '可改'],
      id: record.id,
    });
  }

  const applyFilter = (): void => {
    const query = keyboardQuery.trim().toLowerCase();
    let visible = 0;
    for (const card of cards) {
      const matchQuery = !query || card.haystack.includes(query);
      const matchTag = !keyboardTag || card.tags.includes(keyboardTag);
      const show = matchQuery && matchTag;
      card.node.hidden = !show;
      if (show) visible += 1;
    }
    const sorted = [...cards].sort((a, b) => {
      if (keyboardSort === 'active') return Number(b.id === keyboardSkin) - Number(a.id === keyboardSkin);
      if (keyboardSort === 'title') return a.title.localeCompare(b.title, 'zh-Hans-CN');
      return 0;
    });
    for (const card of sorted) grid.appendChild(card.node);
    count.textContent = `${visible} / ${cards.length} 套`;
    empty.hidden = visible !== 0;
  };

  search.addEventListener('input', () => {
    keyboardQuery = search.value;
    applyFilter();
  });
  sort.addEventListener('change', () => {
    keyboardSort = sort.value === 'title' ? 'title' : sort.value === 'active' ? 'active' : 'default';
    applyFilter();
  });

  wrap.append(subbar, tools, tagRow, editor.root, grid, empty);
  applyFilter();
  return wrap;
}

/** 画布当前画面（2D 引擎每帧重绘，取不到内容就返回 null，不硬塞空图）。 */
function capturePreview(): string | null {
  try {
    if (!canvas.width || !canvas.height) return null;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i = 3; i < data.length; i += 4 * 37) {
      if (data[i]! > 8) return canvas.toDataURL('image/png');
    }
    return null;
  } catch {
    return null;
  }
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** 当前这只的投稿信息，投稿包 / Issue 表单 / 本地记录共用一套，避免文案漂移。 */
function currentSubmissionInfo(): {
  title: string;
  author: string;
  description: string;
  tags: string[];
  custom: number;
  preview: string | null;
  pet: KspetFile;
} {
  const pet = buildCurrentKspet(`custom-${Date.now().toString(36)}`);
  return {
    title: nameInput.value.trim() || '我的小猫',
    author: authorInput.value.trim() || tr('匿名铲屎官'),
    description: (document.querySelector<HTMLTextAreaElement>('#pet-desc')?.value ?? '').trim().slice(0, 180),
    tags: [pet.skin.pattern ?? '纯色', pet.skin.faceShape ?? '圆脸', pet.skin.tailShape ?? '尾巴'],
    custom: worn.filter((item) => Boolean(item.png)).length,
    preview: capturePreview(),
    pet,
  };
}

function buildPackFromInfo(info: ReturnType<typeof currentSubmissionInfo>) {
  return buildSubmissionPack(
    {
      title: info.title,
      author: info.author,
      kspet: serializeKspet(info.pet),
      tags: info.tags,
      deskSkin: keyboardSkin,
      accessories: worn.length,
      customAccessories: info.custom,
      previewDataUrl: info.preview,
    },
    getLang(),
  );
}

function buildPackPanel(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'ws-gallery ws-pack';

  const info = currentSubmissionInfo();

  const list = document.createElement('div');
  list.className = 'ws-pack-list';
  const rows: [string, string][] = [
    ['名字', info.title],
    ['作者', info.author],
    ['饰品', `${worn.length} 个（自制 ${info.custom} 个）`],
    ['键盘', KEYBOARD_META[keyboardSkin]?.name ?? keyboardSkin],
    ['预览图', info.preview ? '有' : '没有'],
  ];
  for (const [label, value] of rows) {
    const row = document.createElement('div');
    row.className = 'ws-pack-row';
    const key = document.createElement('span');
    key.className = 'ws-pack-key';
    key.textContent = label;
    const val = document.createElement('span');
    val.className = 'ws-pack-val';
    val.textContent = value;
    row.append(key, val);
    list.appendChild(row);
  }

  const descLabel = document.createElement('label');
  descLabel.className = 'ws-pack-field';
  const descTitle = document.createElement('span');
  descTitle.textContent = '一句话简介（投稿卡片上显示）';
  const desc = document.createElement('textarea');
  desc.id = 'pet-desc';
  desc.rows = 2;
  desc.maxLength = 180;
  desc.placeholder = '例如：粉白软萌三花配浅蓝瞳，支持二创改花斑';
  desc.value = info.description;
  descLabel.append(descTitle, desc);

  const steps = document.createElement('ol');
  steps.className = 'ws-pack-steps';
  for (const text of [
    '点「下载投稿包」，里面是 .kspet（换装）、meta.json（卡片信息）、README.txt，有预览图还会带 preview.png。',
    '点「投稿到广场」会打开 GitHub 投稿表单并把作品信息填好——把刚下载的 zip 拖进表单附件，提交即可。',
    '想自己先用：点顶栏「保存」下载 .kspet，拖进宠物窗口就能换装；投稿走线上审核，不影响本地使用。',
  ]) {
    const item = document.createElement('li');
    item.textContent = text;
    steps.appendChild(item);
  }

  const actions = document.createElement('div');
  actions.className = 'ws-pack-actions';

  const downloadBtn = document.createElement('button');
  downloadBtn.type = 'button';
  downloadBtn.className = 'ws-btn ws-btn-ghost ws-btn-with-ico';
  downloadBtn.textContent = '① 下载投稿包';
  downloadBtn.addEventListener('click', () => {
    try {
      const pack = buildPackFromInfo(currentSubmissionInfo());
      downloadBlob(new Blob([pack.zip as BlobPart], { type: 'application/zip' }), pack.fileName);
      toast('投稿包下载好了');
    } catch (error) {
      toast(error instanceof Error ? error.message : '打包失败');
    }
  });

  const submitBtn = document.createElement('button');
  submitBtn.type = 'button';
  submitBtn.className = 'ws-btn ws-btn-primary ws-btn-with-ico';
  submitBtn.textContent = '② 投稿到广场';
  submitBtn.addEventListener('click', async () => {
    try {
      const latest = currentSubmissionInfo();
      const pack = buildPackFromInfo(latest);
      const record: SubmissionRecord = {
        id: `sub-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        title: latest.title,
        author: latest.author,
        description: latest.description,
        tags: latest.tags,
        createdAt: new Date().toISOString(),
        kspet: serializeKspet(latest.pet),
        skin: { ...latest.pet.skin },
        accessoryCount: worn.length,
      };
      await addSubmission(record);
      openSubmissionIssue({
        title: latest.title,
        author: latest.author,
        description: latest.description,
        tags: latest.tags,
        packFile: pack.fileName,
      });
      toast('投稿表单已打开：把 zip 拖进附件后提交，提交后把 Issue 链接贴回「我的投稿」即可追踪');
    } catch (error) {
      toast(error instanceof Error ? error.message : '投稿失败，请重试');
    }
  });
  actions.append(downloadBtn, submitBtn);

  const note = document.createElement('p');
  note.className = 'ws-pack-note';
  note.textContent = '自制饰品较大时，包会跟着变大；单张 PNG 上限 700 KB。投稿需 GitHub 登录，审核通过后才会上架广场。';

  wrap.append(list, descLabel, steps, actions, note);
  return wrap;
}

function loadSubmission(record: SubmissionRecord): void {  try {
    const pet = parseKspet(record.kspet);
    skin = { ...pet.skin, id: 'custom-draft', builtin: false };
    worn = pet.accessories;
    selectAccessory(null);
    accessoriesLayer?.set(worn);
    nameInput.value = pet.name;
    authorInput.value = pet.author;
    pushHistory();
    applySkin();
    renderPanel();
    void applyImportedPetTextures(pet);
    toast(`已换成「${pet.name}」`);
  } catch (error) {
    toast(error instanceof Error ? error.message : '这条投稿读不了');
  }
}

async function refreshMineSubmissions(host: HTMLElement): Promise<void> {
  const rows = await listSubmissions();
  if (!host.isConnected) return;
  host.textContent = '';
  if (!rows.length) {
    const empty = document.createElement('span');
    empty.className = 'ws-mine-empty';
    setLocalizedText(empty, '还没有投稿。捏完后在「投稿包」页下载 zip、点「投稿到广场」，审核通过就会上架广场。');
    host.appendChild(empty);
    return;
  }
  for (const record of rows) {
    const card = document.createElement('div');
    card.className = 'ws-mine-card';

    const media = document.createElement('span');
    media.className = 'ws-mine-media';
    const img = document.createElement('img');
    img.className = 'ws-card-thumb';
    img.alt = '';
    void requestCatThumb(record.skin).then((url) => {
      if (!url || !img.isConnected) return;
      img.src = url;
      media.classList.add('is-ready');
    });
    media.appendChild(img);

    const body = document.createElement('span');
    body.className = 'ws-mine-body';
    const title = document.createElement('span');
    title.className = 'ws-mine-title';
    title.textContent = record.title;
    const meta = document.createElement('span');
    meta.className = 'ws-mine-meta';
    const day = new Date(record.createdAt);
    const dayText = Number.isNaN(day.getTime()) ? '' : ` · ${day.toLocaleDateString('zh-CN')}`;
    meta.textContent = `${record.author}${dayText}`;

    const status = document.createElement('span');
    status.className = 'ws-mine-status';
    if (record.issueUrl) {
      setLocalizedText(status, '正在读取审核状态…');
      void applyIssueStatus(status, record.issueUrl);
    } else {
      setLocalizedText(status, '已记录 · 尚未提交到 GitHub');
    }

    // 追踪区：有 Issue 链接直接跳并刷新状态；否则贴链接回填，方便后续查看审核进度。
    const track = document.createElement('span');
    track.className = 'ws-mine-track';
    if (record.issueUrl) {
      const link = document.createElement('a');
      link.className = 'ws-mine-link';
      link.href = record.issueUrl;
      link.target = '_blank';
      link.rel = 'noopener,noreferrer';
      link.textContent = '查看审核进度 ↗';
      const refresh = document.createElement('button');
      refresh.type = 'button';
      refresh.className = 'ws-btn ws-btn-ghost';
      refresh.textContent = '刷新状态';
      refresh.addEventListener('click', () => {
        void applyIssueStatus(status, record.issueUrl!, true);
      });
      track.append(link, refresh);
    } else {
      const input = document.createElement('input');
      input.type = 'url';
      input.className = 'ws-mine-issue-input';
      input.placeholder = '贴回投稿 Issue 链接';
      const bind = document.createElement('button');
      bind.type = 'button';
      bind.className = 'ws-btn ws-btn-ghost';
      bind.textContent = '绑定';
      bind.addEventListener('click', async () => {
        const url = input.value.trim();
        if (!/^https:\/\/github\.com\//i.test(url)) {
          toast('请填 GitHub Issue 链接');
          return;
        }
        record.issueUrl = url;
        await addSubmission(record);
        toast('已绑定，点「查看审核进度」就能打开');
        void refreshMineSubmissions(host);
      });
      track.append(input, bind);
    }

    const actions = document.createElement('span');
    actions.className = 'ws-mine-actions';
    const load = document.createElement('button');
    load.type = 'button';
    load.className = 'ws-btn ws-btn-primary';
    load.textContent = '换上';
    load.addEventListener('click', () => loadSubmission(record));
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'ws-btn ws-btn-ghost';
    save.textContent = '下载';
    save.addEventListener('click', () => downloadText(record.kspet, fileNameFor(record.title)));
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'ws-btn ws-btn-ghost';
    remove.textContent = '删除';
    remove.addEventListener('click', () => {
      if (!window.confirm(`删除投稿「${record.title}」？`)) return;
      void deleteSubmission(record.id).then(() => refreshMineSubmissions(host));
    });
    actions.append(load, save, remove);
    body.append(title, meta, status, track, actions);
    card.append(media, body);
    host.appendChild(card);
  }
  translateDom(host);
}

function buildAccessoryPanel(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'ws-accessories ws-plaza';

  const subbar = document.createElement('div');
  subbar.className = 'ws-plaza-subbar';
  const tabs = document.createElement('div');
  tabs.className = 'ws-plaza-tabs';
  for (const [view, label, total] of [
    ['gallery', '皮肤广场', WORKSHOP_PRESETS.length + COMMUNITY_PRESETS.length],
    ['accessories', '饰品广场', ACCESSORIES.length + customAccessories.length],
    ['keyboards', '键盘广场', DESK_SKIN_ORDER.length + customDeskRecords.length],
  ] as const) {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = `ws-plaza-tab${view === 'accessories' ? ' active' : ''}`;
    const labelNode = document.createElement('span');
    labelNode.textContent = label;
    const countNode = document.createElement('span');
    countNode.textContent = String(total);
    tab.append(labelNode, document.createTextNode(' '), countNode);
    tab.addEventListener('click', () => switchView(view));
    tabs.appendChild(tab);
  }
  const guide = document.createElement('button');
  guide.type = 'button';
  guide.className = 'ws-plaza-guide-link js-open-guide';
  guide.dataset.guide = 'accessory';
  guide.textContent = '投稿指南';
  subbar.append(tabs, guide);

  const search = document.createElement('input');
  search.type = 'search';
  search.className = 'ws-search ws-acc-search';
  search.placeholder = '搜索名称、作者或标签…';
  search.value = accessoryQuery;

  const wornBox = document.createElement('div');
  wornBox.className = 'ws-worn-box';
  const wornTitle = document.createElement('span');
  wornTitle.className = 'ws-group-title';
  wornTitle.textContent = '已佩戴';
  const wornChips = document.createElement('div');
  wornChips.className = 'ws-worn-chips';
  wornChips.id = 'ws-worn';
  wornBox.append(wornTitle, wornChips);

  const editor = document.createElement('div');
  editor.className = 'ws-acc-editor';
  accessoryEditor = editor;

  const cats = document.createElement('div');
  cats.className = 'ws-acc-cats';
  const categories: { id: typeof accessoryCategory; label: string }[] = [
    { id: 'all', label: '全部' },
    { id: 'headTop', label: '头顶' },
    { id: 'face', label: '脸部' },
    { id: 'neck', label: '颈部' },
    { id: 'tailTip', label: '尾尖' },
  ];
  const catButtons: HTMLButtonElement[] = [];

  const grid = document.createElement('div');
  grid.className = 'ws-acc-grid';
  const cards: { node: HTMLElement; anchor: AccessoryEntry['anchor']; haystack: string }[] = [];

  for (const entry of ACCESSORIES) {
    const card = document.createElement('article');
    card.className = 'ws-acc-card ws-acc-plaza-card';
    card.dataset.id = entry.id;
    card.title = entry.description || entry.title;
    card.tabIndex = 0;
    card.setAttribute('role', 'button');

    const media = document.createElement('div');
    media.className = 'ws-acc-media';
    const img = document.createElement('img');
    img.loading = 'lazy';
    img.alt = entry.title;
    img.src = entry.sourceUrl;
    img.referrerPolicy = 'no-referrer';
    const anchorBadge = document.createElement('span');
    anchorBadge.className = 'ws-acc-badge ws-acc-badge-left';
    anchorBadge.textContent = ANCHOR_LABELS[entry.anchor] ?? entry.anchor;
    const likeBadge = document.createElement('span');
    likeBadge.className = 'ws-acc-badge ws-acc-badge-right';
    likeBadge.textContent = `♥ ${plazaLikes(entry.id)}`;
    media.append(img, anchorBadge, likeBadge);

    const body = document.createElement('div');
    body.className = 'ws-acc-body';
    const head = document.createElement('div');
    head.className = 'ws-acc-head';
    const title = document.createElement('span');
    title.className = 'ws-acc-title';
    title.textContent = entry.title;
    const likes = document.createElement('span');
    likes.className = 'ws-acc-likes';
    likes.textContent = `♥ ${plazaLikes(entry.id)}`;
    head.append(title, likes);
    const byline = document.createElement('div');
    byline.className = 'ws-card-byline';
    byline.textContent = `制作人：${entry.author}`;
    const desc = document.createElement('p');
    desc.className = 'ws-card-desc';
    desc.textContent = entry.description;
    const tags = document.createElement('div');
    tags.className = 'ws-card-tags';
    for (const tag of entry.tags.slice(0, 3)) {
      const chip = document.createElement('span');
      chip.className = 'ws-card-tag';
      chip.textContent = `#${tag}`;
      tags.appendChild(chip);
    }
    const actions = document.createElement('div');
    actions.className = 'ws-card-actions';
    const crop = document.createElement('button');
    crop.type = 'button';
    crop.className = 'ws-card-action is-primary';
    crop.textContent = '裁剪到专属小卡';
    crop.addEventListener('click', (event) => {
      event.stopPropagation();
      if (!accessoriesLayer?.isWorn(entry.id)) accessoriesLayer?.add(entry);
      selectAccessory(entry.id);
      renderPanel();
      toast(`「${entry.title}」已放进微调台`);
    });
    const download = document.createElement('button');
    download.type = 'button';
    download.className = 'ws-card-action';
    download.textContent = '下载 PNG';
    download.addEventListener('click', (event) => {
      event.stopPropagation();
      void downloadAccessoryPng(entry);
    });
    actions.append(crop, download);
    body.append(head, byline, desc, tags, actions);
    card.append(media, body);
    if (accessoriesLayer?.isWorn(entry.id)) card.classList.add('is-worn');
    card.addEventListener('click', () => {
      const added = accessoriesLayer?.toggle(entry) ?? false;
      card.classList.toggle('is-worn', added);
      if (added) {
        selectAccessory(entry.id);
        toast(`戴上了「${entry.title}」`);
      } else if (selectedAccessoryId === entry.id) {
        selectAccessory(null);
      }
    });
    grid.appendChild(card);
    cards.push({
      node: card,
      anchor: entry.anchor,
      haystack: `${entry.title} ${entry.author} ${entry.tags.join(' ')}`.toLowerCase(),
    });
  }

  const customSection = document.createElement('div');
  customSection.className = 'ws-custom-acc';
  const customHead = document.createElement('div');
  customHead.className = 'ws-custom-acc-head';
  const customTitle = document.createElement('span');
  customTitle.className = 'ws-group-title';
  customTitle.textContent = '自制饰品';
  const customAnchor = document.createElement('select');
  customAnchor.className = 'ws-custom-acc-anchor';
  customAnchor.setAttribute('aria-label', '自制饰品戴在哪');
  const anchorOptions: CatStickerAnchor[] = ['headTop', 'face', 'neck', 'tailTip'];
  for (const anchor of anchorOptions) {
    const option = document.createElement('option');
    option.value = anchor;
    option.textContent = ANCHOR_LABELS[anchor] ?? anchor;
    customAnchor.appendChild(option);
  }
  customAnchor.value = accessoryCategory === 'all' ? 'headTop' : accessoryCategory;
  const upload = document.createElement('button');
  upload.type = 'button';
  upload.className = 'ws-btn ws-btn-ghost';
  upload.textContent = '上传 PNG';
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/png,image/jpeg,image/webp';
  fileInput.hidden = true;
  upload.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    upload.disabled = true;
    upload.textContent = '处理中…';
    void importCustomAccessory(file, customAnchor.value as CatStickerAnchor).finally(() => {
      upload.disabled = false;
      upload.textContent = '上传 PNG';
    });
  });
  customHead.append(customTitle, customAnchor, upload, fileInput);
  const customHint = document.createElement('span');
  customHint.className = 'ws-hint';
  customHint.textContent = '白底自动去掉、裁到内容边、最长边 512；图存本机，导出 .kspet 会带上。';
  const customGrid = document.createElement('div');
  customGrid.className = 'ws-acc-grid ws-custom-acc-grid';
  customAccGrid = customGrid;
  customSection.append(customHead, customHint, customGrid);

  const applyCategory = (): void => {
    const query = accessoryQuery.trim().toLowerCase();
    for (const card of cards) {
      const matchCategory = accessoryCategory === 'all' || card.anchor === accessoryCategory;
      const matchQuery = !query || card.haystack.includes(query);
      card.node.hidden = !matchCategory || !matchQuery;
    }
    refreshCustomAccessoryCards();
  };

  search.addEventListener('input', () => {
    accessoryQuery = search.value;
    applyCategory();
  });

  for (const category of categories) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ws-seg-btn';
    btn.textContent = category.label;
    if (category.id === accessoryCategory) btn.classList.add('active');
    btn.addEventListener('click', () => {
      accessoryCategory = category.id;
      for (const other of catButtons) other.classList.remove('active');
      btn.classList.add('active');
      applyCategory();
    });
    catButtons.push(btn);
    cats.appendChild(btn);
  }

  wrap.append(subbar, search, wornBox, editor, cats, grid, customSection);
  refreshWornChips(wornChips);
  refreshAccessoryEditor();
  applyCategory();
  return wrap;
}

/** 本机图库里的一件：点卡片戴上，右上角叉删掉。 */
function renderCustomAccessoryCard(entry: AccessoryEntry): HTMLButtonElement {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'ws-acc-card ws-custom-acc-card';
  card.dataset.id = entry.id;
  card.title = entry.title;
  const media = document.createElement('span');
  media.className = 'ws-acc-media';
  const img = document.createElement('img');
  img.loading = 'lazy';
  img.alt = entry.title;
  img.src = entry.sourceUrl;
  media.appendChild(img);
  const body = document.createElement('span');
  body.className = 'ws-acc-body';
  const title = document.createElement('span');
  title.className = 'ws-acc-title';
  title.textContent = entry.title;
  const anchor = document.createElement('span');
  anchor.className = 'ws-acc-anchor';
  anchor.textContent = ANCHOR_LABELS[entry.anchor] ?? entry.anchor;
  body.append(title, anchor);
  const remove = document.createElement('span');
  remove.className = 'ws-custom-acc-del';
  remove.textContent = '×';
  remove.title = '从图库删除';
  remove.setAttribute('role', 'button');
  remove.tabIndex = 0;
  const drop = (event: Event): void => {
    event.stopPropagation();
    void removeCustomAccessory(entry);
  };
  remove.addEventListener('click', drop);
  remove.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') drop(event);
  });
  card.append(media, body, remove);
  if (accessoriesLayer?.isWorn(entry.id)) card.classList.add('is-worn');
  card.addEventListener('click', () => {
    const added = accessoriesLayer?.toggle(entry) ?? false;
    card.classList.toggle('is-worn', added);
    if (added) {
      selectAccessory(entry.id);
      toast(`戴上了「${entry.title}」`);
    } else if (selectedAccessoryId === entry.id) {
      selectAccessory(null);
    }
  });
  return card;
}

function refreshCustomAccessoryCards(): void {
  const grid = customAccGrid;
  if (!grid) return;
  grid.textContent = '';
  const query = accessoryQuery.trim().toLowerCase();
  const visible = customAccessories.filter((entry) => {
    const matchCategory = accessoryCategory === 'all' || entry.anchor === accessoryCategory;
    const matchQuery = !query || `${entry.title} ${entry.tags.join(' ')}`.toLowerCase().includes(query);
    return matchCategory && matchQuery;
  });
  if (!visible.length) {
    const empty = document.createElement('span');
    empty.className = 'ws-custom-acc-empty';
    empty.textContent = customAccessories.length
      ? '这个位置还没有自制饰品。'
      : '还没有自制饰品：选好位置，上传一张白底 PNG 试试。';
    grid.appendChild(empty);
    return;
  }
  for (const entry of visible) grid.appendChild(renderCustomAccessoryCard(entry));
}

async function importCustomAccessory(file: File, anchor: CatStickerAnchor): Promise<void> {
  try {
    const made = await makeAccessoryFromFile(file, anchor);
    await saveCustomAccessory({ id: made.id, title: made.title, png: made.png, anchor: made.anchor });
    registerStickerPng(made.id, made.png, made.anchor, made.title);
    const entry = stickerEntry(made.id);
    if (!entry) throw new Error('饰品注册失败，再试一次');
    if (!customAccessories.some((item) => item.id === entry.id)) customAccessories.push(entry);
    refreshCustomAccessoryCards();
    accessoriesLayer?.add(entry);
    selectAccessory(entry.id);
    toast(`「${made.title}」已加入图库并戴上`);
  } catch (error) {
    toast(error instanceof Error ? error.message : '这张图没处理成功');
  }
}

async function removeCustomAccessory(entry: AccessoryEntry): Promise<void> {
  accessoriesLayer?.remove(entry.id);
  if (selectedAccessoryId === entry.id) selectedAccessoryId = null;
  forgetSticker(entry.id);
  customAccessories = customAccessories.filter((item) => item.id !== entry.id);
  for (const card of Array.from(
    document.querySelectorAll<HTMLElement>(`.ws-acc-card[data-id="${entry.id}"]`),
  )) {
    card.remove();
  }
  refreshCustomAccessoryCards();
  refreshAccessoryEditor();
  try {
    await deleteCustomAccessory(entry.id);
    toast(`已从图库删除「${entry.title}」`);
  } catch {
    toast('本地图库删除失败，刷新后可能还在');
  }
}

/** 启动时读回本机图库：先注册成虚拟图鉴条目，卡片和佩戴项才有图可画。 */
async function hydrateCustomAccessories(): Promise<void> {
  const rows = await listCustomAccessories();
  customAccessories = [];
  const anchors: CatStickerAnchor[] = ['headTop', 'face', 'neck', 'tailTip'];
  for (const row of rows) {
    const anchor = anchors.includes(row.anchor as CatStickerAnchor)
      ? (row.anchor as CatStickerAnchor)
      : 'headTop';
    registerStickerPng(row.id, row.png, anchor, row.title);
    const entry = stickerEntry(row.id);
    if (entry) customAccessories.push(entry);
  }
  refreshCustomAccessoryCards();
}

function refreshWornChips(host: HTMLElement | null = document.querySelector<HTMLDivElement>('#ws-worn')): void {
  if (!host) return;
  host.textContent = '';
  if (!worn.length) {
    const empty = document.createElement('span');
    empty.className = 'ws-worn-empty';
    empty.textContent = '还没戴，去下面挑一个';
    host.appendChild(empty);
    return;
  }
  for (const item of worn) {
    const entry = stickerEntry(item.id);
    const label = entry?.title ?? item.title ?? '饰品';
    const chip = document.createElement('span');
    chip.className = 'ws-worn-chip';
    if (item.id === selectedAccessoryId) chip.classList.add('is-active');
    chip.textContent = label;
    chip.title = '点一下调位置';
    chip.addEventListener('click', () => {
      selectAccessory(item.id === selectedAccessoryId ? null : item.id);
    });
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.title = '取下';
    remove.addEventListener('click', (event) => {
      event.stopPropagation();
      accessoriesLayer?.remove(item.id);
      document.querySelector<HTMLElement>(`.ws-acc-card[data-id="${item.id}"]`)?.classList.remove('is-worn');
    });
    chip.appendChild(remove);
    host.appendChild(chip);
  }
}

function renderField(field: Field): HTMLDivElement {
  const row = document.createElement('div');
  row.className = 'ws-row';
  const label = document.createElement('span');
  label.className = 'ws-row-label';
  label.textContent = field.label;
  const control = document.createElement('div');
  control.className = 'ws-row-control';
  row.append(label, control);

  if (field.kind === 'color') {
    const raw = readSkin(skin, field.key);
    const fallback = typeof readSkin(skin, 'furColor') === 'string' ? (readSkin(skin, 'furColor') as string) : '#000000';
    const current = hexToInput(raw, fallback);
    const defined = typeof raw === 'string' && raw.length > 0;

    const swatch = document.createElement('label');
    swatch.className = 'ws-color';
    if (!defined) swatch.classList.add('is-inherit');
    const input = document.createElement('input');
    input.type = 'color';
    input.value = current;
    swatch.appendChild(input);

    const hex = document.createElement('span');
    hex.className = 'ws-hex';
    hex.textContent = defined ? current : '跟随';

    input.addEventListener('input', () => {
      writeSkin(skin, field.key, input.value);
      hex.textContent = input.value;
      swatch.classList.remove('is-inherit');
      applySkin();
    });
    input.addEventListener('change', () => pushHistory());

    control.append(swatch, hex);
    return row;
  }

  if (field.kind === 'range') {
    const value = toNumber(readSkin(skin, field.key), field.min <= 0 ? 0 : 1);
    const digits = field.digits ?? 2;

    const input = document.createElement('input');
    input.type = 'range';
    input.className = 'ws-range';
    input.min = String(field.min);
    input.max = String(field.max);
    input.step = String(field.step);
    input.value = String(value);

    const out = document.createElement('span');
    out.className = 'ws-range-val';
    out.textContent = value.toFixed(digits);

    input.addEventListener('input', () => {
      const next = Number(input.value);
      writeSkin(skin, field.key, next);
      out.textContent = next.toFixed(digits);
      applySkin();
    });
    input.addEventListener('change', () => pushHistory());

    control.append(input, out);
    return row;
  }

  if (field.kind === 'seg') {
    const wrap = document.createElement('div');
    wrap.className = 'ws-seg';
    const current = String(readSkin(skin, field.key) ?? field.options[0].value);
    for (const option of field.options) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ws-seg-btn';
      btn.textContent = option.label;
      if (option.value === current) btn.classList.add('active');
      btn.addEventListener('click', () => {
        writeSkin(skin, field.key, option.value);
        for (const sibling of wrap.children) sibling.classList.remove('active');
        btn.classList.add('active');
        pushHistory();
        applySkin();
      });
      wrap.appendChild(btn);
    }
    control.appendChild(wrap);
    return row;
  }

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'ws-switch';
  btn.setAttribute('role', 'switch');
  const on = Boolean(readSkin(skin, field.key));
  btn.setAttribute('aria-checked', on ? 'true' : 'false');
  if (on) btn.classList.add('active');
  btn.addEventListener('click', () => {
    const next = !btn.classList.contains('active');
    writeSkin(skin, field.key, next);
    btn.classList.toggle('active', next);
    btn.setAttribute('aria-checked', next ? 'true' : 'false');
    pushHistory();
    applySkin();
  });
  control.appendChild(btn);
  return row;
}

function step(delta: number): void {
  const next = cursor + delta;
  if (next < 0 || next >= history.length) return;
  cursor = next;
  const state = JSON.parse(history[cursor]) as { skin?: CatSkinConfig; worn?: PetAccessory[] } | CatSkinConfig;
  if (state && typeof state === 'object' && 'furColor' in state) {
    skin = state as CatSkinConfig;
    worn = [];
  } else {
    const typed = state as { skin: CatSkinConfig; worn?: PetAccessory[] };
    skin = typed.skin;
    worn = typed.worn ?? [];
  }
  accessoriesLayer?.set(worn);
  applySkin();
  renderPanel();
  syncHistory();
}

function hueHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = s / 100;
  const light = l / 100;
  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = light - c / 2;
  const table: [number, number, number][] = [
    [c, x, 0],
    [x, c, 0],
    [0, c, x],
    [0, x, c],
    [x, 0, c],
    [c, 0, x],
  ];
  const [r, g, b] = table[Math.floor(hue / 60) % 6];
  const to = (v: number): string =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

function randomSkin(): void {
  const hue = Math.random() * 360;
  const pale = Math.random() < 0.45;
  const fur = pale ? hueHex(hue, 22, 88) : hueHex(hue, 45, 45);
  const next = cloneSkin(skin);
  next.furColor = fur;
  next.furSecondaryColor = pale ? hueHex(hue, 26, 78) : hueHex(hue, 42, 34);
  next.bellyBibColor = hueHex(hue, 20, 96);
  next.earOuterColor = fur;
  next.earInnerColor = hueHex(hue + 340, 55, 78);
  next.earTipColor = next.furSecondaryColor;
  next.outlineColor = hueHex(hue, 25, 32);
  next.maskColor = next.furSecondaryColor;
  next.stripeColor = next.furSecondaryColor;
  next.tailColor = fur;
  next.tailTipColor = next.furSecondaryColor;
  next.pawColor = next.bellyBibColor;
  next.eyeColorTop = hueHex(hue + 150, 62, 68);
  next.eyeColorBottom = hueHex(hue + 170, 68, 42);
  next.pupilColor = '#1b1d22';
  writeSkin(next, 'pattern', PATTERN_OPTIONS[Math.floor(Math.random() * PATTERN_OPTIONS.length)].value);
  writeSkin(next, 'faceShape', FACE_OPTIONS[Math.floor(Math.random() * FACE_OPTIONS.length)].value);
  writeSkin(next, 'earShape', EAR_OPTIONS[Math.floor(Math.random() * EAR_OPTIONS.length)].value);
  writeSkin(next, 'tailShape', TAIL_OPTIONS[Math.floor(Math.random() * TAIL_OPTIONS.length)].value);
  next.headWidth = 0.9 + Math.random() * 0.36;
  next.eyeScale = 0.8 + Math.random() * 0.5;
  next.bodyChubbiness = 0.88 + Math.random() * 0.28;
  next.tailStripes = Math.random() < 0.5;
  skin = next;
  pushHistory();
  applySkin();
  renderPanel();
  toast('换了一只，喜欢就留下');
}

function fileNameFor(name: string, ext = 'kspet'): string {
  const cleaned = name.replace(/[\\/:*?"<>|]/g, '').trim();
  return `${cleaned || 'my-cat'}.${ext}`;
}

function downloadText(text: string, filename: string): void {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function buildCurrentKspet(id: string): KspetFile {
  const name = nameInput.value.trim() || '我的小猫';
  const author = authorInput.value.trim();
  const partTextures = paintStarted ? paintStudio.engine.exportPaintedTextures() : undefined;
  return buildKspet({
    name,
    author,
    skin: { ...skin, id, name, builtin: false },
    accessories: worn,
    partTextures: partTextures && Object.keys(partTextures).length ? partTextures : undefined,
    partTextureOptions: paintStarted ? paintStudio.engine.getOptions() : undefined,
  });
}

function savePet(): void {
  const name = nameInput.value.trim() || '我的小猫';
  try {
    const pet = buildCurrentKspet(`custom-${Date.now().toString(36)}`);
    downloadText(serializeKspet(pet), fileNameFor(name));
    toast('保存好了，把文件拖进宠物窗口就能用');
  } catch (error) {
    toast(error instanceof Error ? error.message : '保存失败，请重试');
  }
}

async function publishPet(): Promise<void> {
  try {
    const latest = currentSubmissionInfo();
    const pack = buildPackFromInfo(latest);
    const record: SubmissionRecord = {
      id: `sub-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      title: latest.title,
      author: latest.author,
      description: latest.description,
      tags: latest.tags,
      createdAt: new Date().toISOString(),
      kspet: serializeKspet(latest.pet),
      skin: { ...latest.pet.skin },
      accessoryCount: worn.length,
    };
    await addSubmission(record);
    openSubmissionIssue({
      title: latest.title,
      author: latest.author,
      description: latest.description,
      tags: latest.tags,
      packFile: pack.fileName,
    });
    toast('投稿表单已打开：把 zip 拖进附件提交，再把 Issue 链接贴回「我的投稿」追踪审核');
    if (currentTab === 'gallery') {
      renderPanel();
    }
    if (currentTab === 'pack') {
      renderPanel();
    }
  } catch (error) {
    toast(error instanceof Error ? error.message : '投稿失败，请重试');
  }
}

function applyImportedKurocat(doc: KurocatRaw): void {
  const next = kurocatToSkin(doc);
  next.id = 'custom-draft';
  next.builtin = false;
  skin = next;
  nameInput.value = doc.name?.trim() || next.name;
  authorInput.value = typeof doc.author === 'string' ? doc.author : '';
  pushHistory();
  applySkin();
  renderPanel();
  toast(`已导入「${next.name}」，可以接着调`);
}

function importPetText(text: string, filename: string): void {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    toast(`${filename} 不是有效的 JSON`);
    return;
  }
  if (!parsed || typeof parsed !== 'object') {
    toast(`${filename} 里没有宠物数据`);
    return;
  }
  const doc = parsed as Record<string, unknown>;

  if (typeof doc.formatVersion === 'number') {
    const check = validateKurocat(parsed);
    if (!check.ok) {
      toast(check.error);
      return;
    }
    applyImportedKurocat(parsed as KurocatRaw);
    return;
  }

  if (doc.format === 'kspet') {
    try {
      const pet = parseKspet(text);
      skin = { ...pet.skin, id: 'custom-draft', builtin: false };
      worn = pet.accessories;
      accessoriesLayer?.set(worn);
      nameInput.value = pet.name;
      authorInput.value = pet.author;
      pushHistory();
      applySkin();
      renderPanel();
      void applyImportedPetTextures(pet);
      toast(`已导入「${pet.name}」`);
    } catch (error) {
      toast(error instanceof Error ? error.message : '这个宠物文件读不了');
    }
    return;
  }

  toast(`${filename} 既不是 .kurocat 也不是 .kspet`);
}

let toastTimer = 0;
function toast(message: string): void {
  toastEl.textContent = tr(message);
  toastEl.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl.hidden = true;
  }, 2400);
}

$<HTMLButtonElement>('#btn-undo').addEventListener('click', () => {
  if (currentTab === 'paint') {
    if (paintStudio.engine.undo()) paintStudio.refresh();
    return;
  }
  step(-1);
});
$<HTMLButtonElement>('#btn-redo').addEventListener('click', () => {
  if (currentTab === 'paint') {
    if (paintStudio.engine.redo()) paintStudio.refresh();
    return;
  }
  step(1);
});
$<HTMLButtonElement>('#btn-random').addEventListener('click', randomSkin);
$<HTMLButtonElement>('#btn-save').addEventListener('click', savePet);
$<HTMLButtonElement>('#btn-save-foot').addEventListener('click', savePet);
$<HTMLButtonElement>('#btn-publish').addEventListener('click', () => void publishPet());

const langBtn = $<HTMLButtonElement>('#btn-lang');
function syncLangBtn(): void {
  const zh = getLang() === 'zh';
  langBtn.textContent = zh ? 'EN' : '中';
  langBtn.title = zh ? 'Switch to English' : '切换到中文';
  langBtn.setAttribute('aria-label', langBtn.title);
}
langBtn.addEventListener('click', () => {
  toggleLang();
  syncLangBtn();
});
onLangChange(() => {
  syncLangBtn();
  renderPanel();
  translateDom(document);
});

importBtn.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0];
  fileInput.value = '';
  if (!file) return;
  if (file.size > 8 * 1024 * 1024) {
    toast('文件太大了（上限 8 MB）');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => importPetText(String(reader.result ?? ''), file.name);
  reader.onerror = () => toast('读取文件失败');
  reader.readAsText(file);
});

frame.addEventListener('dragover', (event) => {
  event.preventDefault();
  frame.classList.add('is-drop-target');
});
frame.addEventListener('dragleave', () => frame.classList.remove('is-drop-target'));
frame.addEventListener('drop', (event) => {
  event.preventDefault();
  frame.classList.remove('is-drop-target');
  const file = event.dataTransfer?.files?.[0];
  if (!file) return;
  if (file.size > 8 * 1024 * 1024) {
    toast('文件太大了（上限 8 MB）');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => importPetText(String(reader.result ?? ''), file.name);
  reader.onerror = () => toast('读取文件失败');
  reader.readAsText(file);
});

for (const btn of Array.from(document.querySelectorAll<HTMLButtonElement>('.ws-render-btn'))) {
  btn.addEventListener('click', () => {
    const mode = btn.dataset.render === '3d' ? '3d' : '2d';
    void setRenderMode(mode);
  });
}

let orbitDrag: { x: number; y: number } | null = null;
canvas3d.addEventListener('pointerdown', (event) => {
  if (!engine3d) return;
  orbitDrag = { x: event.clientX, y: event.clientY };
  canvas3d.setPointerCapture(event.pointerId);
});
canvas3d.addEventListener('pointermove', (event) => {
  if (!orbitDrag || !engine3d) return;
  engine3d.addOrbitDelta((event.clientX - orbitDrag.x) * 0.32, -(event.clientY - orbitDrag.y) * 0.22);
  orbitDrag = { x: event.clientX, y: event.clientY };
});
canvas3d.addEventListener('pointerup', () => {
  orbitDrag = null;
});
canvas3d.addEventListener('pointercancel', () => {
  orbitDrag = null;
});
canvas3d.addEventListener('dblclick', () => engine3d?.resetOrbit());

const stageObserver = new ResizeObserver(() => {
  engine.resize();
  engine3d?.resize();
  updateStageSize();
});
stageObserver.observe(frame);
$<HTMLButtonElement>('#btn-reset').addEventListener('click', () => {
  skin = cloneSkin(DEFAULT_SKIN);
  worn = [];
  accessoriesLayer?.set([]);
  pushHistory();
  applySkin();
  renderPanel();
  toast('已经恢复成素胚');
});

for (const btn of Array.from(document.querySelectorAll<HTMLButtonElement>('.ws-theme-btn'))) {
  btn.addEventListener('click', () => {
    const theme = btn.dataset.themeSet;
    if (theme === 'cream' || theme === 'night' || theme === 'mint') applyWorkshopTheme(theme);
  });
}
applyWorkshopTheme(readWorkshopTheme());

$<HTMLButtonElement>('#btn-tour').addEventListener('click', () => {
  startWorkshopTour(true);
});

// ---------- 侧栏分组折叠 ----------
const NAV_GROUPS_KEY = 'keyshiba.workshop.nav';

function readCollapsedGroups(): Set<string> {
  try {
    const raw = localStorage.getItem(NAV_GROUPS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((id): id is string => typeof id === 'string'));
  } catch {
    return new Set();
  }
}

function writeCollapsedGroups(ids: Set<string>): void {
  try {
    localStorage.setItem(NAV_GROUPS_KEY, JSON.stringify([...ids]));
  } catch {
    /* 隐私模式写不进去就只当次生效 */
  }
}

const collapsedGroups = readCollapsedGroups();

function setGroupCollapsed(group: HTMLElement, collapsed: boolean): void {
  group.classList.toggle('is-collapsed', collapsed);
  group.querySelector<HTMLButtonElement>('.ws-nav-title')?.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
}

for (const group of Array.from(document.querySelectorAll<HTMLElement>('.ws-nav-group[data-group]'))) {
  const id = group.dataset.group ?? '';
  setGroupCollapsed(group, collapsedGroups.has(id));
  group.querySelector<HTMLButtonElement>('.ws-nav-title')?.addEventListener('click', () => {
    const collapsed = !group.classList.contains('is-collapsed');
    setGroupCollapsed(group, collapsed);
    if (collapsed) collapsedGroups.add(id);
    else collapsedGroups.delete(id);
    writeCollapsedGroups(collapsedGroups);
  });
}

/** 深链/点击到某个工具时，把它所在分组展开，避免“点了没反应”。 */
function revealGroupFor(view: string): void {
  const item = document.querySelector<HTMLElement>(`.ws-nav-item[data-view="${view}"]`);
  const group = item?.closest<HTMLElement>('.ws-nav-group[data-group]');
  if (!group) return;
  const id = group.dataset.group ?? '';
  if (!group.classList.contains('is-collapsed')) return;
  setGroupCollapsed(group, false);
  collapsedGroups.delete(id);
  writeCollapsedGroups(collapsedGroups);
}

const KNOWN_VIEWS = new Set(TABS.map((tab) => tab.id));

/** 切页：更新侧栏、面板、与地址栏 hash（#/gallery 这类可直接分享）。 */
function switchView(view: string, writeHash = true): void {
  if (!KNOWN_VIEWS.has(view)) return;
  currentTab = view;
  revealGroupFor(view);
  renderPanel();
  tabpanels.scrollTop = 0;
  if (!writeHash) return;
  const url = new URL(window.location.href);
  if (url.hash !== `#/${view}`) {
    url.hash = `/${view}`;
    window.history.replaceState(null, '', url.toString());
  }
}

for (const btn of Array.from(document.querySelectorAll<HTMLButtonElement>('.ws-nav-item[data-view]'))) {
  btn.addEventListener('click', () => {
    const view = btn.dataset.view ?? 'fur';
    setSidebarOpen(false);
    if (view !== currentTab) switchView(view);
  });
}

// ---------- 投稿 / 捏猫 / 捏饰品指南 ----------
interface GuideStep {
  title: string;
  text: string;
  view?: string;
  action?: string;
}

interface GuideSection {
  id: string;
  tab: string;
  title: string;
  intro: string;
  steps: GuideStep[];
}

const GUIDE_SECTIONS: GuideSection[] = [
  {
    id: 'publish',
    tab: '投稿指南',
    title: '投稿指南',
    intro: '捏完就能分享：本地自己用走「保存」，想上架广场走「投稿」，三步就能提审。',
    steps: [
      { title: '1 · 捏猫并取名字', text: '顶栏填「名字」「作者」，模板选底子再调毛色/花纹/脸型/眼睛/尾巴；饰品和键盘配色也能一起带上。', view: 'preset', action: '去挑模板' },
      { title: '2 · 本地先用 / 打包', text: '只想自己玩：点顶栏「保存」下载 .kspet，拖进宠物窗口即可。想投稿：进「投稿包」页填简介并下载 zip。', view: 'pack', action: '打开投稿包' },
      { title: '3 · 提交到 GitHub', text: '点「投稿到广场」会打开投稿表单并填好作品信息，把刚下载的 zip 拖进附件提交即可（需 GitHub 登录）。', view: 'pack', action: '去投稿' },
      { title: '4 · 追踪审核', text: '审核由管理员在 GitHub 处理，通过后上架广场。提交后把 Issue 链接贴回广场「我的投稿」，就能随时看进度。', view: 'gallery', action: '看我的投稿' },
    ],
  },
  {
    id: 'cat',
    tab: '捏猫指南',
    title: '捏猫指南',
    intro: '这里每一步都会直接跳到对应工具，边看边改。',
    steps: [
      { title: '1 · 选一个底子', text: '模板页有 5 只内置角色和社区作品，点卡片就把它的外观载入。', view: 'preset', action: '去模板页' },
      { title: '2 · 调毛色与花纹', text: '「毛色」改主色/耳朵/五官，「花纹」改斑块和条纹，「脸型」「眼睛」「尾巴」继续细分。', view: 'pattern', action: '去调花纹' },
      { title: '3 · 调骨架', text: '「骨架」里拖手柄改比例，还能转头看三视图；捏完别忘点撤销可回退。', view: 'rig', action: '去调骨架' },
      { title: '4 · 精修部位', text: '「拆件」把猫拆成 12 块，点一块直接用画笔/填色/吸管改；「画板」有完整图层。', view: 'explode', action: '去拆件' },
      { title: '5 · 保存', text: '顶栏「保存」导出 .kspet；下次用侧栏「导入」就能原样带回来。', view: 'pack', action: '去打包' },
    ],
  },
  {
    id: 'accessory',
    tab: '捏饰品指南',
    title: '捏饰品指南',
    intro: '不用建模：一张白底 PNG 就能做成可爱饰品。',
    steps: [
      { title: '1 · 进饰品页', text: '侧栏「饰品」里有四个挂点：头顶、脸部、颈部、尾尖；先选要戴的位置。', view: 'accessories', action: '去饰品页' },
      { title: '2 · 试戴现成的', text: '点卡片试戴 / 再点取下；选中后拖动手柄可以旋转、缩放、微调位置。', view: 'accessories', action: '去试戴' },
      { title: '3 · 上传白底 PNG', text: '在「自制饰品」区选挂点后上传 PNG，工具会自动去底并加进图库。', view: 'accessories', action: '去上传' },
      { title: '4 · 一起打包', text: '自捏饰品会跟着这只猫写进投稿包和 .kspet，可以分享给别人。', view: 'pack', action: '去打包' },
    ],
  },
  {
    id: 'keyboard',
    tab: '键盘广场',
    title: '键盘广场指南',
    intro: '挑一套键帽和鼠标配色，猫会在键盘后面一起展示。',
    steps: [
      { title: '1 · 逛键盘广场', text: '侧栏「键盘」进来，卡片上有键盘大图、配色、标签和「换上这套」。', view: 'keyboards', action: '去键盘广场' },
      { title: '2 · 搜一搜、筛一筛', text: '顶部搜索名字/简介/标签，胶囊按标签筛，排序还能让「已换上优先」。', view: 'keyboards', action: '去筛选' },
      { title: '3 · 看它敲键盘', text: '预览区「试玩」能看它敲键盘的 9 个动作，配色会跟着换。', view: 'keyboards', action: '回键盘广场' },
      { title: '4 · 打包分享', text: '键盘配色会写进投稿包；保存 .kspet 时也会把当前键盘主题一起带上。', view: 'pack', action: '去打包' },
    ],
  },
];

const guideRoot = $<HTMLDivElement>('#ws-guide');
const guideTitle = $<HTMLHeadingElement>('#wg-title');
const guideTabs = $<HTMLDivElement>('#wg-tabs');
const guideBody = $<HTMLDivElement>('#wg-body');
let guideSectionId = 'publish';

function renderGuide(): void {
  const section = GUIDE_SECTIONS.find((item) => item.id === guideSectionId) ?? GUIDE_SECTIONS[0];
  guideTitle.textContent = section.title;
  guideTabs.replaceChildren();
  for (const item of GUIDE_SECTIONS) {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = `wg-tab${item.id === section.id ? ' active' : ''}`;
    tab.textContent = item.tab;
    tab.addEventListener('click', () => {
      guideSectionId = item.id;
      renderGuide();
    });
    guideTabs.appendChild(tab);
  }
  guideBody.replaceChildren();
  const intro = document.createElement('p');
  intro.className = 'wg-intro';
  intro.textContent = section.intro;
  guideBody.appendChild(intro);
  const list = document.createElement('ol');
  list.className = 'wg-steps';
  for (const step of section.steps) {
    const li = document.createElement('li');
    const title = document.createElement('h3');
    title.textContent = step.title;
    const text = document.createElement('p');
    text.textContent = step.text;
    li.append(title, text);
    if (step.view && step.action) {
      const go = document.createElement('button');
      go.type = 'button';
      go.className = 'wg-go';
      go.textContent = step.action;
      go.addEventListener('click', () => {
        closeGuide();
        setSidebarOpen(false);
        switchView(step.view as string);
      });
      li.appendChild(go);
    }
    list.appendChild(li);
  }
  guideBody.appendChild(list);
  translateDom(guideRoot);
}

function openGuide(section = 'publish'): void {
  guideSectionId = GUIDE_SECTIONS.some((item) => item.id === section) ? section : 'publish';
  renderGuide();
  guideRoot.hidden = false;
}

function closeGuide(): void {
  guideRoot.hidden = true;
}

document.addEventListener('click', (event) => {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const trigger = target.closest<HTMLElement>('.js-open-guide');
  if (trigger) openGuide(trigger.dataset.guide ?? 'publish');
});
$<HTMLButtonElement>('#wg-close').addEventListener('click', closeGuide);
guideRoot.addEventListener('click', (event) => {
  if (event.target === guideRoot) closeGuide();
});
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !guideRoot.hidden) closeGuide();
});


window.addEventListener('hashchange', () => {
  const view = window.location.hash.replace(/^#\/?/, '');
  if (view && view !== currentTab) switchView(view, false);
});

sidebarToggle.addEventListener('click', () => {
  const open = !document.querySelector('.studio-shell')?.classList.contains('is-sidebar-open');
  setSidebarOpen(open);
});
sidebarBackdrop.addEventListener('click', () => setSidebarOpen(false));

for (const btn of Array.from(document.querySelectorAll<HTMLButtonElement>('.ws-chip'))) {
  btn.addEventListener('click', () => {
    const bg = btn.dataset.bg ?? 'cream';
    frame.className = `ws-canvas-frame bg-${bg}`;
    for (const sibling of Array.from(document.querySelectorAll('.ws-chip'))) sibling.classList.remove('active');
    btn.classList.add('active');
  });
}

nameInput.addEventListener('change', () => {
  skin.name = nameInput.value.trim() || '我的小猫';
});

canvas.addEventListener('pointerdown', (event) => {
  engine.onCatTapAtClientPoint(event.clientX, event.clientY);
});

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable;
}

window.addEventListener('keydown', (event) => {
  if (currentTab === 'accessories' && selectedAccessoryId && !isTypingTarget(event.target)) {
    const stepSize = event.shiftKey ? 5 : 1;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-stepSize, 0],
      ArrowRight: [stepSize, 0],
      ArrowUp: [0, -stepSize],
      ArrowDown: [0, stepSize],
    };
    const move = moves[event.key];
    const item = accessoriesLayer?.get(selectedAccessoryId);
    if (move && item) {
      event.preventDefault();
      nudgeSelectedAccessory({ offsetX: item.offsetX + move[0], offsetY: item.offsetY + move[1] }, true);
      return;
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      accessoriesLayer?.remove(selectedAccessoryId);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      selectAccessory(null);
      return;
    }
  }
  if (event.key === 'Escape') setSidebarOpen(false);
  if (!(event.ctrlKey || event.metaKey)) return;
  if (event.key.toLowerCase() !== 'z') return;
  event.preventDefault();
  if (currentTab === 'paint') return;
  step(event.shiftKey ? 1 : -1);
});

accessoriesLayer = new AccessoryLayer(frame, engine, onAccessoriesChanged, (id) => selectAccessory(id));

const RIG_SHAPE_KEYS = [
  'headWidth',
  'jawSquareness',
  'earScale',
  'earTilt',
  'earSpacing',
  'eyeSpacing',
  'bodyChubbiness',
  'legLengthScale',
  'tailLengthScale',
] as const;

function resetRigShape(): void {
  const raw = skin as unknown as Record<string, unknown>;
  for (const key of RIG_SHAPE_KEYS) delete raw[key];
}

rigStudio = createRigStudio({
  engine,
  canvas,
  frame,
  getSkin: () => skin,
  getPartTextures: () => currentPartTextureState(),
  onChange: (patch) => {
    Object.assign(skin, patch);
    applySkin();
  },
  onCommit: () => {
    pushHistory();
    syncHistory();
  },
  onReset: () => {
    resetRigShape();
    applySkin();
    pushHistory();
    syncHistory();
    toast('体型回到默认了');
  },
});

// Deep links let QA (and shared links) open a specific pet, tab, background or outfit.
const params = new URLSearchParams(window.location.search);
const presetParam = params.get('preset');
if (presetParam) {
  const preset = WORKSHOP_PRESETS.find((item) => item.slug === presetParam || item.id === presetParam);
  if (preset) {
    skin = cloneSkin(preset.skin);
    skin.id = 'custom-draft';
    skin.builtin = false;
    skin.name = preset.title;
    nameInput.value = preset.title;
    if (preset.author) authorInput.value = preset.author;
  }
}
const tabParam = params.get('tab');
if (tabParam && TABS.some((tab) => tab.id === tabParam)) {
  currentTab = tabParam;
}
// 分享出去的 #/gallery 这类深链，首次打开也要落到对应页
const hashView = window.location.hash.replace(/^#\/?/, '');
if (hashView && TABS.some((tab) => tab.id === hashView)) {
  currentTab = hashView;
}
const accParam = params.get('acc');
if (accParam) {
  for (const id of accParam.split(',')) {
    const entry = ACCESSORIES.find((item) => item.id === id.trim());
    if (entry) accessoriesLayer.add(entry);
  }
  worn = accessoriesLayer.getItems();
}
const bgParam = params.get('bg');
if (bgParam) {
  frame.className = `ws-canvas-frame bg-${bgParam}`;
  for (const chip of Array.from(document.querySelectorAll<HTMLButtonElement>('.ws-chip'))) {
    chip.classList.toggle('active', chip.dataset.bg === bgParam);
  }
}
const tailParam = params.get('tail');
if (tailParam === 'default' || tailParam === 'curl' || tailParam === 'plume' || tailParam === 'stub') {
  skin.tailShape = tailParam;
}
const tailLenParam = params.get('taillen');
if (tailLenParam) {
  const tailLen = Number.parseFloat(tailLenParam);
  if (Number.isFinite(tailLen)) skin.tailLengthScale = Math.max(0.6, Math.min(1.4, tailLen));
}

history = [snapshotState()];
cursor = 0;
syncCounts();
syncHistory();
applySkin();
engine.setDeskSkin(keyboardSkin, keyboardSkin, false);
void hydrateCustomAccessories();
revealGroupFor(currentTab);
renderPanel();
syncLangBtn();
initLangDom();
syncHistory();
engine.start();
requestAnimationFrame(() => engine.resize());
maybeStartWorkshopTour();
if (params.get('render') === '3d') void setRenderMode('3d');
window.addEventListener('beforeunload', () => {
  stageObserver.disconnect();
  accessoriesLayer?.destroy();
  rigStudio?.destroy();
  disposeCatThumbs();
  engine3d?.dispose();
  engine.stop();
});
