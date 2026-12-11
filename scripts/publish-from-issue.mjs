#!/usr/bin/env node
// 由 community.yml 在 Issue 被打上 submission:approved 时调用。
// 读取 Issue 正文与评论 → 解析表单字段 → 下载 zip 附件 → 解包 → 写入 community/<slug>/。
// 依赖运行环境有 `gh`（已登录）与 `unzip`（GitHub Actions ubuntu 自带）。
// 用法：node scripts/publish-from-issue.mjs <issue-number>
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const issueNumber = process.argv[2];
if (!issueNumber || !/^\d+$/.test(issueNumber)) {
  console.error('用法: node scripts/publish-from-issue.mjs <issue-number>');
  process.exit(1);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const communityDir = path.join(repoRoot, 'community');

function gh(args) {
  return execFileSync('gh', args, { encoding: 'utf8', cwd: repoRoot });
}

function readField(body, label) {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`###\\s+${escaped}\\s*\\n+([\\s\\S]*?)(?=\\n###\\s|$)`, 'm');
  const match = re.exec(body || '');
  return match ? match[1].trim() : '';
}

const repo = process.env.GITHUB_REPOSITORY || 'luckzhangfengbo/Keyshiba';

console.log(`[1/6] 读取 Issue #${issueNumber}（${repo}）...`);
const issue = JSON.parse(gh(['api', `repos/${repo}/issues/${issueNumber}`, '--jq', '.']));
const commentsRaw = gh(['api', `repos/${repo}/issues/${issueNumber}/comments`, '--jq', '.']);
const comments = JSON.parse(commentsRaw || '[]');

const body = [issue.body || '', ...comments.map((c) => c.body || '')].join('\n\n');

console.log('[2/6] 解析表单字段...');
const title = readField(body, '作品名').replace(/^\[投稿\]\s*/, '').trim();
const author = readField(body, '作者昵称') || readField(body, '作者');
const description = readField(body, '一句话简介');
const tags = readField(body, '标签')
  .split(/[,，、]/)
  .map((t) => t.trim())
  .filter(Boolean)
  .slice(0, 6);

if (!title || !author || !description) {
  console.error('❌ Issue 缺少作品名/作者/简介，无法归档');
  process.exit(1);
}

const slugBase = `issue-${issueNumber}`;
const slug = slugBase;
const createdAt = String(issue.created_at || '').slice(0, 10) || new Date().toISOString().slice(0, 10);

console.log('[3/6] 查找 zip 附件...');
const zipMatches = [
  ...body.matchAll(/https:\/\/github\.com\/user-attachments\/(?:files|assets)\/[^\s)\]"']+?\.zip(?:\?[^\s)\]"']*)?/gi),
];
const zipUrl = zipMatches.length ? zipMatches[zipMatches.length - 1][0] : '';
if (!zipUrl) {
  console.error('❌ 没在 Issue 正文或评论里找到 .zip 附件链接，请在附件说明处拖入投稿包 zip');
  process.exit(1);
}

console.log('[4/6] 下载并解包...');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'keyshiba-sub-'));
const zipPath = path.join(tmpDir, 'submission.zip');
execFileSync('curl', ['-fL', '-sS', '-o', zipPath, zipUrl], { stdio: 'inherit' });
execFileSync('unzip', ['-o', '-q', zipPath, '-d', tmpDir], { stdio: 'inherit' });

const files = fs.readdirSync(tmpDir);
const kspetFile = files.find((f) => f.toLowerCase().endsWith('.kspet'));
if (!kspetFile) {
  console.error('❌ zip 里没有 .kspet 文件');
  process.exit(1);
}

console.log('[5/6] 写入 community 目录...');
const targetDir = path.join(communityDir, slug);
fs.mkdirSync(targetDir, { recursive: true });
fs.copyFileSync(path.join(tmpDir, kspetFile), path.join(targetDir, 'pet.kspet'));
const previewPath = path.join(tmpDir, 'preview.png');
if (fs.existsSync(previewPath)) fs.copyFileSync(previewPath, path.join(targetDir, 'preview.png'));
const meta = {
  title,
  author,
  authorUrl: typeof issue.user?.html_url === 'string' ? issue.user.html_url : undefined,
  description,
  tags,
  createdAt,
  issueUrl: issue.html_url,
};
fs.writeFileSync(path.join(targetDir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
console.log(`   已写入 ${path.relative(repoRoot, targetDir)}`);

fs.rmSync(tmpDir, { recursive: true, force: true });
console.log('[6/6] 完成，接下来由 workflow 运行校验与重建索引。');
