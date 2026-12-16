import './workshop.css';

import { KeyShibaEngine, type PartTextureState } from './catEngine';
import type { AccessoryScreenPoint, KeyShibaEngine3D } from './catEngine3d';
import { DEFAULT_BUILTIN_CATS, type CatSkinConfig, type CatStickerAnchor } from './catSkins';
import { ACCESSORIES, type AccessoryEntry } from './accessoryCatalog';
import { COMMUNITY_ACCESSORIES } from './communityAccessories';
import { COMMUNITY_DESKS } from './communityDesks';
import { forgetSticker, registerStickerPng, stickerEntry } from './accessoryArt';
import { makeAccessoryFromFile } from './accessoryMaker';
import {
  ACCESSORY_OFFSET_LIMIT,
  buildKspet,
  oversizedPartTextureKeys,
  parseKspet,
  serializeKspet,
  type KspetFile,
  type PetAccessory,
} from './kspet';
import { kurocatToSkin, resolveKurocat, validateKurocat, type KurocatRaw } from './kurocatSpec';
import { WORKSHOP_PRESETS } from './workshopPresets';
import { COMMUNITY_PRESETS } from './communityIndex';
import { AccessoryLayer, type AccessoryScreenAdapter } from './workshopAccessories';
import { createActionTrial } from './workshopActions';
import { DESK_LIGHTING_EFFECTS, DEFAULT_LIGHTING_COLOR, DESK_SKIN_ORDER, DESK_STANDEE_FRAMES, deskSkins, normalizeDeskSkinId, type DeskKeyboardShape, type DeskLighting, type DeskLightingEffect, type DeskMatMotif, type DeskMouseShape, type DeskSkinId, type DeskStandeeFrame } from './deskSkins';
import { primeDeskArt } from './deskMatMotifs';
import { cutWhiteBackground } from './imageCutout';
import { disposeCatThumbs, observeCatThumb, requestCatThumb, waitStickerImages } from './workshopCards';
import { drawDeskLookThumb, drawDeskSkinThumb } from './skinSetThumb';
import {
  KEYBOARD_SHAPES,
  MAT_MOTIFS,
  MOUSE_SHAPES,
  REFERENCE_LOOK,
  loadCustomDesks,
  makeCustomDeskId,
  randomDeskLook,
  registerCustomDesk,
  sanitizeLook,
  saveCustomDesks,
  setCatDeskSkin,
  unregisterCustomDesk,
  type CustomDeskRecord,
  type DeskLook,
} from './customDeskSkins';
import { clearSkinSetBaseLook } from './petOutfits';
import { confirmAction } from './workshopConfirm';
import { askSubmissionInfo } from './workshopSubmissionForm';
import { createPaintStudio } from './workshopPaint';
import { createPhotoStudio, type PhotoApplyPayload } from './workshopPhoto';
import { buildSkinFromDetection } from './catDetect/toSkin';
import { createExplodeStudio } from './workshopExplode';
import { lookSignature } from './partLook';
import {
  addSubmission,
  deleteCustomAccessory,
  deleteSubmission,
  listCustomAccessories,
  listSubmissions,
  saveCustomAccessory,
  type SubmissionKind,
  type SubmissionRecord,
} from './workshopSubmissions';
import { createRigStudio, type RigStudio } from './workshopRig';
import { maybeStartWorkshopTour, startWorkshopTour } from './workshopTour';
import { buildMcpPrompt, buildStoryTemplate, deriveDetails } from './tryonCards';
import { getLang, initLangDom, onLangChange, toggleLang, translateDom, tr } from './workshopI18n';
import { buildAccessorySubmissionPack, buildDeskSubmissionPack, buildSubmissionPack } from './workshopPack';

type SkinKey = keyof CatSkinConfig;

interface SegOption {
  value: string;
  label: string;
}

type Field =
  | { kind: 'color'; key: SkinKey; label: string; follow?: SkinKey[] }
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
          { kind: 'color', key: 'eyeColorTop', label: '左眼瞳色上' },
          { kind: 'color', key: 'eyeColorBottom', label: '左眼瞳色下' },
          { kind: 'color', key: 'rightEyeColorTop', label: '右眼瞳色上', follow: ['eyeColorTop'] },
          {
            kind: 'color',
            key: 'rightEyeColorBottom',
            label: '右眼瞳色下',
            follow: ['eyeColorBottom', 'eyeColorTop'],
          },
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
  { id: 'mine', label: '我的投稿', build: () => [] },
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

const engine = new KeyShibaEngine(canvas, {
  embedded: true,
  allowDeepSleepFreeze: false,
  stablePreview: true,
});

type RenderMode = '2d' | '3d';
let renderMode: RenderMode = '2d';
let engine3d: KeyShibaEngine3D | null = null;
let engine3dLoading = false;

let skin: CatSkinConfig = cloneSkin(DEFAULT_SKIN);
let worn: PetAccessory[] = [];

/** 工坊预览专用：让腮红颜色改动立刻可见；不写回皮肤，也不进入导出/投稿数据。 */
function previewSkin(): CatSkinConfig {
  return skin.blushAlways ? skin : { ...skin, blushAlways: true };
}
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
// 投稿简介不止「投稿包」页会用到（动作试玩分享、顶栏投稿都读它），单独存一份状态，避免依赖随时会被重建的 textarea。
let submissionDescription = '';

// 自捏键鼠在启动时先注册，下面的 localStorage 恢复才能命中自定义 id。
let customDeskRecords = loadCustomDesks();
for (const record of customDeskRecords) registerCustomDesk(record);
// 社区审核通过的键鼠：注册成运行时皮肤，广场里可换、不可删（不写 localStorage）。
for (const desk of COMMUNITY_DESKS) {
  registerCustomDesk({ id: desk.id, name: desk.name, look: desk.look, createdAt: desk.createdAt });
}
/** 自捏编辑器待保存的配色/图案：面板切标签会重建 DOM，编辑态提到模块级才不会丢。 */
let draftDeskLook: DeskLook | null = null;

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
/** 社区配饰 id 集合：广场卡片据此加「社区投稿」标。 */
const COMMUNITY_ACCESSORY_IDS = new Set(COMMUNITY_ACCESSORIES.map((entry) => entry.id));
let customAccGrid: HTMLDivElement | null = null;

// —— 当前猫草稿（localStorage）——
// 把整只猫的轻量状态存在本机，刷新/关闭页面后能接着捏；手绘贴图仍在 IndexedDB 工程里，两者互补。
const DRAFT_KEY = 'keyshiba.workshop.draft';
interface WorkshopDraft {
  skin: CatSkinConfig;
  worn: PetAccessory[];
  name: string;
  author: string;
  description: string;
  keyboard: string;
  bg: string;
  activePresetSlug: string | null;
  savedAt: number;
}
/** 草稿或深链已经定好了 skin，画板 IndexedDB 里的旧 skin 不得再覆盖它。 */
let externalSkinSet = false;
let draftSaveTimer = 0;
/** 本标签页最近一次写草稿的时间；别让旧标签页把另一个标签页更新的草稿盖回去。 */
let lastDraftWriteAt = 0;
/** 本标签页是否有尚未落盘的编辑；关页时只有脏数据才 force 写，避免空写盖掉别的新鲜草稿。 */
let draftDirty = false;
try {
  const existing = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null') as WorkshopDraft | null;
  if (existing && typeof existing.savedAt === 'number') lastDraftWriteAt = existing.savedAt;
} catch {
  // 隐私模式读不到，按 0 处理
}

function currentBg(): string {
  const match = /bg-([a-z]+)/.exec(frame.className);
  return match?.[1] ?? 'cream';
}

function saveDraft(force = false): void {
  try {
    const draft: WorkshopDraft = {
      skin,
      worn,
      name: nameInput.value,
      author: authorInput.value,
      description: submissionDescription,
      keyboard: keyboardSkin,
      bg: currentBg(),
      activePresetSlug,
      savedAt: Date.now(),
    };
    if (!force) {
      // 发现另一个标签页写入了更新的草稿：本页状态已旧，跳过这次落盘，避免把新稿盖掉。
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const existing = JSON.parse(raw) as WorkshopDraft | null;
        if (existing && typeof existing.savedAt === 'number' && existing.savedAt > lastDraftWriteAt) {
          // 基线跟上：否则本页后续所有非 force 保存都会被永久跳过，直到关页才落盘。
          lastDraftWriteAt = existing.savedAt;
          return;
        }
      }
    }
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    lastDraftWriteAt = draft.savedAt;
    draftDirty = false;
  } catch {
    // 隐私模式 / 配额不足时忽略，不影响编辑
  }
}

function scheduleDraftSave(): void {
  draftDirty = true;
  window.clearTimeout(draftSaveTimer);
  draftSaveTimer = window.setTimeout(saveDraft, 250);
}

function restoreDraft(): boolean {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return false;
    const draft = JSON.parse(raw) as WorkshopDraft;
    if (!draft || typeof draft.skin !== 'object' || !draft.skin) return false;
    skin = { ...cloneSkin(draft.skin), id: 'custom-draft', builtin: false };
    if (typeof draft.name === 'string') nameInput.value = draft.name;
    if (typeof draft.author === 'string') authorInput.value = draft.author;
    if (typeof draft.description === 'string') submissionDescription = draft.description.slice(0, 180);
    if ('activePresetSlug' in draft) activePresetSlug = typeof draft.activePresetSlug === 'string' ? draft.activePresetSlug : null;
    if (typeof draft.keyboard === 'string') keyboardSkin = normalizeDeskSkinId(draft.keyboard);
    if (typeof draft.bg === 'string') {
      frame.className = `ws-canvas-frame bg-${draft.bg}`;
      for (const chip of Array.from(document.querySelectorAll<HTMLButtonElement>('.ws-chip'))) {
        chip.classList.toggle('active', chip.dataset.bg === draft.bg);
      }
    }
    if (Array.isArray(draft.worn)) {
      worn = draft.worn;
      accessoriesLayer?.set(worn);
    }
    externalSkinSet = true;
    return true;
  } catch {
    return false;
  }
}

let paintStarted = false;
let paintStartPromise: Promise<void> = Promise.resolve();
/** 画板 start()（含 restoreProject）是否已 settle；换猫时必须等它结束再 resetAll，否则旧猫图层会被灌回来。 */
let paintStartSettled = false;
/** 换猫时画板还没启动：标记下次启动时先清掉持久化的旧猫工程。 */
let pendingPaintClean = false;
let bakedLookSig = '';
let rigStudio: RigStudio | null = null;
const paintStudio = createPaintStudio({
  getSkin: () => skin,
  toast: (message) => toast(message),
  onRestoreSkin: (saved) => {
    // 草稿/深链已定好 skin 时，IndexedDB 工程里的旧 skin 不得覆盖它（仅恢复画板贴图即可）。
    if (externalSkinSet) return;
    skin = { ...cloneSkin(saved as unknown as CatSkinConfig), id: 'custom-draft', builtin: false };
    if (skin.name) nameInput.value = skin.name;
    applySkin();
    pushHistory();
    syncHistory();
  },
});
// 让画板 IndexedDB 工程同时记住当前 skin，重开时 onRestoreSkin 才能还原毛色/体型。
paintStudio.engine.setSkinGetter(() => skin as unknown as Record<string, unknown>);
paintHost.appendChild(paintStudio.root);

const explodeHost = $<HTMLDivElement>('#ws-explode-host');
const explodeStudio = createExplodeStudio({
  engine: paintStudio.engine,
  getSkin: () => skin,
  toast: (message) => toast(message),
  onPick: (key) => {
    ensurePaintStarted();
    paintStudio.selectPart(key);
    setSidebarOpen(false);
    // 统一走 switchView：同步 hash / 导航高亮 / 撤销栈，别只改 currentTab（问题 18）。
    switchView('paint');
  },
});
explodeHost.appendChild(explodeStudio.root);

const photoStudio = createPhotoStudio({
  toast: (message) => toast(message),
  onApplyResult: (payload) => applyDetectionToSkin(payload),
  onRevert: revertPhotoApply,
});

/** 最近一次猫照应用在撤销栈中的位置（pushHistory 后的 cursor）；-1 表示没有或已被清除。 */
let photoApplyCursor = -1;

/**
 * 「清除」猫照面板：撤回本面板最近一次应用的皮肤。
 * 仅当应用之后用户没有做过其他修改（cursor 仍停在该次应用上）才自动撤回，
 * 否则不动预览、由面板提示「预览已被后续修改覆盖」。
 */
function revertPhotoApply(): boolean {
  if (photoApplyCursor <= 0 || cursor !== photoApplyCursor) return false;
  photoApplyCursor = -1;
  step(-1);
  return true;
}

/** 猫照检测结果 → 新皮肤：品种底板重建 + 叠加照片颜色，swapPet 清旧画板工程，一步可撤销。 */
function applyDetectionToSkin(payload: PhotoApplyPayload): void {
  const next = buildSkinFromDetection(payload.result, {
    name: skin.name,
    breedKey: payload.breedKey,
    roleOverride: payload.roleOverride,
  });
  swapPet(next, { keepName: true, keepKeyboard: true, keepBg: true });
  pushHistory();
  photoApplyCursor = cursor;
  applySkin();
  renderPanel();
}

/** 把当前猫（皮肤 + 饰品，不含手绘贴图）编成紧凑深链，别人打开看到的就是这只（问题 10）。 */
function encodePetParam(): string {
  const payload = JSON.stringify({
    n: nameInput.value.trim() || '我的小猫',
    a: authorInput.value.trim(),
    s: skin,
    // 自制饰品的 png 是内嵌 base64，会让链接爆炸；分享链只带 id 与变换参数。
    w: worn.map(({ png: _png, ...rest }) => rest),
    k: keyboardSkin,
    // 点赞种子随包走：?pet= 分支不再另外带 ?preset=，接收端靠它找到同一条广场预设。
    g: activePresetSlug,
  });
  try {
    // btoa 只认 Latin-1，先按 UTF-8 转码；再换成 URL 安全的 base64。
    const bytes = new TextEncoder().encode(payload);
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  } catch {
    return '';
  }
}

const actionTrial = createActionTrial({
  getSkin: () => skin,
  getPartTextures: () => currentPartTextureState(),
  getDeskSkin: () => keyboardSkin,
  getWorn: () => worn,
  getAuthor: () => authorInput.value.trim(),
  getShareUrl: () => {
    // 从干净的 base 构造，别继承地址栏里的 ?preset= / ?theme= / ?lang= 等旧参数：
    // 接收端 pet 与 preset 都会解析，残留的 preset 会盖掉分享的这只猫（问题 9）。
    // file:// 下 origin 是字符串 "null"，拿它当 base 会抛异常；改用当前完整地址再清掉参数。
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = `/${currentTab}`;
    const pet = encodePetParam();
    if (pet) url.searchParams.set('pet', pet);
    else if (activePresetSlug) url.searchParams.set('preset', activePresetSlug);
    return url.toString();
  },
  // 广场卡片不再展示点赞数（之前是哈希生成的假数字），试玩弹窗同步移除点赞按钮
  toast: (message) => toast(message),
});
$<HTMLButtonElement>('#btn-trial')?.addEventListener('click', () => actionTrial.open());
$<HTMLButtonElement>('#btn-explode')?.addEventListener('click', () => switchView('explode'));
$<HTMLButtonElement>('#btn-typing-demo')?.addEventListener('click', () => setTypingDemo(!typingDemoOn));

function ensurePaintStarted(): void {
  if (paintStarted) return;
  paintStarted = true;
  bakedLookSig = lookSignature(skin);
  // 换猫发生在画板启动前时，先清掉持久化的旧工程，别让 start() 把上一只猫的笔迹贴到新猫上（问题 1）
  const begin = pendingPaintClean
    ? paintStudio.engine.clearSavedProject().then(() => {
        pendingPaintClean = false;
        return paintStudio.start();
      })
    : paintStudio.start();
  paintStartSettled = false;
  paintStartPromise = begin
    .then(() => syncPartTextures())
    .finally(() => { paintStartSettled = true; });
}

interface ImportedTextureOptions {
  hideDefaultPupil?: boolean;
  hideDefaultNose?: boolean;
  hideDefaultMouth?: boolean;
}

/** 导入代次：连续导入多只猫时，过期任务即使异步完成也不得把贴图落进当前皮肤。 */
let textureImportSeq = 0;

/** 把一组部位贴图装进图层引擎，预览与画板都能接着改（.kspet 与 .kurocat 共用）。 */
async function applyPaintedTextures(
  textures: Record<string, string> | undefined,
  options?: ImportedTextureOptions,
): Promise<void> {
  if (!textures || !Object.keys(textures).length) return;
  const seq = ++textureImportSeq;
  ensurePaintStarted();
  await paintStartPromise;
  // 画板启动期间用户又换了猫：这次导入已过期，直接丢弃（工厂 promise 仍会 resolve，flush 不挂起）。
  if (seq !== textureImportSeq) return;
  paintStudio.engine.rasterizeFromSkin(skin);
  const loaded = await paintStudio.engine.loadPartTextures(textures);
  // 贴图解码期间又导入了新的一只：别让旧贴图落进新猫的图层栈。
  if (seq !== textureImportSeq) return;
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

/** 导入带手绘贴图的宠物：把贴图装进图层引擎，预览与画板都能接着改。 */
function applyImportedPetTextures(pet: KspetFile): Promise<void> {
  return applyPaintedTextures(pet.partTextures, pet.partTextureOptions);
}

// 导入贴图是异步的：刚导入就点保存/投稿时，导出必须等贴图装进引擎，否则会存成空画板（问题 18）。
let pendingTextureImport: Promise<void> = Promise.resolve();
/** 接收任务工厂而非已启动的 Promise：否则链只串行「等待」、不串行「执行」，两只猫会串图。 */
function trackTextureImport(task: () => Promise<void>): void {
  pendingTextureImport = pendingTextureImport.then(task, task).catch(() => undefined);
}
function flushTextureImport(): Promise<void> {
  return pendingTextureImport;
}

paintStudio.engine.onChange(() => {
  syncPartTextures();
  // 像素栈变化后同步顶栏撤销/重做可用状态（问题 3、5）
  if (isPixelTab()) syncHistory();
});

type WorkshopTheme = 'cream' | 'night' | 'mint';
const THEME_STORAGE_KEY = 'keyshiba.workshop.theme';

function applyWorkshopTheme(theme: WorkshopTheme, persist = true): void {
  if (theme === 'cream') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  if (persist) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // 隐私模式下写不了 localStorage，本次会话照样生效
    }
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
  mine: '我的投稿',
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
  photo: '本地 AI 识图 · 照片生成皮肤',
  explode: '拆成 12 块 · 点哪改哪',
  rig: '拖点调比例 · 转头三视图',
  gallery: '社区作品 · 点开即用',
  mine: '仅本机可见',
  keyboards: '键帽配色 · 搜索筛选 · 点一下换上',
  accessories: '四个挂点 · 点戴再点取',
  preset: '内置角色 · 一键换装',
  pack: '打包当前这只 · 生成可分享的 .zip',
};

function isPlazaView(tab: string): boolean {
  return tab === 'gallery' || tab === 'accessories' || tab === 'preset' || tab === 'keyboards';
}

/** 侧栏滑动光带：跟随当前项，切换视图/折叠分组时重新定位。 */
let navIndicator: HTMLElement | null = null;

function positionNavIndicator(): void {
  const nav = document.querySelector<HTMLElement>('.ws-sidebar-nav');
  if (!nav) return;
  let indicator = navIndicator;
  if (!indicator || !indicator.isConnected) {
    indicator = document.createElement('span');
    indicator.className = 'ws-nav-indicator';
    indicator.setAttribute('aria-hidden', 'true');
    nav.prepend(indicator);
    navIndicator = indicator;
  }
  const active = nav.querySelector<HTMLElement>('.ws-nav-item.active');
  if (!active) {
    indicator.style.opacity = '0';
    return;
  }
  const navBox = nav.getBoundingClientRect();
  const itemBox = active.getBoundingClientRect();
  if (!itemBox.height) {
    indicator.style.opacity = '0';
    return;
  }
  indicator.style.opacity = '1';
  indicator.style.height = `${itemBox.height}px`;
  indicator.style.transform = `translateY(${itemBox.top - navBox.top + nav.scrollTop}px)`;
}

window.addEventListener('resize', positionNavIndicator);

function syncViewChrome(): void {
  wsMain.classList.toggle('is-plaza', isPlazaView(currentTab));
  wsMain.classList.toggle('is-paint', currentTab === 'paint');
  wsMain.classList.toggle('is-explode', currentTab === 'explode');
  panelTitle.textContent = tr(TAB_LABELS[currentTab] ?? '调整小猫');
  panelSub.textContent = tr(TAB_SUBS[currentTab] ?? '');
  for (const item of Array.from(document.querySelectorAll<HTMLButtonElement>('.ws-nav-item[data-view]'))) {
    item.classList.toggle('active', item.dataset.view === currentTab);
  }
  positionNavIndicator();
}

function setSidebarOpen(open: boolean): void {
  document.querySelector('.studio-shell')?.classList.toggle('is-sidebar-open', open);
  if (sidebarBackdrop) sidebarBackdrop.hidden = !open;
  sidebarToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
}

/** 内置模板数量（与模板页渲染时跳过的项保持一致）。 */
function builtinTemplateCount(): number {
  return DEFAULT_BUILTIN_CATS.filter(
    (cat) => cat.id !== 'dafeiyu' && cat.morphology !== 'dog',
  ).length;
}

/** 饰品总数 = 图鉴内置 + 社区投稿 + 本机自制，三个广场页签与侧栏共用同一个口径。 */
function totalAccessories(): number {
  return ACCESSORIES.length + COMMUNITY_ACCESSORIES.length + customAccessories.length;
}

/** 键鼠总数 = 内置套 + 社区投稿 + 本机自捏。 */
function totalKeyboards(): number {
  return DESK_SKIN_ORDER.length + customDeskRecords.length + COMMUNITY_DESKS.length;
}

function syncCounts(): void {
  const presetCount = WORKSHOP_PRESETS.length + COMMUNITY_PRESETS.length;
  const accessoryCount = totalAccessories();
  const templateCount = builtinTemplateCount();
  const apply = (id: string, value: number): void => {
    const node = document.querySelector<HTMLElement>(`#${id}`);
    if (node) node.textContent = String(value);
  };
  apply('nav-count-gallery', presetCount);
  apply('nav-count-accessories', accessoryCount);
  apply('nav-count-preset', templateCount);
  apply('nav-count-keyboards', totalKeyboards());
  apply('stat-preset', presetCount);
  apply('stat-accessories', accessoryCount);
  apply('stat-preset-template', templateCount);
}

/** 换猫/重置时把画板、名牌、键盘、背景一起清干净，避免旧猫手绘/名字带到新猫（问题 2、3）。 */
function swapPet(next: CatSkinConfig, opts: { keepName?: boolean; keepKeyboard?: boolean; keepBg?: boolean } = {}): void {
  // 显式换猫即作废旧导入任务：异步解码完成后不得再把 A 的五官/贴图写进 B（问题 1）。
  textureImportSeq += 1;
  skin = next;
  // 换猫已明确指定猫：画板 IndexedDB 里恢复的旧 skin 不得再覆盖它（问题 3）。
  externalSkinSet = true;
  activePresetSlug = null;
  if (!opts.keepName) {
    nameInput.value = next.name || '';
    authorInput.value = '';
    submissionDescription = '';
  }
  if (!opts.keepKeyboard) {
    keyboardSkin = 'classic';
    engine.setDeskSkin(keyboardSkin, keyboardSkin, true);
    engine3d?.setDeskSkin(keyboardSkin, keyboardSkin, true);
    try { localStorage.setItem(KEYBOARD_KEY, keyboardSkin); } catch { /* 隐私模式 */ }
  }
  if (!opts.keepBg) {
    // 保留 is-3d：换猫/重置不该让 2D 饰品层盖回 3D 画面（问题 3）
    frame.className = `ws-canvas-frame bg-cream${renderMode === '3d' ? ' is-3d' : ''}`;
    for (const chip of Array.from(document.querySelectorAll<HTMLButtonElement>('.ws-chip'))) {
      chip.classList.toggle('active', chip.dataset.bg === 'cream');
    }
  }
  // 画板启动过就直接 resetAll；但 start() 里的 restoreProject 是异步的，没 settle 就 reset
  // 会被随后恢复的旧工程盖回去，所以先等它结束。没启动过则标记下次启动时清持久化工程。
  bakedLookSig = '';
  if (paintStarted) {
    if (paintStartSettled) paintStudio.engine.resetAll(skin);
    else void paintStartPromise.then(() => paintStudio.engine.resetAll(skin));
  } else pendingPaintClean = true;
}

function applySkin(): void {
  const preview = previewSkin();
  engine.setCatAppearance('black', preview);
  engine3d?.setCatSkin({ ...preview, accessories: worn });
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

// 3D 编辑层：按帧缓存饰品投影，避免每帧每个饰品都重算镜头矩阵。
let accessoryScreenCache: AccessoryScreenPoint[] = [];
let accessoryScreenCacheAt = -1;
function accessoryPoints(): AccessoryScreenPoint[] {
  if (!engine3d) return [];
  const now = performance.now();
  if (now - accessoryScreenCacheAt > 28) {
    accessoryScreenCache = engine3d.getAccessoryScreenPoints();
    accessoryScreenCacheAt = now;
  }
  return accessoryScreenCache;
}
const accessoryScreenAdapter: AccessoryScreenAdapter = {
  pointFor: (item) => {
    const point = accessoryPoints().find((candidate) => candidate.id === item.id);
    return point ? { x: point.x, y: point.y, pxPerLogical: point.pxPerLogical } : null;
  },
};

function paintRenderMode(mode: RenderMode): void {
  renderMode = mode;
  for (const btn of Array.from(document.querySelectorAll<HTMLButtonElement>('.ws-render-btn'))) {
    btn.classList.toggle('active', btn.dataset.render === mode);
  }
  frame.classList.toggle('is-3d', mode === '3d');
  canvas.hidden = mode === '3d';
  canvas3d.hidden = mode !== '3d';
  // 3D 下饰品由 WebGL 精灵绘制，DOM 层投影到精灵位置，只提供选中框与拖拽手柄。
  accessoriesLayer?.setScreenAdapter(mode === '3d' ? accessoryScreenAdapter : null);
  updateStageSize();
}

async function ensureEngine3d(): Promise<KeyShibaEngine3D | null> {
  if (engine3d) return engine3d;
  if (engine3dLoading) return null;
  engine3dLoading = true;
  try {
    const mod = await import('./catEngine3d');
    const next = new mod.KeyShibaEngine3D(canvas3d, { embedded: true, stablePreview: true });
    next.setCatSkin({ ...previewSkin(), accessories: worn });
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
  // 演示中切换引擎：先松开旧引擎上按下的键，切换完成后再续上，避免键帽卡住。
  const resumeDemo = typingDemoOn;
  if (resumeDemo) stopTypingDemo();
  paintRenderMode(mode);
  if (mode === '3d') {
    const next = await ensureEngine3d();
    if (!next) {
      paintRenderMode('2d');
      toast('3D 预览没启动起来，先用 2D 继续捏');
      if (resumeDemo) startTypingDemo();
      return;
    }
    if (renderMode !== '3d') return;
    requestAnimationFrame(() => {
      next.resize();
      next.start();
      if (resumeDemo) startTypingDemo();
    });
    return;
  }
  engine3d?.stop();
  requestAnimationFrame(() => {
    engine.resize();
    if (resumeDemo) startTypingDemo();
  });
}

// ---------- 演示打字：让预览引擎自动敲键盘，展示按键下沉/高亮/气泡与灯光动效 ----------
// 参考 theaterMain 的定时循环：只驱动引擎内部按键动画，不派发任何 DOM/系统键盘事件。
const DEMO_TYPE_VKS = [0x41, 0x53, 0x44, 0x46, 0x47, 0x4a, 0x4b, 0x4c, 0x20, 0x0d, 0x31, 0x32, 0x33, 0x08];
let typingDemoOn = false;
let typingDemoTimer = 0;
let typingDemoGeneration = 0;
let typingDemoReleaseTimers: number[] = [];

function stopTypingDemo(): void {
  typingDemoGeneration += 1;
  if (typingDemoTimer) window.clearTimeout(typingDemoTimer);
  typingDemoTimer = 0;
  for (const id of typingDemoReleaseTimers) window.clearTimeout(id);
  typingDemoReleaseTimers = [];
  // 立即松开所有演示按下的键，避免停手后键帽卡在按下状态。
  for (const vk of DEMO_TYPE_VKS) {
    try {
      engine.onKeyUp(vk);
      engine3d?.onKeyUp(vk);
    } catch {
      /* 忽略：引擎可能尚未初始化到可接收按键的状态 */
    }
  }
}

function scheduleTypingDemoTick(generation: number, index: number): void {
  typingDemoTimer = window.setTimeout(() => {
    if (!typingDemoOn || generation !== typingDemoGeneration) return;
    const vk = DEMO_TYPE_VKS[index % DEMO_TYPE_VKS.length];
    try {
      if (renderMode === '3d' && engine3d) engine3d.onKeyDown(vk, false);
      else engine.onKeyDown(vk, false);
    } catch {
      /* 忽略单次失败，下一拍继续 */
    }
    const releaseId = window.setTimeout(() => {
      try {
        if (renderMode === '3d' && engine3d) engine3d.onKeyUp(vk);
        else engine.onKeyUp(vk);
      } catch {
        /* 忽略 */
      }
    }, 70);
    typingDemoReleaseTimers.push(releaseId);
    if (typingDemoReleaseTimers.length > 32) {
      window.clearTimeout(typingDemoReleaseTimers.shift() as number);
    }
    scheduleTypingDemoTick(generation, index + 1);
  }, 105 + Math.random() * 70);
}

function startTypingDemo(): void {
  stopTypingDemo();
  typingDemoOn = true;
  const generation = typingDemoGeneration;
  scheduleTypingDemoTick(generation, 0);
}

function setTypingDemo(on: boolean): void {
  if (on === typingDemoOn) return;
  typingDemoOn = on;
  if (!on) {
    stopTypingDemo();
  } else {
    startTypingDemo();
  }
  const btn = document.querySelector<HTMLButtonElement>('#btn-typing-demo');
  const label = document.querySelector<HTMLElement>('#btn-typing-demo-label');
  btn?.classList.toggle('active', on);
  btn?.setAttribute('aria-pressed', on ? 'true' : 'false');
  if (label) label.textContent = on ? '停止演示' : '演示打字';
}

interface WorkshopSnapshot {
  skin: CatSkinConfig;
  worn: PetAccessory[];
  name: string;
  author: string;
  activePresetSlug: string | null;
}

function snapshotState(): string {
  return JSON.stringify({
    skin,
    worn,
    name: nameInput.value,
    author: authorInput.value,
    activePresetSlug,
  } satisfies WorkshopSnapshot);
}

/** 画板/拆件用像素撤销栈，其它页用全局皮肤/饰品历史。 */
function isPixelTab(): boolean {
  return currentTab === 'paint' || currentTab === 'explode';
}

function syncHistory(): void {
  if (isPixelTab() && paintStarted) {
    undoBtn.disabled = !paintStudio.engine.canUndo();
    redoBtn.disabled = !paintStudio.engine.canRedo();
    return;
  }
  undoBtn.disabled = cursor <= 0;
  redoBtn.disabled = cursor >= history.length - 1;
}

/** 撤销/重做按钮与 Ctrl+Z 的统一入口：按当前页分流到对应历史栈。 */
function undoActive(): void {
  if (isPixelTab() && paintStarted) {
    const changed = paintStudio.engine.undo();
    if (changed) {
      paintStudio.refresh();
      explodeStudio.refresh();
    }
    return;
  }
  step(-1);
}
function redoActive(): void {
  if (isPixelTab() && paintStarted) {
    const changed = paintStudio.engine.redo();
    if (changed) {
      paintStudio.refresh();
      explodeStudio.refresh();
    }
    return;
  }
  step(1);
}

function pushHistory(): void {
  const snap = snapshotState();
  if (snap === history[cursor]) return;
  history = history.slice(0, cursor + 1);
  history.push(snap);
  cursor = history.length - 1;
  syncHistory();
  scheduleDraftSave();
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
  // 投影缓存里的旧精灵位置会让 DOM 选中框滞后，重建后立刻作废。
  accessoryScreenCacheAt = -1;
}

/** 拖拽过程中节流推 3D，让 WebGL 精灵跟着指针实时走；松手再由 onChange 提交历史。 */
let lastAccessory3dSyncAt = 0;
function syncAccessoriesTo3dLive(): void {
  if (renderMode !== '3d') return;
  const now = performance.now();
  if (now - lastAccessory3dSyncAt < 40) return;
  lastAccessory3dSyncAt = now;
  syncAccessoriesTo3d();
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
    translateDom(host);
    return;
  }
  const entry = stickerEntry(item.id);
  const title = document.createElement('div');
  title.className = 'ws-group-title';
  title.textContent = `调一调 · ${entry?.title ?? item.title ?? '饰品'}`;
  host.appendChild(title);

  const offsetBounds = accessoriesLayer?.getOffsetBounds(item.id) ?? null;

  if (renderMode === '3d') {
    const note = document.createElement('span');
    note.className = 'ws-hint';
    note.textContent = '3D 里拖饰品本体移动、拖空白处转视角；下面滑杆可精确调整。';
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
    {
      key: 'offsetX',
      label: '左右',
      min: offsetBounds ? Math.floor(offsetBounds.minX) : -ACCESSORY_OFFSET_LIMIT,
      max: offsetBounds ? Math.ceil(offsetBounds.maxX) : ACCESSORY_OFFSET_LIMIT,
      step: 1,
      unit: '',
    },
    {
      key: 'offsetY',
      label: '上下',
      min: offsetBounds ? Math.floor(offsetBounds.minY) : -ACCESSORY_OFFSET_LIMIT,
      max: offsetBounds ? Math.ceil(offsetBounds.maxY) : ACCESSORY_OFFSET_LIMIT,
      step: 1,
      unit: '',
    },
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
  translateDom(host);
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

  if (tab.id === 'mine') {
    tabpanels.appendChild(buildMinePanel());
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
        swapPet(next);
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
const ACCESSORY_ISSUE_URL = `${COMMUNITY_REPO}/issues/new?template=submit-accessory.yml`;
const DESK_ISSUE_URL = `${COMMUNITY_REPO}/issues/new?template=submit-desk.yml`;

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

interface SubmissionIssueInfo {
  title: string;
  author: string;
  description: string;
  tags: string[];
  packFile: string;
}

function openSubmissionIssue(info: SubmissionIssueInfo): string {
  const params = new URLSearchParams({
    title: `[投稿] ${info.title}`,
    body: buildIssueBody(info),
  });
  const url = `${SUBMISSION_ISSUE_URL}&${params.toString()}`;
  openExternalUrl(url);
  return url;
}

/** 配饰 / 键鼠共用：换模板地址和标题前缀，正文结构一致。 */
function openTypedSubmissionIssue(baseUrl: string, prefix: string, info: SubmissionIssueInfo): string {
  const params = new URLSearchParams({
    title: `${prefix} ${info.title}`,
    body: buildIssueBody(info),
  });
  const url = `${baseUrl}&${params.toString()}`;
  openExternalUrl(url);
  return url;
}

function openAccessorySubmissionIssue(info: SubmissionIssueInfo): string {
  return openTypedSubmissionIssue(ACCESSORY_ISSUE_URL, '[投稿-配饰]', info);
}

function openDeskSubmissionIssue(info: SubmissionIssueInfo): string {
  return openTypedSubmissionIssue(DESK_ISSUE_URL, '[投稿-键鼠]', info);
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

/** 状态徽章的配色类；待审/通过/上架/关闭一眼可分。 */
const ISSUE_STATE_CLASS: Record<IssueReviewState, string> = {
  pending: 'is-pending',
  approved: 'is-approved',
  published: 'is-published',
  closed: 'is-closed',
  unknown: 'is-unknown',
};

/** 卡片徽章只放最短的结论，完整说明挂到 title 上，免得一行文字塞满卡片。 */
const ISSUE_STATE_SHORT: Record<IssueReviewState, string> = {
  pending: '审核中',
  approved: '已通过',
  published: '已上架',
  closed: '已关闭',
  unknown: '已提交',
};

/** 管理员暗号：?admin=keyshiba-admin 才显示「全部投稿」。前端校验，GitHub 数据本身公开。 */
const ADMIN_ACCESS_CODE = 'keyshiba-admin';
function isAdminMode(): boolean {
  return new URLSearchParams(window.location.search).get('admin') === ADMIN_ACCESS_CODE;
}

/** GitHub Issue 的真实审核态：优先看 label，再看 open/closed，和后台 workflow 完全一致。 */
function issueStateFromLabels(
  rawState: string | undefined,
  labels: Array<{ name?: string }> | undefined,
): IssueReviewState {
  const names = (labels ?? []).map((label) => String(label.name ?? ''));
  // 宠物用 submission:approved，配饰/键鼠用 submission:accessory:approved / submission:desk:approved。
  if (names.some((name) => /^submission:(?:[^:]+:)?published$/.test(name))) return 'published';
  if (names.some((name) => /^submission:(?:[^:]+:)?approved$/.test(name))) return 'approved';
  if (rawState === 'closed') return 'closed';
  return 'pending';
}

/** 按 Issue 标题/标签判断投稿类型，贴链接追踪时也能显示正确的卡片样式。 */
function issueKindFromMeta(title: string, labels: string[]): SubmissionKind {
  const text = `${title} ${labels.join(' ')}`;
  if (/配饰|accessory/i.test(text)) return 'accessory';
  if (/键鼠|键盘|desk|keyboard/i.test(text)) return 'desk';
  return 'skin';
}

/** 贴回链接时读取公开 Issue 的基本信息；读不到也能先建一条状态追踪。 */
async function fetchIssueMeta(issueUrl: string): Promise<{
  title?: string;
  author?: string;
  createdAt?: string;
  kind: SubmissionKind;
  labels: string[];
} | null> {
  const num = parseIssueNumber(issueUrl);
  if (!num) return null;
  try {
    const response = await fetch(`${COMMUNITY_API}/issues/${num}`, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (!response.ok) return null;
    const data = (await response.json()) as {
      title?: string;
      user?: { login?: string };
      created_at?: string;
      labels?: Array<{ name?: string }>;
    };
    const labels = (data.labels ?? []).map((label) => String(label.name ?? ''));
    return {
      title: typeof data.title === 'string' ? data.title : undefined,
      author: data.user?.login,
      createdAt: typeof data.created_at === 'string' ? data.created_at : undefined,
      kind: issueKindFromMeta(String(data.title ?? ''), labels),
      labels,
    };
  } catch {
    return null;
  }
}

/** 把用户贴进来的 GitHub Issue 链接统一成 canonical 格式，避免大小写/斜杠差异。 */
function canonicalIssueUrl(issueUrl: string): string | null {
  const match = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/issues\/(\d+)/i.exec(issueUrl.trim());
  return match ? `https://github.com/${match[1]}/${match[2]}/issues/${match[3]}` : null;
}

const issueStateCache = new Map<string, { at: number; state: IssueReviewState }>();
const ISSUE_STATE_TTL = 5 * 60 * 1000;

function parseIssueNumber(url: string): string | null {
  const match = /^https:\/\/github\.com\/[^/]+\/[^/]+\/issues\/(\d+)/i.exec(url.trim());
  return match ? match[1]! : null;
}

async function fetchIssueState(issueUrl: string, force = false): Promise<IssueReviewState> {
  const num = parseIssueNumber(issueUrl);
  if (!num) return 'unknown';
  const cached = issueStateCache.get(num);
  if (!force && cached && Date.now() - cached.at < ISSUE_STATE_TTL) return cached.state;
  try {
    const response = await fetch(`${COMMUNITY_API}/issues/${num}`, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (!response.ok) return 'unknown';
    const data = (await response.json()) as { state?: string; labels?: Array<{ name?: string }> };
    const state = issueStateFromLabels(data.state, data.labels);
    issueStateCache.set(num, { at: Date.now(), state });
    return state;
  } catch {
    // 断网、限流或跨域失败时退回通用文案，不影响本地投稿库。
    return 'unknown';
  }
}

interface AdminIssue {
  number: string;
  title: string;
  author: string;
  authorUrl: string;
  htmlUrl: string;
  createdAt: string;
  comments: number;
  state: IssueReviewState;
}

interface GithubIssueRow {
  number?: number;
  title?: string;
  html_url?: string;
  state?: string;
  created_at?: string;
  comments?: number;
  user?: { login?: string; html_url?: string };
  labels?: Array<{ name?: string }>;
  pull_request?: unknown;
}

/** 管理员视图：一次拉取 GitHub 公开 Issue 里所有投稿（含待审/通过/上架/关闭）。 */
async function fetchAdminIssues(): Promise<AdminIssue[]> {
  const response = await fetch(
    `${COMMUNITY_API}/issues?state=all&per_page=100&sort=created&direction=desc`,
    { headers: { Accept: 'application/vnd.github+json' } },
  );
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const rows = (await response.json()) as GithubIssueRow[];
  return rows
    .filter((row) => {
      if (row.pull_request) return false;
      if (String(row.title ?? '').startsWith('[投稿]')) return true;
      return (row.labels ?? []).some((label) => String(label.name ?? '').startsWith('submission:'));
    })
    .map((row) => ({
      number: String(row.number ?? ''),
      title: String(row.title ?? '').replace(/^\[投稿\]\s*/, ''),
      author: String(row.user?.login ?? '匿名'),
      authorUrl: typeof row.user?.html_url === 'string' ? row.user.html_url : '',
      htmlUrl: String(row.html_url ?? ''),
      createdAt: String(row.created_at ?? ''),
      comments: Number(row.comments ?? 0),
      state: issueStateFromLabels(row.state, row.labels),
    }));
}

/** 写入中文原文后立即扫一遍，让动态追加的状态文案在英文模式下也能翻译。 */
function setLocalizedText(element: HTMLElement, zh: string): void {
  element.textContent = zh;
  translateDom(element);
}

async function applyIssueStatus(
  statusEl: HTMLElement,
  issueUrl: string,
  force = false,
): Promise<IssueReviewState> {
  if (force) setLocalizedText(statusEl, '正在读取审核状态…');
  const state = await fetchIssueState(issueUrl, force);
  if (statusEl.isConnected) {
    statusEl.classList.remove(...Object.values(ISSUE_STATE_CLASS));
    statusEl.classList.add(ISSUE_STATE_CLASS[state]);
    setLocalizedText(statusEl, ISSUE_STATE_SHORT[state]);
    statusEl.title = ISSUE_STATE_TEXT[state];
    translateDom(statusEl);
  }
  return state;
}

function plazaDate(iso?: string): string {
  if (!iso) return '2026-12-06';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '2026-12-06';
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

async function downloadPresetKspet(preset: (typeof WORKSHOP_PRESETS)[number]): Promise<void> {
  try {
    const pet = buildKspet({
      name: preset.title,
      author: preset.author,
      skin: { ...preset.skin, id: preset.id, name: preset.title, builtin: false },
    });
    await downloadText(serializeKspet(pet), `${preset.slug || preset.id || 'preset'}.kspet`);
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
    await saveWorkshopBlob(blob, `${entry.slug || entry.id}.png`);
    toast(`「${entry.title}」PNG 已下载`);
  } catch {
    openExternalUrl(entry.sourceUrl);
    toast('已在新标签打开 PNG，可手动保存');
  }
}

function loadPreset(preset: (typeof WORKSHOP_PRESETS)[number]): void {
  const next = cloneSkin(preset.skin);
  next.id = 'custom-draft';
  next.name = preset.title;
  next.builtin = false;
  swapPet(next);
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
    ['preset', '模板', builtinTemplateCount()],
    ['accessories', '饰品广场', totalAccessories()],
    ['keyboards', '键盘广场', totalKeyboards()],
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
    const palette = document.createElement('span');
    palette.className = 'ws-card-palette';
    for (const color of preset.swatches) {
      const dot = document.createElement('i');
      dot.style.background = color;
      palette.appendChild(dot);
    }
    const badgeLeft = document.createElement('span');
    badgeLeft.className = 'ws-card-badge ws-card-badge-left';
    badgeLeft.textContent = isCommunity ? '社区投稿' : '2D / 3D';
    const badgeRight = document.createElement('span');
    badgeRight.className = 'ws-card-badge ws-card-badge-right';
    badgeRight.textContent = `有 ${preset.tags.length} 种搭配`;
    media.append(thumb, palette, badgeLeft, badgeRight);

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
    byline.append(author);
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
      void downloadPresetKspet(preset);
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
      // 内部按钮的 Enter/Space 只应该触发按钮自己，别冒泡成整卡换装（问题 11）
      if (event.target !== card) return;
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

  wrap.append(subbar, tools, tagRow, grid);
  applyFilter();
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
    scheduleDraftSave();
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

/** 图案解码完成后只重画对应卡片的缩略图；renderPanel 会重建整页 DOM，这里避免全局副作用。 */
function redrawCustomDeskCardThumb(record: CustomDeskRecord): void {
  for (const card of Array.from(document.querySelectorAll<HTMLElement>('.wk-custom-card'))) {
    if (card.dataset.id !== record.id) continue;
    const canvas = card.querySelector<HTMLCanvasElement>('canvas.wk-preview');
    if (canvas) drawDeskLookThumb(canvas, record.look);
  }
}

/** 导入 .kspet 时还原它携带的键鼠主题：内置皮肤直接用 id，自捏皮肤先重建记录再换上。 */
function applyDeskSkinFromPet(pet: KspetFile): void {
  const desk = pet.deskSkin;
  if (!desk?.id) return;
  // id 撞内置主题时优先保住全局内置皮肤，不能被文件里的 look 覆盖/注册成自捏款。
  if (desk.look && (DESK_SKIN_ORDER as readonly string[]).includes(desk.id)) {
    applyKeyboardSkin(normalizeDeskSkinId(desk.id), true);
    return;
  }
  if (desk.look) {
    // 自捏键鼠：按文件里的 look 重建本机记录，导入后仍能继续编辑与再次分享。
    const record: CustomDeskRecord = {
      id: desk.id,
      name: desk.name || '导入的键鼠配色',
      look: desk.look,
      createdAt: new Date().toISOString(),
    };
    const existing = customDeskRecords.findIndex((item) => item.id === record.id);
    if (existing >= 0) customDeskRecords[existing] = record;
    else customDeskRecords.unshift(record);
    registerCustomDesk(record);
    saveCustomDeskList();
    if (record.look.artImage) {
      const artImage = record.look.artImage;
      primeDeskArt(artImage, () => {
        engine.setDeskSkin(record.id, record.id, true);
        engine3d?.setDeskSkin(record.id, record.id, true);
        redrawCustomDeskCardThumb(record);
      });
    }
  }
  applyKeyboardSkin(normalizeDeskSkinId(desk.id), true);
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
    void confirmAction(`删除键鼠配色「${record.name}」？`).then((ok) => {
      if (!ok) return;
      unregisterCustomDesk(record.id);
      customDeskRecords = customDeskRecords.filter((item) => item.id !== record.id);
      saveCustomDeskList();
      if (keyboardSkin === record.id) applyKeyboardSkin('classic', false);
      syncCounts();
      renderPanel();
      toast(`已删除「${record.name}」`);
    });
  });
  card.addEventListener('click', applySkin);
  card.addEventListener('keydown', (event) => {
    if (event.target !== card) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      applySkin();
    }
  });
  return card;
}

/** 社区审核通过的键鼠卡片：可换上、不可删（数据随插件发布，不写本机存储）。 */
function createCommunityDeskCard(desk: (typeof COMMUNITY_DESKS)[number]): HTMLElement {
  const card = document.createElement('article');
  card.className = 'wk-card wk-community-card';
  card.dataset.id = desk.id;
  card.setAttribute('role', 'button');
  card.tabIndex = 0;
  card.setAttribute('aria-label', `换上社区键鼠「${desk.name}」`);

  const media = document.createElement('div');
  media.className = 'wk-media';
  if (desk.previewUrl) {
    const img = document.createElement('img');
    img.className = 'wk-preview';
    img.loading = 'lazy';
    img.alt = desk.name;
    img.src = desk.previewUrl;
    media.appendChild(img);
  } else {
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 220;
    canvas.className = 'wk-preview';
    drawDeskLookThumb(canvas, desk.look);
    media.appendChild(canvas);
  }

  const body = document.createElement('div');
  body.className = 'wk-body';
  const head = document.createElement('div');
  head.className = 'wk-head';
  const name = document.createElement('h3');
  name.className = 'wk-name';
  name.textContent = desk.name;
  const badge = document.createElement('span');
  badge.className = 'wk-badge';
  badge.textContent = '已换上';
  badge.hidden = desk.id !== keyboardSkin;
  head.append(name, badge);
  const byline = document.createElement('div');
  byline.className = 'wk-byline';
  byline.textContent = `制作：${desk.author} · 社区投稿`;
  const desc = document.createElement('p');
  desc.className = 'wk-desc';
  desc.textContent = desk.description;
  const tags = document.createElement('div');
  tags.className = 'ws-card-tags';
  for (const tag of desk.tags.slice(0, 3)) {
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
  apply.textContent = desk.id === keyboardSkin ? '已换上' : '换上这套';
  apply.disabled = desk.id === keyboardSkin;
  actions.append(apply);
  body.append(head, byline, desc, tags, actions);
  card.append(media, body);
  if (desk.id === keyboardSkin) card.classList.add('is-active');

  const applySkin = (): void => {
    applyKeyboardSkin(desk.id);
    toast(`键盘换成「${desk.name}」了`);
  };
  apply.addEventListener('click', (event) => {
    event.stopPropagation();
    applySkin();
  });
  card.addEventListener('click', applySkin);
  card.addEventListener('keydown', (event) => {
    if (event.target !== card) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      applySkin();
    }
  });
  return card;
}

type DeskColorKey = 'base' | 'deck' | 'key' | 'accent' | 'mouseBody' | 'mouseBorder' | 'wheel';

/** 读取上传的桌垫图案：压到最长边 1280、转 JPEG 控制体积，回传 data URL。 */
function readDeskArt(file: File, done: (dataUrl: string) => void): void {
  if (file.size > 8 * 1024 * 1024) {
    toast('图片太大了（上限 8 MB）');
    return;
  }
  const reader = new FileReader();
  reader.onerror = () => toast('读取图片失败');
  reader.onload = () => {
    const img = new Image();
    img.onerror = () => toast('这张图片没法解析');
    img.onload = () => {
      const longest = Math.max(img.naturalWidth, img.naturalHeight);
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const drawAt = (maxSide: number): void => {
        const scale = Math.min(1, maxSide / longest);
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      };
      // sanitizeLook 只收 <=1MB 的 data URL：导出时就地降质/缩边，别让存好的图案被静默丢掉。
      const attempts: Array<[number, number]> = [[0.82, 1280], [0.7, 1280], [0.6, 1024], [0.5, 1024], [0.4, 1024]];
      let dataUrl = '';
      let drawnAt = 0;
      for (const [quality, maxSide] of attempts) {
        if (maxSide !== drawnAt) { drawAt(maxSide); drawnAt = maxSide; }
        dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (dataUrl.length <= 1_000_000) break;
      }
      if (dataUrl.length > 1_000_000) {
        // 不回调 done：保留已有图案与旧 UI，别让一张超大新图把 A 清掉。
        toast('图片太大，已跳过桌垫图案');
        return;
      }
      done(dataUrl);
    };
    img.src = String(reader.result ?? '');
  };
  reader.readAsDataURL(file);
}

/**
 * 读取亚克力立牌图：最长边压到 300、自动去白底（四边泛洪抠图），
 * 导出透明底 PNG 并控制 <=512KB（sanitizeStandee 只收 PNG data URL）。
 */
function readStandeeArt(file: File, done: (dataUrl: string) => void): void {
  if (file.size > 8 * 1024 * 1024) {
    toast('图片太大了（上限 8 MB）');
    return;
  }
  const reader = new FileReader();
  reader.onerror = () => toast('读取图片失败');
  reader.onload = () => {
    const img = new Image();
    img.onerror = () => toast('这张图片没法解析');
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      const longest = Math.max(img.naturalWidth, img.naturalHeight);
      const scale = Math.min(1, 300 / longest);
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      // 与自制饰品同款异形抠图：只吃掉与边缘连通的近白像素，主体内的高光不受影响
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
      cutWhiteBackground(data);
      ctx.putImageData(data, 0, 0);
      let dataUrl = canvas.toDataURL('image/png');
      // 仍超限时按比例缩边重抠（PNG 无质量参数，只能缩尺寸）
      let maxSide = 300;
      for (let attempt = 0; attempt < 4 && dataUrl.length > 512 * 1024; attempt += 1) {
        maxSide = Math.round(maxSide * 0.78);
        const s = Math.min(1, maxSide / longest);
        canvas.width = Math.max(1, Math.round(img.naturalWidth * s));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * s));
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const retry = ctx.getImageData(0, 0, canvas.width, canvas.height);
        cutWhiteBackground(retry);
        ctx.putImageData(retry, 0, 0);
        dataUrl = canvas.toDataURL('image/png');
      }
      if (dataUrl.length > 512 * 1024) {
        toast('图片太复杂，立牌已跳过');
        return;
      }
      done(dataUrl);
    };
    img.src = String(reader.result ?? '');
  };
  reader.readAsDataURL(file);
}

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
  hint.textContent = '配色、键鼠形态、桌垫纹样、分体/腕托都能改，改一处预览立刻更新。';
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

  let look: DeskLook = sanitizeLook(draftDeskLook ?? REFERENCE_LOOK);
  const setLook = (next: DeskLook): void => {
    look = next;
    draftDeskLook = next;
  };
  const colorInputs = new Map<DeskColorKey, HTMLInputElement>();
  const refresh = (): void => drawDeskLookThumb(preview, look);

  // 预解码已保存的自上传图案，保证缩略图与桌垫能画出来
  for (const record of customDeskRecords) {
    if (record.look.artImage) primeDeskArt(record.look.artImage);
  }

  // —— 形态区：鼠标造型 / 桌垫纹样 / 分体 / 腕托 ——
  const shapeGroup = document.createElement('div');
  shapeGroup.className = 'ws-desk-editor-group';
  const shapeTitle = document.createElement('span');
  shapeTitle.className = 'ws-desk-editor-group-title';
  shapeTitle.textContent = '形态与配件';
  shapeGroup.appendChild(shapeTitle);

  const mouseShapeLabel = document.createElement('span');
  mouseShapeLabel.className = 'ws-desk-editor-sublabel';
  mouseShapeLabel.textContent = '鼠标造型';
  const shapeRow = document.createElement('div');
  shapeRow.className = 'ws-desk-editor-seg';
  const shapeButtons = new Map<DeskMouseShape, HTMLButtonElement>();
  const SHAPE_LABELS: Record<DeskMouseShape, string> = {
    oval: '经典椭圆',
    gift: '礼物盒',
    hongbao: '红包',
    basketball: '篮球',
    retroball: '复古球',
    onigiri: '饭团',
    cassette: '磁带',
    pumpkin: '南瓜',
  };
  for (const shape of MOUSE_SHAPES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ws-desk-editor-seg-btn';
    btn.textContent = SHAPE_LABELS[shape];
    btn.addEventListener('click', () => {
      setLook({ ...look, mouseShape: shape });
      for (const [key, other] of shapeButtons) other.classList.toggle('active', key === shape);
      refresh();
    });
    shapeButtons.set(shape, btn);
    shapeRow.appendChild(btn);
  }
  shapeGroup.append(mouseShapeLabel, shapeRow);

  // 键盘形态：改变外壳/键帽的轮廓（方糖/经典/圆润/复古/超薄），不是换配色。
  const kbShapeLabel = document.createElement('span');
  kbShapeLabel.className = 'ws-desk-editor-sublabel';
  kbShapeLabel.textContent = '键盘形态';
  const kbShapeRow = document.createElement('div');
  kbShapeRow.className = 'ws-desk-editor-seg';
  const kbShapeButtons = new Map<DeskKeyboardShape, HTMLButtonElement>();
  const KB_SHAPE_LABELS: Record<DeskKeyboardShape, string> = {
    classic: '经典',
    squircle: '方糖',
    rounded: '圆润',
    retro: '复古',
    low: '超薄',
  };
  for (const kbShape of KEYBOARD_SHAPES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ws-desk-editor-seg-btn';
    btn.textContent = KB_SHAPE_LABELS[kbShape];
    btn.addEventListener('click', () => {
      setLook({ ...look, keyboardShape: kbShape });
      for (const [key, other] of kbShapeButtons) other.classList.toggle('active', key === kbShape);
      refresh();
    });
    kbShapeButtons.set(kbShape, btn);
    kbShapeRow.appendChild(btn);
  }
  shapeGroup.append(kbShapeLabel, kbShapeRow);

  const motifLabel = document.createElement('span');
  motifLabel.className = 'ws-desk-editor-sublabel';
  motifLabel.textContent = '桌垫纹样';
  const motifRow = document.createElement('div');
  motifRow.className = 'ws-desk-editor-seg';
  const motifButtons = new Map<DeskMatMotif | 'none', HTMLButtonElement>();
  const MOTIF_LABELS: Record<DeskMatMotif | 'none', string> = {
    none: '无桌垫',
    snow: '落雪',
    clouds: '云朵',
    petals: '花瓣',
    hex: '蜂窝',
    dots: '圆点',
    bento: '便当',
    grid: '网格',
    deepsea: '深海',
    grape: '葡萄',
    spooky: '万圣',
  };
  for (const motif of (['none'] as (DeskMatMotif | 'none')[]).concat(MAT_MOTIFS)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ws-desk-editor-seg-btn';
    btn.textContent = MOTIF_LABELS[motif];
    btn.addEventListener('click', () => {
      setLook({ ...look, matMotif: motif });
      for (const [key, other] of motifButtons) other.classList.toggle('active', key === motif);
      refresh();
    });
    motifButtons.set(motif, btn);
    motifRow.appendChild(btn);
  }
  shapeGroup.append(motifLabel, motifRow);

  const baseRow = document.createElement('label');
  baseRow.className = 'ws-desk-editor-color';
  const baseText = document.createElement('span');
  baseText.textContent = '桌垫底色';
  const matBase = document.createElement('input');
  matBase.type = 'color';
  matBase.value = look.matBase;
  matBase.setAttribute('aria-label', '桌垫底色');
  matBase.addEventListener('input', () => {
    setLook({ ...look, matBase: matBase.value });
    refresh();
  });
  baseRow.append(matBase, baseText);

  const toggles = document.createElement('div');
  toggles.className = 'ws-desk-editor-toggles';
  const mkToggle = (label: string, key: 'split' | 'wristRest'): HTMLInputElement => {
    const wrap = document.createElement('label');
    wrap.className = 'ws-desk-editor-color ws-desk-editor-ink';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = look[key];
    input.setAttribute('aria-label', label);
    input.addEventListener('change', () => {
      setLook({ ...look, [key]: input.checked });
      refresh();
    });
    const text = document.createElement('span');
    text.textContent = label;
    wrap.append(input, text);
    toggles.appendChild(wrap);
    return input;
  };
  const splitInput = mkToggle('分体键盘', 'split');
  const wristInput = mkToggle('腕托', 'wristRest');
  shapeGroup.append(baseRow, toggles);
  controls.appendChild(shapeGroup);
  // —— 8 色配色：与形态区同样「小标题 + 缩进子项」的结构 ——
  const colorGroup = document.createElement('div');
  colorGroup.className = 'ws-desk-editor-group';
  const colorTitle = document.createElement('span');
  colorTitle.className = 'ws-desk-editor-group-title';
  colorTitle.textContent = '8 色配色';
  const colorGrid = document.createElement('div');
  colorGrid.className = 'ws-desk-editor-colors';
  colorGroup.append(colorTitle, colorGrid);
  controls.appendChild(colorGroup);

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
      setLook({ ...look, [field.key]: input.value });
      refresh();
    });
    colorInputs.set(field.key, input);
    label.append(input, text);
    colorGrid.appendChild(label);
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
    setLook({ ...look, darkText: ink.checked });
    refresh();
  });
  inkLabel.append(ink, inkText);
  colorGrid.appendChild(inkLabel);

  // —— 灯光效果：敲击发光 + 环境光效，随皮肤保存 / 导出 / 投稿 ——
  const lightGroup = document.createElement('div');
  lightGroup.className = 'ws-desk-editor-group';
  const lightTitle = document.createElement('span');
  lightTitle.className = 'ws-desk-editor-group-title';
  lightTitle.textContent = '灯光效果';
  lightGroup.appendChild(lightTitle);

  const lightRow = document.createElement('div');
  lightRow.className = 'ws-desk-editor-seg';
  const LIGHT_LABELS: Record<DeskLightingEffect, string> = {
    off: '关闭',
    press: '敲击亮起',
    rainbow: '彩虹打字机',
    aurora: '极光涟漪',
    leds: '暖光彩灯串',
    neon: '赛博霓虹',
    bubbles: '漂浮气泡',
    petals: '漂浮花瓣',
    burst: '粒子爆发',
  };
  const lightButtons = new Map<DeskLightingEffect, HTMLButtonElement>();
  const setLighting = (patch: Partial<DeskLighting>): void => {
    setLook({
      ...look,
      lighting: {
        effect: patch.effect ?? look.lighting?.effect ?? 'press',
        color: patch.color ?? look.lighting?.color ?? DEFAULT_LIGHTING_COLOR,
        intensity: patch.intensity ?? look.lighting?.intensity ?? 1,
      },
    });
  };
  for (const effect of DESK_LIGHTING_EFFECTS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ws-desk-editor-seg-btn';
    btn.textContent = LIGHT_LABELS[effect];
    btn.addEventListener('click', () => {
      setLighting({ effect });
      syncLightControls();
      refresh();
    });
    lightButtons.set(effect, btn);
    lightRow.appendChild(btn);
  }
  const lightTune = document.createElement('div');
  lightTune.className = 'ws-desk-editor-toggles';
  const lightColorLabel = document.createElement('label');
  lightColorLabel.className = 'ws-desk-editor-color';
  const lightColor = document.createElement('input');
  lightColor.type = 'color';
  lightColor.value = look.lighting?.color ?? DEFAULT_LIGHTING_COLOR;
  lightColor.setAttribute('aria-label', '灯光主色');
  lightColor.addEventListener('input', () => {
    setLighting({ color: lightColor.value });
    refresh();
  });
  const lightColorText = document.createElement('span');
  lightColorText.textContent = '灯光主色';
  lightColorLabel.append(lightColor, lightColorText);
  const intensityLabel = document.createElement('label');
  intensityLabel.className = 'ws-desk-editor-color ws-desk-editor-ink';
  const intensity = document.createElement('input');
  intensity.type = 'range';
  intensity.min = '0.2';
  intensity.max = '1.6';
  intensity.step = '0.05';
  intensity.value = String(look.lighting?.intensity ?? 1);
  intensity.setAttribute('aria-label', '灯光亮度');
  intensity.addEventListener('input', () => {
    setLighting({ intensity: Number(intensity.value) });
    refresh();
  });
  const intensityText = document.createElement('span');
  intensityText.textContent = '亮度';
  intensityLabel.append(intensity, intensityText);
  lightTune.append(lightColorLabel, intensityLabel);
  lightGroup.append(lightRow, lightTune);
  controls.appendChild(lightGroup);

  const syncLightControls = (): void => {
    const effect = look.lighting?.effect ?? 'off';
    for (const [key, btn] of lightButtons) btn.classList.toggle('active', key === effect);
    lightColor.value = look.lighting?.color ?? DEFAULT_LIGHTING_COLOR;
    intensity.value = String(look.lighting?.intensity ?? 1);
    const off = effect === 'off';
    lightColor.disabled = off;
    intensity.disabled = off;
  };

  // —— 自上传桌垫图案：醒目的拖拽/点击上传区 ——
  const artGroup = document.createElement('div');
  artGroup.className = 'ws-desk-editor-group';
  const artTitle = document.createElement('span');
  artTitle.className = 'ws-desk-editor-group-title';
  artTitle.textContent = '上传自己的图案（桌垫背景）';
  artGroup.appendChild(artTitle);

  const artDrop = document.createElement('button');
  artDrop.type = 'button';
  artDrop.className = 'ws-art-drop';
  artDrop.innerHTML = '<span class="ws-art-drop-ico">＋</span><span class="ws-art-drop-text"><span class="ws-art-drop-main">点击选择图片，或拖到这里</span><span class="ws-art-drop-sub">PNG / JPG / WEBP · 自动铺满桌垫，可随时清除</span></span>';
  const artInput = document.createElement('input');
  artInput.type = 'file';
  artInput.accept = 'image/png,image/jpeg,image/webp';
  artInput.hidden = true;
  const artClear = document.createElement('button');
  artClear.type = 'button';
  artClear.className = 'ws-btn ws-btn-ghost ws-art-clear';
  artClear.textContent = '清除图案';
  artClear.hidden = true;
  const setArt = (dataUrl: string | undefined): void => {
    setLook({ ...look, artImage: dataUrl });
    artClear.hidden = !dataUrl;
    artDrop.classList.toggle('has-art', Boolean(dataUrl));
    if (dataUrl) primeDeskArt(dataUrl, refresh);
    else refresh();
  };
  artDrop.addEventListener('click', () => artInput.click());
  artDrop.addEventListener('dragover', (event) => {
    event.preventDefault();
    artDrop.classList.add('is-over');
  });
  artDrop.addEventListener('dragleave', () => artDrop.classList.remove('is-over'));
  artDrop.addEventListener('drop', (event) => {
    event.preventDefault();
    artDrop.classList.remove('is-over');
    const file = event.dataTransfer?.files?.[0];
    if (file) readDeskArt(file, setArt);
  });
  artInput.addEventListener('change', () => {
    const file = artInput.files?.[0];
    artInput.value = '';
    if (file) readDeskArt(file, setArt);
  });
  artClear.addEventListener('click', () => setArt(undefined));
  artGroup.append(artDrop, artInput, artClear);
  controls.appendChild(artGroup);

  // —— 亚克力立牌：贴一张透明底 PNG 立在键盘左右角（自动去白底抠图） ——
  const standeeGroup = document.createElement('div');
  standeeGroup.className = 'ws-desk-editor-group';
  const standeeTitle = document.createElement('span');
  standeeTitle.className = 'ws-desk-editor-group-title';
  standeeTitle.textContent = '亚克力立牌';
  standeeGroup.appendChild(standeeTitle);

  const standeeDrop = document.createElement('button');
  standeeDrop.type = 'button';
  standeeDrop.className = 'ws-art-drop';
  standeeDrop.innerHTML = '<span class="ws-art-drop-ico">＋</span><span class="ws-art-drop-text"><span class="ws-art-drop-main">点击选择 PNG，或拖到这里</span><span class="ws-art-drop-sub">自动去白底抠图 · 立在键盘角落，可随时清除</span></span>';
  const standeeInput = document.createElement('input');
  standeeInput.type = 'file';
  standeeInput.accept = 'image/png,image/jpeg,image/webp';
  standeeInput.hidden = true;
  const standeeClear = document.createElement('button');
  standeeClear.type = 'button';
  standeeClear.className = 'ws-btn ws-btn-ghost ws-art-clear';
  standeeClear.textContent = '清除立牌';
  standeeClear.hidden = true;
  const setStandee = (image: string | undefined): void => {
    setLook({
      ...look,
      standee: image
        ? { image, frame: look.standee?.frame ?? 'none', side: look.standee?.side ?? 'right' }
        : undefined,
    });
    standeeClear.hidden = !image;
    standeeDrop.classList.toggle('has-art', Boolean(image));
    refresh();
  };
  standeeDrop.addEventListener('click', () => standeeInput.click());
  standeeDrop.addEventListener('dragover', (event) => {
    event.preventDefault();
    standeeDrop.classList.add('is-over');
  });
  standeeDrop.addEventListener('dragleave', () => standeeDrop.classList.remove('is-over'));
  standeeDrop.addEventListener('drop', (event) => {
    event.preventDefault();
    standeeDrop.classList.remove('is-over');
    const file = event.dataTransfer?.files?.[0];
    if (file) readStandeeArt(file, setStandee);
  });
  standeeInput.addEventListener('change', () => {
    const file = standeeInput.files?.[0];
    standeeInput.value = '';
    if (file) readStandeeArt(file, setStandee);
  });
  standeeClear.addEventListener('click', () => setStandee(undefined));

  const standeeFrameRow = document.createElement('div');
  standeeFrameRow.className = 'ws-desk-editor-seg';
  const STANDEE_FRAME_LABELS: Record<DeskStandeeFrame, string> = {
    none: '无框',
    round: '圆角框',
    heart: '爱心框',
    bubble: '气泡框',
    photo: '相片框',
  };
  const standeeFrameButtons = new Map<DeskStandeeFrame, HTMLButtonElement>();
  for (const frame of DESK_STANDEE_FRAMES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ws-desk-editor-seg-btn';
    btn.textContent = STANDEE_FRAME_LABELS[frame];
    btn.addEventListener('click', () => {
      if (!look.standee) return;
      setLook({ ...look, standee: { ...look.standee, frame } });
      syncStandeeControls();
      refresh();
    });
    standeeFrameButtons.set(frame, btn);
    standeeFrameRow.appendChild(btn);
  }
  const standeeSideRow = document.createElement('div');
  standeeSideRow.className = 'ws-desk-editor-seg';
  const standeeSideButtons = new Map<'left' | 'right', HTMLButtonElement>();
  for (const side of ['left', 'right'] as const) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ws-desk-editor-seg-btn';
    btn.textContent = side === 'left' ? '左角' : '右角';
    btn.addEventListener('click', () => {
      if (!look.standee) return;
      setLook({ ...look, standee: { ...look.standee, side } });
      syncStandeeControls();
      refresh();
    });
    standeeSideButtons.set(side, btn);
    standeeSideRow.appendChild(btn);
  }
  const syncStandeeControls = (): void => {
    standeeClear.hidden = !look.standee;
    standeeDrop.classList.toggle('has-art', Boolean(look.standee));
    for (const [key, btn] of standeeFrameButtons) {
      btn.classList.toggle('active', look.standee?.frame === key);
      btn.disabled = !look.standee;
    }
    for (const [key, btn] of standeeSideButtons) {
      btn.classList.toggle('active', look.standee?.side === key);
      btn.disabled = !look.standee;
    }
  };
  standeeGroup.append(standeeDrop, standeeInput, standeeClear, standeeFrameRow, standeeSideRow);
  controls.appendChild(standeeGroup);

  // 让随机/保存与外部载入都能同步所有控件
  const syncControls = (): void => {
    for (const [key, input] of colorInputs) input.value = look[key];
    ink.checked = look.darkText;
    matBase.value = look.matBase;
    splitInput.checked = look.split;
    wristInput.checked = look.wristRest;
    for (const [key, btn] of shapeButtons) btn.classList.toggle('active', key === look.mouseShape);
    for (const [key, btn] of kbShapeButtons) btn.classList.toggle('active', key === look.keyboardShape);
    for (const [key, btn] of motifButtons) btn.classList.toggle('active', key === look.matMotif);
    artClear.hidden = !look.artImage;
    artDrop.classList.toggle('has-art', Boolean(look.artImage));
    if (look.artImage) primeDeskArt(look.artImage, refresh);
    syncLightControls();
    syncStandeeControls();
  };

  const actions = document.createElement('div');
  actions.className = 'ws-desk-editor-actions';
  const random = document.createElement('button');
  random.type = 'button';
  random.className = 'ws-btn ws-btn-ghost';
  random.textContent = '随机配色';
  random.addEventListener('click', () => {
    setLook(randomDeskLook());
    syncControls();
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
    draftDeskLook = null;
    applyKeyboardSkin(record.id, true);
    if (record.look.artImage) {
      primeDeskArt(record.look.artImage, () => {
        engine.setDeskSkin(record.id, record.id, true);
        engine3d?.setDeskSkin(record.id, record.id, true);
        redrawCustomDeskCardThumb(record);
      });
    }
    toast(`「${record.name}」已保存并换上`);
    syncCounts();
    renderPanel();
  });
  const submitDesk = document.createElement('button');
  submitDesk.type = 'button';
  submitDesk.className = 'ws-btn ws-btn-ghost';
  submitDesk.textContent = '投稿这套';
  submitDesk.addEventListener('click', () => {
    void publishDesk(sanitizeLook(look), name.value.trim() || '我的键鼠配色');
  });
  actions.append(random, submitDesk, save);
  root.append(head, nameRow, body, actions);

  // 初始同步一次，保证预置的造型/纹样按钮高亮正确
  syncControls();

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
    ['preset', '模板', builtinTemplateCount()],
    ['accessories', '饰品广场', totalAccessories()],
    ['keyboards', '键盘广场', totalKeyboards()],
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
      if (event.target !== card) return;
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

  for (const desk of COMMUNITY_DESKS) {
    const card = createCommunityDeskCard(desk);
    grid.appendChild(card);
    cards.push({
      node: card,
      haystack: `${desk.name} ${desk.author} ${desk.tags.join(' ')} 社区投稿`.toLowerCase(),
      title: desk.name,
      tags: desk.tags,
      id: desk.id,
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

/** 画布当前画面（取不到内容就返回 null，不硬塞空图）。 */
function capturePreview(): string | null {
  // 3D 模式下 2D canvas 隐藏且像素陈旧：先抓 WebGL 画布；抓到空图再落回 2D 逻辑。
  if (renderMode === '3d' && engine3d) {
    try {
      // preserveDrawingBuffer 未开启，先同步重绘一帧再读，否则可能拿到已清空的缓冲。
      engine3d.renderSnapshot();
      if (canvas3d.width && canvas3d.height) {
        const probe = document.createElement('canvas');
        probe.width = Math.min(64, canvas3d.width);
        probe.height = Math.min(64, canvas3d.height);
        const probeCtx = probe.getContext('2d');
        if (probeCtx) {
          probeCtx.drawImage(canvas3d, 0, 0, probe.width, probe.height);
          const probeData = probeCtx.getImageData(0, 0, probe.width, probe.height).data;
          let hasPixels = false;
          for (let i = 3; i < probeData.length; i += 4) {
            if (probeData[i]! > 8) { hasPixels = true; break; }
          }
          if (hasPixels) return canvas3d.toDataURL('image/png');
        }
      }
    } catch {
      // WebGL 画布读不到就落到下面的 2D 逻辑
    }
  }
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

/**
 * 投稿包预览图：2D 下饰品是 DOM 覆盖层，直接抓 canvas 会丢饰品。
 * 临时把饰品塞进 2D 引擎的 skin 重绘一帧再抓，随后立刻恢复实时预览状态。
 * 3D 下饰品本来就是 WebGL 精灵，走原同步截图即可。
 */
async function capturePreviewWithAccessories(): Promise<string | null> {
  if (renderMode === '3d') return capturePreview();
  if (worn.length === 0) return capturePreview();
  try {
    await waitStickerImages(worn);
    const original = previewSkin();
    engine.setCatAppearance('black', { ...original, accessories: worn });
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    return capturePreview();
  } catch {
    return capturePreview();
  } finally {
    // 恢复实时预览的皮肤；饰品仍由 DOM 层负责，别把 accessories 留在引擎里。
    engine.setCatAppearance('black', previewSkin());
  }
}

function isTauriWorkshop(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/**
 * 打开外部链接：桌面端走 `open_release_page`（Rust ShellExecute 调系统浏览器），
 * Web 端新标签。Tauri WebView 里 window.open 不会弹浏览器，投稿 Issue 等外链必须走这里。
 */
function openExternalUrl(url: string): void {
  if (isTauriWorkshop()) {
    void import('@tauri-apps/api/core')
      .then(({ invoke }) => invoke('open_release_page', { url }))
      .catch(() => window.open(url, '_blank', 'noopener,noreferrer'));
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('读取下载数据失败'));
        return;
      }
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('读取下载数据失败'));
    reader.readAsDataURL(blob);
  });
}

type WorkshopDownloadMode = 'native' | 'browser';

async function saveWorkshopBlob(blob: Blob, filename: string): Promise<WorkshopDownloadMode> {
  if (isTauriWorkshop()) {
    try {
      const data = await blobToBase64(blob);
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('save_workshop_download', { filename, data });
      return 'native';
    } catch (error) {
      console.warn('[workshop] native download failed; falling back to browser download', error);
    }
  }
  triggerBrowserDownload(blob, filename);
  return 'browser';
}

async function downloadBlob(blob: Blob, filename: string): Promise<void> {
  await saveWorkshopBlob(blob, filename);
}

async function downloadLinkedFile(link: HTMLAnchorElement): Promise<void> {
  const filename = link.download || 'download';
  try {
    const response = await fetch(link.href);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    await saveWorkshopBlob(await response.blob(), filename);
  } catch (error) {
    console.warn('[workshop] link download failed; opening in new tab', error);
    openExternalUrl(link.href);
  }
}

function installWorkshopDownloadLinks(): void {
  if (!isTauriWorkshop()) return;
  document.querySelectorAll<HTMLAnchorElement>('a[download]').forEach((link) => {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      void downloadLinkedFile(link);
    });
  });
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
    description: submissionDescription.trim().slice(0, 180),
    tags: [pet.skin.pattern ?? '纯色', pet.skin.faceShape ?? '圆脸', pet.skin.tailShape ?? '尾巴'],
    custom: worn.filter((item) => Boolean(item.png)).length,
    preview: capturePreview(),
    pet,
  };
}

function buildPackFromInfo(
  info: ReturnType<typeof currentSubmissionInfo>,
  previewOverride?: string | null,
) {
  if (previewOverride !== undefined) info.preview = previewOverride;
  return buildSubmissionPack(
    {
      title: info.title,
      author: info.author,
      description: info.description,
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
  desc.addEventListener('input', () => {
    submissionDescription = desc.value.slice(0, 180);
    scheduleDraftSave();
  });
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
  downloadBtn.addEventListener('click', async () => {
    try {
      await flushTextureImport();
      const preview = await capturePreviewWithAccessories();
      const pack = buildPackFromInfo(currentSubmissionInfo(), preview);
      await downloadBlob(new Blob([pack.zip as BlobPart], { type: 'application/zip' }), pack.fileName);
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
      await flushTextureImport();
      const preview = await capturePreviewWithAccessories();
      const latest = currentSubmissionInfo();
      const pack = buildPackFromInfo(latest, preview);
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
    if (record.kind && record.kind !== 'skin') return;
    const pet = parseKspet(record.kspet);
    swapPet({ ...pet.skin, id: 'custom-draft', builtin: false }, { keepName: true, keepKeyboard: true, keepBg: true });
    worn = pet.accessories;
    selectAccessory(null);
    accessoriesLayer?.set(worn);
    nameInput.value = pet.name;
    authorInput.value = pet.author;
    pushHistory();
    applySkin();
    applyDeskSkinFromPet(pet);
    renderPanel();
    trackTextureImport(() => applyImportedPetTextures(pet));
    toast(`已换成「${pet.name}」`);
  } catch (error) {
    toast(error instanceof Error ? error.message : '这条投稿读不了');
  }
}

/** 「我的投稿」里重新戴上一件投稿过的配饰。 */
function applyAccessorySubmission(record: SubmissionRecord): void {
  if (!record.accessoryPng || !record.accessoryAnchor) {
    toast('这件配饰缺少图片数据');
    return;
  }
  const anchor = record.accessoryAnchor as CatStickerAnchor;
  registerStickerPng(record.id, record.accessoryPng, anchor, record.title);
  const entry = stickerEntry(record.id);
  if (!entry) {
    toast('这件配饰读不出来');
    return;
  }
  if (!accessoriesLayer?.isWorn(entry.id)) accessoriesLayer?.add(entry);
  selectAccessory(entry.id);
  toast(`戴上了「${record.title}」`);
}

/** 「我的投稿」里重新换上一套投稿过的键鼠配色。 */
function applyDeskSubmission(record: SubmissionRecord): void {
  if (!record.deskLook) {
    toast('这套键鼠缺少配色数据');
    return;
  }
  const id = `mine-desk-${record.id}`;
  registerCustomDesk({ id, name: record.title, look: record.deskLook, createdAt: record.createdAt });
  applyKeyboardSkin(id, true);
  toast(`键盘换成「${record.title}」了`);
}

/** 独立的「我的投稿」页：本机投稿只有自己看得到；暗号模式额外显示 GitHub 全部投稿。 */
const MINE_VIEW_KEY = 'keyshiba.workshop.mineView';

type MineViewMode = 'grid' | 'list';

/** 九宫格 / 列表两种浏览方式，记在本机，下次进来还是上次那个。 */
let mineViewMode: MineViewMode = readMineViewMode();

function readMineViewMode(): MineViewMode {
  try {
    return localStorage.getItem(MINE_VIEW_KEY) === 'list' ? 'list' : 'grid';
  } catch {
    return 'grid';
  }
}

function writeMineViewMode(mode: MineViewMode): void {
  try {
    localStorage.setItem(MINE_VIEW_KEY, mode);
  } catch {
    // 隐私模式写不了 localStorage，本次会话照样生效
  }
}

function buildMinePanel(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'ws-mine-page';

  const mineBox = document.createElement('section');
  mineBox.className = 'ws-mine';
  const mineHead = document.createElement('div');
  mineHead.className = 'ws-mine-head';

  const viewSwitch = document.createElement('div');
  viewSwitch.className = 'ws-mine-view';
  const gridBtn = mineIconButton('九宫格', 'grid', 'ws-mine-view-btn');
  const listBtn = mineIconButton('列表', 'list', 'ws-mine-view-btn');
  const syncViewBtns = (): void => {
    gridBtn.classList.toggle('is-active', mineViewMode === 'grid');
    listBtn.classList.toggle('is-active', mineViewMode === 'list');
    gridBtn.setAttribute('aria-pressed', String(mineViewMode === 'grid'));
    listBtn.setAttribute('aria-pressed', String(mineViewMode === 'list'));
  };
  const mineGrid = document.createElement('div');
  mineGrid.className = 'ws-mine-grid';
  mineGrid.classList.toggle('is-list', mineViewMode === 'list');
  const reload = (): void => void refreshMineSubmissions(mineGrid);
  const pick = (mode: MineViewMode): void => {
    if (mineViewMode === mode) return;
    mineViewMode = mode;
    writeMineViewMode(mode);
    syncViewBtns();
    mineGrid.classList.toggle('is-list', mode === 'list');
    reload();
  };
  gridBtn.addEventListener('click', () => pick('grid'));
  listBtn.addEventListener('click', () => pick('list'));
  syncViewBtns();
  viewSwitch.append(gridBtn, listBtn);

  // 顶部显式入口：没有本地作品也能只贴 Issue 链接追踪状态。
  const pasteBtn = document.createElement('button');
  pasteBtn.type = 'button';
  pasteBtn.className = 'ws-btn ws-btn-ghost';
  setLocalizedText(pasteBtn, '贴回投稿 Issue 链接');
  const pasteBox = document.createElement('div');
  pasteBox.className = 'ws-mine-paste';
  pasteBtn.addEventListener('click', () => {
    if (pasteBox.isConnected) {
      pasteBox.remove();
      return;
    }
    pasteBox.textContent = '';
    const input = document.createElement('input');
    input.type = 'url';
    input.className = 'ws-mine-issue-input';
    input.placeholder = '贴回投稿 Issue 链接';
    const confirm = document.createElement('button');
    confirm.type = 'button';
    confirm.className = 'ws-btn ws-btn-primary';
    setLocalizedText(confirm, '绑定');
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'ws-btn ws-btn-ghost';
    setLocalizedText(cancel, '取消');
    const hint = document.createElement('p');
    hint.className = 'ws-hint';
    setLocalizedText(hint, '粘贴 Issue 链接后，这里会显示待审核 / 已通过 / 已上架');
    cancel.addEventListener('click', () => pasteBox.remove());
    confirm.addEventListener('click', async () => {
      const url = canonicalIssueUrl(input.value);
      if (!url) {
        toast('请填 GitHub Issue 链接（形如 .../issues/123）');
        return;
      }
      const existing = (await listSubmissions()).find((row) => row.issueUrl === url);
      if (existing) {
        toast('已绑定，点「查看审核进度」就能打开');
        pasteBox.remove();
        return;
      }
      confirm.disabled = true;
      setLocalizedText(confirm, '正在读取 Issue…');
      const meta = await fetchIssueMeta(url);
      const num = parseIssueNumber(url) ?? '';
      const rawTitle = meta?.title?.replace(/^\[投稿[^\]]*\]\s*/, '') ?? '';
      const title = rawTitle || `Issue #${num}`;
      const record: SubmissionRecord = {
        id: `issue-${num}-${Date.now().toString(36)}`,
        kind: meta?.kind ?? 'skin',
        title,
        author: meta?.author || 'GitHub',
        description: '',
        tags: meta?.labels ?? [],
        createdAt: meta?.createdAt || new Date().toISOString(),
        kspet: '',
        skin: { ...previewSkin() },
        accessoryCount: 0,
        issueUrl: url,
        trackingOnly: true,
      };
      await addSubmission(record);
      pasteBox.remove();
      toast(meta ? '已绑定，点「查看审核进度」就能打开' : '读取 Issue 失败，仍已按链接加入追踪');
      reload();
    });
    pasteBox.append(input, confirm, cancel, hint);
    mineBox.insertBefore(pasteBox, mineGrid);
    translateDom(pasteBox);
    input.focus();
  });

  const publishBtn = document.createElement('button');
  publishBtn.type = 'button';
  publishBtn.className = 'ws-btn ws-btn-primary';
  setLocalizedText(publishBtn, '投稿当前这只');
  publishBtn.addEventListener('click', () => void publishPet());
  const headActions = document.createElement('div');
  headActions.className = 'ws-mine-head-actions';
  headActions.append(pasteBtn, publishBtn);
  mineHead.append(viewSwitch, headActions);
  mineBox.append(mineHead, mineGrid);
  wrap.appendChild(mineBox);
  reload();

  if (isAdminMode()) {
    const adminBox = document.createElement('section');
    adminBox.className = 'ws-mine ws-admin';
    const adminHead = document.createElement('div');
    adminHead.className = 'ws-mine-head';
    const adminTitle = document.createElement('span');
    adminTitle.className = 'ws-group-title';
    setLocalizedText(adminTitle, '全部投稿');
    const refreshBtn = document.createElement('button');
    refreshBtn.type = 'button';
    refreshBtn.className = 'ws-btn ws-btn-ghost';
    setLocalizedText(refreshBtn, '刷新列表');
    const adminList = document.createElement('div');
    adminList.className = 'ws-admin-list';
    const load = (): void => void refreshAdminSubmissions(adminList);
    refreshBtn.addEventListener('click', load);
    adminHead.append(adminTitle, refreshBtn);
    adminBox.append(adminHead, adminList);
    wrap.appendChild(adminBox);
    // 面板还没挂到 tabpanels，等下一帧 isConnected 为真再拉 GitHub。
    requestAnimationFrame(() => load());
  }

  return wrap;
}

/** 管理员视图：把 GitHub 所有投稿 Issue 连同真实审核状态列出来。 */
async function refreshAdminSubmissions(host: HTMLElement): Promise<void> {
  if (!host.isConnected) return;
  setLocalizedText(host, '正在读取全部投稿…');
  try {
    const rows = await fetchAdminIssues();
    if (!host.isConnected) return;
    host.textContent = '';
    if (!rows.length) {
      const empty = document.createElement('span');
      empty.className = 'ws-mine-empty';
      setLocalizedText(empty, '暂无投稿');
      host.appendChild(empty);
      return;
    }
    for (const issue of rows) {
      const card = document.createElement('article');
      card.className = 'ws-admin-card';
      const num = document.createElement('span');
      num.className = 'ws-admin-num';
      num.textContent = `#${issue.number}`;
      const body = document.createElement('div');
      body.className = 'ws-admin-body';
      const title = document.createElement('span');
      title.className = 'ws-mine-title';
      title.textContent = issue.title;
      const meta = document.createElement('span');
      meta.className = 'ws-mine-meta';
      const day = plazaDate(issue.createdAt);
      meta.append(document.createTextNode(`${issue.author} · ${day} · ${issue.comments} `));
      const commentWord = document.createElement('span');
      setLocalizedText(commentWord, '条评论');
      meta.appendChild(commentWord);
      const status = document.createElement('span');
      status.className = `ws-mine-status ${ISSUE_STATE_CLASS[issue.state]}`;
      setLocalizedText(status, ISSUE_STATE_TEXT[issue.state]);
      const link = document.createElement('a');
      link.className = 'ws-mine-link';
      link.href = issue.htmlUrl;
      link.target = '_blank';
      link.rel = 'noopener,noreferrer';
      setLocalizedText(link, '打开 GitHub Issue ↗');
      body.append(title, meta, status, link);
      card.append(num, body);
      host.appendChild(card);
    }
    translateDom(host);
  } catch (error) {
    if (!host.isConnected) return;
    host.textContent = '';
    const msg = document.createElement('span');
    msg.className = 'ws-mine-empty';
    const detail = error instanceof Error ? error.message : '';
    setLocalizedText(msg, detail ? `读取失败：${detail}` : '读取失败');
    host.appendChild(msg);
  }
}

type MineIconName = 'apply' | 'download' | 'trash' | 'external' | 'refresh' | 'link' | 'grid' | 'list' | 'close';

const MINE_ICON_PATHS: Record<MineIconName, string> = {
  apply: '<path d="M3.4 8.4 6.4 11.4 12.6 5"/>',
  download: '<path d="M8 2.6v7"/><path d="M5 7 8 10l3-3"/><path d="M3.2 13h9.6"/>',
  trash: '<path d="M3.4 4.6h9.2"/><path d="M6.4 4.6V3h3.2v1.6"/><path d="M4.8 4.6l.6 8.4h5.2l.6-8.4"/>',
  external: '<path d="M9.8 2.6h3.6v3.6"/><path d="M13.4 2.6 7.4 8.6"/><path d="M11.6 9v3.6a.8.8 0 0 1-.8.8H3.6a.8.8 0 0 1-.8-.8V5.2a.8.8 0 0 1 .8-.8H7"/>',
  refresh: '<path d="M13.2 8a5.2 5.2 0 1 1-1.6-3.7"/><path d="M13.4 2.8v3h-3"/>',
  link: '<path d="M6.7 9.3a2.5 2.5 0 0 0 3.6 0l1.9-1.9a2.5 2.5 0 0 0-3.6-3.6l-.8.8"/><path d="M9.3 6.7a2.5 2.5 0 0 0-3.6 0L3.8 8.6a2.5 2.5 0 0 0 3.6 3.6l.8-.8"/>',
  grid: '<rect x="2.6" y="2.6" width="4.6" height="4.6" rx="1"/><rect x="8.8" y="2.6" width="4.6" height="4.6" rx="1"/><rect x="2.6" y="8.8" width="4.6" height="4.6" rx="1"/><rect x="8.8" y="8.8" width="4.6" height="4.6" rx="1"/>',
  list: '<path d="M2.8 4.2h10.4M2.8 8h10.4M2.8 11.8h10.4"/>',
  close: '<path d="M4.8 4.8l6.4 6.4M11.2 4.8 4.8 11.2"/>',
};

/** 卡片上的图标按钮：文字只留 title / aria-label，中英文由 translateDom 处理。 */
function mineIconButton(
  label: string,
  name: MineIconName,
  className = 'ws-mine-ico-btn',
): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = className;
  btn.title = label;
  btn.setAttribute('aria-label', label);
  btn.innerHTML = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${MINE_ICON_PATHS[name]}</svg>`;
  return btn;
}

/** 一张「我的投稿」卡片。 */
function buildMineCard(record: SubmissionRecord, host: HTMLElement): HTMLElement {
  const card = document.createElement('article');
  card.className = 'ws-mine-card';

  const kind = record.kind ?? 'skin';
  // 缩略图放在卡片顶部：宠物用猫缩略图，配饰用 PNG，键鼠用配色缩略图。
  const media = document.createElement('span');
  media.className = 'ws-mine-media';
  if (kind === 'accessory' && record.accessoryPng) {
    const accImg = document.createElement('img');
    accImg.className = 'ws-card-thumb is-ready';
    accImg.alt = '';
    accImg.src = `data:image/png;base64,${record.accessoryPng}`;
    media.appendChild(accImg);
  } else if (kind === 'desk' && record.deskLook) {
    const canvas = document.createElement('canvas');
    canvas.width = 336;
    canvas.height = 176;
    canvas.className = 'ws-card-thumb is-ready';
    drawDeskLookThumb(canvas, record.deskLook);
    media.appendChild(canvas);
  } else {
    const img = document.createElement('img');
    img.className = 'ws-card-thumb';
    img.alt = '';
    // 饰品存在 .kspet 顶层（SubmissionRecord 只存了 skin + 数量），从这里还原。
    let cardAccessories: PetAccessory[] = [];
    try {
      cardAccessories = parseKspet(record.kspet).accessories ?? [];
    } catch { /* 老记录损坏时退回无饰品缩略图 */ }
    void requestCatThumb(record.skin, cardAccessories)
      .then((url) => {
        if (!url) return;
        img.src = url;
        // .ws-card-thumb 默认 opacity: 0，必须落在 img 上才会淡入（之前加在 media 上，卡片永远是空的）。
        img.classList.add('is-ready');
      })
      .catch(() => {});
    media.appendChild(img);
  }

  const body = document.createElement('span');
  body.className = 'ws-mine-body';
  const title = document.createElement('span');
  title.className = 'ws-mine-title';
  title.textContent = record.title;
  const meta = document.createElement('span');
  meta.className = 'ws-mine-meta';
  const day = new Date(record.createdAt);
  const dayText = Number.isNaN(day.getTime()) ? '' : ` · ${day.getMonth() + 1}/${day.getDate()}`;
  meta.textContent = `${record.author}${dayText}`;

  const status = document.createElement('span');
  status.className = 'ws-mine-status';
  if (record.issueUrl) {
    status.classList.add(ISSUE_STATE_CLASS.pending);
    setLocalizedText(status, '正在读取审核状态…');
    void applyIssueStatus(status, record.issueUrl);
  } else {
    status.classList.add('is-local');
    setLocalizedText(status, '尚未提交');
  }

  // 追踪区：状态胶囊 + 图标（打开 Issue / 刷新状态）；没 Issue 就点链接图标就地贴链接。
  const track = document.createElement('span');
  track.className = 'ws-mine-track';
  const trackBtns = document.createElement('span');
  trackBtns.className = 'ws-mine-track-btns';
  track.append(status, trackBtns);
  if (record.issueUrl) {
    const link = document.createElement('a');
    link.className = 'ws-mine-ico-btn';
    link.href = record.issueUrl;
    link.target = '_blank';
    link.rel = 'noopener,noreferrer';
    link.title = '查看审核进度 ↗';
    link.setAttribute('aria-label', '查看审核进度 ↗');
    link.innerHTML = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${MINE_ICON_PATHS.external}</svg>`;
    const refresh = mineIconButton('刷新状态', 'refresh');
    refresh.addEventListener('click', () => {
      void applyIssueStatus(status, record.issueUrl!, true);
    });
    trackBtns.append(link, refresh);
  } else {
    // 显式文字按钮：之前只有一个小图标，用户根本找不到粘贴入口。
    const bind = document.createElement('button');
    bind.type = 'button';
    bind.className = 'ws-mine-bind-btn';
    bind.innerHTML = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${MINE_ICON_PATHS.link}</svg>`;
    const bindLabel = document.createElement('span');
    setLocalizedText(bindLabel, '贴回投稿 Issue 链接');
    bind.appendChild(bindLabel);
    bind.addEventListener('click', () => {
      const input = document.createElement('input');
      input.type = 'url';
      input.className = 'ws-mine-issue-input';
      input.placeholder = '贴回投稿 Issue 链接';
      const confirm = mineIconButton('绑定', 'apply');
      const cancel = mineIconButton('取消', 'close');
      const restore = (): void => {
        track.textContent = '';
        track.append(status, trackBtns);
        translateDom(track);
      };
      confirm.addEventListener('click', async () => {
        const url = canonicalIssueUrl(input.value);
        if (!url) {
          toast('请填 GitHub Issue 链接（形如 .../issues/123）');
          return;
        }
        record.issueUrl = url;
        await addSubmission(record);
        toast('已绑定，点「查看审核进度」就能打开');
        void refreshMineSubmissions(host);
      });
      cancel.addEventListener('click', restore);
      track.textContent = '';
      track.append(input, confirm, cancel);
      translateDom(track);
      input.focus();
    });
    trackBtns.appendChild(bind);
  }

  const actions = document.createElement('span');
  actions.className = 'ws-mine-actions';
  const remove = mineIconButton('删除', 'trash', 'ws-mine-ico-btn is-danger');
  remove.addEventListener('click', () => {
    void confirmAction(`删除投稿「${record.title}」？`).then((ok) => {
      if (!ok) return;
      void deleteSubmission(record.id).then(() => refreshMineSubmissions(host));
    });
  });
  if (record.trackingOnly) {
    // 只贴了链接、本机没有作品数据，不显示会点出空数据的「换上/下载」。
    const tag = document.createElement('span');
    tag.className = 'ws-mine-track-tag';
    setLocalizedText(tag, '只追踪状态');
    meta.appendChild(tag);
    actions.append(remove);
  } else if (kind === 'accessory') {
    const wear = mineIconButton('戴上', 'apply', 'ws-mine-ico-btn is-primary');
    wear.addEventListener('click', () => applyAccessorySubmission(record));
    actions.append(wear, remove);
  } else if (kind === 'desk') {
    const wear = mineIconButton('换上', 'apply', 'ws-mine-ico-btn is-primary');
    wear.addEventListener('click', () => applyDeskSubmission(record));
    actions.append(wear, remove);
  } else {
    const load = mineIconButton('换上', 'apply', 'ws-mine-ico-btn is-primary');
    load.addEventListener('click', () => loadSubmission(record));
    const save = mineIconButton('下载', 'download');
    save.addEventListener('click', () => {
      void downloadText(record.kspet, fileNameFor(record.title));
    });
    actions.append(load, save, remove);
  }
  body.append(title, meta, track, actions);
  card.append(media, body);

  return card;
}

async function refreshMineSubmissions(host: HTMLElement): Promise<void> {
  const rows = await listSubmissions();
  if (!host.isConnected) return;
  host.classList.toggle('is-list', mineViewMode === 'list');
  host.textContent = '';
  if (!rows.length) {
    const hint = document.createElement('p');
    hint.className = 'ws-mine-empty';
    setLocalizedText(hint, '还没有投稿。捏完后在「投稿包」页下载 zip、点「投稿到广场」，审核通过就会上架广场。');
    host.appendChild(hint);
    translateDom(hint);
    return;
  }
  for (const record of rows) {
    host.appendChild(buildMineCard(record, host));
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
    ['preset', '模板', builtinTemplateCount()],
    ['accessories', '饰品广场', totalAccessories()],
    ['keyboards', '键盘广场', totalKeyboards()],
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

  for (const entry of [...COMMUNITY_ACCESSORIES, ...ACCESSORIES]) {
    const isCommunity = COMMUNITY_ACCESSORY_IDS.has(entry.id);
    const card = document.createElement('article');
    card.className = `ws-acc-card ws-acc-plaza-card${isCommunity ? ' is-community' : ''}`;
    card.dataset.id = entry.id;
    card.title = entry.description || entry.title;
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    makeAccessoryCardDraggable(card, entry);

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
    media.append(img, anchorBadge);

    const body = document.createElement('div');
    body.className = 'ws-acc-body';
    const head = document.createElement('div');
    head.className = 'ws-acc-head';
    const title = document.createElement('span');
    title.className = 'ws-acc-title';
    title.textContent = entry.title;
    head.append(title);
    const byline = document.createElement('div');
    byline.className = 'ws-card-byline';
    byline.textContent = isCommunity ? `制作人：${entry.author} · 社区投稿` : `制作人：${entry.author}`;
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
    card.setAttribute('aria-label', `${entry.title} · 点击佩戴或取下`);
    if (accessoriesLayer?.isWorn(entry.id)) card.classList.add('is-worn');
    const toggleWorn = (): void => {
      const added = accessoriesLayer?.toggle(entry) ?? false;
      card.classList.toggle('is-worn', added);
      if (added) {
        selectAccessory(entry.id);
        toast(`戴上了「${entry.title}」`);
      } else if (selectedAccessoryId === entry.id) {
        selectAccessory(null);
      }
    };
    card.addEventListener('click', toggleWorn);
    card.addEventListener('keydown', (event) => {
      // 内部「裁剪/下载」按钮的 Enter/Space 不冒泡成整卡切换（问题 9）
      if (event.target !== card) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        toggleWorn();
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
  customHead.append(customTitle, customAnchor);

  // 醒目的上传入口：大号虚线投递区，点击或拖拽都能上传
  const upload = document.createElement('button');
  upload.type = 'button';
  upload.className = 'ws-acc-upload';
  upload.innerHTML = '<span class="ws-acc-upload-ico">＋</span><span class="ws-acc-upload-text"><b>上传 PNG 做饰品</b><small>点击选择，或把白底图片拖到这里</small></span>';
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/png,image/jpeg,image/webp';
  fileInput.hidden = true;
  const doUpload = (file: File): void => {
    upload.classList.add('is-busy');
    void importCustomAccessory(file, customAnchor.value as CatStickerAnchor).finally(() => {
      upload.classList.remove('is-busy');
    });
  };
  upload.addEventListener('click', () => fileInput.click());
  upload.addEventListener('dragover', (event) => {
    event.preventDefault();
    upload.classList.add('is-over');
  });
  upload.addEventListener('dragleave', () => upload.classList.remove('is-over'));
  upload.addEventListener('drop', (event) => {
    event.preventDefault();
    upload.classList.remove('is-over');
    const file = event.dataTransfer?.files?.[0];
    if (file) doUpload(file);
  });
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (file) doUpload(file);
  });

  const customHint = document.createElement('span');
  customHint.className = 'ws-hint';
  customHint.textContent = '白底自动去掉、裁到内容边、最长边 512；图存本机，导出 .kspet 会带上。';
  const customGrid = document.createElement('div');
  customGrid.className = 'ws-acc-grid ws-custom-acc-grid';
  customAccGrid = customGrid;
  customSection.append(customHead, upload, fileInput, customHint, customGrid);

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

  // 自制饰品区放主体最上面：上传和投稿是高频动作，不该埋在社区广场下面
  wrap.append(subbar, customSection, search, wornBox, editor, cats, grid);
  refreshWornChips(wornChips);
  refreshAccessoryEditor();
  applyCategory();
  return wrap;
}

const ACCESSORY_DRAG_MIME = 'application/x-keyshiba-accessory';

/** 饰品卡片可拖到实时预览直接戴上；点击仍然只是切换佩戴。 */
function makeAccessoryCardDraggable(card: HTMLElement, entry: AccessoryEntry): void {
  card.draggable = true;
  card.addEventListener('dragstart', (event) => {
    if (!event.dataTransfer) return;
    event.dataTransfer.setData(ACCESSORY_DRAG_MIME, entry.id);
    event.dataTransfer.setData('text/plain', entry.title);
    event.dataTransfer.effectAllowed = 'copy';
  });
}

/** 本机图库里的一件：点卡片戴上，右上角叉删掉。 */
function renderCustomAccessoryCard(entry: AccessoryEntry): HTMLButtonElement {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'ws-acc-card ws-custom-acc-card';
    card.dataset.id = entry.id;
    card.title = entry.title;
    makeAccessoryCardDraggable(card, entry);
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
    void confirmAction(`从图库删除「${entry.title}」？`).then((ok) => {
      if (ok) void removeCustomAccessory(entry);
    });
  };
  remove.addEventListener('click', drop);
  remove.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') drop(event);
  });
  const submit = document.createElement('span');
  submit.className = 'ws-custom-acc-submit';
  submit.textContent = '投稿';
  submit.title = '把这张配饰投稿到饰品广场（独立审核）';
  submit.setAttribute('role', 'button');
  submit.tabIndex = 0;
  const submitItem = (event: Event): void => {
    event.stopPropagation();
    void publishAccessory(entry);
  };
  submit.addEventListener('click', submitItem);
  submit.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') submitItem(event);
  });
  card.append(media, body, remove, submit);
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
    syncCounts();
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
  syncCounts();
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
  syncCounts();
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
    const followSource = field.follow
      ?.map((key) => readSkin(skin, key))
      .find((value) => typeof value === 'string' && value.length > 0);
    const furColor = readSkin(skin, 'furColor');
    const fallback =
      typeof followSource === 'string'
        ? followSource
        : typeof furColor === 'string' && furColor
          ? furColor
          : '#000000';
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
    hex.textContent = defined ? current : field.follow ? '跟随左眼' : '跟随';

    let followBtn: HTMLButtonElement | null = null;
    if (field.follow?.length) {
      followBtn = document.createElement('button');
      followBtn.type = 'button';
      followBtn.className = 'ws-btn ws-btn-ghost ws-eye-follow';
      followBtn.textContent = '跟随左眼';
      followBtn.title = '清除右眼独立配色，恢复成与左眼一致';
      followBtn.hidden = !defined;
      followBtn.addEventListener('click', () => {
        delete (skin as unknown as Record<string, unknown>)[field.key as string];
        applySkin();
        pushHistory();
        renderPanel();
      });
    }

    input.addEventListener('input', () => {
      writeSkin(skin, field.key, input.value);
      hex.textContent = input.value;
      swatch.classList.remove('is-inherit');
      if (followBtn) followBtn.hidden = false;
      applySkin();
    });
    input.addEventListener('change', () => pushHistory());

    control.append(swatch, hex);
    if (followBtn) control.append(followBtn);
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
  const rawSwitch = readSkin(skin, field.key);
  const on = field.key === 'tailStripes' && rawSwitch === undefined
    ? skin.pattern === 'tabby'
    : Boolean(rawSwitch);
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
  const state = JSON.parse(history[cursor]) as Partial<WorkshopSnapshot> | CatSkinConfig;
  if (state && typeof state === 'object' && 'furColor' in state) {
    // 旧格式：整只猫的皮肤快照，没有名字/作者/preset（问题 17）
    skin = state as CatSkinConfig;
    worn = [];
  } else {
    const typed = state as Partial<WorkshopSnapshot>;
    skin = typed.skin ?? skin;
    worn = typed.worn ?? [];
    // 名字与作者也进撤销栈；老快照缺这些字段时保留当前值，不误清空。
    if (typeof typed.name === 'string') nameInput.value = typed.name;
    if (typeof typed.author === 'string') authorInput.value = typed.author;
    if ('activePresetSlug' in typed) {
      activePresetSlug = typeof typed.activePresetSlug === 'string' ? typed.activePresetSlug : null;
    }
    scheduleDraftSave();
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
  swapPet(next, { keepName: true, keepKeyboard: true, keepBg: true });
  pushHistory();
  applySkin();
  renderPanel();
  toast('换了一只，喜欢就留下');
}

function fileNameFor(name: string, ext = 'kspet'): string {
  const cleaned = name.replace(/[\\/:*?"<>|]/g, '').trim();
  return `${cleaned || 'my-cat'}.${ext}`;
}

async function downloadText(text: string, filename: string): Promise<void> {
  await downloadBlob(new Blob([text], { type: 'application/json' }), filename);
}

function buildCurrentKspet(id: string): KspetFile {
  const name = nameInput.value.trim() || '我的小猫';
  const author = authorInput.value.trim();
  const partTextures = paintStarted ? paintStudio.engine.exportPaintedTextures() : undefined;
  // 超过 512KB 的部位贴图会被 buildKspet 静默丢弃，先提示用户别以为存进去了（问题 22）
  const dropped = partTextures ? oversizedPartTextureKeys(partTextures) : [];
  if (dropped.length) toast(`这些部位贴图超过 512KB，未写入文件：${dropped.join('、')}`);
  // 键盘主题随 .kspet 一起带走：自捏/社区配色带上完整 look，内置主题只带 id（问题 16）。
  const customDesk =
    customDeskRecords.find((record) => record.id === keyboardSkin) ??
    COMMUNITY_DESKS.find((desk) => desk.id === keyboardSkin);
  const deskSkin = customDesk
    ? { id: customDesk.id, name: customDesk.name, look: customDesk.look }
    : { id: keyboardSkin };
  return buildKspet({
    name,
    author,
    skin: { ...skin, id, name, builtin: false },
    accessories: worn,
    partTextures: partTextures && Object.keys(partTextures).length ? partTextures : undefined,
    partTextureOptions: paintStarted ? paintStudio.engine.getOptions() : undefined,
    deskSkin,
  });
}

/** MCP / 桌宠共用的稳定 id：内置 id 加前缀，避免覆盖内置猫。 */
function currentMcpCatId(): string {
  const raw = skin.id.startsWith('custom-') ? skin.id.slice('custom-'.length) : skin.id || nameInput.value;
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  return `custom-${cleaned || 'cat'}`;
}

/** 把当前 .kspet 草稿转成 CatSkinConfig；贴图由调用方决定是否附带，避免 MCP 提示词被 base64 撑爆。 */
function kspetToMcpCat(id: string, pet: KspetFile): CatSkinConfig {
  return {
    ...pet.skin,
    ...previewSkin(),
    id,
    name: nameInput.value.trim() || pet.skin.name || '我的小猫',
    builtin: false,
    accessories: pet.accessories as CatSkinConfig['accessories'],
  };
}

/** 当前预览对应的 CatSkinConfig，含饰品，供复制 JSON / MCP 提示词共用。 */
function currentMcpCat(): CatSkinConfig {
  const id = currentMcpCatId();
  return kspetToMcpCat(id, buildCurrentKspet(id));
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* 权限或非安全上下文：走 textarea 兜底 */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, ta.value.length);
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

async function copyCurrentJson(): Promise<void> {
  try {
    await flushTextureImport();
    const ok = await copyText(JSON.stringify(currentMcpCat(), null, 2));
    toast(ok ? 'JSON 已复制，可直接粘给 AI 客户端' : '复制失败，请用「保存」导出 .kspet');
  } catch (error) {
    toast(error instanceof Error ? error.message : '复制失败，请重试');
  }
}

async function copyCurrentPrompt(): Promise<void> {
  try {
    await flushTextureImport();
    const cat = currentMcpCat();
    const story = buildStoryTemplate(cat, deriveDetails(cat));
    const ok = await copyText(buildMcpPrompt(cat, story));
    toast(ok ? 'MCP 提示词已复制，粘给 AI 客户端即可继续微调' : '复制失败，请用「保存」导出 .kspet');
  } catch (error) {
    toast(error instanceof Error ? error.message : '复制失败，请重试');
  }
}

async function applyCurrentCatToDesktop(): Promise<void> {
  let cat: CatSkinConfig | null = null;
  try {
    await flushTextureImport();
    const id = currentMcpCatId();
    const pet = buildCurrentKspet(id);
    // 上桌要的是完整外观：工坊画板的 partTextures / 选项必须一起送过去，
    // 否则 3D 只能按基础色渲染，和 2D 预览对不上。
    cat = {
      ...kspetToMcpCat(id, pet),
      partTextures: pet.partTextures,
      partTextureOptions: pet.partTextureOptions,
    };
    const { invoke } = await import('@tauri-apps/api/core');
    // 上桌的是非原版宠物：套装装扮不跟过去，但工坊里选的键鼠效果要一起带上。
    const deskSkin = keyboardSkin;
    await invoke('apply_workshop_cat', { cat, deskSkinId: deskSkin });
    setCatDeskSkin(cat.id, deskSkin);
    clearSkinSetBaseLook();
    toast(`已应用「${cat.name}」到桌面宠物（含键鼠配色）`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const ok = await copyText(JSON.stringify(cat ?? currentMcpCat(), null, 2));
    if (/__TAURI|invoke|ipc|not available|not defined/i.test(message)) {
      toast(
        ok
          ? '未检测到桌面端，已复制 JSON；请在桌面菜单打开宠物工坊后再点「上桌」'
          : '复制失败，请用「保存」导出 .kspet',
      );
      return;
    }
    toast(ok ? `应用失败：${message}（已复制 JSON 兜底）` : `应用失败：${message}`);
  }
}

async function savePet(): Promise<void> {
  const name = nameInput.value.trim() || '我的小猫';
  try {
    await flushTextureImport();
    const pet = buildCurrentKspet(`custom-${Date.now().toString(36)}`);
    await downloadText(serializeKspet(pet), fileNameFor(name));
    toast('保存好了，把文件拖进宠物窗口就能用');
  } catch (error) {
    toast(error instanceof Error ? error.message : '保存失败，请重试');
  }
}

async function publishPet(): Promise<void> {
  try {
    await flushTextureImport();
    const preview = await capturePreviewWithAccessories();
    const latest = currentSubmissionInfo();
    const pack = buildPackFromInfo(latest, preview);
    await downloadBlob(new Blob([pack.zip as BlobPart], { type: 'application/zip' }), pack.fileName);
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
    toast('投稿包已下载，表单已打开：把 zip 拖进附件提交即可');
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

/** 投稿一件自制配饰：PNG + 当前摆位，独立走配饰审核。投稿前先填作品名与简介。 */
async function publishAccessory(entry: AccessoryEntry): Promise<void> {
  try {
    const dataUrl = entry.sourceUrl;
    if (!dataUrl.startsWith('data:image/png')) {
      toast('只有你自己上传的配饰可以投稿（内置/社区配饰归原作者）');
      return;
    }
    const png = dataUrl.slice(dataUrl.indexOf(',') + 1);
    const wornItem = accessoriesLayer?.get(entry.id);
    const anchor = (wornItem?.anchor ?? entry.anchor) as CatStickerAnchor;
    const form = await askSubmissionInfo({
      title: entry.title,
      author: authorInput.value.trim() || tr('匿名铲屎官'),
      description: submissionDescription,
      tags: ['配饰', ANCHOR_LABELS[anchor] ?? anchor],
    });
    if (!form) return;
    const title = form.title;
    const author = form.author;
    const submissionText = form.description;
    const tags = form.tags;
    submissionDescription = submissionText;
    const transform = wornItem
      ? { offsetX: wornItem.offsetX, offsetY: wornItem.offsetY, scale: wornItem.scale, rotation: wornItem.rotation }
      : { offsetX: entry.offsetX, offsetY: entry.offsetY, scale: entry.scale, rotation: entry.rotation };
    const pack = buildAccessorySubmissionPack(
      {
        title,
        author,
        description: submissionText,
        tags,
        anchor,
        ...transform,
        png,
      },
      getLang(),
    );
    await downloadBlob(new Blob([pack.zip as BlobPart], { type: 'application/zip' }), pack.fileName);
    const record: SubmissionRecord = {
      id: `sub-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      kind: 'accessory',
      title,
      author,
      description: submissionText,
      tags,
      createdAt: new Date().toISOString(),
      kspet: '',
      skin: { ...previewSkin() },
      accessoryCount: 0,
      accessoryPng: png,
      accessoryAnchor: anchor,
    };
    await addSubmission(record);
    openAccessorySubmissionIssue({ title, author, description: submissionText, tags, packFile: pack.fileName });
    toast('配饰投稿包已下载，表单已打开：把 zip 拖进附件提交即可');
    if (currentTab === 'mine') renderPanel();
  } catch (error) {
    toast(error instanceof Error ? error.message : '配饰投稿失败，请重试');
  }
}

/** 投稿一套键鼠配色：纯 JSON，独立走键鼠审核。投稿前先填作品名/作者/简介/标签。 */
async function publishDesk(look: DeskLook, name: string): Promise<void> {
  try {
    const form = await askSubmissionInfo({
      title: name,
      author: authorInput.value.trim() || tr('匿名铲屎官'),
      description: submissionDescription,
      tags: ['键鼠'],
    });
    if (!form) return;
    const author = form.author;
    const title = form.title;
    const submissionText = form.description;
    const tags = form.tags;
    submissionDescription = submissionText;
    const pack = buildDeskSubmissionPack(
      { title, author, description: submissionText, tags, look },
      getLang(),
    );
    await downloadBlob(new Blob([pack.zip as BlobPart], { type: 'application/zip' }), pack.fileName);
    const record: SubmissionRecord = {
      id: `sub-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      kind: 'desk',
      title,
      author,
      description: submissionText,
      tags,
      createdAt: new Date().toISOString(),
      kspet: '',
      skin: { ...previewSkin() },
      accessoryCount: 0,
      deskLook: look,
    };
    await addSubmission(record);
    openDeskSubmissionIssue({ title, author, description: submissionText, tags, packFile: pack.fileName });
    toast('键鼠投稿包已下载，表单已打开：把 zip 拖进附件提交即可');
    if (currentTab === 'mine') renderPanel();
  } catch (error) {
    toast(error instanceof Error ? error.message : '键鼠投稿失败，请重试');
  }
}

function applyImportedKurocat(doc: KurocatRaw): void {
  const next = kurocatToSkin(doc);
  next.id = 'custom-draft';
  next.builtin = false;
  swapPet(next, { keepName: true, keepKeyboard: true, keepBg: true });
  nameInput.value = doc.name?.trim() || next.name;
  authorInput.value = typeof doc.author === 'string' ? doc.author : '';
  pushHistory();
  applySkin();
  renderPanel();
  // .kurocat 里可能带手绘部位贴图，装进图层引擎让预览和画板都能接着改（问题 14）
  const resolved = resolveKurocat(doc);
  trackTextureImport(() => applyPaintedTextures(resolved.partTextures, resolved.partTextureOptions));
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
      // 超限贴图会被 parseKspet 静默丢掉，先检测并明确告诉用户哪些部位没进来（问题 22）
      const dropped = oversizedPartTextureKeys(doc.partTextures);
      const pet = parseKspet(text);
      swapPet({ ...pet.skin, id: 'custom-draft', builtin: false }, { keepName: true, keepKeyboard: true, keepBg: true });
      worn = pet.accessories;
      accessoriesLayer?.set(worn);
      nameInput.value = pet.name;
      authorInput.value = pet.author;
      pushHistory();
      applySkin();
      applyDeskSkinFromPet(pet);
      renderPanel();
      trackTextureImport(() => applyImportedPetTextures(pet));
      toast(
        dropped.length
          ? `已导入「${pet.name}」；这些部位贴图超过 512KB 已跳过：${dropped.join('、')}`
          : `已导入「${pet.name}」`,
      );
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

$<HTMLButtonElement>('#btn-undo').addEventListener('click', () => undoActive());
$<HTMLButtonElement>('#btn-redo').addEventListener('click', () => redoActive());
$<HTMLButtonElement>('#btn-random').addEventListener('click', randomSkin);
$<HTMLButtonElement>('#btn-save').addEventListener('click', savePet);
$<HTMLButtonElement>('#btn-save-foot').addEventListener('click', savePet);
$<HTMLButtonElement>('#btn-publish').addEventListener('click', () => void publishPet());
$<HTMLButtonElement>('#btn-copy-json').addEventListener('click', () => void copyCurrentJson());
$<HTMLButtonElement>('#btn-copy-prompt').addEventListener('click', () => void copyCurrentPrompt());
const applyDesktopBtn = $<HTMLButtonElement>('#btn-apply-desktop');
// 网页版没有桌面端可写，「上桌」点了必然失败；且 .ws-ai-tool 是 inline-flex，
// hidden 属性会被覆盖，直接从 DOM 摘掉，新手引导也会按可见性自动跳过这一步。
if (isTauriWorkshop()) {
  applyDesktopBtn.addEventListener('click', () => void applyCurrentCatToDesktop());
} else {
  applyDesktopBtn.remove();
}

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

// —— 右上角产品介绍 / 使用手册下拉 ——
const helpWrap = $<HTMLDivElement>('#ws-help');
const helpBtn = $<HTMLButtonElement>('#btn-help');
const helpPop = $<HTMLDivElement>('#ws-help-pop');
function setHelpOpen(open: boolean): void {
  helpPop.hidden = !open;
  helpBtn.setAttribute('aria-expanded', String(open));
}
helpBtn.addEventListener('click', (event) => {
  event.stopPropagation();
  setHelpOpen(helpPop.hidden);
});
helpPop.addEventListener('click', (event) => {
  // 点下载项后收起下拉，避免遮住内容。
  if ((event.target as Element).closest('a')) setHelpOpen(false);
});
document.addEventListener('click', (event) => {
  if (!helpPop.hidden && !helpWrap.contains(event.target as Node)) setHelpOpen(false);
});
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !helpPop.hidden) setHelpOpen(false);
});

// —— 窄窗顶栏：次要工具收进「更多」下拉 ——
const topbarMoreBtn = $<HTMLButtonElement>('#btn-topbar-more');
const topbarExtra = $<HTMLDivElement>('#ws-topbar-extra');
function setTopbarExtraOpen(open: boolean): void {
  topbarExtra.classList.toggle('is-open', open);
  topbarMoreBtn.setAttribute('aria-expanded', String(open));
}
topbarMoreBtn.addEventListener('click', (event) => {
  event.stopPropagation();
  setTopbarExtraOpen(!topbarExtra.classList.contains('is-open'));
});
topbarExtra.addEventListener('click', (event) => {
  if ((event.target as Element).closest('.ws-ai-tool, #btn-tour')) {
    setTopbarExtraOpen(false);
  }
});
document.addEventListener('click', (event) => {
  if (
    topbarExtra.classList.contains('is-open') &&
    !topbarExtra.contains(event.target as Node) &&
    !topbarMoreBtn.contains(event.target as Node)
  ) {
    setTopbarExtraOpen(false);
  }
});
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && topbarExtra.classList.contains('is-open')) {
    setTopbarExtraOpen(false);
  }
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
  const accessoryId = event.dataTransfer?.getData(ACCESSORY_DRAG_MIME);
  if (accessoryId) {
    const entry = stickerEntry(accessoryId);
    if (entry) {
      if (accessoriesLayer?.isWorn(entry.id)) {
        selectAccessory(entry.id);
        toast(`「${entry.title}」已经戴上了`);
      } else {
        accessoriesLayer?.add(entry);
        selectAccessory(entry.id);
        toast(`戴上了「${entry.title}」`);
      }
    }
    return;
  }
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

let orbitDrag: { x: number; y: number; startX: number; startY: number; moved: boolean } | null = null;
canvas3d.addEventListener('pointerdown', (event) => {
  if (!engine3d) return;
  orbitDrag = { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, moved: false };
  canvas3d.setPointerCapture(event.pointerId);
});
canvas3d.addEventListener('pointermove', (event) => {
  if (!orbitDrag || !engine3d) return;
  // 超过阈值才算拖拽旋转，否则抬手时按点击处理。
  if (Math.abs(event.clientX - orbitDrag.startX) > 4 || Math.abs(event.clientY - orbitDrag.startY) > 4) {
    orbitDrag.moved = true;
  }
  engine3d.addOrbitDelta((event.clientX - orbitDrag.x) * 0.32, -(event.clientY - orbitDrag.y) * 0.22);
  orbitDrag.x = event.clientX;
  orbitDrag.y = event.clientY;
});
canvas3d.addEventListener('pointerup', (event) => {
  // 轻点（未拖动）：先拾取饰品进入编辑态，没有命中才走摸头/boop/尾巴等互动反馈。
  if (orbitDrag && !orbitDrag.moved) {
    const stickerId = engine3d?.hitTestStickerAtClientPoint(event.clientX, event.clientY);
    if (stickerId) selectAccessory(stickerId);
    else engine3d?.onCatTapAtClientPoint(event.clientX, event.clientY);
  }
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
  const next = cloneSkin(DEFAULT_SKIN);
  swapPet(next);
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
// ?theme= 只作本次预览：应用但不写回本机，避免打开分享链接就永久盖掉收件人保存的主题
applyWorkshopTheme(readWorkshopTheme(), !new URLSearchParams(window.location.search).has('theme'));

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
  positionNavIndicator();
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
  // 切页后撤销按钮要反映当前页对应的历史栈（问题 5）
  syncHistory();
  if (!writeHash) return;
  const url = new URL(window.location.href);
  if (url.hash !== `#/${view}`) {
    url.hash = `/${view}`;
    // 用 pushState 让页签切换进入浏览器历史，后退能回到上一页（问题 9）
    window.history.pushState(null, '', url.toString());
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
    id: 'desktop',
    tab: '桌面使用指南',
    title: '桌面使用指南',
    intro: '从桌面菜单打开网页版工坊，捏好保存 .kspet，拖到桌面宠物即可换上。',
    steps: [
      { title: '1 · 从桌面菜单进入', text: '在桌面宠物上右键打开菜单 →「伙伴 / 造型工坊」→「打开宠物工坊」；系统浏览器会打开网页版工坊。', view: 'preset', action: '去捏猫' },
      { title: '2 · 捏好这只猫', text: '用模板、毛色、拆件和画板调外观；饰品与键鼠配色可以先在这里配好，再一起保存进 .kspet。', view: 'explode', action: '去精修' },
      { title: '3 · 保存 .kspet 上桌', text: '顶栏「保存」导出 .kspet 文件，把它拖到桌面宠物身上，宠物、部位贴图与键鼠配色会一起换上。' },
      { title: '4 · 复制 JSON / MCP', text: '复制 JSON 可交给 AI 继续改；复制 MCP 提示词可让智能客户端按你的描述微调这只猫。' },
      { title: '5 · 删除与清理', text: '在桌面菜单删除宠物时，随它带入的自定义键鼠主题会在没有其他猫引用时一起清理，设置回到经典配色。' },
      { title: '6 · 更多手册', text: '右上角「新手引导」可重播操作 tour；「产品介绍与使用手册」下拉可下载中英文 PDF。' },
    ],
  },
  {
    id: 'publish',
    tab: '投稿指南',
    title: '投稿指南',
    intro: '宠物、配饰、键鼠分开投稿、分开审核、分开上架：宠物进皮肤广场，配饰进饰品广场，键鼠进键盘广场，互不打包。',
    steps: [
      { title: '1 · 捏猫并取名字', text: '顶栏填「名字」「作者」，模板选底子再调毛色/花纹/脸型/眼睛/尾巴。', view: 'preset', action: '去挑模板' },
      { title: '2 · 宠物投稿', text: '想上架宠物：进「投稿包」填简介，下载 zip 后点「投稿到广场」，把 zip 拖进附件提交；通过后进皮肤广场。', view: 'pack', action: '打开投稿包' },
      { title: '3 · 配饰单独投稿', text: '想上架配饰：在「饰品 → 自制饰品」里点这件饰品的「投稿」，下载配饰 zip 并在配饰表单里提交；单独审核，只进饰品广场。', view: 'accessories', action: '去饰品广场' },
      { title: '4 · 键鼠单独投稿', text: '想上架键鼠：在「键盘 → 自捏键鼠」编辑器点「投稿这套」，下载键鼠 zip 并在键鼠表单里提交；单独审核，只进键盘广场。', view: 'keyboards', action: '去键盘广场' },
      { title: '5 · 追踪审核', text: '三种投稿提交后，在「我的投稿」点顶部「贴回投稿 Issue 链接」（或卡片上的同名按钮）粘贴各自的 Issue 链接，即可分别查看待审核 / 已通过 / 已上架。', view: 'mine', action: '看我的投稿' },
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
      { title: '4 · 投稿配饰', text: '想分享就走配饰独立投稿：在「自制饰品」里点这件饰品的「投稿」，下载 zip 并在打开的表单里提交；通过后进饰品广场（与宠物分开审核）。', view: 'accessories', action: '去投稿' },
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
      { title: '4 · 自捏键鼠', text: '「自捏键鼠」编辑器里除配色/桌垫/分体外，还能加灯光效果（敲击亮起、彩虹打字机、极光涟漪、灯串、霓虹、气泡/花瓣、粒子爆发）和亚克力立牌。', view: 'keyboards', action: '去自捏' },
      { title: '5 · 投稿键鼠', text: '想分享就走键鼠独立投稿：在「自捏键鼠」编辑器点「投稿这套」，下载 zip 并在打开的表单里提交；通过后进键盘广场（与宠物分开审核）。', view: 'keyboards', action: '去投稿' },
    ],
  },
  {
    id: 'deskcraft',
    tab: '捏键鼠指南',
    title: '捏键鼠指南',
    intro: '键盘鼠标不只是配色：造型、桌垫、分体、腕托、自己的图片都能捏，改一处预览立刻更新。',
    steps: [
      { title: '1 · 打开自捏编辑器', text: '侧栏「键盘」进键盘广场，点顶部「自捏键鼠」展开编辑器；右侧大图是实时预览。', view: 'keyboards', action: '去键盘广场' },
      { title: '2 · 调 8 色与字符', text: '底壳、定位板、键帽、强调键、鼠标外壳/描边、滚轮逐改；「深色字符」切换键帽字色。', view: 'keyboards', action: '去调色' },
      { title: '3 · 换键鼠形态', text: '「形态与配件」里鼠标有 8 种造型（椭圆、礼物盒、红包、篮球、复古球、饭团、磁带、南瓜），键盘另有 5 种外壳形态（经典、方糖、圆润、复古、超薄）——改的是轮廓，不只是颜色。', view: 'keyboards', action: '去换造型' },
      { title: '4 · 玩桌垫纹样', text: '10 种程序化纹样任选，或选「无桌垫」；桌垫底色单独调，纹样配色跟着你的强调键走。', view: 'keyboards', action: '去挑桌垫' },
      { title: '5 · 分体键盘与腕托', text: '勾「分体键盘」变左右分体 + 螺旋线，勾「腕托」加同色托板，2D/3D 都同步。', view: 'keyboards', action: '去试试' },
      { title: '6 · 上传自己的图片', text: '在「上传自己的图案」里点选或拖进 PNG/JPG/WEBP，会铺满桌垫背景；点「清除图案」还原。', view: 'keyboards', action: '去上传' },
      { title: '7 · 保存并投稿', text: '取个方案名点「保存并换上」进本机图库；想上架就点「投稿这套」，走键鼠独立审核、进键盘广场。', view: 'keyboards', action: '去保存 / 投稿' },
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

// —— 支持作者：左侧栏入口 + 二维码弹窗 ——
const supportRoot = $<HTMLDivElement>('#ws-support');
const supportBtn = $<HTMLButtonElement>('#btn-support');
const supportClose = $<HTMLButtonElement>('#ws-support-close');

function openSupport(): void {
  supportRoot.hidden = false;
  supportBtn.setAttribute('aria-expanded', 'true');
  translateDom(supportRoot);
  supportClose.focus();
}

function closeSupport(): void {
  supportRoot.hidden = true;
  supportBtn.setAttribute('aria-expanded', 'false');
  supportBtn.focus();
}

supportBtn.addEventListener('click', openSupport);
supportClose.addEventListener('click', closeSupport);
supportRoot.addEventListener('click', (event) => {
  if (event.target === supportRoot) closeSupport();
});
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !supportRoot.hidden) closeSupport();
});


function syncViewFromLocation(): void {
  // 后退到无 hash 的地址时，回落到 ?tab= 再回落到默认 fur，别让视图停在旧页签（问题 4）
  const hashView = window.location.hash.replace(/^#\/?/, '');
  const tabView = new URLSearchParams(window.location.search).get('tab') ?? '';
  const candidate = hashView || tabView || 'fur';
  const view = TABS.some((tab) => tab.id === candidate) ? candidate : 'fur';
  if (view !== currentTab) switchView(view, false);
}
window.addEventListener('hashchange', syncViewFromLocation);
window.addEventListener('popstate', syncViewFromLocation);

sidebarToggle.addEventListener('click', () => {
  const open = !document.querySelector('.studio-shell')?.classList.contains('is-sidebar-open');
  setSidebarOpen(open);
});
sidebarBackdrop.addEventListener('click', () => setSidebarOpen(false));
// 新手引导在小屏要展开侧栏才能高亮侧栏项（问题 14）
window.addEventListener('keyshiba:tour-sidebar', (event) => {
  const open = (event as CustomEvent<{ open: boolean }>).detail?.open;
  if (typeof open === 'boolean') setSidebarOpen(open);
});

for (const btn of Array.from(document.querySelectorAll<HTMLButtonElement>('.ws-chip'))) {
  btn.addEventListener('click', () => {
    const bg = btn.dataset.bg ?? 'cream';
    // 保留 is-3d：切背景不该让 2D 饰品层盖回 3D 画面（问题 7）
    frame.className = `ws-canvas-frame bg-${bg}${renderMode === '3d' ? ' is-3d' : ''}`;
    for (const sibling of Array.from(document.querySelectorAll('.ws-chip'))) sibling.classList.remove('active');
    btn.classList.add('active');
    scheduleDraftSave();
  });
}

nameInput.addEventListener('change', () => {
  skin.name = nameInput.value.trim() || '我的小猫';
  // 名字进撤销栈，撤销/重做时和皮肤一起还原（问题 17）。
  pushHistory();
});

authorInput.addEventListener('change', () => pushHistory());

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
  // 输入框里的 Ctrl+Z 交给浏览器自己撤销文本，不要吞掉（问题 8）
  if (isTypingTarget(event.target)) return;
  if (!(event.ctrlKey || event.metaKey)) return;
  if (event.key.toLowerCase() !== 'z') return;
  // 画板页的 document 级监听已处理，避免重复撤销
  if (event.defaultPrevented) return;
  event.preventDefault();
  if (event.shiftKey) redoActive();
  else undoActive();
});

accessoriesLayer = new AccessoryLayer(
  frame,
  engine,
  onAccessoriesChanged,
  (id) => selectAccessory(id),
  syncAccessoriesTo3dLive,
);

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
  getRenderMode: () => renderMode,
  getAnchorCanvas: () => (renderMode === '3d' ? canvas3d : canvas),
  getRigAnchorsScreen: () => engine3d?.getRigAnchorsScreen() ?? [],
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

// 先恢复本机草稿，再让深链参数覆盖（深链是显式意图，优先级更高）。
restoreDraft();
// Deep links let QA (and shared links) open a specific pet, tab, background or outfit.
const params = new URLSearchParams(window.location.search);
// ?preset= 先铺底子；?pet= 后应用，确保整只猫的分享链优先级最高（问题 18）。
const presetParam = params.get('preset');
if (presetParam) {
  const preset = [...COMMUNITY_PRESETS, ...WORKSHOP_PRESETS].find(
    (item) => item.slug === presetParam || item.id === presetParam,
  );
  if (preset) {
    const next = cloneSkin(preset.skin);
    next.id = 'custom-draft';
    next.builtin = false;
    next.name = preset.title;
    // 走 swapPet 才会标记 pendingPaintClean：否则 IndexedDB 里的旧手绘会串到这套预设上。
    swapPet(next, { keepName: true, keepKeyboard: true, keepBg: true });
    nameInput.value = preset.title;
    if (preset.author) authorInput.value = preset.author;
    activePresetSlug = preset.slug ?? preset.id ?? null;
    externalSkinSet = true;
  }
}
// 分享整只猫的紧凑深链：?pet= 优先级最高，直接还原皮肤/饰品/键盘/名字。
const petParam = params.get('pet');
if (petParam) {
  try {
    const norm = petParam.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(norm);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const shared = JSON.parse(new TextDecoder().decode(bytes)) as {
      n?: string; a?: string; s?: CatSkinConfig; w?: PetAccessory[]; k?: string; g?: string;
    };
    if (shared.s && typeof shared.s === 'object') {
      const next = cloneSkin(shared.s);
      next.id = 'custom-draft';
      next.builtin = false;
      swapPet(next, { keepName: true, keepKeyboard: true, keepBg: true });
      if (typeof shared.n === 'string') nameInput.value = shared.n;
      if (typeof shared.a === 'string') authorInput.value = shared.a;
      if (Array.isArray(shared.w)) {
        worn = shared.w;
        accessoriesLayer?.set(worn);
      }
      if (typeof shared.k === 'string') keyboardSkin = normalizeDeskSkinId(shared.k);
      // 整只猫覆盖了 ?preset=：只有随包带来的 slug 确实指向已知预设时才恢复点赞种子，否则保持 null。
      const sharedSeed = typeof shared.g === 'string' ? shared.g : null;
      const seedPreset = sharedSeed
        ? [...COMMUNITY_PRESETS, ...WORKSHOP_PRESETS].find(
            (item) => item.slug === sharedSeed || item.id === sharedSeed,
          )
        : undefined;
      activePresetSlug = seedPreset ? (seedPreset.slug ?? seedPreset.id ?? null) : null;
      externalSkinSet = true;
    }
  } catch {
    // 坏链忽略，继续走草稿/默认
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
  // 尾巴深链优先，别让 IndexedDB 里的旧 skin 把尾巴参数覆盖回去。
  externalSkinSet = true;
}
const tailLenParam = params.get('taillen');
if (tailLenParam) {
  const tailLen = Number.parseFloat(tailLenParam);
  if (Number.isFinite(tailLen)) {
    skin.tailLengthScale = Math.max(0.6, Math.min(1.4, tailLen));
    externalSkinSet = true;
  }
}

// 深链/草稿已经定下最终状态，立刻落盘一次：之后把一次性深链参数从地址栏清掉也不会丢这只猫。
saveDraft();
history = [snapshotState()];
cursor = 0;
syncCounts();
syncHistory();
applySkin();
// 自捏键鼠若带上传图案，先解码再上桌，避免刷新后首帧桌垫空白（问题 16）。
// 首次 setDeskSkin 仍需同步调用让其它状态就位；解码完成后强制重刷桌垫。
const activeStartupDesk = customDeskRecords.find((record) => record.id === keyboardSkin);
if (activeStartupDesk?.look.artImage) {
  const artImage = activeStartupDesk.look.artImage;
  primeDeskArt(artImage, () => {
    engine.setDeskSkin(keyboardSkin, keyboardSkin, true);
    engine3d?.setDeskSkin(keyboardSkin, keyboardSkin, true);
  });
}
engine.setDeskSkin(keyboardSkin, keyboardSkin, false);
void hydrateCustomAccessories();
revealGroupFor(currentTab);
renderPanel();
requestAnimationFrame(positionNavIndicator);
syncLangBtn();
initLangDom();
installWorkshopDownloadLinks();
// 一次性深链参数已消费并落盘：从地址栏移除，避免刷新时重新覆盖用户编辑（问题 2 / 8）。
// 保留 #/view（当前页，也是后退历史的一部分）与 ?tab=（视图状态）。
{
  const cleaned = new URL(window.location.href);
  let changed = false;
  for (const key of ['theme', 'lang', 'pet', 'preset', 'acc', 'bg', 'tail', 'taillen', 'render']) {
    if (cleaned.searchParams.has(key)) {
      cleaned.searchParams.delete(key);
      changed = true;
    }
  }
  if (changed) window.history.replaceState(null, '', cleaned.toString());
}
syncHistory();
engine.start();
requestAnimationFrame(() => engine.resize());
maybeStartWorkshopTour();
if (params.get('render') === '3d') void setRenderMode('3d');
window.addEventListener('beforeunload', () => {
  // 停止演示打字定时器，避免卸载后回调访问已销毁的引擎。
  stopTypingDemo();
  // 立即落盘草稿与画板工程，避免 250/650ms 防抖还没触发就关页面丢内容。
  window.clearTimeout(draftSaveTimer);
  // 只有本页确有未落盘编辑才强制写；空标签 force 写会反盖另一标签更新的草稿。
  if (draftDirty) saveDraft(true);
  // 画板没启动过就别落盘：此时引擎里只有空白「图层 1」，会覆盖用户已有手绘。
  if (paintStarted) void paintStudio.engine.saveNow();
  stageObserver.disconnect();
  accessoriesLayer?.destroy();
  rigStudio?.destroy();
  disposeCatThumbs();
  engine3d?.dispose();
  engine.stop();
});
