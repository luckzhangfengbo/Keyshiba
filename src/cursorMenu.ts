import { invoke } from '@tauri-apps/api/core';
import {
  CURSOR_SKIN_GROUPS,
  CURSOR_SKIN_ICONS,
  CURSOR_SKINS,
  findSkin,
  skinIconSrc,
  type CursorSkin,
  type CursorSkinGroupId,
} from './cursorSkins';

interface CursorSkinStatus {
  supported: boolean;
  active: string | null;
  has_backup: boolean;
  size: number;
}

const MIN_SIZE = 32;
const MAX_SIZE = 128;
const DEFAULT_SIZE = 128;

let selected = CURSOR_SKINS[0].id;
let status: CursorSkinStatus = { supported: true, active: null, has_backup: false, size: DEFAULT_SIZE };
let size = DEFAULT_SIZE;
let busy = false;
let message = '';
let autoApplyTimer: number | null = null;
const collapsedGroups = new Set<CursorSkinGroupId>();

function el<T extends HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

function currentSkin(): CursorSkin {
  return findSkin(selected) ?? CURSOR_SKINS[0];
}

function renderHero(): void {
  const skin = currentSkin();
  const art = el<HTMLImageElement>('cursor-skin-hero-art');
  if (art) {
    art.src = skinIconSrc(skin.id, 'Arrow');
    art.alt = `${skin.name} 鼠标指针`;
  }
  const name = el<HTMLElement>('cursor-skin-hero-name');
  if (name) name.textContent = skin.name;
  const desc = el<HTMLElement>('cursor-skin-hero-desc');
  if (desc) desc.textContent = skin.desc;
  const hero = el<HTMLElement>('cursor-skin-hero');
  if (hero) hero.style.setProperty('--skin-accent', skin.accent);
}

function renderState(): void {
  const stateText = el<HTMLElement>('cursor-skin-state');
  const applyBtn = el<HTMLButtonElement>('btn-cursor-skin-apply');
  const restoreBtn = el<HTMLButtonElement>('btn-cursor-skin-restore');
  const note = el<HTMLElement>('cursor-skin-note');
  const skin = currentSkin();
  const activeSkin = status.active ? findSkin(status.active) : undefined;
  const isActive = status.active === skin.id;

  if (stateText) {
    if (message) {
      stateText.textContent = message;
    } else if (status.active) {
      stateText.textContent = `当前已应用：${activeSkin?.name ?? status.active} · ${status.size} px`;
    } else {
      stateText.textContent = '当前：系统默认指针';
    }
  }
  const sizeChanged = isActive && size !== status.size;
  if (applyBtn) {
    applyBtn.disabled = busy || !status.supported || (isActive && !sizeChanged);
    applyBtn.textContent = busy ? '应用中…' : sizeChanged ? '应用新大小' : isActive ? '已应用' : '应用';
  }
  if (restoreBtn) {
    restoreBtn.disabled = busy || !status.has_backup;
  }
  if (note) {
    note.textContent = status.supported
      ? '应用后立即替换 Windows 鼠标指针，推荐 96–128 px 高清显示；点「还原系统指针」可恢复原样。'
      : '系统鼠标指针皮肤目前仅支持 Windows。';
  }
}

function renderSkinCards(): void {
  const grid = el<HTMLElement>('cursor-skin-grid');
  if (!grid) return;
  grid.innerHTML = CURSOR_SKIN_GROUPS.map((group) => {
    const skins = CURSOR_SKINS.filter((skin) => skin.group === group.id);
    const cards = skins.map((skin) => {
      const selectedCls = skin.id === selected ? ' selected' : '';
      const activeBadge = status.active === skin.id ? '<span class="cursor-skin-badge">使用中</span>' : '';
      return `<button class="cursor-skin-card${selectedCls}" type="button" data-skin="${skin.id}" style="--skin-accent:${skin.accent}">
        <span class="cursor-skin-card-art"><img src="${skinIconSrc(skin.id, 'Arrow')}" alt="" draggable="false" /></span>
        <span class="cursor-skin-card-name">${skin.name}</span>
        <span class="cursor-skin-card-desc">${skin.desc}</span>
        ${activeBadge}
      </button>`;
    }).join('');
    const collapsed = collapsedGroups.has(group.id);
    return `<div class="cursor-skin-group${collapsed ? ' collapsed' : ''}">
      <button class="cursor-skin-group-head" type="button" data-group="${group.id}" aria-expanded="${!collapsed}">
        <span class="cursor-skin-group-name">${group.name}</span>
        <span class="cursor-skin-group-tail">
          <span class="cursor-skin-group-count">${skins.length} 款</span>
          <span class="cursor-skin-group-arrow" aria-hidden="true">▾</span>
        </span>
      </button>
      <div class="cursor-skin-group-items">${cards}</div>
    </div>`;
  }).join('');
}

function renderIcons(): void {
  const grid = el<HTMLElement>('cursor-skin-icons');
  if (!grid) return;
  grid.innerHTML = CURSOR_SKIN_ICONS.map(
    (icon) => `<div class="cursor-icon-item">
      <span class="cursor-icon-art"><img src="${skinIconSrc(selected, icon.file)}" alt="" draggable="false" /></span>
      <span class="cursor-icon-label">${icon.label}</span>
    </div>`,
  ).join('');
}

function clampSize(value: number): number {
  return Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.round(value)));
}

function renderSizePreview(): void {
  const ratio = (size - MIN_SIZE) / (MAX_SIZE - MIN_SIZE);
  const heroArt = el<HTMLImageElement>('cursor-skin-hero-art');
  if (heroArt) {
    const px = Math.round(28 + ratio * 28);
    heroArt.style.width = `${px}px`;
    heroArt.style.height = `${px}px`;
  }
  const iconImgs = document.querySelectorAll<HTMLImageElement>('#cursor-skin-icons .cursor-icon-art img');
  const iconPx = Math.round(20 + ratio * 18);
  iconImgs.forEach((img) => {
    img.style.width = `${iconPx}px`;
    img.style.height = `${iconPx}px`;
  });
  const slider = el<HTMLInputElement>('cursor-size-slider');
  if (slider) {
    if (Number(slider.value) !== size) slider.value = String(size);
    slider.style.setProperty('--pct', `${ratio * 100}%`);
  }
  const valueBtn = el<HTMLButtonElement>('cursor-size-value');
  if (valueBtn) valueBtn.textContent = `${size} px`;
}

function renderAll(): void {
  renderHero();
  renderSkinCards();
  renderIcons();
  renderSizePreview();
  renderState();
}

async function refreshStatus(): Promise<void> {
  try {
    status = await invoke<CursorSkinStatus>('cursor_skin_status');
    size = clampSize(status.size || DEFAULT_SIZE);
    if (status.active && findSkin(status.active)) {
      selected = status.active;
    }
  } catch {
    status = { supported: true, active: null, has_backup: false, size: DEFAULT_SIZE };
  }
}

async function applySelected(): Promise<void> {
  if (busy || !status.supported) return;
  busy = true;
  message = '';
  renderState();
  try {
    await invoke('cursor_skin_apply', { skin: selected, size });
    await refreshStatus();
    message = `已应用「${currentSkin().name}」指针（${size} px），移一下鼠标就能看到。`;
  } catch (err) {
    message = `应用失败：${String(err)}`;
  } finally {
    busy = false;
    renderAll();
  }
}

function scheduleAutoApply(): void {
  if (!status.active || status.active !== selected || !status.supported) return;
  if (autoApplyTimer !== null) window.clearTimeout(autoApplyTimer);
  autoApplyTimer = window.setTimeout(() => {
    autoApplyTimer = null;
    void applySelected();
  }, 180);
}

async function restore(): Promise<void> {
  if (busy) return;
  busy = true;
  message = '';
  renderState();
  try {
    await invoke('cursor_skin_restore');
    await refreshStatus();
    message = '已还原系统指针。';
  } catch (err) {
    message = `还原失败：${String(err)}`;
  } finally {
    busy = false;
    renderAll();
  }
}

export function initCursorMenu(): void {
  el<HTMLButtonElement>('btn-cursor-skin-apply')?.addEventListener('click', () => {
    void applySelected();
  });
  el<HTMLButtonElement>('btn-cursor-skin-restore')?.addEventListener('click', () => {
    void restore();
  });
  el<HTMLElement>('cursor-skin-grid')?.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const groupBtn = target.closest<HTMLButtonElement>('[data-group]');
    if (groupBtn?.dataset.group) {
      const groupId = groupBtn.dataset.group as CursorSkinGroupId;
      if (collapsedGroups.has(groupId)) collapsedGroups.delete(groupId);
      else collapsedGroups.add(groupId);
      renderSkinCards();
      return;
    }
    const btn = target.closest<HTMLButtonElement>('[data-skin]');
    if (!btn?.dataset.skin) return;
    selected = btn.dataset.skin;
    message = '';
    renderAll();
  });
  el<HTMLInputElement>('cursor-size-slider')?.addEventListener('input', (e) => {
    size = clampSize(Number((e.target as HTMLInputElement).value));
    message = '';
    renderSizePreview();
    renderState();
    scheduleAutoApply();
  });
  el<HTMLButtonElement>('cursor-size-value')?.addEventListener('click', () => {
    size = DEFAULT_SIZE;
    message = '';
    renderSizePreview();
    renderState();
    scheduleAutoApply();
  });

  renderAll();
  void (async () => {
    await refreshStatus();
    renderAll();
  })();
}
