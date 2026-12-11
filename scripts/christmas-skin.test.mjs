#!/usr/bin/env node
/**
 * 圣诞套装静态一致性测试
 * 运行：node scripts/christmas-skin.test.mjs
 * 覆盖：头饰类型放行、挂饰注册、围巾新色管道、2D/3D 渲染分支、菜单卡片、9 语言文案、桌垫配色。
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// 仓库文件为 CRLF；跨行断言统一按 LF 匹配，避免换行符造成假失败。
const read = (p) => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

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

console.log('\n[1] catSkins.ts — 头饰类型与挂饰配置');
const catSkins = read('src/catSkins.ts');
check("CatHeadwear 包含 'santa-set'", () => {
  hasPattern(catSkins, /export type CatHeadwear = [^\n]*'santa-set'/, "缺少 'santa-set' 头饰类型");
});
check('resolveCustomSkin 放行 santa-set', () => {
  hasPattern(catSkins, /raw\.headwear === 'santa-set'/, '皮肤解析未放行 santa-set');
});
check('PLUSH_CHARM_CATS 注册 plush-cat-christmas', () => {
  hasPattern(catSkins, /id: 'plush-cat-christmas'/, '缺少圣诞挂饰配置');
  hasPattern(catSkins, /headwear: 'santa-set',\n\s+headwearColor: '#c43b31',/, '圣诞挂饰配色错误');
  hasPattern(catSkins, /lanyard: false,/, '圣诞挂饰不应挂挂绳（围巾取代）');
});

console.log('\n[2] charmSkins.ts — 挂饰菜单注册');
const charmSkins = read('src/charmSkins.ts');
check('CHARM_ORDER 顺序包含圣诞挂饰', () => {
  hasPattern(charmSkins, /'plush-cat-frog',\n  'plush-cat-toy',\n  'plush-cat-christmas',/, '顺序数组未包含圣诞挂饰');
});
check('charmSkins 表注册（名称键/预览色板）', () => {
  hasPattern(charmSkins, /nameKey: 'breeds\.plush-cat-christmas'/, '名称键未注册');
  hasPattern(charmSkins, /preview: \['#c43b31', '#2f6b4f', '#e8b45c'\]/, '预览色板缺失');
});

console.log('\n[3] 围巾圣诞色管道');
const nameTag = read('src/catNameTag.ts');
check("NameTagStrap 新增 'christmas'", () => {
  hasPattern(nameTag, /export type NameTagStrap = [^\n]*'christmas'/, '类型未扩展');
  hasPattern(nameTag, /christmas: \{\n\s+id: 'christmas',/, '色板条目缺失');
});
check('buildNameTagConfigForCat 放行 christmas（围巾必须真的变红白条纹）', () => {
  hasPattern(nameTag, /opts\.collarColor === 'christmas'/, '围巾色板映射未放行 christmas');
  const src = read('src/main.ts') + read('src/menuMain.ts') + read('src/obsMain.ts');
  const chains = (src.match(/collarColor === 'green'/g) ?? []).length;
  const extended = (src.match(/collarColor === 'green' \|\|\n\s*.*collarColor === 'christmas'/g) ?? []).length;
  assert(chains > 0 && extended >= chains, `仍有 ${chains - extended} 处 collar 判断链未放行 christmas`);
});
const scarf2d = read('src/scarf2d.ts');
check('2D 围巾绘制红白条纹', () => {
  hasPattern(scarf2d, /this\.config\.strap === 'christmas'/, '条纹绘制未挂钩 christmas 色');
});
const catEngine3d = read('src/catEngine3d.ts');
check('3D CollarColorId/COLLAR_COLORS 新增 christmas', () => {
  hasPattern(catEngine3d, /export type CollarColorId = [^\n]*'christmas'/, '类型未扩展');
  hasPattern(catEngine3d, /christmas: '#c43b31',/, '3D 色板缺失');
});
check('3D 围巾条纹随 collarId 显隐', () => {
  hasPattern(catEngine3d, /this\.scarfStripeGroup\.visible = id === 'christmas';/, '条纹显隐未同步');
});

console.log('\n[4] 渲染引擎 — 圣诞三件套绘制分支');
const catEngine = read('src/catEngine.ts');
check('2D 圣诞帽绘制分支', () => {
  hasPattern(catEngine, /else if \(hw === 'santa-set'\) \{/, 'drawPlushHeadwear 缺少 santa-set 分支');
});
check('2D 毛衣层挂进围巾图层（两处调用点）', () => {
  const calls = catEngine.match(/drawChristmasSweater\(\);/g) ?? [];
  assert(calls.length >= 2, `毛衣调用点只有 ${calls.length} 处（需 2 处）`);
  hasPattern(catEngine, /private drawChristmasSweater2D\(/, '毛衣绘制方法缺失');
  hasPattern(catEngine, /private isChristmasWearActive\(\): boolean/, '激活判断缺失');
});
check('2D 毛衣按体型缩放（BODY_SLICES/chub 系数）', () => {
  hasPattern(catEngine, /bodyChubbiness \?\? 1;/, '毛衣未按体型系数缩放');
});
check('2D 大肥鱼走独立精灵叠加（不是跳过）', () => {
  hasPattern(catEngine, /this\.catBreed === 'dafeiyu'\) return false/, '常规毛衣层应排除大肥鱼');
  hasPattern(catEngine, /this\.dafeiyu\.setChristmasWear\(/, '大肥鱼圣诞配饰开关未接线');
  const dafeiyu = read('src/dafeiyuRenderer.ts');
  hasPattern(dafeiyu, /public setChristmasWear\(/, '精灵渲染器缺少开关');
  hasPattern(dafeiyu, /private drawChristmasWear\(/, '精灵叠加绘制缺失');
  const calls = (dafeiyu.match(/this\.drawChristmasWear\(ctx, g\);/g) ?? []).length;
  assert(calls === 2, `桌面/钓鱼模式调用点应为 2 处，实际 ${calls} 处`);
  hasPattern(dafeiyu, /ctx\.scale\(g\.drawW \/ 224, g\.drawH \/ 278\)/, '未按精灵坐标系缩放（尺寸会错位）');
});
check('3D 圣诞帽绘制分支', () => {
  hasPattern(catEngine3d, /if \(skin\.headwear === 'santa-set'\) \{/, 'applyPlushAccessories 缺少 santa-set 分支');
  hasPattern(catEngine3d, /new THREE\.ConeGeometry\(0\.50, 0\.62, 22\)/, '红色帽尖缺失');
});
check('3D 毛衣组挂载与显隐', () => {
  hasPattern(catEngine3d, /private readonly sweaterGroup = new THREE\.Group\(\);/, '毛衣组未声明');
  hasPattern(catEngine3d, /this\.sweaterGroup\.visible = skin\.headwear === 'santa-set' && skin\.id !== 'dafeiyu';/, '毛衣显隐未同步');
  hasPattern(catEngine3d, /coatR = \(y: number\) => this\.radiusAtY\(this\.collarY \+ y\)/, '外套壳未按各高度取身体半径防穿模');
  hasPattern(catEngine3d, /new THREE\.BufferGeometry\(\)/, '连续外套壳几何缺失');
  assert(!/chestR = Math\.max\(this\.collarR/.test(catEngine3d), '旧的单段 chestR 写法应已被外套壳替代');
});

console.log('\n[5] main.ts — collar 管道全部放行 christmas');
const mainTs = read('src/main.ts');
check('collar 五值判断点（含 christmas）', () => {
  const matches = mainTs.match(/=== 'green'\n(\s*)\?\?/g);
  assert(!matches, `存在未扩展的 collar 判断链（green 后直接收尾）：${matches?.length} 处`);
});
check('christmas 判断出现次数 ≥ 6（4 链路 + 菜单 + OBS）', () => {
  const count = (mainTs.match(/'christmas'/g) ?? []).length;
  assert(count >= 6, `main.ts 中 'christmas' 仅出现 ${count} 次`);
});
check('围巾点击循环包含 christmas', () => {
  hasPattern(mainTs, /\['red', 'blue', 'pink', 'green', 'christmas'\]/, '循环色序未包含圣诞');
});

console.log('\n[6] menu.html + menuMain.ts — 节日套装卡片（动态渲染）');
const menuHtml = read('menu.html');
check('套装卡片容器与项圈圣诞色块存在', () => {
  hasPattern(menuHtml, /id="sets-grid"/, '套装卡片容器缺失');
  hasPattern(menuHtml, /data-collar="christmas"/, '色块按钮缺失');
});
const styleCss = read('src/style.css');
check('套装卡片 / 按钮与圣诞色块样式', () => {
  hasPattern(styleCss, /\.set-card \{/, '卡片样式缺失');
  hasPattern(styleCss, /\.set-card\.active \{/, '穿戴态样式缺失');
  hasPattern(styleCss, /\.set-apply-btn \{/, '穿戴按钮样式缺失');
  hasPattern(styleCss, /\.collar-swatch\.swatch-christmas \{/, '色块样式缺失');
});
const menuMain = read('src/menuMain.ts');
const petOutfits = read('src/petOutfits.ts');
check('圣诞套装四项联动定义', () => {
  hasPattern(
    petOutfits,
    /id: 'christmas',[\s\S]*?keyboardSkin: 'christmas',\n\s+mouseSkin: 'christmas',\n\s+charm: 'plush-cat-christmas',\n\s+collar: 'christmas',/,
    '套装定义未联动键盘 / 鼠标 / 挂饰 / 围巾',
  );
});
check('一键穿戴点击处理（套装定义驱动）', () => {
  hasPattern(menuMain, /dataset\.set/, '点击监听缺失');
  hasPattern(menuMain, /\[data-set\]/, '点击代理 closest 选择器未放行卡片按钮');
  hasPattern(menuMain, /keyboardSkin: def\.keyboardSkin/, '键盘皮肤未联动');
  hasPattern(menuMain, /mouseSkin: def\.mouseSkin/, '鼠标皮肤未联动');
  hasPattern(menuMain, /charm: def\.charm \?\? 'none'/, '挂饰未联动');
  hasPattern(menuMain, /collarColor: def\.collar \?\? 'none'/, '围巾未联动');
});
check('一键脱下（穿戴态再点一次 = 还原穿上前的自捏搭配）', () => {
  hasPattern(menuMain, /if \(isSkinSetApplied\(def\)\) \{/, '穿戴态分支缺失');
  hasPattern(menuMain, /const base = loadSkinSetBaseLook\(\);/, '未读取穿上前的搭配快照');
  hasPattern(menuMain, /saveSkinSetBaseLook\(null\)/, '脱下后未清空快照');
  hasPattern(menuMain, /keyboardSkin: base\.keyboardSkin/, '键盘皮肤未还原');
  hasPattern(menuMain, /mouseSkin: base\.mouseSkin/, '鼠标皮肤未还原');
  hasPattern(menuMain, /charm: base\.charm/, '挂饰未还原');
  hasPattern(menuMain, /collarColor: base\.collarColor/, '围巾未还原');
  hasPattern(menuMain, /keyboardSkin: 'classic',\n\s+mouseSkin: 'classic',/, '无快照时未回退经典默认');
});
check('套装互切不覆盖自捏搭配快照', () => {
  hasPattern(menuMain, /if \(!isAnySkinSetApplied\(\)\) \{/, '互切时仍刷新快照，会冲掉自捏搭配');
});
check('限时窗口 → 季节图鉴点亮', () => {
  const seasonCollection = read('src/seasonCollection.ts');
  hasPattern(seasonCollection, /PARTIAL_LIT_IDS = \['classic', 'christmas'/, '圣诞套装未参与图鉴点亮');
  hasPattern(seasonCollection, /wornSetIds\.includes\(def\.id\)/, '图鉴点亮未挂钩穿戴记录');
});
check('已穿戴状态与卡片联动', () => {
  hasPattern(menuMain, /function isSkinSetApplied\(def: SkinSetDef\): boolean/, '穿戴态判断缺失');
  hasPattern(menuMain, /btn\.classList\.toggle\('active', applied\)/, '卡片穿戴态未同步');
  hasPattern(menuMain, /actionBtn\.textContent = applied \? t\('menu\.set_active'\) : t\('menu\.set_apply'\)/, '按钮文案未按穿戴态切换');
});

console.log('\n[7] deskSkins.ts — 桌垫圣诞化');
const deskSkins = read('src/deskSkins.ts');
check('圣诞桌垫正红锁边 + 雪花纹样', () => {
  hasPattern(
    deskSkins,
    /edge: '#c43b31',\n\s+motif: 'snow',\n\s+motifColors: \['#ffffff', '#c43b31', '#2f6b4f'\],/,
    '桌垫配置不符',
  );
});

console.log('\n[8] obsMain.ts — 预览参数');
const obsMain = read('src/obsMain.ts');
check('OBS 支持 breed/charm/kbskin/mouseskin/collar=christmas', () => {
  hasPattern(obsMain, /params\.get\('charm'\)/, 'charm 参数缺失');
  hasPattern(obsMain, /params\.get\('kbskin'\)/, 'kbskin 参数缺失');
  hasPattern(obsMain, /params\.get\('mouseskin'\)/, 'mouseskin 参数缺失');
  hasPattern(obsMain, /overrideCollarRaw === 'christmas'/, 'collar 参数未放行圣诞');
  hasPattern(obsMain, /charmPlush && activeCat\) \{/, '挂饰叠加缺失');
  assert(!/charmPlush && activeCat && activeCat\.id !== 'dafeiyu'/.test(obsMain), '大肥鱼不应被排除（需要 headwear 标记驱动精灵叠加）');
});
check('OBS 两套引擎都应用桌皮', () => {
  const count = (obsMain.match(/setDeskSkin\(/g) ?? []).length;
  assert(count >= 2, `setDeskSkin 只有 ${count} 处`);
});

console.log('\n[9] locales — 9 语言文案完整且 JSON 合法');
const LOCALES = ['zh-CN', 'zh-TW', 'en-US', 'ja-JP', 'ko-KR', 'ru-RU', 'es-ES', 'de-DE', 'pt-BR'];
const REQUIRED_KEYS = [
  'breeds.plush-cat-christmas',
  'menu.collar_christmas',
  'menu.christmas_set',
  'menu.christmas_set_desc',
  'menu.christmas_set_apply',
  'menu.christmas_set_active',
  'menu.christmas_set_remove',
  'menu.christmas_set_limited',
];
for (const locale of LOCALES) {
  check(`${locale}.json`, () => {
    const data = JSON.parse(read(`locales/${locale}.json`));
    for (const key of REQUIRED_KEYS) {
      const value = key.split('.').reduce((acc, k) => (acc == null ? undefined : acc[k]), data);
      assert(typeof value === 'string' && value.length > 0, `缺少文案键 ${key}`);
    }
  });
}

console.log('\n[10] 桌面端 Rust 配置白名单（否则一键穿戴会被归一化成 none）');
const rustConfig = read('src-tauri/src/config.rs');
check('normalize_collar_color 放行 christmas', () => {
  hasPattern(rustConfig, /"christmas" => "christmas"\.to_string\(\)/, 'collar 白名单缺失');
});
check('normalize_charm 放行 plush-cat-christmas', () => {
  hasPattern(rustConfig, /\| "plush-cat-christmas" =>/, 'charm 白名单缺失');
});
const rustMcp = read('src-tauri/src/mcp.rs');
check('MCP collarColor schema 放行 christmas', () => {
  hasPattern(rustMcp, /"pink", "green", "christmas"\]/, 'MCP schema 未放行');
});

console.log(`\n========== 结果：${passed} 通过 / ${failed} 失败 ==========\n`);
process.exit(failed > 0 ? 1 : 0);
