/** 工坊自捏键鼠：沿用参考站的 8 色键鼠模型，注册为运行时 DeskSkin。 */

import {
  deskSkins,
  registerDeskSkin,
  unregisterDeskSkin,
  type DeskMouseShape,
  type DeskSkin,
} from './deskSkins';

export interface DeskLook {
  base: string;
  deck: string;
  key: string;
  accent: string;
  mouseBody: string;
  mouseBorder: string;
  wheel: string;
  darkText: boolean;
}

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
  return {
    base: pick('base', REFERENCE_LOOK.base),
    deck: pick('deck', REFERENCE_LOOK.deck),
    key: pick('key', REFERENCE_LOOK.key),
    accent: pick('accent', REFERENCE_LOOK.accent),
    mouseBody: pick('mouseBody', REFERENCE_LOOK.mouseBody),
    mouseBorder: pick('mouseBorder', REFERENCE_LOOK.mouseBorder),
    wheel: pick('wheel', REFERENCE_LOOK.wheel),
    darkText: typeof raw?.darkText === 'boolean' ? raw.darkText : isDark(raw?.key ?? REFERENCE_LOOK.key) === false,
  };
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
  });
}

export function buildDeskSkinFromRecord(record: CustomDeskRecord): DeskSkin {
  const look = sanitizeLook(record.look);
  const shape: DeskMouseShape = 'oval';
  return {
    id: record.id,
    nameKey: record.name || '自捏键鼠',
    descKey: '自捏键鼠配色 · 可随时改',
    custom: true,
    mouseShape: shape,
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
    mat: {
      base: '#f1ede4',
      edge: '#ded7c9',
      motif: 'dots',
      motifColors: [look.accent, shade(look.deck, 0.2)],
    },
    wristRest: null,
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
    return parsed
      .filter((item): item is CustomDeskRecord => Boolean(item && typeof item === 'object' && typeof item.id === 'string'))
      .map((item) => ({
        id: item.id,
        name: typeof item.name === 'string' && item.name.trim() ? item.name.trim().slice(0, 32) : '自捏键鼠',
        look: sanitizeLook(item.look as Partial<DeskLook>),
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
      }));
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
  });
}
