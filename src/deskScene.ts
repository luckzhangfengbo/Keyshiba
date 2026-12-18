/**
 * 桌面摆件 + 环境氛围：引擎无关的共享层。
 *
 * 这里只放“纯逻辑”——设置类型与规范化、摆件在桌面上的落点、随皮肤取色、
 * 时段/季节/盆栽生长判断。2D 引擎、3D 引擎和菜单都从这里取同一份定义，
 * 避免三处各写一遍后漂移。
 */

export type DeskCupStyle = 'cream' | 'glass' | 'enamel';
export type DeskLampShade = 'warm' | 'mint' | 'rose';
export type DeskPropId = 'cup' | 'clock' | 'lamp' | 'plant' | 'fishTank';

export const DESK_CUP_STYLES = ['cream', 'glass', 'enamel'] as const;
export const DESK_LAMP_SHADES = ['warm', 'mint', 'rose'] as const;
export const DESK_PROP_IDS: readonly DeskPropId[] = ['cup', 'clock', 'lamp', 'plant', 'fishTank'];
export const AMBIENT_IDS: readonly (keyof AmbientSettings)[] = ['snow', 'rain', 'dust', 'fireflies', 'petals'];

export function isDeskPropId(value: string | undefined): value is DeskPropId {
  return value !== undefined && (DESK_PROP_IDS as readonly string[]).includes(value);
}

export function isAmbientId(value: string | undefined): value is keyof AmbientSettings {
  return value !== undefined && (AMBIENT_IDS as readonly string[]).includes(value);
}

export interface DeskPropsSettings {
  cup: boolean;
  cupStyle: DeskCupStyle;
  clock: boolean;
  lamp: boolean;
  lampShade: DeskLampShade;
  plant: boolean;
  /** 盆栽种下的时间（epoch ms）；null = 首次开启时由前端补上 */
  plantPlantedAt: number | null;
  /** 最近一次浇水的时间（epoch ms） */
  plantWateredAt: number | null;
  fishTank: boolean;
}

export interface AmbientSettings {
  snow: boolean;
  rain: boolean;
  dust: boolean;
  fireflies: boolean;
  /** 樱花 / 落叶，按月份自动选择 */
  petals: boolean;
}

export const DEFAULT_DESK_PROPS: Readonly<DeskPropsSettings> = Object.freeze({
  cup: false,
  cupStyle: 'cream',
  clock: false,
  lamp: false,
  lampShade: 'warm',
  plant: false,
  plantPlantedAt: null,
  plantWateredAt: null,
  fishTank: false,
});

export const DEFAULT_AMBIENT: Readonly<AmbientSettings> = Object.freeze({
  snow: false,
  rain: false,
  dust: false,
  fireflies: false,
  petals: false,
});

function flag(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function timestamp(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : null;
}

/** 把任意来源（磁盘 / IPC / 菜单）的摆件设置收敛成完整对象，缺项一律取默认值。 */
export function normalizeDeskProps(raw: unknown): DeskPropsSettings {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof DeskPropsSettings, unknown>>;
  const d = DEFAULT_DESK_PROPS;
  const cupStyle = DESK_CUP_STYLES.includes(src.cupStyle as DeskCupStyle) ? (src.cupStyle as DeskCupStyle) : d.cupStyle;
  const lampShade = DESK_LAMP_SHADES.includes(src.lampShade as DeskLampShade)
    ? (src.lampShade as DeskLampShade)
    : d.lampShade;
  return {
    cup: flag(src.cup, d.cup),
    cupStyle,
    clock: flag(src.clock, d.clock),
    lamp: flag(src.lamp, d.lamp),
    lampShade,
    plant: flag(src.plant, d.plant),
    plantPlantedAt: timestamp(src.plantPlantedAt),
    plantWateredAt: timestamp(src.plantWateredAt),
    fishTank: flag(src.fishTank, d.fishTank),
  };
}

export function normalizeAmbient(raw: unknown): AmbientSettings {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof AmbientSettings, unknown>>;
  const d = DEFAULT_AMBIENT;
  return {
    snow: flag(src.snow, d.snow),
    rain: flag(src.rain, d.rain),
    dust: flag(src.dust, d.dust),
    fireflies: flag(src.fireflies, d.fireflies),
    petals: flag(src.petals, d.petals),
  };
}

export function deskPropsEquals(a: DeskPropsSettings, b: DeskPropsSettings): boolean {
  return (
    a.cup === b.cup &&
    a.cupStyle === b.cupStyle &&
    a.clock === b.clock &&
    a.lamp === b.lamp &&
    a.lampShade === b.lampShade &&
    a.plant === b.plant &&
    a.plantPlantedAt === b.plantPlantedAt &&
    a.plantWateredAt === b.plantWateredAt &&
    a.fishTank === b.fishTank
  );
}

export function ambientEquals(a: AmbientSettings, b: AmbientSettings): boolean {
  return a.snow === b.snow && a.rain === b.rain && a.dust === b.dust && a.fireflies === b.fireflies && a.petals === b.petals;
}

/** 夜间：18 点到次日 7 点。台灯在这个时段自动亮，萤火虫也只在夜间出现。 */
export function isNightHour(hour: number = new Date().getHours()): boolean {
  return hour >= 18 || hour < 7;
}

/** 花瓣季节：3-5 月樱花，9-11 月落叶，其余月份用淡绿色的新叶。 */
export type PetalSeason = 'sakura' | 'leaf' | 'fresh';

export function petalSeasonForMonth(month: number): PetalSeason {
  const m = ((Math.floor(month) - 1) % 12 + 12) % 12 + 1;
  if (m >= 3 && m <= 5) return 'sakura';
  if (m >= 9 && m <= 11) return 'leaf';
  return 'fresh';
}

/** 盆栽生长阶段：0 幼芽 → 3 成熟，按种下后的天数推进。 */
export type PlantStage = 0 | 1 | 2 | 3;

const PLANT_STAGE_DAYS: Readonly<Record<Exclude<PlantStage, 0>, number>> = { 1: 1, 2: 3, 3: 7 };

export function plantGrowthStage(plantedAt: number | null, nowMs: number = Date.now()): PlantStage {
  if (plantedAt === null || !Number.isFinite(plantedAt)) return 0;
  const days = Math.max(0, (nowMs - plantedAt) / 86_400_000);
  if (days >= PLANT_STAGE_DAYS[3]) return 3;
  if (days >= PLANT_STAGE_DAYS[2]) return 2;
  if (days >= PLANT_STAGE_DAYS[1]) return 1;
  return 0;
}

/** 超过 3 天没浇水就蔫；从没浇过则从种下那一刻算起。 */
export const PLANT_THIRSTY_AFTER_MS = 3 * 86_400_000;

export function isPlantThirsty(settings: DeskPropsSettings, nowMs: number = Date.now()): boolean {
  const anchor = settings.plantWateredAt ?? settings.plantPlantedAt;
  if (anchor === null) return false;
  return nowMs - anchor > PLANT_THIRSTY_AFTER_MS;
}

// ---------------------------------------------------------------------------
// 布局：2D / 3D 引擎和测试共用同一份落点计算
// ---------------------------------------------------------------------------

export interface DeskSlot {
  x: number;
  z: number;
}

/** 键盘在桌面上的占位（引擎坐标）。 */
export interface DeskBoardBox {
  centerX: number;
  centerZ: number;
  width: number;
  depth: number;
  /** 键盘右缘的 x */
  right: number;
}

export const DESK_PROP_COL_GAP = 0.36;

/**
 * 3D 摆件落点（deskGroup 局部坐标，y=0 为桌面）。
 *
 * 键盘前沿不能放高东西：机位仰角只有 24.5°，会挡住空格那一排键。所以
 * 台灯 / 时钟 / 鱼缸排成右侧一列（桌垫会相应向右让出一截），杯子放在猫的右前方、
 * 盆栽放在左后角——都在键盘后沿之前、猫的身边，既不压键位也不挡视线。
 */
export function deskPropSlots3d(board: DeskBoardBox, padEnabled: boolean): Record<DeskPropId, DeskSlot> {
  const colX = board.right + DESK_PROP_COL_GAP;
  const backEdge = board.centerZ - board.depth / 2;
  return {
    lamp: { x: colX, z: board.centerZ - 0.5 },
    clock: { x: colX, z: board.centerZ + 0.04 },
    fishTank: { x: colX, z: board.centerZ + 0.56 },
    cup: { x: board.centerX + board.width * 0.18, z: backEdge - 0.13 },
    plant: {
      x: Math.min(-1.3, board.centerX - board.width / 2 - 0.36),
      z: backEdge - (padEnabled ? 0.1 : 0.14),
    },
  };
}

/** 2D 摆件落点（引擎逻辑像素，y 向下）。 */
export interface DeskSlots2dInput {
  /** 桌垫右缘 */
  matRight: number;
  kbCenterY: number;
  kbHeight: number;
  /** 皮肤带腕托时前沿要让出 26px */
  wristRest: boolean;
  logicalH: number;
}

export function deskPropSlots2d(input: DeskSlots2dInput): Record<DeskPropId, { x: number; y: number }> {
  const halfH = input.kbHeight / 2;
  const front = input.kbCenterY + halfH + (input.wristRest ? 26 : 0) + 4;
  const bottom = (y: number): number => Math.min(input.logicalH - 10, y);
  return {
    lamp: { x: input.matRight - 30, y: input.kbCenterY - halfH - 4 },
    clock: { x: input.matRight - 31, y: input.kbCenterY + 6 },
    fishTank: { x: input.matRight - 36, y: Math.min(input.logicalH - 8, front + 24) },
    cup: { x: 62, y: Math.min(input.logicalH - 12, front + 22) },
    plant: { x: 28, y: bottom(front + 20) },
  };
}

// ---------------------------------------------------------------------------
// 配色
// ---------------------------------------------------------------------------

export interface DeskScenePalette {
  /** 主色：杯身 / 花盆 */
  primary: string;
  /** 次色：花盆托盘、杯把 */
  secondary: string;
  /** 深色描边与底座 */
  deep: string;
  /** 浅色高光 */
  light: string;
  /** 台灯灯光色 */
  lampGlow: string;
}

const LAMP_GLOW: Readonly<Record<DeskLampShade, string>> = {
  warm: '#ffd9a0',
  mint: '#c9f3dc',
  rose: '#ffd3dd',
};

/**
 * 摆件配色跟随当前键盘皮肤，保证和键盘、桌垫是同一套颜色。
 * skinAccent 由调用方从皮肤调色板里挑一个有辨识度的颜色传入。
 */
export function deskScenePalette(skinAccent: string | null | undefined, lampShade: DeskLampShade): DeskScenePalette {
  const accent = skinAccent && /^#[0-9a-f]{6}$/i.test(skinAccent) ? skinAccent : '#f2b56b';
  return {
    primary: accent,
    secondary: mixHex(accent, '#ffffff', 0.35),
    deep: mixHex(accent, '#1f2126', 0.62),
    light: mixHex(accent, '#ffffff', 0.72),
    lampGlow: LAMP_GLOW[lampShade] ?? LAMP_GLOW.warm,
  };
}

/** 两个 #rrggbb 之间线性混合（t=0 取 a，t=1 取 b）。 */
export function mixHex(a: string, b: string, t: number): string {
  const pa = parseHex(a);
  const pb = parseHex(b);
  if (!pa || !pb) return a;
  const k = Math.min(1, Math.max(0, t));
  const ch = (i: number): number => Math.round(pa[i] + (pb[i] - pa[i]) * k);
  return `#${[ch(0), ch(1), ch(2)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

export function parseHex(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
