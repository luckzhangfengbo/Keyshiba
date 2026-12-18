#!/usr/bin/env node
/**
 * 桌面摆件 + 环境氛围：共享逻辑单测与接入点静态检查
 * 运行：node --test scripts/desk-scene.test.mjs
 * 覆盖：设置规范化、时段/季节/盆栽生长、布局与配色、粒子模拟、热气/游鱼/时钟、菜单与多语言、双引擎接入点。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// 仓库文件为 CRLF；跨行断言统一按 LF 匹配，避免换行符造成假失败。
const read = (p) => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const json = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));

const scene = await import(pathToFileURL(join(ROOT, 'src/deskScene.ts')).href);

// ambientFx.ts 以无扩展名的相对路径引用 deskScene（打包器写法），
// 这里把那一行换成已加载的模块，写到系统临时目录再导入（Node 只对 .ts 文件做类型剥离），
// 避免为了测试改源码。临时文件用完即删。
const ambientSrc = read('src/ambientFx.ts').replace(
  /import type \{ AmbientSettings, PetalSeason \} from '\.\/deskScene';\nimport \{ petalSeasonForMonth \} from '\.\/deskScene';/,
  'const { petalSeasonForMonth } = globalThis.__deskSceneForTest;',
);
assert.notEqual(ambientSrc, read('src/ambientFx.ts'), 'ambientFx.ts 的 deskScene 引用方式变了，请同步更新测试加载器');
globalThis.__deskSceneForTest = scene;
const ambientModulePath = join(tmpdir(), `keyshiba-ambientFx-${process.pid}.mts`);
const ambient = await (async () => {
  writeFileSync(ambientModulePath, ambientSrc, 'utf8');
  try {
    return await import(pathToFileURL(ambientModulePath).href);
  } finally {
    rmSync(ambientModulePath, { force: true });
  }
})();

const DAY = 86_400_000;

// ---------------------------------------------------------------- 设置规范化

test('摆件与氛围默认全部关闭', () => {
  const d = scene.DEFAULT_DESK_PROPS;
  assert.equal(d.cup, false);
  assert.equal(d.clock, false);
  assert.equal(d.lamp, false);
  assert.equal(d.plant, false);
  assert.equal(d.fishTank, false);
  assert.equal(d.cupStyle, 'cream');
  assert.equal(d.lampShade, 'warm');
  assert.equal(d.plantPlantedAt, null);
  const a = scene.DEFAULT_AMBIENT;
  for (const k of ['snow', 'rain', 'dust', 'fireflies', 'petals']) assert.equal(a[k], false, `${k} 默认应为关闭`);
});

test('normalizeDeskProps：任意输入都收敛成完整对象', () => {
  for (const raw of [null, undefined, 42, 'x', [], {}]) {
    assert.deepEqual(scene.normalizeDeskProps(raw), { ...scene.DEFAULT_DESK_PROPS });
  }
  const odd = scene.normalizeDeskProps({ cup: 'yes', cupStyle: 'neon', plant: true, plantPlantedAt: -5, plantWateredAt: 1.9e12 });
  assert.equal(odd.cup, false, '非布尔的开关回落到默认值');
  assert.equal(odd.cupStyle, 'cream', '未知杯型回落到默认值');
  assert.equal(odd.plant, true);
  assert.equal(odd.plantPlantedAt, null, '非法时间戳归零');
  assert.equal(odd.plantWateredAt, 1.9e12);
  assert.deepEqual(scene.normalizeAmbient({ snow: true, rain: 1 }), { snow: true, rain: false, dust: false, fireflies: false, petals: false });
});

test('id 守卫只认合法值', () => {
  for (const id of ['cup', 'clock', 'lamp', 'plant', 'fishTank']) assert.equal(scene.isDeskPropId(id), true);
  for (const id of ['snow', undefined, '', 'Cup', 'tail']) assert.equal(scene.isDeskPropId(id), false);
  for (const id of ['snow', 'rain', 'dust', 'fireflies', 'petals']) assert.equal(scene.isAmbientId(id), true);
  for (const id of ['cup', undefined, 'fog']) assert.equal(scene.isAmbientId(id), false);
});

test('deskPropsEquals / ambientEquals 逐字段比较', () => {
  const a = scene.normalizeDeskProps({});
  const b = scene.normalizeDeskProps({});
  assert.equal(scene.deskPropsEquals(a, b), true);
  assert.equal(scene.deskPropsEquals(a, { ...b, cup: true }), false);
  assert.equal(scene.deskPropsEquals(a, { ...b, lampShade: 'mint' }), false);
  assert.equal(scene.ambientEquals(scene.normalizeAmbient({}), scene.normalizeAmbient({})), true);
  assert.equal(scene.ambientEquals(scene.normalizeAmbient({}), scene.normalizeAmbient({ dust: true })), false);
});

// ---------------------------------------------------------------- 时段 / 季节 / 盆栽

test('isNightHour：18 点到次日 7 点算夜间', () => {
  for (const h of [18, 21, 23, 0, 3, 6]) assert.equal(scene.isNightHour(h), true, `${h} 点应为夜间`);
  for (const h of [7, 9, 12, 17]) assert.equal(scene.isNightHour(h), false, `${h} 点应为白天`);
});

test('petalSeasonForMonth：春樱花、秋落叶、其余新叶', () => {
  for (const m of [3, 4, 5]) assert.equal(scene.petalSeasonForMonth(m), 'sakura');
  for (const m of [9, 10, 11]) assert.equal(scene.petalSeasonForMonth(m), 'leaf');
  for (const m of [1, 2, 6, 7, 8, 12]) assert.equal(scene.petalSeasonForMonth(m), 'fresh');
  assert.equal(scene.petalSeasonForMonth(13), 'fresh', '月份越界按 12 月折算');
  assert.equal(scene.petalSeasonForMonth(15), 'sakura', '月份越界按 3 月折算');
});

test('plantGrowthStage：按种下后的真实天数推进', () => {
  const t0 = 1_700_000_000_000;
  assert.equal(scene.plantGrowthStage(null, t0), 0, '没种下就是第 0 阶段');
  assert.equal(scene.plantGrowthStage(t0, t0), 0);
  assert.equal(scene.plantGrowthStage(t0, t0 + 0.99 * DAY), 0);
  assert.equal(scene.plantGrowthStage(t0, t0 + 1 * DAY), 1);
  assert.equal(scene.plantGrowthStage(t0, t0 + 2.99 * DAY), 1);
  assert.equal(scene.plantGrowthStage(t0, t0 + 3 * DAY), 2);
  assert.equal(scene.plantGrowthStage(t0, t0 + 6.99 * DAY), 2);
  assert.equal(scene.plantGrowthStage(t0, t0 + 7 * DAY), 3);
  assert.equal(scene.plantGrowthStage(t0, t0 + 365 * DAY), 3, '成熟后不再长');
  assert.equal(scene.plantGrowthStage(t0 + DAY, t0), 0, '系统时间回拨不会提前成熟');
});

test('isPlantThirsty：3 天没浇水就蔫，浇水时间优先于种植时间', () => {
  const t0 = 1_700_000_000_000;
  const base = scene.normalizeDeskProps({ plant: true, plantPlantedAt: t0 });
  assert.equal(scene.isPlantThirsty(base, t0), false);
  assert.equal(scene.isPlantThirsty(base, t0 + 3 * DAY), false);
  assert.equal(scene.isPlantThirsty(base, t0 + 3 * DAY + 1), true);
  const watered = { ...base, plantWateredAt: t0 + 2 * DAY };
  assert.equal(scene.isPlantThirsty(watered, t0 + 4 * DAY), false, '两天前浇过，还不渴');
  assert.equal(scene.isPlantThirsty(watered, t0 + 5 * DAY + 2), true);
  assert.equal(scene.isPlantThirsty(scene.normalizeDeskProps({}), t0), false, '从没种过不会渴');
});

// ---------------------------------------------------------------- 布局与配色

test('3D 布局：右侧一列在键盘右缘之外，矮摆件不放在键盘后面', () => {
  const board = { centerX: 0.24, centerZ: 1.08, width: 2.39, depth: 0.89, right: 1.44 };
  const backEdge = board.centerZ - board.depth / 2;
  const frontEdge = board.centerZ + board.depth / 2;
  const leftEdge = board.centerX - board.width / 2;
  const l3 = scene.deskPropSlots3d(board, false);
  for (const [name, at] of Object.entries(l3)) {
    assert.ok(Number.isFinite(at.x) && Number.isFinite(at.z), `${name} 坐标应为有限值`);
  }
  assert.ok(l3.lamp.x > board.right && l3.clock.x > board.right && l3.fishTank.x > board.right, '台灯 / 时钟 / 鱼缸应排在键盘右缘之外');
  assert.equal(scene.deskPropSlots3d(board, false).lamp.x, board.right + scene.DESK_PROP_COL_GAP, '桌垫让出的宽度正好放下右侧一列');
  assert.ok(l3.lamp.z < l3.fishTank.z && l3.fishTank.z < l3.clock.z, '右侧一列从后到前：台灯 → 鱼缸 → 时钟（矮的在最前，才不会被高的挡住）');
  assert.ok(scene.DESK_PROP_COL_GAP <= 0.3, '右侧一列要留在 420 宽的窗口以内');

  // 机位仰角只有 24.5°：键盘后面的矮东西会被整排挡住，杯子和盆栽都不能放在键盘后面
  assert.ok(l3.cup.z > frontEdge, '杯子在键盘前沿之前（靠观众这一侧）');
  assert.ok(l3.cup.x < leftEdge, '杯子在鼠标下方、键盘左缘之外');
  assert.ok(l3.plant.x < leftEdge, '盆栽在键盘左外侧');

  // 宽键盘（108）与窄键盘（65）都不能让杯子压进键区
  for (const width of [2.39, 2.52]) {
    const wide = scene.deskPropSlots3d({ ...board, width, right: 0.24 + width / 2, depth: 1.22 }, false);
    assert.ok(wide.cup.z > 1.08 + 1.22 / 2, `宽 ${width} 的键盘：杯子不应压到键位`);
  }
  // 开触控板时盆栽往前挪一点，给触控板让位
  const withPad = scene.deskPropSlots3d(board, true);
  assert.ok(withPad.plant.z > l3.plant.z, '开触控板后盆栽应前移');
});

test('没有桌垫时的积雪地面与脚印：都在窗口以内，脚印落在雪地里并且不会被键盘挡住', () => {
  const board = { centerX: 0.24, centerZ: 1.08, width: 2.39, depth: 0.89, right: 1.44 };
  const ground = scene.snowGroundRect(board);
  assert.equal(ground.feather, true, '没有桌垫时雪地四边渐隐，不铺满透明窗口');
  // 窗口 420 宽大约对应桌面坐标 -2.0 .. 1.8
  assert.ok(ground.x - ground.w / 2 >= -1.95 && ground.x + ground.w / 2 <= 1.8, '雪地左右不出窗口');
  const trail = scene.snowTrail3d(board);
  assert.equal(trail.length, 5);
  for (const p of trail) {
    assert.ok(p.x >= ground.x - ground.w / 2 + 0.3 && p.x <= ground.x + ground.w / 2 - 0.3, `脚印 x=${p.x} 应在雪地的实雪区`);
    assert.ok(p.z >= ground.z - ground.d / 2 + 0.15 && p.z <= ground.z + ground.d / 2 - 0.15, `脚印 z=${p.z} 应在雪地的实雪区`);
  }
  const frontEdge = board.centerZ + board.depth / 2;
  const leftEdge = board.centerX - board.width / 2;
  assert.ok(trail.every((p) => p.z < frontEdge && p.x < leftEdge), '脚印都在键盘左前方，不会被键盘挡住');
  assert.ok(trail[4].x > trail[0].x && trail[4].z > trail[0].z, '脚印从左后方走向键盘左前角');
});

test('2D 布局：右侧一列在键盘右缘之外，最下面一排不压键位', () => {
  const input = { matRight: 412, kbCenterY: 353, kbHeight: 74, wristRest: true, logicalH: 440 };
  const kbRight = 214 + 133;
  const k = scene.DESK_PROP_SCALE_2D;
  assert.ok(k > 1, '2D 摆件整体放大（原始尺寸太小）');
  const l2 = scene.deskPropSlots2d(input);
  for (const [name, at] of Object.entries(l2)) {
    assert.ok(Number.isFinite(at.x) && Number.isFinite(at.y), `${name} 坐标应为有限值`);
  }
  assert.ok(l2.lamp.x > kbRight && l2.clock.x > kbRight && l2.fishTank.x > kbRight, '2D 右侧一列同样在键盘右缘之外');
  assert.ok(l2.lamp.y < l2.clock.y && l2.clock.y < l2.fishTank.y, '2D 右侧一列从上到下：台灯 → 时钟 → 鱼缸');
  assert.ok(l2.lamp.x + (30 * k) / 2 <= 420, '台灯不出窗口右缘');
  assert.ok(l2.fishTank.x - (56 * k) / 2 >= kbRight, '鱼缸整体在键盘右端之外（带腕托也不会钻到腕托下面）');
  assert.ok(l2.plant.x < l2.cup.x && l2.cup.x + (24 * k) / 2 < 214 - 133, '盆栽和杯子在左下角，都在键盘左端之外');
  // 最下面一排贴着窗口底部，盆栽放大后也不会掉出画面
  assert.ok(l2.plant.y - 36 * k >= 0, '盆栽顶边在画面内');
  for (const at of Object.values(l2)) assert.ok(at.y <= input.logicalH - 4, '摆件底边不应掉出画面');
  // 没有腕托时落点不变
  const noWrist = scene.deskPropSlots2d({ ...input, wristRest: false });
  assert.deepEqual(noWrist, l2);
});

test('deskScenePalette / mixHex：跟随皮肤取色，非法颜色回落', () => {
  const fallback = scene.deskScenePalette(null, 'warm');
  assert.equal(fallback.primary, '#f2b56b');
  const nope = scene.deskScenePalette('not-a-color', 'warm');
  assert.equal(nope.primary, '#f2b56b', '非法皮肤色回落到默认暖橙');
  const pal = scene.deskScenePalette('#3366cc', 'mint');
  assert.equal(pal.primary, '#3366cc');
  assert.equal(pal.lampGlow, '#c9f3dc');
  assert.notEqual(pal.deep, pal.primary);
  assert.deepEqual(scene.parseHex('#ff8000'), [255, 128, 0]);
  assert.equal(scene.parseHex('zzz'), null);
  assert.equal(scene.mixHex('#000000', '#ffffff', 0), '#000000');
  assert.equal(scene.mixHex('#000000', '#ffffff', 1), '#ffffff');
  assert.equal(scene.mixHex('#000000', '#ffffff', 0.5), '#808080');
  assert.equal(scene.mixHex('#102030', '#ffffffff', 2), '#102030', '混合系数会被截到 0–1');
});

// ---------------------------------------------------------------- 粒子模拟

function makeSim(settings) {
  const sim = new ambient.AmbientSim();
  sim.setSettings(settings);
  return sim;
}

function run(sim, seconds, hour = 14, month = 4, step = 0.05) {
  for (let t = 0; t < seconds; t += step) sim.step(step, { hour, month });
}

test('AmbientSim：没有设置或全部关闭时不算激活', () => {
  const fresh = new ambient.AmbientSim();
  assert.equal(fresh.active, false);
  assert.equal(makeSim({ snow: false, rain: false, dust: false, fireflies: false, petals: false }).active, false);
});

test('AmbientSim：开启即补足粒子，数量不超过上限，坐标留在盒内', () => {
  const s = { snow: true, rain: true, dust: true, fireflies: true, petals: true };
  const sim = makeSim(s);
  assert.equal(sim.active, true);
  sim.step(1 / 60, { hour: 22, month: 4 });
  const list = sim.particlesList;
  const count = (kind) => list.filter((p) => p.kind === kind).length;
  assert.equal(count('snow'), ambient.AMBIENT_PARTICLE_CAP.snow);
  assert.equal(count('rain'), ambient.AMBIENT_PARTICLE_CAP.rain);
  assert.equal(count('dust'), ambient.AMBIENT_PARTICLE_CAP.dust);
  assert.equal(count('firefly'), ambient.AMBIENT_PARTICLE_CAP.firefly, '夜间萤火虫应全部出现');
  assert.equal(count('petal'), ambient.AMBIENT_PARTICLE_CAP.petal);
  run(sim, 20, 22);
  for (const p of list) {
    assert.ok(p.x >= -0.2 && p.x <= 1.2 && p.y >= -0.2 && p.y <= 1.2, `${p.kind} 粒子跑出盒子：${p.x.toFixed(3)},${p.y.toFixed(3)}`);
    assert.ok(Number.isFinite(p.vx) && Number.isFinite(p.vy), `${p.kind} 速度应为有限值`);
  }
});

test('AmbientSim：萤火虫只在夜间出现，白天关闭', () => {
  const sim = makeSim({ snow: false, rain: true, dust: false, fireflies: true, petals: false });
  run(sim, 3, 15);
  assert.equal(sim.particlesList.filter((p) => p.kind === 'firefly').length, 0, '白天不该有萤火虫');
  run(sim, 3, 21);
  assert.ok(sim.particlesList.some((p) => p.kind === 'firefly'), '入夜后萤火虫出现');
});

test('AmbientSim：关掉某一类后对应粒子被清空', () => {
  const sim = makeSim({ snow: true, rain: false, dust: false, fireflies: false, petals: false });
  run(sim, 2);
  assert.ok(sim.particlesList.length > 0);
  sim.setSettings({ snow: false, rain: false, dust: false, fireflies: false, petals: false });
  run(sim, 1);
  assert.equal(sim.particlesList.filter((p) => p.kind === 'snow').length, 0);
});

test('AmbientSim：积雪 75 秒左右铺满，停雪后慢慢化掉', () => {
  const sim = makeSim({ snow: true, rain: false, dust: false, fireflies: false, petals: false });
  assert.equal(sim.snowCover, 0);
  run(sim, 10);
  const early = sim.snowCover;
  assert.ok(early > 0.05 && early < 0.3, `10 秒后积雪应还很少，实际 ${early.toFixed(3)}`);
  run(sim, 120);
  assert.equal(sim.snowCover, 1, '长时间下雪后铺满');
  sim.setSettings({ snow: false, rain: false, dust: false, fireflies: false, petals: false });
  run(sim, 40);
  assert.equal(sim.snowCover, 0, '停雪后化完');
  assert.equal(sim.active, false, '雪化光后不再占用动画帧');
});

test('AmbientSim：雨天冷色调平滑淡入淡出', () => {
  const sim = makeSim({ snow: false, rain: true, dust: false, fireflies: false, petals: false });
  run(sim, 1);
  const half = sim.coolAmount;
  assert.ok(half > 0.3 && half < 0.7, `1 秒后冷色调应淡入到一半左右，实际 ${half.toFixed(3)}`);
  run(sim, 5);
  assert.equal(sim.coolAmount, 1);
  sim.setSettings({ snow: false, rain: false, dust: false, fireflies: false, petals: false });
  run(sim, 5);
  assert.equal(sim.coolAmount, 0);
});

test('AmbientSim：雪太薄留不下爪印，爪印数量有上限', () => {
  const sim = makeSim({ snow: true, rain: false, dust: false, fireflies: false, petals: false });
  sim.stampPaw(0.3, 0.5, 0);
  assert.equal(sim.pawPrints.length, 0, '刚下雪时踩不出印');
  run(sim, 12);
  assert.ok(sim.snowCover >= 0.12);
  for (let i = 0; i < 40; i++) sim.stampPaw(i / 40, 0.2, 0);
  assert.equal(sim.pawPrints.length, 28, '最多保留 28 枚');
  const last = sim.pawPrints[sim.pawPrints.length - 1];
  assert.ok(last.x > 0.9, '保留的是最近的爪印');
});

test('爪印：猫挪动踩出的印 90 秒后被新雪盖住，“走过来”的那串留到雪停', () => {
  const sim = new ambient.AmbientSim();
  sim.setSettings({ snow: true, rain: false, dust: false, fireflies: false, petals: false });
  const run = (s, sec) => {
    for (let i = 0; i < sec * 20; i++) s.step(0.05, { hour: 14, month: 12 });
  };
  run(sim, 12);
  sim.stampPaw(0.1, 0.1, 0);
  sim.stampPaw(0.2, 0.2, 0, true);
  run(sim, 95);
  assert.equal(sim.pawPrints.length, 1, '普通爪印被新雪盖住，保留下来的那枚还在');
  assert.equal(sim.pawPrints[0].keep, true);
  assert.ok(sim.pawPrints[0].age > 90);
  sim.setSettings({ snow: false, rain: false, dust: false, fireflies: false, petals: false });
  run(sim, 30);
  assert.equal(sim.pawPrints.length, 0, '雪化光后所有爪印一起消失');
});

// ---------------------------------------------------------------- 摆件小动画

test('CupSteamSim：打字后冒热气，停手后慢慢散掉', () => {
  const steam = new ambient.CupSteamSim();
  for (let i = 0; i < 60; i++) steam.step(1 / 60);
  assert.equal(steam.list.length, 0, '没打字不冒热气');
  assert.equal(steam.warm, false);
  steam.onTyping();
  steam.onTyping();
  assert.equal(steam.warm, true);
  for (let i = 0; i < 90; i++) steam.step(1 / 60);
  assert.ok(steam.list.length >= 1, '打字后冒出热气');
  for (let i = 0; i < 60 * 30; i++) steam.step(1 / 60);
  assert.equal(steam.list.length, 0, '热气最终散尽');
  assert.equal(steam.warm, false);
  steam.onSip();
  assert.equal(steam.warm, true, '猫喝一口也会冒热气');
});

test('fishPose：游鱼始终在缸内并会掉头', () => {
  let sawFlip = false;
  let sawStraight = false;
  for (let t = 0; t < 40; t += 0.1) {
    const p = ambient.fishPose(t, 0);
    assert.ok(p.x >= 0.1 && p.x <= 0.9 && p.y >= 0.2 && p.y <= 0.6, `游鱼越界：${p.x.toFixed(2)},${p.y.toFixed(2)}`);
    sawFlip ||= p.flip;
    sawStraight ||= !p.flip;
  }
  assert.ok(sawFlip && sawStraight, '游鱼会来回掉头');
});

test('nixieTime：返回四位数字与秒闪冒号', () => {
  const t = ambient.nixieTime(new Date(2026, 11, 18, 9, 5, 30, 100));
  assert.deepEqual(t.digits, [0, 9, 0, 5]);
  assert.equal(t.colon, true);
  assert.equal(ambient.nixieTime(new Date(2026, 11, 18, 23, 59, 30, 800)).colon, false);
});

// ---------------------------------------------------------------- 菜单、多语言与接入点

const LOCALES = ['zh-CN', 'zh-TW', 'en-US', 'ja-JP', 'ko-KR', 'de-DE', 'pt-BR', 'ru-RU', 'es-ES'];
const MENU_KEYS = [
  'section_desk_props', 'section_ambient',
  'desk_cup', 'desk_cup_hint', 'desk_cup_style', 'desk_cup_cream', 'desk_cup_glass', 'desk_cup_enamel',
  'desk_clock', 'desk_clock_hint',
  'desk_lamp', 'desk_lamp_hint', 'desk_lamp_shade', 'desk_lamp_warm', 'desk_lamp_mint', 'desk_lamp_rose',
  'desk_plant', 'desk_plant_hint',
  'desk_fish_tank', 'desk_fish_tank_hint',
  'ambient_snow', 'ambient_snow_hint', 'ambient_rain', 'ambient_rain_hint', 'ambient_dust', 'ambient_dust_hint',
  'ambient_fireflies', 'ambient_fireflies_hint', 'ambient_petals', 'ambient_petals_hint',
];

test('menu.html：两张卡片、10 个开关、两组分段按钮', () => {
  const html = read('menu.html');
  assert.match(html, /id="desk-props-card"[^>]*data-collapse-card="desk"/);
  assert.match(html, /id="ambient-card"[^>]*data-collapse-card="ambient"/);
  for (const id of ['cup', 'clock', 'lamp', 'plant', 'fishTank']) {
    assert.match(html, new RegExp(`data-deskprop="${id}"`), `缺少摆件开关 ${id}`);
  }
  for (const id of ['snow', 'rain', 'dust', 'fireflies', 'petals']) {
    assert.match(html, new RegExp(`data-ambient="${id}"`), `缺少氛围开关 ${id}`);
  }
  for (const v of ['cream', 'glass', 'enamel']) assert.match(html, new RegExp(`data-cupstyle="${v}"`));
  for (const v of ['warm', 'mint', 'rose']) assert.match(html, new RegExp(`data-lampshade="${v}"`));
  assert.match(html, /data-i18n="menu\.section_desk_props"/);
  assert.match(html, /data-i18n="menu\.section_ambient"/);
});

test('9 种语言的菜单文案齐全且非空', () => {
  for (const loc of LOCALES) {
    const menu = json(`locales/${loc}.json`).menu;
    for (const key of MENU_KEYS) {
      assert.equal(typeof menu[key], 'string', `${loc} 缺少 menu.${key}`);
      assert.ok(menu[key].trim().length > 0, `${loc} 的 menu.${key} 为空`);
    }
  }
});

test('菜单逻辑：开关走 data-deskprop / data-ambient，状态同步有专门函数', () => {
  const src = read('src/menuMain.ts');
  assert.match(src, /function syncDeskSceneUI\(\)/);
  assert.match(src, /const deskPropId = target\.dataset\.deskprop;\s+if \(isDeskPropId\(deskPropId\)\)/);
  assert.match(src, /const ambientId = target\.dataset\.ambient;\s+if \(isAmbientId\(ambientId\)\)/);
  assert.match(src, /\[data-deskprop\], \[data-ambient\]/, '点击分发要能命中摆件 / 氛围开关');
  assert.match(src, /desk: true,\s+ambient: true,/, '两张卡片默认折叠');
});

test('2D / 3D 引擎都有 setDeskProps / setAmbient，氛围粒子不进现有特效列表', () => {
  for (const file of ['src/catEngine.ts', 'src/catEngine3d.ts']) {
    const src = read(file);
    assert.match(src, /public setDeskProps\(settings: DeskPropsSettings\): void/, `${file} 缺少 setDeskProps`);
    assert.match(src, /public setAmbient\(settings: AmbientSettings\): void/, `${file} 缺少 setAmbient`);
    assert.match(src, /public hitTestDeskPropAtClientPoint\(/, `${file} 缺少摆件命中测试`);
    assert.match(src, /public waterPlant\(\): void/, `${file} 缺少浇水入口`);
    assert.match(src, /this\.ambientSim\b|this\.ambientFx\b/, `${file} 应持有独立的氛围模拟器`);
  }
  const e2 = read('src/catEngine.ts');
  assert.match(e2, /if \(this\.deskSceneAnimated\(\)\) return 'ambient';/, '2D 在场景动画期间应保持 ambient 帧率档');
  assert.match(e2, /drawAmbientParticles2d\(ctx, this\.ambientSim\.particlesList/, '氛围粒子应走独立的绘制通道');
  const e3 = read('src/catEngine3d.ts');
  assert.match(e3, /this\.updateDeskScene\(dt\);/);
  assert.match(e3, /this\.desk\.setKeycapSnow\(snow\);/);
  assert.match(e3, /this\.cupSteam\.onTyping\(\);/, '3D 敲键应给水杯加热气');
  assert.match(read('src/catEngine.ts'), /this\.cupSteam\.onTyping\(\);/, '2D 敲键应给水杯加热气');
});

test('键盘：键帽积雪与冷色调是独立通道，桌垫可为右侧摆件让位', () => {
  const kb = read('src/keyboard3d.ts');
  assert.match(kb, /attribute float aSnow;/);
  assert.match(kb, /uniform float uCool;/);
  assert.match(kb, /public setKeycapSnow\(cover: number\): void/);
  assert.match(kb, /public setKeycapCool\(amount: number\): void/);
  assert.match(kb, /public setMatExtraRight\(extra: number\): void/);
  assert.match(kb, /public getDeskMatRect\(\)/);
});

test('main.ts：同步到两个引擎，点盆栽浇水，雪天自动围巾不写回设置', () => {
  const src = read('src/main.ts');
  assert.match(src, /engine3d\.setDeskProps\(normalizeDeskProps\(settings\.deskProps\)\);/);
  assert.match(src, /engine3d\.setAmbient\(normalizeAmbient\(settings\.ambient\)\);/);
  assert.match(src, /\n\s+engine\.setDeskProps\(normalizeDeskProps\(settings\.deskProps\)\);/);
  assert.match(src, /\n\s+engine\.setAmbient\(normalizeAmbient\(settings\.ambient\)\);/);
  assert.match(src, /if \(clickedProp === 'plant'\) \{/);
  assert.match(src, /plantWateredAt: Date\.now\(\) \}/, '浇水时间应写回设置');
  assert.match(src, /: snowScarfOn\(\) \? 'red' : 'none';/);
  const fn = src.slice(src.indexOf('function snowScarfOn()'));
  assert.doesNotMatch(fn.slice(0, fn.indexOf('\n}\n')), /applySettingsPatch|invoke\(/, '自动围巾不应改写用户设置');
  assert.match(src, /deskProps: \{ \.\.\.DEFAULT_DESK_PROPS \}/);
  assert.match(src, /ambient: \{ \.\.\.DEFAULT_AMBIENT \}/);
});

test('package.json 的 test 列表包含本测试', () => {
  const pkg = json('package.json');
  assert.match(pkg.scripts.test, /scripts\/desk-scene\.test\.mjs/);
});
