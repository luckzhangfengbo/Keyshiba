#!/usr/bin/env node
/**
 * 篮球舞静态一致性测试
 * 运行：node scripts/basketball-dance.test.mjs
 * 覆盖：动作轨道结构、采样换算、3D 引擎接入点、菜单入口、9 语言文案、Rust 命令注册。
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// 仓库文件为 CRLF；跨行断言统一按 LF 匹配，避免换行符造成假失败。
const read = (p) => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const json = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));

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

const track = json('src/dance/basketballMotion.json');

check('动作轨道：25fps，420 帧，16.8 秒循环', () => {
  assert(track.fps === 25, `fps 应为 25，实际 ${track.fps}`);
  assert(track.frames === 420, `帧数应为 420，实际 ${track.frames}`);
  assert(track.duration === 16.8, `时长应为 16.8，实际 ${track.duration}`);
});

const JOINTS = ['hipL', 'kneeL', 'ankleL', 'hipR', 'kneeR', 'ankleR', 'wriL', 'wriR', 'ball'];

check('动作轨道：每条轨道长度与帧数一致', () => {
  for (const key of JOINTS) {
    assert(Array.isArray(track[key]) && track[key].length === track.frames, `${key} 长度不对`);
  }
});

check('动作轨道：数值有限且双爪坐标成对', () => {
  for (const key of ['vy', 'lean', 'face', 'headYaw', 'headPitch']) {
    assert(track[key].every((v) => Number.isFinite(v)), `${key} 含非有限值`);
  }
  for (const key of JOINTS) {
    assert(track[key].every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)), `${key} 坐标不成对`);
  }
  // 抛球后篮球离场的帧已补全：整段循环里篮球始终可见，不会再跳着跳着球消失。
  assert(track.ball.every((b) => Array.isArray(b)), '篮球不应中途消失');
  for (const key of ['ankleL', 'ankleR']) {
    assert(track[key].every(([, y]) => y >= -0.02 && y <= 0.8), `${key} 应落在地面附近（单位：身高）`);
  }
});

check('动作轨道：标注数据来源', () => {
  assert(/DesktopDance/.test(track.source), '缺少来源标注');
});

const danceModule = read('src/dance/basketballDance.ts');

check('采样模块：循环时长取自轨道，速度按 0.75x–1.4x 截断', () => {
  assert(/BASKETBALL_DANCE_DURATION = data\.duration/.test(danceModule), '循环时长应读取轨道');
  const speed = danceModule.match(/Math\.min\(1\.4, Math\.max\(0\.75, bpm \/ 100\)\)/);
  assert(speed, '速度换算应为 clamp(bpm / 100, 0.75, 1.4)');
});

const engine = read('src/catEngine3d.ts');

check('3D 引擎：接入动作采样、髋部起伏、双腿、转身、头部与双爪', () => {
  assert(/from '\.\/dance\/basketballDance'/.test(engine), '未引入采样模块');
  assert(/sampleBasketballDance\(this\.danceTime\)/.test(engine), '未按舞蹈时间采样');
  assert(/this\.applyDanceStance\(dance, this\.danceStand \* danceBlend\)/.test(engine), '缺少站立站位（髋部起伏）');
  assert(/this\.updateDanceLegs\(dance, this\.danceStand \* danceBlend\)/.test(engine), '缺少双腿驱动');
  assert(/limbThroughPoints\(this\.danceHip, this\.danceKnee, this\.danceAnkle, u, out\)/.test(engine), '腿管未按髋→膝→踝绘制');
  assert(/const rel = isLeft \? dance\.wriR : dance\.wriL;/.test(engine), '前爪未跟随腕部');
  assert(/if \(dance\) this\.updateDanceBall\(dt, danceBlend, dance\);/.test(engine), '篮球未逐帧更新');
  assert(/this\.sDanceYaw\.step\(s\.face > 0 \? Math\.PI : 0, dt\)/.test(engine), '缺少背身转身');
  assert(/this\.headRot\.yaw \+= clamp\(dance\.headYaw/.test(engine), '缺少头部朝向');
  assert(/if \(activeForDance && dance\)/.test(engine), '缺少双爪驱动分支');
  assert(/const danceBlend = dance \? this\.danceBlend \* peekCalm : 0;/.test(engine), '舞蹈应在探头时收敛');
});

check('3D 引擎：音乐按需播放，播完自动停止，再点一次可提前停止', () => {
  assert(/catAudio\.startDanceMusic\(\(playing\) => \{/.test(engine), '开始时未启动音乐');
  assert(/\} else if \(this\.danceHadMusic\) \{\s*\n\s*\/\/ The track reached its end[\s\S]*?this\.setBasketballDance\(false\);/.test(engine), '音乐结束后未自动停止');
  assert(/if \(this\.danceElapsed >= BASKETBALL_DANCE_DURATION\) this\.setBasketballDance\(false\);/.test(engine), '无音乐时未在跳完一遍后停止');
  assert(/this\.setBasketballDance\(!this\.danceOn\);/.test(engine), '再次点击未切换为停止');
  const audio = read('src/audio.ts');
  const startFn = audio.slice(audio.indexOf('public startDanceMusic('), audio.indexOf('public stopDanceMusic('));

  assert(/data\.slice\(\)\.buffer/.test(startFn), '每次播放应使用音乐数据的副本（解码会使原数据失效，第二次点击将无声）');
});

check('3D 引擎：舞蹈期间保持渲染，隐私模式自动停止', () => {
  assert(/this\.danceOn \|\|\s*\n\s*this\.danceBlend > 0\.01 \|\|/.test(engine), '舞蹈未计入忙碌判定');
  assert(/if \(active && this\.danceOn\) this\.setBasketballDance\(false\);/.test(engine), '隐私模式未停止舞蹈');
});

check('事件分发：basketball / dance 映射到舞蹈开关', () => {
  const interaction = read('src/petInteraction.ts');
  assert(/case 'basketball':\s*\n\s*case 'dance':\s*\n\s*target\.toggleBasketballDance\?\.\(\);/.test(interaction), '事件分发缺失');
  const rust = read('src-tauri/src/lib.rs');
  assert(/"basketball" \| "dance" => "basketball"/.test(rust), 'Rust 白名单缺少 basketball');
  assert(/async fn load_dance_music\(\)/.test(rust) && /fn load_dance_music_bpm\(\)/.test(rust), '缺少本地音乐读取命令');
  assert(/load_dance_music,\s*\n\s*load_dance_music_bpm,/.test(rust), '命令未注册到 invoke_handler');
  const build = read('src-tauri/build.rs');
  assert(/"load_dance_music",\s*\n\s*"load_dance_music_bpm",/.test(build), '命令未加入 build.rs 清单');
  const caps = read('src-tauri/capabilities/default.json');
  assert(/"allow-load-dance-music",\s*\n\s*"allow-load-dance-music-bpm",/.test(caps), '命令未加入权限清单（否则读取音乐会被拒绝，舞蹈无声）');
  const main = read('src/main.ts');
  assert(/void loadDanceMusicForEngine\(\);/.test(main), '启动时未加载本地音乐');
});

check('菜单：篮球舞按钮与 9 语言文案', () => {
  const menu = read('menu.html');
  assert(/data-emotion="basketball"/.test(menu), '菜单缺少篮球舞按钮');
  assert(/data-i18n="menu\.emotion_basketball"/.test(menu), '按钮缺少国际化键');
  const locales = ['zh-CN', 'zh-TW', 'en-US', 'ja-JP', 'ko-KR', 'de-DE', 'pt-BR', 'ru-RU', 'es-ES'];
  for (const loc of locales) {
    const data = json(`locales/${loc}.json`);
    assert(typeof data.menu.emotion_basketball === 'string' && data.menu.emotion_basketball.length > 0, `${loc} 缺少 emotion_basketball`);
  }
});

console.log(`\n篮球舞：${passed} 通过，${failed} 失败`);
process.exit(failed ? 1 : 0);
