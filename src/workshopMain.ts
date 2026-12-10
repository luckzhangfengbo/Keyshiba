import './workshop.css';

import { KeyShibaEngine } from './catEngine';
import { DEFAULT_BUILTIN_CATS, type CatSkinConfig } from './catSkins';
import { ACCESSORIES, type AccessoryEntry } from './accessoryCatalog';
import { buildKspet, serializeKspet, type PetAccessory } from './kspet';
import { WORKSHOP_PRESETS } from './workshopPresets';
import { AccessoryLayer } from './workshopAccessories';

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
          { kind: 'switch', key: 'tailFluffy', label: '蓬松尾尖' },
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
  { id: 'gallery', label: '广场', build: () => [] },
  { id: 'preset', label: '模板', build: () => [] },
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
const frame = $<HTMLDivElement>('#canvas-frame');
const tabpanels = $<HTMLDivElement>('#tabpanels');
const undoBtn = $<HTMLButtonElement>('#btn-undo');
const redoBtn = $<HTMLButtonElement>('#btn-redo');
const toastEl = $<HTMLDivElement>('#toast');
const stageSize = $<HTMLSpanElement>('#stage-size');

const engine = new KeyShibaEngine(canvas, { embedded: true, allowDeepSleepFreeze: false });

let skin: CatSkinConfig = cloneSkin(DEFAULT_SKIN);
let worn: PetAccessory[] = [];
let currentTab = 'fur';
let history: string[] = [JSON.stringify({ skin, worn })];
let cursor = 0;
let accessoriesLayer: AccessoryLayer | null = null;
let accessoryCommitTimer = 0;
let galleryQuery = '';
let galleryPureOnly = false;
let accessoryCategory: 'all' | 'headTop' | 'face' | 'neck' | 'tailTip' = 'all';

function applySkin(): void {
  engine.setCatAppearance('black', skin);
  const size = engine.getLogicalSize();
  stageSize.textContent = `${Math.round(size.w)} × ${Math.round(size.h)}`;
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
  refreshWornChips();
  window.clearTimeout(accessoryCommitTimer);
  accessoryCommitTimer = window.setTimeout(() => {
    pushHistory();
    syncHistory();
  }, 400);
}

function renderPanel(): void {
  tabpanels.textContent = '';
  const tab = TABS.find((t) => t.id === currentTab);
  if (!tab) return;

  if (tab.id === 'gallery') {
    tabpanels.appendChild(buildGalleryPanel());
    return;
  }

  if (tab.id === 'accessories') {
    tabpanels.appendChild(buildAccessoryPanel());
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
      const emoji = document.createElement('span');
      emoji.className = 'ws-preset-emoji';
      emoji.textContent = cat.emoji ?? '🐱';
      const label = document.createElement('span');
      label.textContent = cat.name;
      btn.append(emoji, label);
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

function loadPreset(preset: (typeof WORKSHOP_PRESETS)[number]): void {
  const next = cloneSkin(preset.skin);
  next.id = 'custom-draft';
  next.name = preset.title;
  next.builtin = false;
  skin = next;
  nameInput.value = preset.title;
  if (preset.author) authorInput.value = preset.author;
  pushHistory();
  applySkin();
  renderPanel();
  toast(`已载入「${preset.title}」`);
}

function buildGalleryPanel(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'ws-gallery';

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

  tools.append(search, pureLabel, count);

  const grid = document.createElement('div');
  grid.className = 'ws-gallery-grid';

  const cards: { node: HTMLButtonElement; haystack: string; approx: boolean }[] = [];
  for (const preset of WORKSHOP_PRESETS) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'ws-card';
    card.title = preset.description || preset.title;

    const strip = document.createElement('span');
    strip.className = 'ws-card-swatches';
    for (const color of preset.swatches) {
      const dot = document.createElement('i');
      dot.style.background = color;
      strip.appendChild(dot);
    }

    const title = document.createElement('span');
    title.className = 'ws-card-title';
    title.textContent = preset.title;

    const meta = document.createElement('span');
    meta.className = 'ws-card-meta';
    meta.textContent = preset.author + (preset.approx ? ' · 近似' : '');

    card.append(strip, title, meta);
    card.addEventListener('click', () => loadPreset(preset));
    grid.appendChild(card);
    cards.push({
      node: card,
      haystack: `${preset.title} ${preset.author} ${preset.tags.join(' ')}`.toLowerCase(),
      approx: preset.approx,
    });
  }

  const applyFilter = (): void => {
    const query = galleryQuery.trim().toLowerCase();
    let visible = 0;
    for (const card of cards) {
      const matchQuery = !query || card.haystack.includes(query);
      const matchPure = !galleryPureOnly || !card.approx;
      const show = matchQuery && matchPure;
      card.node.hidden = !show;
      if (show) visible += 1;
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

  wrap.append(tools, grid);
  applyFilter();
  return wrap;
}

function buildAccessoryPanel(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'ws-accessories';

  const wornBox = document.createElement('div');
  wornBox.className = 'ws-worn-box';
  const wornTitle = document.createElement('span');
  wornTitle.className = 'ws-group-title';
  wornTitle.textContent = '已佩戴';
  const wornChips = document.createElement('div');
  wornChips.className = 'ws-worn-chips';
  wornChips.id = 'ws-worn';
  wornBox.append(wornTitle, wornChips);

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
  const cards: { node: HTMLButtonElement; anchor: AccessoryEntry['anchor'] }[] = [];

  for (const entry of ACCESSORIES) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'ws-acc-card';
    card.dataset.id = entry.id;
    card.title = entry.description || entry.title;
    const img = document.createElement('img');
    img.loading = 'lazy';
    img.alt = entry.title;
    img.src = entry.sourceUrl;
    img.referrerPolicy = 'no-referrer';
    const title = document.createElement('span');
    title.className = 'ws-acc-title';
    title.textContent = entry.title;
    card.append(img, title);
    if (accessoriesLayer?.isWorn(entry.id)) card.classList.add('is-worn');
    card.addEventListener('click', () => {
      const added = accessoriesLayer?.toggle(entry) ?? false;
      card.classList.toggle('is-worn', added);
      if (added) toast(`戴上了「${entry.title}」`);
    });
    grid.appendChild(card);
    cards.push({ node: card, anchor: entry.anchor });
  }

  const applyCategory = (): void => {
    for (const card of cards) {
      card.node.hidden = accessoryCategory !== 'all' && card.anchor !== accessoryCategory;
    }
  };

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

  wrap.append(wornBox, cats, grid);
  refreshWornChips(wornChips);
  applyCategory();
  return wrap;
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
    const entry = ACCESSORIES.find((candidate) => candidate.id === item.id);
    if (!entry) continue;
    const chip = document.createElement('span');
    chip.className = 'ws-worn-chip';
    chip.textContent = entry.title;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.title = '取下';
    remove.addEventListener('click', () => {
      accessoriesLayer?.remove(item.id);
      document.querySelector<HTMLElement>(`.ws-acc-card[data-id="${entry.id}"]`)?.classList.remove('is-worn');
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

function fileNameFor(name: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|]/g, '').trim();
  return `${cleaned || 'my-cat'}.kspet`;
}

function savePet(): void {
  const name = nameInput.value.trim() || '我的小猫';
  const author = authorInput.value.trim();
  const id = `custom-${Date.now().toString(36)}`;
  try {
    const pet = buildKspet({
      name,
      author,
      skin: { ...skin, id, name, builtin: false },
      accessories: worn,
    });
    const text = serializeKspet(pet);
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileNameFor(name);
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast('保存好了，把文件拖进宠物窗口就能用');
  } catch (error) {
    toast(error instanceof Error ? error.message : '保存失败，请重试');
  }
}

let toastTimer = 0;
function toast(message: string): void {
  toastEl.textContent = message;
  toastEl.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl.hidden = true;
  }, 2400);
}

$<HTMLButtonElement>('#btn-undo').addEventListener('click', () => step(-1));
$<HTMLButtonElement>('#btn-redo').addEventListener('click', () => step(1));
$<HTMLButtonElement>('#btn-random').addEventListener('click', randomSkin);
$<HTMLButtonElement>('#btn-save').addEventListener('click', savePet);
$<HTMLButtonElement>('#btn-save-foot').addEventListener('click', savePet);
$<HTMLButtonElement>('#btn-reset').addEventListener('click', () => {
  skin = cloneSkin(DEFAULT_SKIN);
  worn = [];
  accessoriesLayer?.set([]);
  pushHistory();
  applySkin();
  renderPanel();
  toast('已经恢复成素胚');
});

for (const btn of Array.from(document.querySelectorAll<HTMLButtonElement>('.ws-tab'))) {
  btn.addEventListener('click', () => {
    currentTab = btn.dataset.tab ?? 'fur';
    for (const sibling of Array.from(document.querySelectorAll('.ws-tab'))) sibling.classList.remove('active');
    btn.classList.add('active');
    renderPanel();
  });
}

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

window.addEventListener('keydown', (event) => {
  if (!(event.ctrlKey || event.metaKey)) return;
  if (event.key.toLowerCase() !== 'z') return;
  event.preventDefault();
  step(event.shiftKey ? 1 : -1);
});

accessoriesLayer = new AccessoryLayer(frame, engine, onAccessoriesChanged);

// Deep links let QA (and shared links) open a specific pet, tab, background or outfit.
const params = new URLSearchParams(window.location.search);
const presetParam = params.get('preset');
if (presetParam) {
  const preset = WORKSHOP_PRESETS.find((item) => item.slug === presetParam || item.id === presetParam);
  if (preset) {
    skin = cloneSkin(preset.skin);
    skin.id = 'custom-draft';
    skin.name = preset.title;
    nameInput.value = preset.title;
    if (preset.author) authorInput.value = preset.author;
  }
}
const tabParam = params.get('tab');
if (tabParam && TABS.some((tab) => tab.id === tabParam)) {
  currentTab = tabParam;
  for (const btn of Array.from(document.querySelectorAll<HTMLButtonElement>('.ws-tab'))) {
    btn.classList.toggle('active', btn.dataset.tab === tabParam);
  }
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

history = [snapshotState()];
cursor = 0;
syncHistory();
applySkin();
renderPanel();
syncHistory();
engine.start();
requestAnimationFrame(() => engine.resize());
window.addEventListener('beforeunload', () => {
  accessoriesLayer?.destroy();
  engine.stop();
});
