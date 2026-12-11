#!/usr/bin/env node
// KeyShiba 双远程同步：把当前分支一次性推送到 Gitee(origin) 与 GitHub(github)。
// origin  = Gitee 国内镜像 / 下载源
// github = GitHub 投稿、审核与 Pages 站点的唯一真相源
//
// 用法：
//   node scripts/push-all.mjs                  推送当前分支到两个远程
//   node scripts/push-all.mjs --dry-run        只预览，不实际推送
//   node scripts/push-all.mjs --branch main    指定分支（默认当前分支）
//   node scripts/push-all.mjs --remote github  只推送某个远程（可重复）
//   node scripts/push-all.mjs --allow-dirty    工作区有未提交改动时也推（不推荐）
//   node scripts/push-all.mjs --help           帮助

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REMOTES = ['origin', 'github'];
const TIMEOUT_MS = 120_000;

function run(args) {
  const result = spawnSync('git', args, {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: TIMEOUT_MS,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const error = new Error(`git ${args.join(' ')} 退出码 ${result.status}`);
    error.stdout = result.stdout || '';
    error.stderr = result.stderr || '';
    error.status = result.status;
    throw error;
  }
  return result.stdout || '';
}

function runPush(args) {
  const result = spawnSync('git', args, {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: TIMEOUT_MS,
  });
  return {
    ok: !result.error && result.status === 0,
    output: `${result.stdout || ''}\n${result.stderr || ''}`.trim(),
    error: result.error,
  };
}

function fail(message) {
  console.error(`[失败] ${message}`);
  process.exit(1);
}

function printHelp() {
  console.log(`KeyShiba 双远程同步

用法:
  node scripts/push-all.mjs [选项]

选项:
  --dry-run          只打印将要执行的 git push，不实际推送
  --branch <name>    指定分支，默认当前分支
  --remote <name>    只推送指定远程（origin 或 github），可重复
  --allow-dirty      工作区有未提交改动时仍然推送（不推荐）
  -h, --help         显示帮助

默认行为:
  推送当前分支到 origin(Gitee) 与 github(GitHub)。
  推送前会检查工作区是否干净、两个远程是否配置。
  任一远程失败不影响另一个，最后汇总；可用 --remote 单独重推失败方。
`);
}

const argv = process.argv.slice(2);
let dryRun = false;
let allowDirty = false;
let branch = null;
const onlyRemotes = [];

for (let i = 0; i < argv.length; i += 1) {
  const arg = argv[i];
  if (arg === '--dry-run') {
    dryRun = true;
  } else if (arg === '--allow-dirty') {
    allowDirty = true;
  } else if (arg === '--branch' && argv[i + 1]) {
    branch = argv[i + 1];
    i += 1;
  } else if (arg === '--remote' && argv[i + 1]) {
    onlyRemotes.push(argv[i + 1]);
    i += 1;
  } else if (arg === '-h' || arg === '--help') {
    printHelp();
    process.exit(0);
  } else {
    fail(`未知参数: ${arg}（用 --help 查看用法）`);
  }
}

for (const remote of onlyRemotes) {
  if (!REMOTES.includes(remote)) {
    fail(`--remote 只接受 ${REMOTES.join(' / ')}，收到: ${remote}`);
  }
}
const targets = onlyRemotes.length ? [...new Set(onlyRemotes)] : REMOTES;

try {
  run(['--version']);
} catch {
  fail('未找到 git，请先安装 Git 并确保它在 PATH 中');
}

let currentBranch;
try {
  currentBranch = run(['rev-parse', '--abbrev-ref', 'HEAD']).trim();
} catch {
  fail('当前目录不是 git 仓库');
}
branch = branch || currentBranch;
if (!branch || branch === 'HEAD') {
  fail('处于 detached HEAD 状态，请用 --branch 指定要推送的分支');
}

const status = run(['status', '--porcelain']).trim();
if (status && !allowDirty && !dryRun) {
  console.error('[失败] 工作区有未提交改动，请先 commit 再同步：');
  console.error(status.split('\n').slice(0, 20).join('\n'));
  console.error('\n如果确认这些改动不需要一起推送，可加 --allow-dirty 跳过检查。');
  process.exit(1);
}

const configured = run(['remote']).trim().split('\n').map((line) => line.trim()).filter(Boolean);
for (const remote of targets) {
  if (!configured.includes(remote)) {
    fail(`远程 "${remote}" 未配置，当前远程: ${configured.join(', ') || '(无)'}`);
  }
}

let localCommit;
try {
  localCommit = run(['rev-parse', '--short', branch]).trim();
} catch {
  fail(`本地找不到分支 "${branch}"，请先确认分支名或切换后再同步`);
}

console.log('==========================================');
console.log(' KeyShiba 双远程同步');
console.log('==========================================');
console.log(` 分支 : ${branch}  (${localCommit})`);
console.log(` 目标 : ${targets.join(' + ')}`);
console.log(` 模式 : ${dryRun ? '预览 (dry-run)' : '实际推送'}`);
console.log(` 工作区: ${status ? '有未提交改动' : '干净'}`);
console.log('==========================================');

if (dryRun) {
  for (const remote of targets) {
    console.log(`git push ${remote} ${branch}`);
  }
  console.log('\n[预览] 未执行任何推送。去掉 --dry-run 才会真正推送。');
  process.exit(0);
}

const results = [];
for (const remote of targets) {
  console.log(`\n[推送] ${remote} <- ${branch}`);
  const push = runPush(['push', remote, branch]);
  if (push.ok) {
    const lines = push.output.split('\n').filter(Boolean).slice(-3);
    if (lines.length) console.log(lines.map((line) => `  ${line}`).join('\n'));
    console.log(`  ✓ ${remote} 完成`);
    results.push({ remote, ok: true });
  } else {
    const lines = push.output.split('\n').filter(Boolean).slice(-5);
    console.error(`  ✗ ${remote} 失败:`);
    if (lines.length) console.error(lines.map((line) => `    ${line}`).join('\n'));
    if (push.error) console.error(`    ${push.error.message}`);
    results.push({ remote, ok: false });
  }
}

console.log('\n==========================================');
let allOk = true;
for (const result of results) {
  console.log(` ${result.ok ? '✓' : '✗'} ${result.remote}: ${result.ok ? '已同步' : '失败'}`);
  if (!result.ok) allOk = false;
}
console.log('==========================================');
if (allOk) {
  console.log(' 双远程同步完成。');
} else {
  console.log(' 部分远程推送失败，请检查上方日志；可用 --remote <name> 单独重推失败方。');
  process.exit(1);
}
