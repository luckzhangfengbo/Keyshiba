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

if (errors.length) {
  console.error(`❌ 社区投稿校验失败 ${errors.length} 项：`);
  for (const line of errors) console.error(`   - ${line}`);
  process.exit(1);
}

console.log(`✅ 社区投稿校验通过：${valid} 份（${slugs.length} 个目录）`);
