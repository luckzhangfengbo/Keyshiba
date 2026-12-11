#!/usr/bin/env node
// 校验 community/<slug>/ 里的社区投稿：meta.json 规范 + pet.kspet 合法 + 体积上限。
// 由 PR 校验与发布部署两处 workflow 调用，是投稿的硬门禁。
// 用法：node scripts/validate-community.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseKspet, KSPET_MAX_BYTES } from '../src/kspet.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const communityDir = path.join(repoRoot, 'community');

const SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const MAX_META_BYTES = 16 * 1024;
const errors = [];

function readJson(file) {
  const raw = fs.readFileSync(file, 'utf8');
  return JSON.parse(raw);
}

/** 三种投稿共用的卡片字段校验，返回错误串数组。 */
function checkMeta(label, meta) {
  const out = [];
  const title = typeof meta.title === 'string' ? meta.title.trim() : '';
  const author = typeof meta.author === 'string' ? meta.author.trim() : '';
  const description = typeof meta.description === 'string' ? meta.description.trim() : '';
  const tags = Array.isArray(meta.tags) ? meta.tags.filter((t) => typeof t === 'string' && t.trim()) : [];
  const createdAt = typeof meta.createdAt === 'string' ? meta.createdAt : '';
  const issueUrl = typeof meta.issueUrl === 'string' ? meta.issueUrl : '';
  if (!title) out.push(`${label}: meta.title 必填`);
  else if (title.length > 40) out.push(`${label}: meta.title 超过 40 字`);
  if (!author) out.push(`${label}: meta.author 必填`);
  if (!description) out.push(`${label}: meta.description 必填`);
  else if (description.length > 180) out.push(`${label}: meta.description 超过 180 字`);
  if (tags.length < 1 || tags.length > 6) out.push(`${label}: meta.tags 需 1–6 个`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(createdAt)) out.push(`${label}: meta.createdAt 需 YYYY-MM-DD`);
  if (issueUrl && !/^https:\/\/github\.com\//i.test(issueUrl)) out.push(`${label}: meta.issueUrl 需 GitHub 链接`);
  return out;
}

const HEX = /^#[0-9a-f]{6}$/i;
const MOUSE_SHAPES = new Set(['oval', 'gift', 'hongbao', 'basketball', 'retroball', 'onigiri', 'cassette', 'pumpkin']);
const KEYBOARD_SHAPES = new Set(['classic', 'squircle', 'rounded', 'retro', 'low']);
const MAT_MOTIFS = new Set(['snow', 'clouds', 'petals', 'hex', 'dots', 'bento', 'grid', 'deepsea', 'grape', 'spooky', 'none']);
const MAX_ART_IMAGE = 1024 * 1024;

/** 键鼠配色（DeskLook）结构校验，和 customDeskSkins.sanitizeLook 的规则保持一致。 */
function checkLook(label, look) {
  const out = [];
  for (const key of ['base', 'deck', 'key', 'accent', 'mouseBody', 'mouseBorder', 'wheel', 'matBase']) {
    if (typeof look[key] !== 'string' || !HEX.test(look[key])) out.push(`${label}: desk.${key} 需为 #rrggbb`);
  }
  if (typeof look.darkText !== 'boolean') out.push(`${label}: desk.darkText 需为布尔`);
  if (!MOUSE_SHAPES.has(look.mouseShape)) out.push(`${label}: desk.mouseShape 非法`);
  if (!KEYBOARD_SHAPES.has(look.keyboardShape)) out.push(`${label}: desk.keyboardShape 非法`);
  if (!MAT_MOTIFS.has(look.matMotif)) out.push(`${label}: desk.matMotif 非法`);
  if (typeof look.split !== 'boolean') out.push(`${label}: desk.split 需为布尔`);
  if (typeof look.wristRest !== 'boolean') out.push(`${label}: desk.wristRest 需为布尔`);
  if (look.artImage !== undefined) {
    const art = look.artImage;
    if (typeof art !== 'string' || art.length > MAX_ART_IMAGE || !/^data:image\/(png|jpeg|webp);base64,/.test(art)) {
      out.push(`${label}: desk.artImage 非法或超过 1 MB`);
    }
  }
  return out;
}

if (!fs.existsSync(communityDir)) {
  console.log('ℹ️ 没有 community/ 目录，跳过校验');
  process.exit(0);
}

const slugs = fs
  .readdirSync(communityDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

const seenIds = new Set();
let valid = 0;

for (const slug of slugs) {
  const dir = path.join(communityDir, slug);
  const metaPath = path.join(dir, 'meta.json');
  const kspetPath = path.join(dir, 'pet.kspet');
  const label = `community/${slug}`;

  if (!SLUG_RE.test(slug)) errors.push(`${label}: slug 只能用小写字母/数字/连字符/下划线，且以字母或数字开头`);
  if (!fs.existsSync(metaPath)) {
    errors.push(`${label}: 缺 meta.json`);
    continue;
  }
  if (!fs.existsSync(kspetPath)) {
    errors.push(`${label}: 缺 pet.kspet`);
    continue;
  }

  let meta;
  try {
    if (fs.statSync(metaPath).size > MAX_META_BYTES) errors.push(`${label}: meta.json 超过 16 KB`);
    meta = readJson(metaPath);
  } catch (error) {
    errors.push(`${label}: meta.json 不是合法 JSON（${error.message}）`);
    continue;
  }

  const title = typeof meta.title === 'string' ? meta.title.trim() : '';
  const author = typeof meta.author === 'string' ? meta.author.trim() : '';
  const description = typeof meta.description === 'string' ? meta.description.trim() : '';
  const tags = Array.isArray(meta.tags) ? meta.tags.filter((t) => typeof t === 'string' && t.trim()) : [];
  const createdAt = typeof meta.createdAt === 'string' ? meta.createdAt : '';
  const issueUrl = typeof meta.issueUrl === 'string' ? meta.issueUrl : '';

  if (!title) errors.push(`${label}: meta.title 必填`);
  else if (title.length > 40) errors.push(`${label}: meta.title 超过 40 字`);
  if (!author) errors.push(`${label}: meta.author 必填`);
  if (!description) errors.push(`${label}: meta.description 必填`);
  else if (description.length > 180) errors.push(`${label}: meta.description 超过 180 字`);
  if (tags.length < 1 || tags.length > 6) errors.push(`${label}: meta.tags 需 1–6 个`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(createdAt)) errors.push(`${label}: meta.createdAt 需 YYYY-MM-DD`);
  if (issueUrl && !/^https:\/\/github\.com\//i.test(issueUrl)) errors.push(`${label}: meta.issueUrl 需 GitHub 链接`);

  let pet;
  try {
    const buffer = fs.readFileSync(kspetPath);
    if (buffer.length > KSPET_MAX_BYTES) errors.push(`${label}: pet.kspet 超过 8 MB`);
    pet = parseKspet(buffer.toString('utf8'));
  } catch (error) {
    errors.push(`${label}: pet.kspet 非法（${error.message}）`);
    continue;
  }

  if (pet.skin?.id && seenIds.has(pet.skin.id)) errors.push(`${label}: 皮肤 id 与另一份投稿重复（${pet.skin.id}）`);
  if (pet.skin?.id) seenIds.add(pet.skin.id);

  const previewPath = path.join(dir, 'preview.png');
  if (fs.existsSync(previewPath) && fs.statSync(previewPath).size > 5 * 1024 * 1024) {
    errors.push(`${label}: preview.png 超过 5 MB`);
  }

  if (!errors.some((e) => e.startsWith(label))) valid += 1;
}

// —— 配饰投稿：community-accessories/<slug>/accessory.png + meta.json ——
const accessoryDir = path.join(repoRoot, 'community-accessories');
const ACC_ANCHORS = new Set(['headTop', 'face', 'neck', 'tailTip']);
const MAX_ACCESSORY_PNG = 700 * 1024;
if (fs.existsSync(accessoryDir)) {
  const accSlugs = fs
    .readdirSync(accessoryDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  for (const slug of accSlugs) {
    const dir = path.join(accessoryDir, slug);
    const label = `community-accessories/${slug}`;
    if (!SLUG_RE.test(slug)) errors.push(`${label}: slug 只能用小写字母/数字/连字符/下划线，且以字母或数字开头`);
    const metaPath = path.join(dir, 'meta.json');
    const pngPath = path.join(dir, 'accessory.png');
    if (!fs.existsSync(metaPath)) {
      errors.push(`${label}: 缺 meta.json`);
      continue;
    }
    if (!fs.existsSync(pngPath)) {
      errors.push(`${label}: 缺 accessory.png`);
      continue;
    }
    let meta;
    try {
      if (fs.statSync(metaPath).size > MAX_META_BYTES) errors.push(`${label}: meta.json 超过 16 KB`);
      meta = readJson(metaPath);
    } catch (error) {
      errors.push(`${label}: meta.json 不是合法 JSON（${error.message}）`);
      continue;
    }
    errors.push(...checkMeta(label, meta));
    if (!ACC_ANCHORS.has(meta.anchor)) errors.push(`${label}: meta.anchor 需为 headTop/face/neck/tailTip`);
    for (const key of ['offsetX', 'offsetY', 'scale', 'rotation']) {
      if (typeof meta[key] !== 'number' || !Number.isFinite(meta[key])) errors.push(`${label}: meta.${key} 需为数字`);
    }
    if (typeof meta.scale === 'number' && (meta.scale <= 0 || meta.scale > 8)) errors.push(`${label}: meta.scale 超范围`);
    if (typeof meta.offsetX === 'number' && Math.abs(meta.offsetX) > 240) errors.push(`${label}: meta.offsetX 超范围`);
    if (typeof meta.offsetY === 'number' && Math.abs(meta.offsetY) > 240) errors.push(`${label}: meta.offsetY 超范围`);
    if (typeof meta.rotation === 'number' && Math.abs(meta.rotation) > 180) errors.push(`${label}: meta.rotation 超范围`);
    if (fs.statSync(pngPath).size > MAX_ACCESSORY_PNG) errors.push(`${label}: accessory.png 超过 700 KB`);
    const magic = fs.readFileSync(pngPath).subarray(0, 8);
    if (!magic.equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
      errors.push(`${label}: accessory.png 不是合法 PNG`);
    }
  }
}

// —— 键鼠投稿：community-desks/<slug>/desk.json + meta.json ——
const deskDir = path.join(repoRoot, 'community-desks');
if (fs.existsSync(deskDir)) {
  const deskSlugs = fs
    .readdirSync(deskDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  for (const slug of deskSlugs) {
    const dir = path.join(deskDir, slug);
    const label = `community-desks/${slug}`;
    if (!SLUG_RE.test(slug)) errors.push(`${label}: slug 只能用小写字母/数字/连字符/下划线，且以字母或数字开头`);
    const metaPath = path.join(dir, 'meta.json');
    const deskPath = path.join(dir, 'desk.json');
    if (!fs.existsSync(metaPath)) {
      errors.push(`${label}: 缺 meta.json`);
      continue;
    }
    if (!fs.existsSync(deskPath)) {
      errors.push(`${label}: 缺 desk.json`);
      continue;
    }
    let meta;
    let look;
    try {
      if (fs.statSync(metaPath).size > MAX_META_BYTES) errors.push(`${label}: meta.json 超过 16 KB`);
      meta = readJson(metaPath);
    } catch (error) {
      errors.push(`${label}: meta.json 不是合法 JSON（${error.message}）`);
      continue;
    }
    try {
      look = readJson(deskPath);
    } catch (error) {
      errors.push(`${label}: desk.json 不是合法 JSON（${error.message}）`);
      continue;
    }
    errors.push(...checkMeta(label, meta));
    errors.push(...checkLook(label, look));
  }
}

if (errors.length) {
  console.error(`❌ 社区投稿校验失败 ${errors.length} 项：`);
  for (const line of errors) console.error(`   - ${line}`);
  process.exit(1);
}

console.log(`✅ 社区投稿校验通过：${valid} 份（${slugs.length} 个目录）`);
