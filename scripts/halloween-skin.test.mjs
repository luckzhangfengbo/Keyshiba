#!/usr/bin/env node
/**
 * 万圣节套装「南瓜之夜」静态一致性测试
 * 运行：node scripts/halloween-skin.test.mjs
 * 覆盖：套装注册、键盘/鼠标色板、桌垫纹样、2D/3D 女巫帽与南瓜鼠标、9 语言文案、Rust 白名单。
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

let passed = 0;
let failed = 0;

function check(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  ✗ ${name}\n    ${err.message}`);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function hasPattern(src, re, msg) {
  if (!re.test(src)) throw new Error(msg);
}

console.log('\n[1] deskSkins.ts — 套装与色板注册');
const deskSkins = read('src/deskSkins.ts');
check('DeskMouseShape 含 pumpkin / DeskMatMotif 含 spooky', () => {
  hasPattern(deskSkins, /export type DeskMouseShape =[\s\S]*?'pumpkin'/, '缺少 pumpkin 鼠标造型');
  hasPattern(deskSkins, /export type DeskMatMotif =[\s\S]*?'spooky'/, '缺少 spooky 桌垫纹样');
});
check('DESK_SKIN_ORDER 注册 halloween', () => {
  hasPattern(deskSkins, /DESK_SKIN_ORDER = \[\r?\n\s+'classic',\r?\n\s+'christmas',\r?\n\s+'halloween',/, '顺序数组未包含 halloween');
});
check('halloween 条目：南瓜鼠标 + 蛛网桌垫 + 预览色板', () => {
  hasPattern(deskSkins, /id: 'halloween'/, '缺少 halloween 皮肤条目');
  hasPattern(deskSkins, /mouseShape: 'pumpkin'/, '未绑定南瓜鼠标');
  hasPattern(deskSkins, /motif: 'spooky'/, '未绑定蛛网桌垫');
  hasPattern(deskSkins, /kbPreview: \['#3a2550', '#2c2733', '#e8792b', '#8fd14a'\]/, '键帽预览色板缺失');
  hasPattern(deskSkins, /mousePreview: \['#f08a2e', '#2b1a10', '#a8e05f', '#3a1e08'\]/, '鼠标预览色板缺失');
});

console.log('\n[2] 桌垫纹样与菜单缩略图');
const motifs = read('src/deskMatMotifs.ts');
check("deskMatMotifs 绘制 'spooky' 纹样", () => {
  hasPattern(motifs, /motif === 'spooky'/, '缺少 spooky 纹样分支');
  hasPattern(motifs, /web\(8, 8,/, '缺少四角蛛网');
  hasPattern(motifs, /const bat = /, '缺少蝙蝠剪影');
});
const deskOptions = read('src/deskOptions.ts');
check('菜单迷你鼠标支持 pumpkin', () => {
  hasPattern(deskOptions, /pumpkin: \(\) => \{/, '缺少 pumpkin 缩略图形状');
  hasPattern(deskOptions, /case 'pumpkin':/, '缺少 pumpkin 缩略图细节');
});

console.log('\n[3] 2D / 3D 渲染分支');
const catEngine = read('src/catEngine.ts');
check('2D 南瓜灯鼠标', () => {
  hasPattern(catEngine, /case 'pumpkin': \{/, '缺少 2D 南瓜鼠标绘制');
  hasPattern(catEngine, /shape === 'pumpkin'/, '滚轮/内嵌分支未包含 pumpkin');
});
check('2D 女巫尖帽', () => {
  hasPattern(catEngine, /hat\.style === 'witch'/, '缺少 2D 女巫帽分支');
});
const keyboard3d = read('src/keyboard3d.ts');
check('3D 南瓜灯鼠标', () => {
  hasPattern(keyboard3d, /addShape\('pumpkin'/, '缺少 3D 南瓜鼠标造型');
  hasPattern(keyboard3d, /deskSkins\.halloween\.mouse/, '3D 造型未引用 halloween 色板');
});
const catEngine3d = read('src/catEngine3d.ts');
check('3D 女巫尖帽', () => {
  hasPattern(catEngine3d, /hat\.style === 'witch'/, '缺少 3D 女巫帽分支');
});

console.log('\n[4] petOutfits.ts — 套装注册');
const outfits = read('src/petOutfits.ts');
check('PetOutfitId / PetOutfitHatStyle 扩展', () => {
  hasPattern(outfits, /export type PetOutfitId =[\s\S]*?'halloween'/, '缺少 halloween 套装 id');
  hasPattern(outfits, /export type PetOutfitHatStyle = [^\n]*'witch'/, '缺少 witch 帽型');
});
check('SKIN_SETS 全套五件装扮', () => {
  hasPattern(outfits, /id: 'halloween',[\s\S]*?keyboardSkin: 'halloween',[\s\S]*?mouseSkin: 'halloween',[\s\S]*?hat: \{ style: 'witch'/, '套装定义不完整');
  hasPattern(outfits, /earMuffs: \{ shell: '#4e2a6b', cushion: '#e8792b' \}/, '耳麦配色缺失');
  hasPattern(outfits, /bag: \{ body: '#2c2733', strap: '#e8792b', accent: '#a8e05f' \}/, '斜挎包配色缺失');
  hasPattern(outfits, /tailLight: \{ glow: '#a8e05f', shell: '#2c2733' \}/, '尾灯配色缺失');
});

console.log('\n[5] 9 语言文案');
const localeFiles = readdirSync(join(ROOT, 'locales')).filter((f) => f.endsWith('.json'));
check('9 份语言包均含 skin_halloween / skin_desc_halloween', () => {
  assert(localeFiles.length === 9, `语言包数量为 ${localeFiles.length}，期望 9`);
  for (const f of localeFiles) {
    const data = JSON.parse(read(`locales/${f}`));
    assert(data.menu?.skin_halloween, `${f} 缺少 skin_halloween`);
    assert(data.menu?.skin_desc_halloween, `${f} 缺少 skin_desc_halloween`);
  }
});

console.log('\n[6] Rust 设置白名单');
const configRs = read('src-tauri/src/config.rs');
check('normalize_desk_skin / normalize_pet_outfit 放行 halloween', () => {
  const deskFn = /pub fn normalize_desk_skin[\s\S]*?\n\}/.exec(configRs)?.[0] ?? '';
  const outfitFn = /pub fn normalize_pet_outfit[\s\S]*?\n\}/.exec(configRs)?.[0] ?? '';
  assert(deskFn.includes('"halloween"'), 'normalize_desk_skin 未放行 halloween');
  assert(outfitFn.includes('"halloween"'), 'normalize_pet_outfit 未放行 halloween');
});

console.log(`\n${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
