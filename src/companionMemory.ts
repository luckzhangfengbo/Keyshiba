/**
 * 陪伴记忆：只记录统计类别与里程碑，不保存任何原始按键或私密内容。
 * POC 阶段使用 localStorage；正式产品化可迁移到独立 memories.json。
 */

export type MemorySource = 'cat' | 'set' | 'treat' | 'crown' | 'agent' | 'night' | 'typing';

export interface MemoryEntry {
  at: number;
  source: MemorySource;
}

export interface MemoryStateV1 {
  version: 1;
  firstSeenAt: number;
  seenCats: string[];
  wornSetIds: string[];
  treatFedCount: number;
  crownUnlocked: boolean;
  totalKeys: number;
  nightKeys: number;
  weekendKeys: number;
  longestContinuousMs: number;
  agentDoneCount: number;
  agentErrorCount: number;
  unlocked: Record<string, MemoryEntry>;
}

export interface MemoryMilestone {
  id: string;
  title: string;
  story: string;
  action: 'happy' | 'angry' | 'boop' | 'chin' | 'dizzy' | 'sleep';
  condition: (state: MemoryStateV1) => boolean;
}

export interface MemoryCard extends MemoryMilestone {
  unlocked: boolean;
  unlockedAt: number | null;
}

export interface SettingsMemorySnapshot {
  catBreed?: string;
  petOutfit?: string;
  treatFedCount?: number;
  crownUnlocked?: boolean;
}

export interface TypingMemorySample {
  count?: number;
  isNight?: boolean;
  isWeekend?: boolean;
  continuousMs?: number;
}

const STORAGE_KEY = 'keyshiba_memories_v1';
const MAX_ITEMS = 128;
const NIGHT_KEY_THRESHOLD = 20;

// 打字是高频事件：先在内存中累积，按次数或时间批量落盘，避免每次按键都写 localStorage。
let pendingTyping: MemoryStateV1 | null = null;
let pendingTypingCount = 0;
let pendingStartedAt = 0;

export const MEMORY_MILESTONES: readonly MemoryMilestone[] = [
  {
    id: 'first-meet',
    title: '初次见面',
    story: '它第一次跳上你的键盘，假装只是路过，其实记下了你的名字。',
    action: 'happy',
    condition: (s) => s.firstSeenAt > 0,
  },
  {
    id: 'first-treat',
    title: '第一根猫条',
    story: '你递出第一根猫条。从那天起，抽屉声比闹钟还灵。',
    action: 'chin',
    condition: (s) => s.treatFedCount >= 1,
  },
  {
    id: 'night-owl',
    title: '深夜同伴',
    story: '凌晨的键盘声里，它把尾巴圈成一团，陪你把最后一行写完。',
    action: 'sleep',
    condition: (s) => s.nightKeys >= NIGHT_KEY_THRESHOLD,
  },
  {
    id: 'festival-style',
    title: '节目盛装',
    story: '节日那天你给它换了新装，它端坐了三秒，然后假装本来就这么好看。',
    action: 'happy',
    condition: (s) => ['christmas', 'halloween', 'cny'].some((id) => s.wornSetIds.includes(id)),
  },
  {
    id: 'three-friends',
    title: '三位伙伴',
    story: '桌面陆续迎来三位伙伴。它们商量好：谁都不承认自己在抢地盘。',
    action: 'boop',
    condition: (s) => s.seenCats.length >= 3,
  },
  {
    id: 'first-done',
    title: '第一次完工',
    story: '任务完成的提示亮起时，它比你更早伸了个懒腰。',
    action: 'happy',
    condition: (s) => s.agentDoneCount >= 1,
  },
  {
    id: 'error-recovered',
    title: '重新出发',
    story: '报错之后你又试了一次。它抖抖耳朵，决定继续守着这块屏幕。',
    action: 'angry',
    condition: (s) => s.agentErrorCount >= 1 && s.agentDoneCount >= 1,
  },
];

function safeStorage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

function finiteNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    if (typeof item === 'string' && item && out.length < MAX_ITEMS && !out.includes(item)) out.push(item);
  }
  return out;
}

export function createEmptyMemory(now = Date.now()): MemoryStateV1 {
  return {
    version: 1,
    firstSeenAt: now,
    seenCats: [],
    wornSetIds: [],
    treatFedCount: 0,
    crownUnlocked: false,
    totalKeys: 0,
    nightKeys: 0,
    weekendKeys: 0,
    longestContinuousMs: 0,
    agentDoneCount: 0,
    agentErrorCount: 0,
    unlocked: {},
  };
}

export function normalizeMemory(raw: unknown, now = Date.now()): MemoryStateV1 {
  const base = createEmptyMemory(now);
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<MemoryStateV1>;
  const unlocked: Record<string, MemoryEntry> = {};
  if (r.unlocked && typeof r.unlocked === 'object') {
    for (const [id, entry] of Object.entries(r.unlocked)) {
      if (!entry || typeof entry !== 'object') continue;
      const at = finiteNumber((entry as MemoryEntry).at);
      const source = (entry as MemoryEntry).source;
      if (at > 0 && typeof source === 'string') unlocked[id] = { at, source: source as MemorySource };
    }
  }
  return {
    version: 1,
    firstSeenAt: finiteNumber(r.firstSeenAt, now) || now,
    seenCats: stringList(r.seenCats),
    wornSetIds: stringList(r.wornSetIds),
    treatFedCount: Math.max(0, Math.floor(finiteNumber(r.treatFedCount))),
    crownUnlocked: Boolean(r.crownUnlocked),
    totalKeys: Math.max(0, Math.floor(finiteNumber(r.totalKeys))),
    nightKeys: Math.max(0, Math.floor(finiteNumber(r.nightKeys))),
    weekendKeys: Math.max(0, Math.floor(finiteNumber(r.weekendKeys))),
    longestContinuousMs: Math.max(0, finiteNumber(r.longestContinuousMs)),
    agentDoneCount: Math.max(0, Math.floor(finiteNumber(r.agentDoneCount))),
    agentErrorCount: Math.max(0, Math.floor(finiteNumber(r.agentErrorCount))),
    unlocked,
  };
}

export function loadMemory(now = Date.now()): MemoryStateV1 {
  flushPendingTyping(now);
  const storage = safeStorage();
  if (!storage) return createEmptyMemory(now);
  try {
    const raw = storage.getItem(STORAGE_KEY);
    return normalizeMemory(raw ? JSON.parse(raw) : null, now);
  } catch {
    return createEmptyMemory(now);
  }
}

export function saveMemory(state: MemoryStateV1): void {
  const storage = safeStorage();
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(normalizeMemory(state)));
  } catch {
    // 存储不可用时静默降级：记忆功能不应影响宠物主流程。
  }
}

function flushPendingTyping(now = Date.now()): void {
  if (!pendingTyping) return;
  recomputeUnlocks(pendingTyping, now);
  saveMemory(pendingTyping);
  pendingTyping = null;
  pendingTypingCount = 0;
  pendingStartedAt = 0;
}

function recomputeUnlocks(state: MemoryStateV1, now: number): MemoryStateV1 {
  for (const milestone of MEMORY_MILESTONES) {
    if (state.unlocked[milestone.id]) continue;
    if (milestone.condition(state)) {
      state.unlocked[milestone.id] = {
        at: now,
        source: milestone.id === 'first-treat' ? 'treat' : milestone.id === 'festival-style' ? 'set' : milestone.id === 'night-owl' ? 'night' : milestone.id.startsWith('first-done') || milestone.id === 'error-recovered' ? 'agent' : milestone.id === 'three-friends' ? 'cat' : 'typing',
      };
    }
  }
  return state;
}

function updateMemory(mutator: (state: MemoryStateV1) => void, now = Date.now()): MemoryStateV1 {
  const state = loadMemory(now);
  mutator(state);
  recomputeUnlocks(state, now);
  saveMemory(state);
  return state;
}

function pushUnique(list: string[], value: string): void {
  if (value && !list.includes(value) && list.length < MAX_ITEMS) list.push(value);
}

export function recordSettingsSnapshot(snapshot: SettingsMemorySnapshot, now = Date.now()): MemoryStateV1 {
  return updateMemory((state) => {
    if (typeof snapshot.catBreed === 'string') pushUnique(state.seenCats, snapshot.catBreed);
    if (typeof snapshot.petOutfit === 'string' && snapshot.petOutfit && snapshot.petOutfit !== 'none') {
      pushUnique(state.wornSetIds, snapshot.petOutfit);
    }
    if (typeof snapshot.treatFedCount === 'number' && Number.isFinite(snapshot.treatFedCount)) {
      state.treatFedCount = Math.max(state.treatFedCount, Math.floor(snapshot.treatFedCount));
    }
    if (typeof snapshot.crownUnlocked === 'boolean' && snapshot.crownUnlocked) {
      state.crownUnlocked = true;
    }
  }, now);
}

export function recordTypingSample(sample: TypingMemorySample, now = Date.now()): MemoryStateV1 {
  const count = Math.max(0, Math.floor(sample.count ?? 1));
  if (!pendingTyping) {
    pendingTyping = loadMemory(now);
    pendingStartedAt = now;
    pendingTypingCount = 0;
  }
  const state = pendingTyping;
  state.totalKeys += count;
  if (sample.isNight) state.nightKeys += count;
  if (sample.isWeekend) state.weekendKeys += count;
  if (typeof sample.continuousMs === 'number' && Number.isFinite(sample.continuousMs)) {
    state.longestContinuousMs = Math.max(state.longestContinuousMs, sample.continuousMs);
  }
  pendingTypingCount += 1;
  if (pendingTypingCount >= 20 || now - pendingStartedAt >= 10_000) flushPendingTyping(now);
  return state;
}

export function recordAgentEvent(event: { status?: string; kind?: string }, now = Date.now()): MemoryStateV1 {
  const status = event.kind === 'status' || event.status ? (event.status || '').toLowerCase() : '';
  if (!status) return loadMemory(now);
  return updateMemory((state) => {
    if (status === 'done') state.agentDoneCount += 1;
    if (status === 'error') state.agentErrorCount += 1;
  }, now);
}

export function getMemoryCards(state: MemoryStateV1 = loadMemory()): MemoryCard[] {
  return MEMORY_MILESTONES.map((milestone) => {
    const entry = state.unlocked[milestone.id];
    return {
      ...milestone,
      unlocked: Boolean(entry),
      unlockedAt: entry?.at ?? null,
    };
  });
}

export function derivePersona(state: MemoryStateV1 = loadMemory()): string {
  const total = Math.max(1, state.totalKeys);
  if (state.nightKeys / total >= 0.3) return '夜猫型：你常在深夜敲字，它也会跟着犯困。';
  if (state.longestContinuousMs >= 45 * 60_000) return '专注型：你能一直写下去，它学会了安静守着。';
  if (state.weekendKeys / total >= 0.4) return '周末型：周末的键盘声更懒，它也会伸懒腰。';
  if (state.treatFedCount >= 5) return '零食型：它已经摸清了你抽屉里零食的位置。';
  return '好奇型：你每次换装和换伙伴，它都要先盯着看一会儿。';
}

export function seedMemory(seed: 'all' | 'none' | 'partial' | 'memories', now = Date.now()): MemoryStateV1 {
  pendingTyping = null;
  pendingTypingCount = 0;
  pendingStartedAt = 0;
  const state = createEmptyMemory(now);
  if (seed === 'none') {
    state.firstSeenAt = 0;
    saveMemory(state);
    return state;
  }
  if (seed === 'partial') {
    state.treatFedCount = 1;
    state.seenCats = ['black', 'ragdoll'];
    state.totalKeys = 12;
    state.nightKeys = 3;
  } else {
    state.treatFedCount = 3;
    state.seenCats = ['black', 'ragdoll', 'tabby'];
    state.wornSetIds = ['christmas', 'abyss'];
    state.totalKeys = 64;
    state.nightKeys = 32;
    state.weekendKeys = 18;
    state.longestContinuousMs = 50 * 60_000;
    state.agentDoneCount = 2;
    state.agentErrorCount = 1;
    state.crownUnlocked = true;
  }
  if (seed === 'memories') {
    state.firstSeenAt = now;
  }
  recomputeUnlocks(state, now);
  saveMemory(state);
  return state;
}

export function clearMemory(): void {
  pendingTyping = null;
  pendingTypingCount = 0;
  pendingStartedAt = 0;
  const storage = safeStorage();
  if (!storage) return;
  try {
    storage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
