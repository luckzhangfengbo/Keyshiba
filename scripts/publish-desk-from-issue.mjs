#!/usr/bin/env node
// 由 community.yml 在键鼠 Issue 被打上 submission:desk:approved 时调用。
// 解析表单 → 下载 zip 附件 → 解包 → 取 desk.json（DeskLook）+ 可选 preview.png → 写入 community-desks/<slug>/。
// 用法：node scripts/publish-desk-from-issue.mjs <issue-number>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { downloadAndUnzip, loadIssue, parseTags, readField } from './lib/issue-archive.mjs';

const issueNumber = process.argv[2];
if (!issueNumber || !/^\d+$/.test(issueNumber)) {
  console.error('用法: node scripts/publish-desk-from-issue.mjs <issue-number>');
  process.exit(1);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const communityDir = path.join(repoRoot, 'community-desks');

const repo = process.env.GITHUB_REPOSITORY || 'luckzhangfengbo/Keyshiba';

console.log(`[1/4] 读取键鼠 Issue #${issueNumber}（${repo}）...`);
const { issue, body } = loadIssue(repo, issueNumber, repoRoot);

console.log('[2/4] 解析表单字段...');
const title = readField(body, '作品名').replace(/^\[投稿-键鼠\]\s*/, '').trim();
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
const deskPath = path.join(tmpDir, 'desk.json');
if (!fs.existsSync(deskPath)) {
  console.error('❌ zip 里没有 desk.json（键鼠配色）');
  process.exit(1);
}
let look;
try {
  look = JSON.parse(fs.readFileSync(deskPath, 'utf8'));
} catch (error) {
  console.error(`❌ desk.json 不是合法 JSON（${error.message}）`);
  process.exit(1);
}

console.log('[4/4] 写入 community-desks 目录...');
const targetDir = path.join(communityDir, slug);
fs.mkdirSync(targetDir, { recursive: true });
fs.writeFileSync(path.join(targetDir, 'desk.json'), `${JSON.stringify(look, null, 2)}\n`, 'utf8');
const preview = path.join(tmpDir, 'preview.png');
if (fs.existsSync(preview)) fs.copyFileSync(preview, path.join(targetDir, 'preview.png'));
const outMeta = {
  title,
  author,
  authorUrl: typeof issue.user?.html_url === 'string' ? issue.user.html_url : undefined,
  description,
  tags,
  createdAt,
  issueUrl: issue.html_url,
};
fs.writeFileSync(path.join(targetDir, 'meta.json'), `${JSON.stringify(outMeta, null, 2)}\n`, 'utf8');
console.log(`   已写入 ${path.relative(repoRoot, targetDir)}`);

fs.rmSync(tmpDir, { recursive: true, force: true });
console.log('完成，接下来由 workflow 运行校验与重建索引。');
