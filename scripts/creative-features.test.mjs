import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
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

function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

console.log('\n[1] 新文件与 dev 页面入口');
for (const rel of [
  'src/companionMemory.ts',
  'src/typingPerformance.ts',
  'src/tryonCards.ts',
  'src/seasonCollection.ts',
  'src/skinSetThumb.ts',
  'src/theaterMain.ts',
  'src/tryonMain.ts',
  'src/collectionMain.ts',
  'src/companionAuditMain.ts',
  'theater.html',
  'tryon.html',
  'collection.html',
  'companion-audit.html',
]) {
  check(`${rel} 存在`, () => assert(fs.existsSync(path.join(root, rel)), '文件不存在'));
}

console.log('\n[2] dev 页面未进入生产构建');
check('vite.config.ts 仍只构建 index/menu/obs', () => {
  const src = read('vite.config.ts');
  hasPattern(src, /main:\s*path\.resolve\(__dirname,\s*'index\.html'\)/, '缺少 index.html 入口');
  hasPattern(src, /menu:\s*path\.resolve\(__dirname,\s*'menu\.html'\)/, '缺少 menu.html 入口');
  hasPattern(src, /obs:\s*path\.resolve\(__dirname,\s*'obs\.html'\)/, '缺少 obs.html 入口');
  assert(!src.includes('theater.html'), 'theater.html 不应进入 build input');
  assert(!src.includes('tryon.html'), 'tryon.html 不应进入 build input');
  assert(!src.includes('collection.html'), 'collection.html 不应进入 build input');
  assert(!src.includes('companion-audit.html'), 'companion-audit.html 不应进入 build input');
});

console.log('\n[3] 主窗口输入 / Agent / 记忆接线');
check('main.ts 在真实输入守卫后调用 typingPerformance', () => {
  const src = read('src/main.ts');
  hasPattern(src, /typingPerformance\.onRealKeyDown\(\{\s*vk:\s*p\.vk,\s*repeat:\s*p\.repeat,\s*privacyActive\s*\}\)/, '缺少 keyDown 接线');
  hasPattern(src, /typingPerformance\.onKeyUp\(p\.vk\)/, '缺少 keyUp 接线');
  hasPattern(src, /recordMemoryAgentEvent\(ev\.payload\)/, '缺少 Agent 事件记忆接线');
  hasPattern(src, /typingPerformance\.pause\(\)/, '缺少暂停接线');
  hasPattern(src, /typingPerformance\.resume\(\)/, '缺少恢复接线');
  const keyDownBlock = src.slice(src.indexOf("case 'keyDown'"), src.indexOf("case 'keyUp'"));
  assert(keyDownBlock.includes('fishingSnapshot.active'), 'keyDown 缺少钓鱼守卫');
  assert(keyDownBlock.includes('tailPickerOpen'), 'keyDown 缺少尾巴选择器守卫');
  assert(
    keyDownBlock.indexOf('typingPerformance.onRealKeyDown') > keyDownBlock.indexOf('if (tailPickerOpen)'),
    'typing 接线必须在尾巴选择器守卫之后',
  );
  assert(
    keyDownBlock.indexOf('typingPerformance.onRealKeyDown') < keyDownBlock.indexOf('catAudio.playKeyDown'),
    'typing 接线应在声音/引擎之前',
  );
});

check('agentCompanion.ts 有 per-session 情绪冷却与 wag', () => {
  const src = read('src/agentCompanion.ts');
  hasPattern(src, /emotionGuards\s*=\s*new Map/, '缺少 emotionGuards');
  hasPattern(src, /private emitStatusDemo\(/, '缺少 emitStatusDemo');
  hasPattern(src, /case 'wag':/, '缺少 wag 动作分支');
  hasPattern(src, /setEyeGazeMode\?\(mode:/, '缺少可选视线接口');
});

check('companionMemory 不保存原始按键', () => {
  const src = read('src/companionMemory.ts');
  assert(!/localStorage[^\n]*vk/i.test(src), '记忆模块不应持久化 vk');
  assert(!/rawKeys|keyLog/.test(src), '记忆模块不应包含原始按键字段');
  hasPattern(src, /totalKeys/, '缺少粗粒度打字计数');
});

console.log('\n[4] 菜单 / 图鉴 / 语言包');
check('menu.html 有回忆卡与季节图鉴容器', () => {
  const src = read('menu.html');
  hasPattern(src, /id="memory-cards"/, '缺少 memory-cards');
  hasPattern(src, /id="season-gallery"/, '缺少 season-gallery');
  hasPattern(src, /memory-persona/, '缺少性格提示');
});

check('9 份语言包均有 4 个回忆 key', () => {
  const files = fs.readdirSync(path.join(root, 'locales')).filter((name) => name.endsWith('.json'));
  assert(files.length === 9, `语言包数量异常：${files.length}`);
  for (const file of files) {
    const data = JSON.parse(read(path.join('locales', file)));
    for (const key of ['memory_title', 'memory_empty', 'memory_replay', 'memory_persona']) {
      assert(typeof data.menu?.[key] === 'string' && data.menu[key].length > 0, `${file} 缺少 menu.${key}`);
    }
  }
});

check('11 套套装均有季节元数据', () => {
  const src = read('src/petOutfits.ts');
  const matches = src.match(/season:\s*'(spring|summer|autumn|winter|festival)'/g) ?? [];
  assert(matches.length >= 11, `season 元数据只有 ${matches.length} 条`);
});

console.log('\n[5] 边界与安全');
check('没有 VRM / OBS 剧情模式实现', () => {
  const files = ['package.json', 'src/main.ts', 'src/agentCompanion.ts', 'src/typingPerformance.ts'];
  for (const rel of files) {
    const src = read(rel);
    assert(!/three-vrm|@pixiv\/three-vrm/i.test(src), `${rel} 出现 VRM 依赖`);
    assert(!src.includes('OBS 剧情模式'), `${rel} 出现 OBS 剧情模式`);
  }
});

check('试穿工坊不上传照片', () => {
  const src = read('src/tryonMain.ts');
  assert(!/fetch\(|XMLHttpRequest|axios/i.test(src), '试穿页面不应发起网络请求');
  assert(!/localStorage[^\n]*photo|photo[^\n]*localStorage/i.test(src), '不应持久化照片');
  hasPattern(src, /FileReader/, '缺少本地照片读取');
});

check('小剧场页面明确是演示编排', () => {
  const src = read('theater.html');
  assert(src.includes('演示编排') || src.includes('不是真实共享键盘'), '缺少演示边界说明');
});

console.log(`\n========== 结果：${passed} 通过 / ${failed} 失败 ==========\n`);
if (failed > 0) process.exit(1);
