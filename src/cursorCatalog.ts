/**
 * 桌面光标角色目录。
 * 内置角色素材直接取自开源项目（见 public/cursor-pets/），点选即用，无需用户导入。
 */
export type CursorRenderKind = 'svg' | 'frames' | 'states' | 'sheet';

export interface CursorCharacter {
  id: string;
  name: string;
  title: string;
  color: string;
  accent: string;
  hair: string;
  kind?: CursorRenderKind;
  basePath?: string;
  preview?: string;
  baseSize?: number;
  fps?: number;
  frames?: { walk?: string[]; idle?: string[]; sleep?: string[] };
  states?: { walk?: string; idle?: string; sleep?: string };
  sheet?: {
    file: string;
    tileWidth: number;
    tileHeight: number;
    columns: number;
    rows: number;
    fps: number;
    walkRow: number;
    idleRow: number;
    sleepRow: number;
    counts: { walk: number; idle: number; sleep: number };
  };
}

export interface CursorSheetManifest {
  tileWidth?: number;
  tileHeight?: number;
  columns?: number;
  frames?: {
    walk?: number[];
    idle?: number[];
    sleep?: number[];
  };
  fps?: number;
}

export interface CursorPetConfig {
  enabled: boolean;
  character: string;
  scale: number;
  opacity: number;
  speed: number;
  distance: number;
  smoothness: number;
  sleep_after_secs: number;
}

export const DEFAULT_CURSOR_CONFIG: CursorPetConfig = {
  enabled: false,
  character: 'nailong-3d',
  scale: 0.85,
  opacity: 1,
  speed: 220,
  distance: 70,
  smoothness: 160,
  sleep_after_secs: 6,
};

const seq = (prefix: string, count: number): string[] =>
  Array.from({ length: count }, (_, i) => `${prefix}-${String(i).padStart(2, '0')}.webp`);

export const CURSOR_CHARACTERS: CursorCharacter[] = [
  {
    id: 'nailong-3d',
    name: '奶龙',
    title: '3D 逐帧 · 37 帧',
    color: '#F6C244',
    accent: '#D98A2B',
    hair: '#E8AE37',
    kind: 'frames',
    basePath: '/cursor-pets/nailong-3d/frames',
    preview: 'idle-00.webp',
    baseSize: 120,
    fps: 8,
    frames: {
      idle: seq('idle', 6),
      walk: seq('walk', 8),
      sleep: seq('sleep', 6),
    },
  },
  {
    id: 'gongsun-li',
    name: '公孙离',
    title: '离恨烟 · Q 版国风',
    color: '#E8C7A0',
    accent: '#2F6F68',
    hair: '#26242B',
    kind: 'states',
    basePath: '/cursor-pets/gongsun-li',
    preview: 'idle.webp',
    baseSize: 128,
    states: {
      idle: 'idle.webp',
      walk: 'idle.webp',
      sleep: 'sleep.webp',
    },
  },
  {
    id: 'nailong-2d',
    name: '奶龙像素',
    title: '2D 卡通 · 8×11 精灵图',
    color: '#FFD34E',
    accent: '#E59A2E',
    hair: '#F2B832',
    kind: 'sheet',
    basePath: '/cursor-pets/nailong-2d',
    baseSize: 112,
    sheet: {
      file: 'spritesheet.webp',
      tileWidth: 192,
      tileHeight: 208,
      columns: 8,
      rows: 11,
      fps: 8,
      walkRow: 1,
      idleRow: 0,
      sleepRow: 6,
      counts: { walk: 8, idle: 7, sleep: 6 },
    },
  },
  { id: 'feng-baobao', name: '冯宝宝', title: '阿无 · 不死之身', color: '#7EC8E3', accent: '#2F4F6F', hair: '#22242A', kind: 'svg' },
  { id: 'zhang-chulan', name: '张楚岚', title: '炁体源流 · 不摇碧莲', color: '#3B82F6', accent: '#DC2626', hair: '#1F2937', kind: 'svg' },
  { id: 'zhuge-qing', name: '诸葛青', title: '武侯奇门 · 情报', color: '#10B981', accent: '#0F766E', hair: '#27272A', kind: 'svg' },
  { id: 'xia-he', name: '夏禾', title: '全性 · 刮骨刀', color: '#EC4899', accent: '#7C3AED', hair: '#3B1D2E', kind: 'svg' },
  { id: 'zhang-lingyu', name: '张灵玉', title: '五雷正法 · 通天箓', color: '#E2E8F0', accent: '#3B82F6', hair: '#E5E7EB', kind: 'svg' },
  { id: 'liu-yanyan', name: '柳妍妍', title: '全性 · 尸傀术', color: '#A855F7', accent: '#84CC16', hair: '#4C1D95', kind: 'svg' },
];

export function findCharacter(id: string): CursorCharacter | undefined {
  return CURSOR_CHARACTERS.find((c) => c.id === id);
}

/** 生成原创 Q 版占位 SVG（角色设定配色 + 名称），不引用任何官方立绘。 */
export function placeholderAvatarSvg(char: CursorCharacter, sleeping = false): string {
  const eye = sleeping
    ? `<path d="M22 31q4 3 8 0M46 31q4 3 8 0" stroke="#1F2430" stroke-width="2.4" fill="none" stroke-linecap="round"/>`
    : `<circle cx="26" cy="31" r="3.1" fill="#1F2430"/><circle cx="50" cy="31" r="3.1" fill="#1F2430"/><circle cx="27" cy="30" r="1" fill="#fff"/><circle cx="51" cy="30" r="1" fill="#fff"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 76 88" width="76" height="88">
  <ellipse cx="38" cy="82" rx="21" ry="4" fill="rgba(0,0,0,.18)"/>
  <path d="M20 62c0-9 8-15 18-15s18 6 18 15v13H20z" fill="${char.accent}"/>
  <path d="M28 47h20v9c-3 3-17 3-20 0z" fill="${char.color}"/>
  <rect x="24" y="56" width="6" height="16" rx="3" fill="${char.color}"/>
  <rect x="46" y="56" width="6" height="16" rx="3" fill="${char.color}"/>
  <ellipse cx="38" cy="31" rx="21" ry="20" fill="#FFE7D6"/>
  <path d="M17 28c0-14 9-21 21-21s21 7 21 21c-3-6-8-10-13-10-5 5-17 6-29 10z" fill="${char.hair}"/>
  <path d="M16 27c-2 8-1 16 3 20 1-7 2-14 4-19zM60 27c2 8 1 16-3 20-1-7-2-14-4-19z" fill="${char.hair}"/>
  ${eye}
  <ellipse cx="20" cy="37" rx="3.5" ry="2" fill="#FCA5A5" opacity=".55"/>
  <ellipse cx="56" cy="37" rx="3.5" ry="2" fill="#FCA5A5" opacity=".55"/>
  <path d="M34 40q4 3 8 0" stroke="#B45309" stroke-width="1.8" fill="none" stroke-linecap="round"/>
</svg>`;
}

export function parseManifest(raw: string): CursorSheetManifest | null {
  if (!raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as CursorSheetManifest;
    if (parsed && typeof parsed === 'object') return parsed;
  } catch {
    // 非法 manifest 回退到默认网格
  }
  return null;
}
