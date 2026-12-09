#!/usr/bin/env node
/**
 * 长时间待机后皮肤保持静态回归测试
 * 运行：node scripts/skin-idle-persistence.test.mjs
 * 覆盖：2D 缓存失效、3D 休眠/上下文恢复重放、设置事件字段合并。
 */
import { readFileSync } from 'node:fs';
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

console.log('\n[1] 2D 引擎 — 换肤 / 释放时清除桌垫缓存');
const catEngine = read('src/catEngine.ts');
check('setDeskSkin 支持 force 并清理 matCacheKey', () => {
  const fn = /public setDeskSkin\(keyboardSkin: DeskSkinId, mouseSkin: DeskSkinId, force = false\)[\s\S]*?\n  \}/.exec(catEngine)?.[0] ?? '';
  assert(fn, '未找到带 force 参数的 setDeskSkin');
  hasPattern(fn, /this\.matCacheKey = ''/, '换肤未清理 matCacheKey');
});
check('releaseCachedResources 同时释放桌垫缓存', () => {
  const fn = /public releaseCachedResources\(\): void \{[\s\S]*?\n  \}/.exec(catEngine)?.[0] ?? '';
  assert(fn, '未找到 releaseCachedResources');
  hasPattern(fn, /this\.matCacheCanvas\.width = 0/, '未释放 matCacheCanvas');
  hasPattern(fn, /this\.matCacheKey = ''/, '未清理 matCacheKey');
});
check('setPetOutfit 支持 force 重放', () => {
  hasPattern(catEngine, /public setPetOutfit\(raw: string, force = false\)/, '2D setPetOutfit 不支持 force');
});

console.log('\n[2] 3D 桌面 — 强制重放当前皮肤');
const keyboard3d = read('src/keyboard3d.ts');
check('keyboard3d 暴露当前皮肤并可强制重建', () => {
  hasPattern(keyboard3d, /get activeKeyboardSkin\(\): DeskSkinId/, '缺少 activeKeyboardSkin');
  hasPattern(keyboard3d, /get activeMouseSkin\(\): DeskSkinId/, '缺少 activeMouseSkin');
  hasPattern(keyboard3d, /public setDeskSkin\(keyboardSkin: DeskSkinId, mouseSkin: DeskSkinId, force = false\)/, 'setDeskSkin 不支持 force');
  hasPattern(keyboard3d, /rebuildBoard\(this\.layoutId, this\.orientation, this\.whiteKeyboard, force\)/, 'force 未传递到 rebuildBoard');
});

console.log('\n[3] 3D 引擎 — 休眠 / 上下文恢复后重放');
const catEngine3d = read('src/catEngine3d.ts');
check('reapplySkinState 强制重放键鼠桌垫与宠物装扮', () => {
  const fn = /public reapplySkinState\(\): void \{[\s\S]*?\n  \}/.exec(catEngine3d)?.[0] ?? '';
  assert(fn, '未找到 reapplySkinState');
  hasPattern(fn, /setDeskSkin\([\s\S]*true\)/, '未强制重放桌面皮肤');
  hasPattern(fn, /setPetOutfit\([\s\S]*true\)/, '未强制重放宠物装扮');
  hasPattern(fn, /renderSnapshot\(\)/, '未立即补画一帧');
});
check('WebGL 上下文恢复会调用 reapplySkinState', () => {
  const fn = /private readonly handleContextRestored = [\s\S]*?\n  \};/.exec(catEngine3d)?.[0] ?? '';
  hasPattern(fn, /reapplySkinState\(\)/, '上下文恢复未重放皮肤');
});
check('显示休眠唤醒会调用 reapplySkinState', () => {
  const fn = /public setDisplaySleeping\(sleeping: boolean\): void \{[\s\S]*?\n  \}/.exec(catEngine3d)?.[0] ?? '';
  hasPattern(fn, /if \(!next && !this\.disposed\)[\s\S]*?reapplySkinState\(\)/, '唤醒路径未重放皮肤');
});
check('睡姿形变时外套与挎包跟随身体鼓胀/压扁', () => {
  const fn = /private placeHeadAndCollar\(\): void \{[\s\S]*?\n  \}/.exec(catEngine3d)?.[0] ?? '';
  assert(fn, '未找到 placeHeadAndCollar');
  hasPattern(fn, /outfitSwell =[\s\S]*?1 \+ this\.bend\.bellySwell/, '外套/挎包未跟随肚子鼓胀');
  hasPattern(fn, /outfitSquash =[\s\S]*?1 - this\.bend\.squash/, '外套/挎包未跟随身体压扁');
  hasPattern(fn, /this\.sweaterGroup\.scale\.set\(outfitSwell, outfitSquash, outfitSwell\)/, '外套未应用跟随缩放');
  hasPattern(fn, /this\.outfitBagPivot\) \{[\s\S]*?p\.scale\.set\(outfitSwell, outfitSquash, outfitSwell\)/, '挎包未应用跟随缩放');
});

console.log('\n[4] 设置事件 — 按字段合并避免皮肤字段丢失');
for (const [label, file] of [
  ['主线程', 'src/main.ts'],
  ['菜单窗口', 'src/menuMain.ts'],
]) {
  check(`${label} 合并 keyshiba-settings 负载`, () => {
    const src = read(file);
    const fn = new RegExp(`listen<AppSettings>\\('keyshiba-settings'[\\s\\S]*?\\n  \\}\\)`).exec(src)?.[0] ?? '';
    assert(fn, `${file} 未找到 keyshiba-settings 监听`);
    hasPattern(fn, /settings = \{ \.\.\.settings, \.\.\.ev\.payload \}/, '未按字段合并设置事件');
  });
}

console.log('\n[5] 3D 全身装扮 — 长袖 / 裤管 / 裤腰 / 尾布套');
check('rebuildOutfitForSkin 覆盖全身装扮', () => {
  const fn = /private rebuildOutfitForSkin\(\): void \{[\s\S]*?\n  \}/.exec(catEngine3d)?.[0] ?? '';
  assert(fn, '未找到 rebuildOutfitForSkin');
  hasPattern(fn, /this\.refreshOutfitPawCovers\(/, '未刷新长袖/裤管/裤腰');
  hasPattern(fn, /this\.refreshOutfitTailDecor\(/, '未刷新尾巴布套/尾环');
  hasPattern(fn, /headwear === 'santa-set'/, '圣诞套装未补齐全身装扮配色');
});
check('外套 360° 包身并留出裤管', () => {
  hasPattern(catEngine3d, /const Y_LEVELS = \[[^\]]*-0\.66\]/, '外套下摆未收在裤腰上方');
  hasPattern(catEngine3d, /const a = mix\(-Math\.PI, Math\.PI, i \/ A_STEPS\)/, '外套仍只包前胸，未 360° 包身');
  hasPattern(catEngine3d, /const hemY = -0\.66/, '外套下摆饰边未与衣身同步');
});
check('前臂长袖沿手臂曲线铺满', () => {
  hasPattern(catEngine3d, /outfitSleeve: SimpleLimb3D \| null/, '手臂未声明长袖节点');
  hasPattern(catEngine3d, /syncArmOutfitSleeve\(arm, armPoint, armRadius\)/, '主循环未同步前臂长袖');
  hasPattern(catEngine3d, /const t0 = 0\.12;[\s\S]*?const t1 = 0\.92;/, '长袖未覆盖肩到腕');
});
check('后腿裤管 + 裤腰/短裤/裤脚饰边跟随动画', () => {
  hasPattern(catEngine3d, /outfitPants: SimpleLimb3D \| null/, '后腿未声明裤管节点');
  hasPattern(catEngine3d, /hp\.outfitPants\.update\(/, '主循环未同步后腿裤管');
  hasPattern(catEngine3d, /const shortsLevels = \[-0\.66, -0\.72, -0\.78, -0\.84\]/, '缺少连接外套与裤腰的短裤衣壳');
  hasPattern(catEngine3d, /color: '#7ac0c8', side: THREE\.DoubleSide/, '短裤衣壳单面会被背面剔除');
  hasPattern(catEngine3d, /const waistY = -0\.86/, '缺少裤腰');
  hasPattern(catEngine3d, /const trimY = -0\.94/, '缺少裤脚饰边');
  hasPattern(catEngine3d, /mix\(0\.175, 0\.125, u\)/, '裤管半径未按腿形收窄');
});
check('前爪套复制 paw 最终变换', () => {
  hasPattern(catEngine3d, /outfitCuff\.quaternion\.copy\(arm\.paw\.quaternion\)/, '前爪套未同步旋转');
  hasPattern(catEngine3d, /outfitCuff\.scale\.copy\(arm\.paw\.scale\)/, '前爪套未同步缩放');
  hasPattern(catEngine3d, /multiplyScalar\(1\.12\)/, '前爪套未按爪形放大');
});
check('后脚套与尾巴布套/尾环跟随', () => {
  hasPattern(catEngine3d, /hp\.outfitCuff\.scale\.setScalar\(1\)/, '后脚套未保持固定尺寸');
  hasPattern(catEngine3d, /this\.outfitTailSleeve\.update\(/, '尾巴布套未吸附尾巴曲线');
  hasPattern(catEngine3d, /this\.tailCurve\.getPoint\(0\.18 \+ u \* 0\.66, out\)/, '尾巴布套未覆盖尾巴中段');
  hasPattern(catEngine3d, /this\.tailCurve\.getTangent\(u, this\.tmpV2\)/, '尾环未跟随尾巴朝向');
  hasPattern(catEngine3d, /ring\.scale\.setScalar\(this\.tailRadiusAt\(u\) \+ 0\.028\)/, '尾环未贴合尾巴半径');
});
check('装扮保持静态：无呼吸脉冲 / 挎包摆动 / 头饰摆动 / 尾灯呼吸', () => {
  const animated = [
    [/breathPulse = 1 \+ 0\.035 \* Math\.sin/, '外套仍有呼吸脉冲'],
    [/p\.rotation\.z = baseTilt \+ 0\.075 \* Math\.sin/, '挎包仍在摆动'],
    [/p\.rotation\.x = 0\.040 \* Math\.sin/, '挎包仍有前后摆动'],
    [/outfitHeadGroup\.rotation\.z = 0\.045 \* Math\.sin/, '头饰仍在摆动'],
    [/haloMat\.opacity = 0\.18 \+ 0\.22 \* \(0\.5 \+ 0\.5 \* Math\.sin/, '尾灯仍在呼吸'],
    [/0\.06 \* Math\.sin\(this\.elapsed \* 3\.1/, '前爪套仍有脉冲'],
    [/0\.09 \* Math\.sin\(this\.elapsed \* 3\.0/, '尾环仍有脉冲'],
    [/0\.05 \* Math\.sin\(this\.elapsed \* 3\.0 \+ arm\.s/, '长袖仍有呼吸'],
  ];
  for (const [re, msg] of animated) assert(!re.test(catEngine3d), msg);
});
check('斜挎包为有厚度、侧围、翻盖和五金的立体结构包', () => {
  hasPattern(catEngine3d, /const bagW = 0\.41;[\s\S]*?const bagD = 0\.26;[\s\S]*?const bagH = 0\.29;/, '包体尺寸仍偏扁');
  hasPattern(catEngine3d, /const bagPivot = new THREE\.Group\(\)/, '缺少包体独立摆动轴');
  hasPattern(catEngine3d, /const gusset = slab\(/, '缺少侧围风琴褶');
  hasPattern(catEngine3d, /const frontSlab = \(/, '缺少正面圆角挤出几何');
  hasPattern(catEngine3d, /const flap = frontSlab\(bagW \* 1\.01/, '缺少立体翻盖');
  hasPattern(catEngine3d, /const tab = frontSlab\(/, '缺少翻盖皮带');
  hasPattern(catEngine3d, /bottomPiping/, '缺少底边滚边');
  hasPattern(catEngine3d, /const handle = new THREE\.Mesh\(new THREE\.TorusGeometry/, '缺少顶部提手');
  hasPattern(catEngine3d, /const clasp = frontSlab\(/, '缺少金属锁扣');
  hasPattern(catEngine3d, /this\.outfitBagPivot = bagPivot/, '摆动轴未接入动画');
  // 肩带必须压在外套壳（+0.026~0.030）之外，否则整条会被毛衣吞掉，只剩包体像挂件
  hasPattern(catEngine3d, /radiusAtY\(this\.collarY \+ y\) \+ 0\.054/, '肩带仍陷在外套里');
});
check('可见性开关不会再锁死，也不会在无套装时露爪圈', () => {
  hasPattern(catEngine3d, /private setOutfitVisibility\(visible: boolean\): void \{/, '缺少统一可见性开关');
  hasPattern(catEngine3d, /this\.setOutfitVisibility\(show\)/, '坐姿显隐未调用统一开关');
  hasPattern(catEngine3d, /this\.setOutfitVisibility\(visible\)/, '换班电影显隐未调用统一开关');
  hasPattern(catEngine3d, /arm\.outfitCuff\.visible = this\.outfitFullBodyOn && arm\.paw\.visible/, '前爪套未按套装状态显隐');
  assert(!/show && arm\.outfitCuff\.visible/.test(catEngine3d), '仍存在隐藏后锁死前爪套的逻辑');
});

console.log(`\n${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
