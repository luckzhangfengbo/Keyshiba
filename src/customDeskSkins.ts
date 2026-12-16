/** 工坊自捏键鼠：沿用参考站的 8 色键鼠模型，注册为运行时 DeskSkin。 */

import {
  DESK_SKIN_ORDER,
  DESK_STANDEE_FRAMES,
  DESK_STANDEE_IMAGE_MAX_LENGTH,
  deskSkins,
  isDeskSkinId,
  normalizeDeskLighting,
  registerDeskSkin,
  unregisterDeskSkin,
  type DeskLighting,
  type DeskMatMotif,
  type DeskMatPalette,
  type DeskMouseShape,
  type DeskKeyboardShape,
  type DeskSkin,
  type DeskStandee,
  type DeskStandeeFrame,
} from './deskSkins.ts';
import { primeDeskArt } from './deskMatMotifs.ts';

export const MOUSE_SHAPES: DeskMouseShape[] = [
  'oval',
  'gift',
  'hongbao',
  'basketball',
  'retroball',
  'onigiri',
  'cassette',
  'pumpkin',
];

export const MAT_MOTIFS: DeskMatMotif[] = [
  'snow', 'clouds', 'petals', 'hex', 'dots', 'bento', 'grid', 'deepsea', 'grape', 'spooky',
];

export const KEYBOARD_SHAPES: DeskKeyboardShape[] = ['classic', 'squircle', 'rounded', 'retro', 'low'];

/** 桌垫内联图案整串 data URL 的长度上限，避免 localStorage / 分享链被单张图撑爆。 */
export const DESK_ART_IMAGE_MAX_LENGTH = 1024 * 1024;

export interface DeskLook {
  base: string;
  deck: string;
  key: string;
  accent: string;
  mouseBody: string;
  mouseBorder: string;
  wheel: string;
  darkText: boolean;
  /** 鼠标造型（引擎原生支持 8 种）。 */
  mouseShape: DeskMouseShape;
  /** 键盘外壳形态（5 种，改变轮廓而非配色）。 */
  keyboardShape: DeskKeyboardShape;
  /** 桌垫纹样；'none' 表示不要桌垫。 */
  matMotif: DeskMatMotif | 'none';
  /** 桌垫底色。 */
  matBase: string;
  /** 分体键盘。 */
  split: boolean;
  /** 腕托。 */
  wristRest: boolean;
  /** 自己上传的桌垫图案（data URL，随 .kspet 与本机保存）。 */
  artImage?: string;
  /** 键盘灯光效果（缺省 = 无灯光）。 */
  lighting?: DeskLighting;
  /** 键盘角落亚克力立牌（data URL 图案 + 画框 + 摆放侧）。 */
  standee?: DeskStandee;
}

export {
  DESK_STANDEE_FRAMES,
  DESK_STANDEE_IMAGE_MAX_LENGTH,
  type DeskStandee,
  type DeskStandeeFrame,
} from './deskSkins.ts';

export interface CustomDeskRecord {
  id: string;
  name: string;
  look: DeskLook;
  createdAt: string;
}

const STORAGE_KEY = 'keyshiba.workshop.customDesks';
const HEX = /^#[0-9a-f]{6}$/i;

export const REFERENCE_LOOK: DeskLook = {
  base: '#1A1A1F',
  deck: '#242429',
  key: '#F7F6F0',
  accent: '#F7B329',
  mouseBody: '#F4F2EC',
  mouseBorder: '#242429',
  wheel: '#F5B029',
  darkText: true,
  mouseShape: 'oval',
  keyboardShape: 'classic',
  matMotif: 'dots',
  matBase: '#f1ede4',
  split: false,
  wristRest: false,
};

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function rgb(hex: string): [number, number, number] {
  const clean = HEX.test(hex) ? hex : '#000000';
  return [
    parseInt(clean.slice(1, 3), 16),
    parseInt(clean.slice(3, 5), 16),
    parseInt(clean.slice(5, 7), 16),
  ];
}

function toHex([r, g, b]: [number, number, number]): string {
  return `#${[r, g, b].map((v) => clampByte(v).toString(16).padStart(2, '0')).join('')}`;
}

export function shade(color: string, amount: number): string {
  const [r, g, b] = rgb(color);
  if (amount >= 0) {
    return toHex([r + (255 - r) * amount, g + (255 - g) * amount, b + (255 - b) * amount]);
  }
  const k = 1 + amount;
  return toHex([r * k, g * k, b * k]);
}

export function isDark(color: string): boolean {
  const [r, g, b] = rgb(color);
  return (r * 299 + g * 587 + b * 114) / 1000 < 150;
}

export function sanitizeLook(raw: Partial<DeskLook> | undefined | null): DeskLook {
  const pick = (key: keyof DeskLook, fallback: string): string => {
    const value = raw?.[key];
    return typeof value === 'string' && HEX.test(value) ? value : fallback;
  };
  const shape = raw?.mouseShape;
  const kbShape = raw?.keyboardShape;
  const motif = raw?.matMotif;
  const art = raw?.artImage;
  return {
    base: pick('base', REFERENCE_LOOK.base),
    deck: pick('deck', REFERENCE_LOOK.deck),
    key: pick('key', REFERENCE_LOOK.key),
    accent: pick('accent', REFERENCE_LOOK.accent),
    mouseBody: pick('mouseBody', REFERENCE_LOOK.mouseBody),
    mouseBorder: pick('mouseBorder', REFERENCE_LOOK.mouseBorder),
    wheel: pick('wheel', REFERENCE_LOOK.wheel),
    darkText: typeof raw?.darkText === 'boolean' ? raw.darkText : isDark(raw?.key ?? REFERENCE_LOOK.key) === false,
    mouseShape: MOUSE_SHAPES.includes(shape as DeskMouseShape) ? (shape as DeskMouseShape) : 'oval',
    keyboardShape: KEYBOARD_SHAPES.includes(kbShape as DeskKeyboardShape)
      ? (kbShape as DeskKeyboardShape)
      : 'classic',
    matMotif: motif === 'none' || MAT_MOTIFS.includes(motif as DeskMatMotif)
      ? (motif as DeskMatMotif | 'none')
      : 'dots',
    matBase: pick('matBase', REFERENCE_LOOK.matBase),
    split: raw?.split === true,
    wristRest: raw?.wristRest === true,
    // 只接受内联 PNG/JPEG/WebP 且整串不超过 1MB，避免把任意文本/超大图塞进皮肤数据
    artImage:
      typeof art === 'string' && art.length <= DESK_ART_IMAGE_MAX_LENGTH && /^data:image\/(png|jpeg|webp);base64,/.test(art)
        ? art
        : undefined,
    lighting: normalizeDeskLighting(raw?.lighting),
    standee: sanitizeStandee(raw?.standee),
  };
}

function sanitizeStandee(raw: unknown): DeskStandee | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Partial<DeskStandee>;
  const image =
    typeof obj.image === 'string' &&
    obj.image.length <= DESK_STANDEE_IMAGE_MAX_LENGTH &&
    /^data:image\/png;base64,/.test(obj.image)
      ? obj.image
      : undefined;
  if (!image) return undefined;
  const frame = DESK_STANDEE_FRAMES.includes(obj.frame as DeskStandeeFrame)
    ? (obj.frame as DeskStandeeFrame)
    : 'none';
  const side: 'left' | 'right' = obj.side === 'left' ? 'left' : 'right';
  return { image, frame, side };
}

/** 把内置 DeskSkin 转成 8 色参考模型，供卡片预览和“以这套为基础改”使用。 */
export function lookFromDeskSkin(id: string): DeskLook {
  const skin = deskSkins[id] ?? deskSkins.classic;
  return sanitizeLook({
    base: skin.keyboard.shell,
    deck: skin.keyboard.plate,
    key: skin.keyboard.capTop,
    accent: skin.keyboard.orangeTop,
    mouseBody: skin.mouse.palmTop,
    mouseBorder: skin.mouse.outline,
    wheel: skin.mouse.wheel,
    darkText: !isDark(skin.keyboard.capInk),
    mouseShape: skin.mouseShape,
    keyboardShape: skin.keyboardShape ?? 'classic',
    matMotif: skin.mat?.motif ?? 'none',
    matBase: skin.mat?.base ?? REFERENCE_LOOK.matBase,
    split: Boolean(skin.split),
    wristRest: Boolean(skin.wristRest),
    artImage: skin.mat?.artImage,
    lighting: skin.lighting,
  });
}

export function buildDeskSkinFromRecord(record: CustomDeskRecord): DeskSkin {
  const look = sanitizeLook(record.look);
  const shape: DeskMouseShape = look.mouseShape;
  // 桌垫：纹样 'none' 时不给桌垫；上传了图片就把图案画进桌垫底色。
  const mat: DeskMatPalette | null = look.matMotif === 'none'
    ? null
    : {
        base: look.matBase,
        edge: shade(look.matBase, -0.12),
        motif: look.matMotif,
        motifColors: [look.accent, shade(look.deck, 0.24), shade(look.key, -0.06)],
        ...(look.artImage ? { artImage: look.artImage } : {}),
      };
  return {
    id: record.id,
    nameKey: record.name || '自捏键鼠',
    descKey: '自捏键鼠配色 · 可随时改',
    custom: true,
    mouseShape: shape,
    keyboardShape: look.keyboardShape,
    keyboard: {
      capTop: look.key,
      capSide: shade(look.key, -0.12),
      capInk: look.darkText ? '#242429' : '#E8EDF2',
      pressedInk: '#111214',
      modTop: look.deck,
      modSide: shade(look.deck, -0.1),
      orangeTop: look.accent,
      orangeSide: shade(look.accent, -0.16),
      plate: look.deck,
      shell: look.base,
      shellEdge: shade(look.base, 0.14),
      underShadow: shade(look.base, -0.28),
      side3d: shade(look.key, -0.18),
      base3d: look.base,
      bezel3d: shade(look.base, 0.12),
      plate3d: look.deck,
    },
    mouse: {
      base: shade(look.mouseBody, -0.14),
      palmTop: look.mouseBody,
      palmBottom: shade(look.mouseBody, -0.05),
      button: shade(look.mouseBody, 0.04),
      seam: 'rgba(36,36,41,0.28)',
      seamStrong: look.mouseBorder,
      wheelHousing: shade(look.mouseBody, -0.3),
      wheel: look.wheel,
      outline: look.mouseBorder,
      legend: 'rgba(72,76,86,0.56)',
      trim: look.accent,
    },
    mat,
    ...(look.split ? { split: { cableColor: look.accent } } : {}),
    wristRest: look.wristRest ? look.deck : null,
    ...(look.lighting ? { lighting: look.lighting } : {}),
    ...(look.standee ? { standee: look.standee } : {}),
    kbPreview: [look.base, look.deck, look.key, look.accent],
    mousePreview: [look.mouseBody, look.mouseBorder, look.wheel, look.accent],
  };
}

export function registerCustomDesk(record: CustomDeskRecord): void {
  registerDeskSkin(buildDeskSkinFromRecord(record));
}

export function unregisterCustomDesk(id: string): void {
  unregisterDeskSkin(id);
}

export function loadCustomDesks(): CustomDeskRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed.filter(
      (item): item is CustomDeskRecord => Boolean(item && typeof item === 'object' && typeof item.id === 'string'),
    );
    // 旧版本曾把内置主题 id 存成自捏记录，启动时注册会覆盖内置皮肤：过滤掉并写回清理结果。
    const cleaned = valid.filter((item) => !(DESK_SKIN_ORDER as readonly string[]).includes(item.id));
    const records = cleaned.map((item) => ({
      id: item.id,
      name: typeof item.name === 'string' && item.name.trim() ? item.name.trim().slice(0, 32) : '自捏键鼠',
      look: sanitizeLook(item.look as Partial<DeskLook>),
      createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
    }));
    if (records.length !== valid.length) saveCustomDesks(records);
    return records;
  } catch {
    return [];
  }
}

export function saveCustomDesks(records: CustomDeskRecord[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch {
    // 隐私模式写不了，本次会话仍然可用
  }
}

export function makeCustomDeskId(): string {
  return `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/** 导入 .kspet 时随包键鼠主题的落地结果。 */
export interface AdoptedDeskSkin {
  /** 可以安全写进设置的 id：内置主题，或本机已注册的自捏主题。 */
  id: string;
  /** 自捏主题重建出来的记录；内置主题没有。 */
  record?: CustomDeskRecord;
}

/**
 * 把 `.kspet` 随包携带的键鼠主题落到本机：
 * - 内置 id：原样返回，调用方直接写进设置即可。
 * - 自捏 look：按 look 重建记录写进本地列表并注册，导入后仍能继续编辑、再次分享。
 * - 未知 id 又没有 look：返回 undefined，避免把设置写成本机解析不了的死 id。
 * 与 src-tauri/src/config.rs 的 `normalize_desk_skin` 约定一致：自捏 id 必须是 `custom-` 前缀。
 */
export function adoptImportedDeskSkin(raw: unknown): AdoptedDeskSkin | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const input = raw as { id?: unknown; name?: unknown; look?: unknown };
  const rawId = typeof input.id === 'string' ? input.id.trim().toLowerCase().slice(0, 48) : '';
  if (!rawId) return undefined;
  if (isDeskSkinId(rawId)) return { id: rawId };
  if (!input.look || typeof input.look !== 'object' || Array.isArray(input.look)) return undefined;

  const look = sanitizeLook(input.look as Partial<DeskLook>);
  // 来源机器上的自捏 id 未必合规（旧版本、手改文件），形状不对就换一个本机 id。
  const id = /^custom-[a-z0-9_-]{1,40}$/.test(rawId) ? rawId : makeCustomDeskId();
  const name = typeof input.name === 'string' && input.name.trim()
    ? input.name.trim().slice(0, 32)
    : '导入的键鼠配色';
  const record: CustomDeskRecord = { id, name, look, createdAt: new Date().toISOString() };
  const records = loadCustomDesks();
  const existing = records.findIndex((item) => item.id === id);
  if (existing >= 0) records[existing] = record;
  else records.unshift(record);
  registerCustomDesk(record);
  saveCustomDesks(records);
  // 桌垫图案是 data URL：先预解码，引擎下一帧会按 deskArtKey 重建桌垫。
  if (record.look.artImage) primeDeskArt(record.look.artImage);
  return { id, record };
}

export function randomDeskLook(): DeskLook {
  const hue = Math.floor(Math.random() * 360);
  const hsl = (s: number, l: number): string => {
    const a = s * Math.min(l, 1 - l);
    const f = (n: number): number => {
      const k = (n + hue / 30) % 12;
      return l - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1)));
    };
    return toHex([f(0) * 255, f(8) * 255, f(4) * 255]);
  };
  const key = hsl(0.22, 0.93);
  return sanitizeLook({
    base: hsl(0.38, 0.2),
    deck: hsl(0.3, 0.3),
    key,
    accent: hsl(0.78, 0.6),
    mouseBody: key,
    mouseBorder: hsl(0.3, 0.18),
    wheel: hsl(0.78, 0.6),
    darkText: true,
    mouseShape: MOUSE_SHAPES[Math.floor(Math.random() * MOUSE_SHAPES.length)],
    keyboardShape: KEYBOARD_SHAPES[Math.floor(Math.random() * KEYBOARD_SHAPES.length)],
    matMotif: MAT_MOTIFS[Math.floor(Math.random() * MAT_MOTIFS.length)],
    matBase: hsl(0.14, 0.9),
    split: Math.random() < 0.25,
    wristRest: Math.random() < 0.35,
  });
}

// 猫 → 键鼠主题 id：上桌 / 导入 .kspet 时记一笔，删除猫时才知道该清掉哪套主题。
const CAT_DESK_STORAGE_KEY = 'keyshiba.catDeskSkins';

function readCatDeskMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(CAT_DESK_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'string' && value.trim()) {
        out[key] = value.trim().slice(0, 48);
      }
    }
    return out;
  } catch {
    return {};
  }
}

function writeCatDeskMap(map: Record<string, string>): void {
  try {
    localStorage.setItem(CAT_DESK_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // 隐私模式写不了，本次会话仍然可用
  }
}

export function setCatDeskSkin(catId: string, deskSkinId: string): void {
  const cat = catId.trim();
  const desk = deskSkinId.trim();
  if (!cat || !desk) return;
  const map = readCatDeskMap();
  map[cat] = desk;
  writeCatDeskMap(map);
}

export function getCatDeskSkin(catId: string): string | undefined {
  return readCatDeskMap()[catId.trim()] || undefined;
}

export function removeCatDeskSkin(catId: string): string | undefined {
  const clean = catId.trim();
  const map = readCatDeskMap();
  const desk = map[clean];
  if (!desk) return undefined;
  delete map[clean];
  writeCatDeskMap(map);
  return desk;
}

/** 是否还有猫引用这套键鼠主题（直接查关联表，避免菜单里的猫列表短暂过期）。 */
export function isCatDeskSkinLinked(deskSkinId: string): boolean {
  const clean = deskSkinId.trim();
  return Boolean(clean) && Object.values(readCatDeskMap()).includes(clean);
}
