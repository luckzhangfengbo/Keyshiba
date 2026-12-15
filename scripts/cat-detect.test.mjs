import test from 'node:test';
import assert from 'node:assert/strict';

import { analyzePalette } from '../src/catDetect/palette.ts';
import { buildSkinFromDetection } from '../src/catDetect/toSkin.ts';
import { CAT_BREEDS } from '../src/catDetect/catBreeds.ts';
import { LABEL_GROUPS } from '../src/catDetect/labels.ts';
import { sanitizeSkin } from '../src/kspet.ts';
import { resolveCatContour, resolveCustomSkin } from '../src/catSkins.ts';

/** 合成一张 RGBA 图：fillFn(x, y) 返回 [r, g, b]。 */
function makeImage(w, h, fillFn) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const [r, g, b] = fillFn(x, y);
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  return { data, width: w, height: h };
}

const baseResult = (overrides = {}) => ({
  isCat: 0.92,
  breed: {
    top: { key: 'british-shorthair', confidence: 0.55 },
    alternatives: [{ key: 'domestic-shorthair', confidence: 0.2 }],
    uncertain: false,
  },
  pattern: 'solid',
  patternConfidence: 0.6,
  ears: 'normal',
  palette: {
    fur: '#5d6b7a',
    secondary: null,
    white: null,
    whiteRatio: 0,
    eye: null,
    point: null,
    swatches: ['#5d6b7a'],
    heuristicPattern: 'solid',
  },
  ...overrides,
});

test('analyzePalette: 纯色橘猫图取到橘色主毛色', () => {
  const img = makeImage(96, 96, () => [242, 164, 82]);
  const { palette } = analyzePalette(img);
  assert.equal(palette.white, null);
  assert.ok(palette.whiteRatio < 0.05);
  // 白平衡无白色参考时增益为 1，主色应保持橘色 (r > g > b)
  assert.ok(palette.fur.startsWith('#'));
  const r = parseInt(palette.fur.slice(1, 3), 16);
  const g = parseInt(palette.fur.slice(3, 5), 16);
  const b = parseInt(palette.fur.slice(5, 7), 16);
  assert.ok(r > g && g > b, `橘色应 r>g>b，实际 ${palette.fur}`);
  assert.equal(palette.heuristicPattern, 'solid');
});

test('analyzePalette: 暖光下的白猫经白平衡后仍是白毛（不被染成橙毛）', () => {
  // 中央白猫（暖光染成 245,230,210），四周暖色被子（200,180,150）
  const img = makeImage(120, 120, (x, y) => {
    const inCenter = x > 30 && x < 90 && y > 30 && y < 90;
    return inCenter ? [245, 230, 210] : [200, 180, 150];
  });
  const { palette } = analyzePalette(img);
  assert.ok(palette.white, '应识别出白色簇');
  // 主毛色就是白（全白猫：彩色簇远小于白簇）
  const r = parseInt(palette.fur.slice(1, 3), 16);
  const g = parseInt(palette.fur.slice(3, 5), 16);
  const b = parseInt(palette.fur.slice(5, 7), 16);
  assert.ok(Math.abs(r - b) < 20, `白平衡后毛色应接近中性，实际 ${palette.fur}`);
  assert.ok(palette.whiteRatio > 0.2);
});

test('analyzePalette: 棕白双色猫（中央主体）启发式判为 bicolor，白不当主色', () => {
  const img = makeImage(120, 120, (x, y) => {
    const inCenter = x > 25 && x < 95 && y > 25 && y < 95;
    const whitePatch = x > 45 && x < 85 && y > 45 && y < 85;
    if (inCenter && whitePatch) return [246, 240, 232];
    if (inCenter) return [90, 62, 44];
    return [150, 142, 128];
  });
  const { palette } = analyzePalette(img);
  assert.ok(palette.white, '应识别出白色簇');
  const r = parseInt(palette.fur.slice(1, 3), 16);
  assert.ok(r < 130, `主毛色应为深棕而非背景/白，实际 ${palette.fur}`);
  assert.equal(palette.heuristicPattern, 'bicolor');
});

test('catBreeds 表完整性：key 合法、提示词与底板齐全', () => {
  const patterns = ['solid', 'bicolor', 'tuxedo', 'tabby', 'calico', 'siamese'];
  const faces = ['round', 'square', 'wide', 'fox', 'oval'];
  const ears = ['cat', 'round', 'tall', 'small', 'wide', 'folded', 'floppy'];
  for (const breed of CAT_BREEDS) {
    assert.match(breed.key, /^[a-z0-9-]+$/, breed.key);
    assert.ok(breed.zh && breed.en && breed.prompt, breed.key);
    assert.ok(breed.defaultEye.startsWith('#') && breed.defaultFur.startsWith('#'), breed.key);
    assert.ok(!('id' in breed.base) && !('name' in breed.base), breed.key);
    if (breed.base.pattern) assert.ok(patterns.includes(breed.base.pattern), breed.key);
    if (breed.base.faceShape) assert.ok(faces.includes(breed.base.faceShape), breed.key);
    if (breed.base.earShape) assert.ok(ears.includes(breed.base.earShape), breed.key);
  }
  assert.ok(CAT_BREEDS.length >= 15);
});

test('LABEL_GROUPS 与品种表同源对齐', () => {
  const ids = LABEL_GROUPS.map((g) => g.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const group of LABEL_GROUPS) {
    assert.ok(group.labels.length % 2 === 0, `${group.id} 每个标签应有 ENSEMBLE 两条`);
  }
  const breedGroup = LABEL_GROUPS.find((g) => g.id === 'breed');
  assert.equal(breedGroup.labels.length, CAT_BREEDS.length * 2);
});

test('buildSkinFromDetection: 品种底板 + 调色板颜色', () => {
  const skin = buildSkinFromDetection(
    baseResult({
      palette: {
        fur: '#5d6b7a',
        secondary: '#e8e2d6',
        white: '#f6f0e8',
        whiteRatio: 0.3,
        eye: '#7cb6ef',
        point: null,
        swatches: ['#5d6b7a', '#e8e2d6'],
        heuristicPattern: 'bicolor',
      },
      pattern: 'bicolor',
    }),
    { name: '测试猫' },
  );
  assert.equal(skin.id, 'custom-draft');
  assert.equal(skin.builtin, false);
  assert.equal(skin.breed, 'british-shorthair');
  assert.equal(skin.name, '测试猫');
  assert.equal(skin.furColor, '#5d6b7a');
  assert.equal(skin.eyeColorTop, '#7cb6ef');
  assert.equal(skin.pattern, 'bicolor');
  assert.equal(skin.bellyBibColor, '#f6f0e8');
});

test('buildSkinFromDetection: 低置信度回落家猫底板', () => {
  const skin = buildSkinFromDetection(
    baseResult({ breed: { top: { key: 'ragdoll', confidence: 0.12 }, alternatives: [], uncertain: true } }),
  );
  assert.equal(skin.breed, 'domestic-shorthair');
});

test('buildSkinFromDetection: 人工改选品种优先', () => {
  const skin = buildSkinFromDetection(baseResult(), {
    breedKey: 'maine-coon',
  });
  assert.equal(skin.breed, 'maine-coon');
  assert.equal(skin.faceShape, 'square');
  assert.equal(skin.muzzleTuft, true, '长毛品种底板带口鼻毛簇');
});

test('buildSkinFromDetection: 暹罗重点色映射到 mask/耳/尾/手臂', () => {
  const skin = buildSkinFromDetection(
    baseResult({
      pattern: 'siamese',
      palette: {
        fur: '#e8ddce',
        secondary: null,
        white: null,
        whiteRatio: 0,
        eye: '#5a94d6',
        point: '#4a382c',
        swatches: ['#e8ddce', '#4a382c'],
        heuristicPattern: 'solid',
      },
    }),
  );
  assert.equal(skin.pattern, 'siamese');
  assert.equal(skin.maskColor, '#4a382c');
  assert.equal(skin.earOuterColor, '#4a382c');
  assert.equal(skin.tailColor, '#4a382c');
  assert.equal(skin.armColor, '#4a382c');
});

test('buildSkinFromDetection: roleOverride 指定主色生效', () => {
  const skin = buildSkinFromDetection(baseResult(), {
    roleOverride: { fur: '#123456' },
  });
  assert.equal(skin.furColor, '#123456');
});

test('sanitizeSkin: 合法 breed 保留，非法值丢弃', () => {
  const kept = sanitizeSkin({ id: 'a', name: 'A', furColor: '#111111', eyeColorTop: '#222222', breed: 'british-shorthair' });
  assert.equal(kept.breed, 'british-shorthair');

  const dropped = sanitizeSkin({ id: 'b', name: 'B', furColor: '#111111', eyeColorTop: '#222222', breed: 'Not A Breed!' });
  assert.equal(dropped.breed, undefined);
});

test('旧皮肤不带毛长相关字段时解析不变，显式开关生效', () => {
  const legacy = { id: 'c', name: 'C', furColor: '#f2a452', eyeColorTop: '#333333' };
  assert.equal(resolveCatContour(legacy).muzzleTuft, false);
  const resolved = resolveCustomSkin(legacy);
  assert.equal(resolved.tailFluffy, false);
  assert.equal(resolved.earTuftColor, null);

  const fluffy = resolveCustomSkin({ ...legacy, tailFluffy: true, muzzleTuft: true });
  assert.equal(fluffy.tailFluffy, true);
  assert.equal(fluffy.contour.muzzleTuft, true);

  const explicitFalse = resolveCustomSkin({ ...legacy, tailFluffy: false, muzzleTuft: true });
  assert.equal(explicitFalse.tailFluffy, false, '显式 false 必须生效');
});
