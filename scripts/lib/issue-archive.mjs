// 投稿 Issue 归档的公共工具：读正文、解析表单字段、下载并解包 zip 附件。
// 宠物、配饰、键鼠三条管线共用，避免各自复制一遍 gh / unzip 逻辑。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

export function gh(args, cwd) {
  return execFileSync('gh', args, { encoding: 'utf8', cwd });
}

/** 从 Issue 正文里按 `### 字段名` 取一段（到下一个 `###` 为止）。 */
export function readField(body, label) {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`###\\s+${escaped}\\s*\\n+([\\s\\S]*?)(?=\\n###\\s|$)`, 'm');
  const match = re.exec(body || '');
  return match ? match[1].trim() : '';
}

/** 解析逗号/顿号分隔的标签，最多 6 个。 */
export function parseTags(raw) {
  return String(raw || '')
    .split(/[,，、]/)
    .map((tag) => tag.trim())
    .filter(Boolean)
    .slice(0, 6);
}

/** 读 Issue 本体 + 所有评论，拼成一段正文（附件链接常被拖进评论）。 */
export function loadIssue(repo, issueNumber, cwd) {
  const issue = JSON.parse(gh(['api', `repos/${repo}/issues/${issueNumber}`, '--jq', '.'], cwd));
  const commentsRaw = gh(['api', `repos/${repo}/issues/${issueNumber}/comments`, '--jq', '.'], cwd);
  const comments = JSON.parse(commentsRaw || '[]');
  const body = [issue.body || '', ...comments.map((comment) => comment.body || '')].join('\n\n');
  return { issue, body };
}

/** 在正文里找最后一个 zip 附件链接，下载并解包到临时目录，返回目录路径。 */
export function downloadAndUnzip(body) {
  const matches = [
    ...body.matchAll(/https:\/\/github\.com\/user-attachments\/(?:files|assets)\/[^\s)\]"']+?\.zip(?:\?[^\s)\]"']*)?/gi),
  ];
  if (!matches.length) {
    throw new Error('没在 Issue 正文或评论里找到 .zip 附件链接，请把投稿包 zip 拖进附件说明处');
  }
  const zipUrl = matches[matches.length - 1][0];
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'keyshiba-sub-'));
  const zipPath = path.join(tmpDir, 'submission.zip');
  execFileSync('curl', ['-fL', '-sS', '-o', zipPath, zipUrl], { stdio: 'inherit' });
  execFileSync('unzip', ['-o', '-q', zipPath, '-d', tmpDir], { stdio: 'inherit' });
  return tmpDir;
}

/** 在解包目录里按扩展名找文件（忽略 case）。 */
export function findFile(tmpDir, ext) {
  return fs.readdirSync(tmpDir).find((file) => file.toLowerCase().endsWith(ext)) || '';
}

/** 读 zip 内可选的 meta.json，读不到返回 null。 */
export function readPackMeta(tmpDir) {
  const metaPath = path.join(tmpDir, 'meta.json');
  if (!fs.existsSync(metaPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  } catch {
    return null;
  }
}
