/**
 * 季节 / 节日收藏图鉴（dev-only POC）数据层。
 *
 * 复用 petOutfits.ts 的 11 套 SKIN_SETS 与 companionMemory 的 wornSetIds 点亮记录；
 * 不新增 outfit id，不修改 Rust 侧设置白名单。seedCollection 只重写本地记忆，
 * 让 1280×720 截图可以稳定复现 all / none / partial 三种状态。
 */

import {
  loadMemory,
  saveMemory,
  seedMemory,
  type MemoryStateV1,
} from './companionMemory';
import { SKIN_SETS, type SkinSetDef } from './petOutfits';

export const SEASON_ORDER = ['spring', 'summer', 'autumn', 'winter', 'festival'] as const;
export type SeasonId = (typeof SEASON_ORDER)[number];

const SEASON_LABELS: Record<SeasonId, string> = {
  spring: '春',
  summer: '夏',
  autumn: '秋',
  winter: '冬',
  festival: '节日',
};

/** 季节展示名（中文，图鉴分组用）。 */
export function seasonLabel(season: SeasonId): string {
  return SEASON_LABELS[season] ?? season;
}

export interface CollectionCard {
  def: SkinSetDef;
  season: SeasonId;
  /** 是否点亮：来自 companionMemory.wornSetIds；没有任何穿戴记录时 classic 默认点亮。 */
  lit: boolean;
  memoryKey?: string;
}

export type CollectionSeed = 'all' | 'none' | 'partial';

/** partial 种子点亮的套装：横跨春/节日/秋/冬，便于截图看出分组差异。 */
const PARTIAL_LIT_IDS = ['classic', 'christmas', 'retro', 'abyss'] as const;

export function getCollectionCards(state: MemoryStateV1 = loadMemory()): CollectionCard[] {
  const hasWornRecord = state.wornSetIds.length > 0;
  return SKIN_SETS.map((def) => ({
    def,
    season: def.season ?? 'festival',
    lit: state.wornSetIds.includes(def.id) || (def.id === 'classic' && !hasWornRecord),
    memoryKey: def.memoryKey,
  }));
}

/** 与 seed 对应的期望点亮数（none 仍默认点亮 classic）。 */
export function expectedLitCount(seed: CollectionSeed): number {
  if (seed === 'none') return 1;
  if (seed === 'partial') return PARTIAL_LIT_IDS.length;
  return SKIN_SETS.length;
}

/**
 * 播种记忆状态，使图鉴点亮情况可复现。
 * 先用 seedMemory 生成基础状态（firstSeenAt / 统计 / 里程碑），再覆盖 wornSetIds。
 */
export function seedCollection(seed: CollectionSeed): MemoryStateV1 {
  const state = seedMemory(seed === 'all' ? 'all' : seed === 'partial' ? 'partial' : 'none');
  if (seed === 'none') {
    state.wornSetIds = [];
  } else if (seed === 'partial') {
    state.wornSetIds = [...PARTIAL_LIT_IDS];
  } else {
    state.wornSetIds = SKIN_SETS.map((def) => def.id);
  }
  saveMemory(state);
  return state;
}
