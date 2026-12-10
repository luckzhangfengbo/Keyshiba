/**
 * 季节收藏图鉴页面入口（dev-only POC）。
 *
 * - 渲染 11 张套装卡（按季节分组），缩略图复用 skinSetThumb。
 * - 点击应用：Tauri 内合并当前设置后写 update_settings；浏览器模式只更新 UI。
 * - 暴露 __seed / __audit / __freeze 供截图与自动审计使用。
 */

import { invoke } from '@tauri-apps/api/core';
import { getActiveLocale, onLocaleLoaded, t } from './i18n';
import { drawSkinSetThumb } from './skinSetThumb';
import {
  SEASON_ORDER,
  expectedLitCount,
  getCollectionCards,
  seasonLabel,
  seedCollection,
  type CollectionSeed,
  type SeasonId,
} from './seasonCollection';
import { SKIN_SETS, type SkinSetDef } from './petOutfits';

interface ApplyResult {
  ok: boolean;
  mode: 'tauri' | 'ui-only';
  error?: string;
}

interface SeedResult {
  seed: CollectionSeed;
  cards: number;
  lit: number;
}

interface AuditResult {
  pass: boolean;
  seed: CollectionSeed;
  locale: string;
  cardCount: number;
  skinSetCount: number;
  litCount: number;
  renderedLit: number;
  expectedLit: number;
  checks: {
    count: boolean;
    lit: boolean;
    text: boolean;
  };
}

declare global {
  interface Window {
    __seed: (seed?: CollectionSeed) => SeedResult;
    __audit: () => AuditResult;
    __freeze: (frozen?: boolean) => { frozen: boolean; seed: CollectionSeed };
    __applySet?: (id: string) => Promise<ApplyResult>;
  }
}

const VALID_SEEDS: readonly CollectionSeed[] = ['all', 'none', 'partial'];
let activeSeed: CollectionSeed = 'partial';
let frozen = false;
let toastTimer: number | undefined;

function normalizeSeed(raw: string | null | undefined): CollectionSeed {
  return raw === 'all' || raw === 'none' || raw === 'partial' ? raw : 'partial';
}

function readSeedFromLocation(): CollectionSeed {
  if (typeof window === 'undefined') return 'partial';
  return normalizeSeed(new URLSearchParams(window.location.search).get('seed'));
}

function isTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const scope = window as unknown as Record<string, unknown>;
  return Boolean(scope.__TAURI_INTERNALS__ || scope.__TAURI__);
}

function showToast(message: string): void {
  const el = document.getElementById('collection-toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('is-visible');
  if (toastTimer !== undefined) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove('is-visible'), 2600);
}

function setSeedButtons(seed: CollectionSeed): void {
  document.querySelectorAll<HTMLButtonElement>('.seed-btn').forEach((btn) => {
    const active = btn.dataset.seed === seed;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

function updateStatus(cards: number, lit: number): void {
  const seedEl = document.getElementById('seed-status');
  const litEl = document.getElementById('lit-status');
  if (seedEl) seedEl.textContent = `seed: ${activeSeed}`;
  if (litEl) {
    litEl.textContent = '';
    const strong = document.createElement('strong');
    strong.textContent = String(lit);
    litEl.appendChild(strong);
    litEl.appendChild(document.createTextNode(`/${cards} 点亮`));
  }
}

function buildCard(def: SkinSetDef, season: SeasonId, lit: boolean, memoryKey?: string): HTMLElement {
  const card = document.createElement('article');
  card.className = `collection-card ${lit ? 'is-lit' : 'is-unlit'}`;
  card.dataset.set = def.id;
  card.dataset.season = season;
  card.dataset.memoryKey = memoryKey ?? '';
  card.dataset.lit = lit ? 'true' : 'false';
  card.title = memoryKey ? `${t(def.nameKey)} · ${memoryKey}` : t(def.nameKey);

  const canvas = document.createElement('canvas');
  canvas.width = 180;
  canvas.height = 110;
  canvas.setAttribute('aria-hidden', 'true');
  drawSkinSetThumb(canvas, def);
  card.appendChild(canvas);

  const name = document.createElement('div');
  name.className = 'card-name';
  name.dataset.i18n = def.nameKey;
  name.textContent = t(def.nameKey);
  card.appendChild(name);

  const desc = document.createElement('p');
  desc.className = 'card-desc';
  desc.dataset.i18n = def.descKey;
  desc.textContent = t(def.descKey);
  desc.title = t(def.descKey);
  card.appendChild(desc);

  const footer = document.createElement('div');
  footer.className = 'card-footer';

  const pill = document.createElement('span');
  pill.className = 'lit-pill';
  pill.textContent = lit ? '已点亮' : '未点亮';
  footer.appendChild(pill);

  const applyBtn = document.createElement('button');
  applyBtn.type = 'button';
  applyBtn.className = 'apply-btn';
  applyBtn.dataset.i18n = 'menu.set_apply';
  applyBtn.dataset.applySet = def.id;
  applyBtn.textContent = t('menu.set_apply');
  applyBtn.addEventListener('click', () => {
    void applyCard(def, applyBtn);
  });
  footer.appendChild(applyBtn);

  card.appendChild(footer);
  return card;
}

function renderCollection(): void {
  const gallery = document.getElementById('collection-gallery');
  if (!gallery) return;

  const cards = getCollectionCards();
  const lit = cards.filter((card) => card.lit).length;

  gallery.replaceChildren();
  for (const season of SEASON_ORDER) {
    const group = cards.filter((card) => card.season === season);
    if (group.length === 0) continue;

    const column = document.createElement('section');
    column.className = 'scene-column';
    column.dataset.season = season;

    const title = document.createElement('div');
    title.className = 'scene-title';
    const label = document.createElement('span');
    label.textContent = seasonLabel(season);
    const count = document.createElement('span');
    count.className = 'scene-count';
    count.textContent = `${group.length} 套`;
    title.appendChild(label);
    title.appendChild(count);
    column.appendChild(title);

    for (const card of group) {
      column.appendChild(buildCard(card.def, card.season, card.lit, card.memoryKey));
    }
    gallery.appendChild(column);
  }

  setSeedButtons(activeSeed);
  updateStatus(cards.length, lit);
}

function applyPatchFor(def: SkinSetDef): Record<string, string> {
  return {
    keyboardSkin: def.keyboardSkin,
    mouseSkin: def.mouseSkin,
    charm: def.charm ?? 'none',
    collarColor: def.collar ?? 'none',
    petOutfit: def.outfit ? def.id : 'none',
  };
}

function markApplied(button: HTMLButtonElement): void {
  document.querySelectorAll<HTMLButtonElement>('.apply-btn').forEach((btn) => {
    btn.classList.toggle('is-applied', btn === button);
  });
}

async function applyCard(def: SkinSetDef, button: HTMLButtonElement): Promise<ApplyResult> {
  const patch = applyPatchFor(def);
  const label = t(def.nameKey);

  if (!isTauriRuntime()) {
    markApplied(button);
    showToast(`已应用 ${label} · 浏览器模式仅更新 UI/日志`);
    console.info('[collection] ui-only apply', def.id, patch);
    return { ok: true, mode: 'ui-only' };
  }

  try {
    // update_settings 接收完整 AppSettings：先取当前设置再把套装字段合并进去。
    const current = await invoke<Record<string, unknown>>('get_settings');
    await invoke('update_settings', { patch: { ...current, ...patch } });
    markApplied(button);
    showToast(`已应用 ${label} · Tauri 设置已写入`);
    console.info('[collection] tauri apply', def.id, patch);
    return { ok: true, mode: 'tauri' };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('[collection] apply failed', def.id, error);
    showToast(`应用 ${label} 失败：${message}`);
    return { ok: false, mode: 'tauri', error: message };
  }
}

function runSeed(seed: CollectionSeed): SeedResult {
  activeSeed = seed;
  const state = seedCollection(seed);
  renderCollection();
  const cards = getCollectionCards(state);
  const lit = cards.filter((card) => card.lit).length;
  showToast(`seed=${seed} · ${lit}/${cards.length} 点亮`);
  console.info('[collection] seed', seed, 'lit', lit);
  return { seed, cards: cards.length, lit };
}

function auditCollection(): AuditResult {
  const cards = getCollectionCards();
  const domCards = Array.from(document.querySelectorAll<HTMLElement>('.collection-card'));
  const litCount = cards.filter((card) => card.lit).length;
  const renderedLit = domCards.filter((card) => card.classList.contains('is-lit')).length;
  const expectedLit = expectedLitCount(activeSeed);
  const skinSetCount = SKIN_SETS.length;

  const textOk =
    domCards.length > 0 &&
    domCards.every((el) => {
      const name = el.querySelector('.card-name')?.textContent?.trim() ?? '';
      const desc = el.querySelector('.card-desc')?.textContent?.trim() ?? '';
      const apply = el.querySelector('.apply-btn')?.textContent?.trim() ?? '';
      return name.length > 0 && desc.length > 0 && apply.length > 0;
    });

  const checks = {
    count: domCards.length === skinSetCount && cards.length === skinSetCount,
    lit: litCount === expectedLit && renderedLit === litCount,
    text: textOk,
  };
  const result: AuditResult = {
    pass: checks.count && checks.lit && checks.text,
    seed: activeSeed,
    locale: getActiveLocale(),
    cardCount: domCards.length,
    skinSetCount,
    litCount,
    renderedLit,
    expectedLit,
    checks,
  };
  console.info('[collection] audit', result);
  return result;
}

function bindSeedButtons(): void {
  document.querySelectorAll<HTMLButtonElement>('.seed-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      runSeed(normalizeSeed(btn.dataset.seed));
    });
  });
}

window.__seed = (seed: CollectionSeed = 'partial'): SeedResult => runSeed(normalizeSeed(seed));

window.__audit = (): AuditResult => auditCollection();

window.__freeze = (value = true): { frozen: boolean; seed: CollectionSeed } => {
  frozen = Boolean(value);
  document.body.classList.toggle('is-frozen', frozen);
  const cards = document.querySelectorAll('.collection-card').length;
  showToast(frozen ? `已冻结 · seed=${activeSeed} · ${cards} 张卡` : '已解除冻结');
  return { frozen, seed: activeSeed };
};

window.__applySet = async (id: string): Promise<ApplyResult> => {
  const target = document.querySelector<HTMLButtonElement>(`.apply-btn[data-apply-set="${id}"]`);
  const cards = getCollectionCards();
  const card = cards.find((item) => item.def.id === id);
  if (!card || !target) {
    return { ok: false, mode: 'ui-only', error: `unknown set: ${id}` };
  }
  return applyCard(card.def, target);
};

function boot(): void {
  activeSeed = readSeedFromLocation();
  bindSeedButtons();
  seedCollection(activeSeed);
  renderCollection();
  // zh/ja 等语言包异步加载完成后重绘一次，避免截图里残留 en-US 文案。
  onLocaleLoaded(() => {
    if (!frozen) renderCollection();
  });
  console.info('[collection] ready · ?seed=all|none|partial · window.__seed/__audit/__freeze');
}

boot();
