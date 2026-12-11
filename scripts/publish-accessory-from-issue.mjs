#!/usr/bin/env node
// 由 community.yml 在配饰 Issue 被打上 submission:accessory:approved 时调用。
// 解析表单 → 下载 zip 附件 → 解包 → 取 accessory.png + 位移参数 → 写入 community-accessories/<slug>/。
// 用法：node scripts/publish-accessory-from-issue.mjs <issue-number>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { downloadAndUnzip, findFile, loadIssue, parseTags, readField, readPackMeta } from './lib/issue-archive.mjs';

const issueNumber = process.argv[2];
if (!issueNumber || !/^\d+$/.test(issueNumber)) {
  console.error('用法: node scripts/publish-accessory-from-issue.mjs <issue-number>');
  process.exit(1);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const communityDir = path.join(repoRoot, 'community-accessories');

const ANCHORS = new Set(['headTop', 'face', 'neck', 'tailTip']);
const ANCHOR_LABELS = { 头顶: 'headTop', 脸部: 'face', 颈部: 'neck', 尾尖: 'tailTip' };
const NUMERIC_FIELDS = ['offsetX', 'offsetY', 'scale', 'rotation'];

function pickNumber(raw, fallback) {
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

const repo = process.env.GITHUB_REPOSITORY || 'luckzhangfengbo/Keyshiba';

console.log(`[1/4] 读取配饰 Issue #${issueNumber}（${repo}）...`);
const { issue, body } = loadIssue(repo, issueNumber, repoRoot);

console.log('[2/4] 解析表单字段...');
const title = readField(body, '作品名').replace(/^\[投稿-配饰\]\s*/, '').trim();
const author = readField(body, '作者昵称') || readField(body, '作者');
const description = readField(body, '一句话简介');
const tags = parseTags(readField(body, '标签'));

if (!title || !author || !description) {
  console.error('❌ Issue 缺少作品名/作者/简介，无法归档');
  process.exit(1);
}

const slug = `issue-${issueNumber}`;
const createdAt = String(issue.created_at || '').slice(0, 10) || new Date().toISOString().slice(0, 10);

console.log('[3/4] 下载并解包...');
const tmpDir = downloadAndUnzip(body);
const pngFile = findFile(tmpDir, '.png');
if (!pngFile) {
  console.error('❌ zip 里没有 .png（配饰图）');
  process.exit(1);
}

// 优先用投稿包 meta.json 里作者自己摆好的位移/缩放，表单没有这些字段。
const packMeta = readPackMeta(tmpDir) || {};
const anchorRaw = typeof packMeta.anchor === 'string' && ANCHORS.has(packMeta.anchor)
  ? packMeta.anchor
  : readField(body, '挂载位置');
const anchor = ANCHORS.has(anchorRaw) ? anchorRaw : ANCHOR_LABELS[anchorRaw] || 'headTop';
const transform = {
  offsetX: pickNumber(packMeta.offsetX, 0),
  offsetY: pickNumber(packMeta.offsetY, 0),
  scale: pickNumber(packMeta.scale, 1),
  rotation: pickNumber(packMeta.rotation, 0),
};

console.log('[4/4] 写入 community-accessories 目录...');
const targetDir = path.join(communityDir, slug);
fs.mkdirSync(targetDir, { recursive: true });
fs.copyFileSync(path.join(tmpDir, pngFile), path.join(targetDir, 'accessory.png'));
const outMeta = {
  title,
  author,
  authorUrl: typeof issue.user?.html_url === 'string' ? issue.user.html_url : undefined,
  description,
  tags,
  createdAt,
  issueUrl: issue.html_url,
  anchor,
  ...transform,
};
fs.writeFileSync(path.join(targetDir, 'meta.json'), `${JSON.stringify(outMeta, null, 2)}\n`, 'utf8');
console.log(`   已写入 ${path.relative(repoRoot, targetDir)}`);

fs.rmSync(tmpDir, { recursive: true, force: true });
console.log('完成，接下来由 workflow 运行校验与重建索引。');
