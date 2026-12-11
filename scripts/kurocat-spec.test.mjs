import assert from 'node:assert/strict';
import test from 'node:test';

import {
  kurocatToSkin,
  pngInfo,
  resolveKurocat,
  sanitizeKurocatForExport,
  skinToKurocat,
  validateKurocat,
} from '../src/kurocatSpec.ts';

const PNG_1X1 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const BLACK = {
  formatVersion: 1,
  name: '经典小黑猫',
  author: 'KuroCat',
  palette: {
    body: '#161618',
    legs: '#161618',
    paws: '#161618',
    earOuter: '#161618',
    tail: '#161618',
    whiskers: '#E0E6EBAD',
  },
  shape: { build: 'standard' },
  headSurface: 'dome',
  idleLegs: 'chest',
  marks: [],
};

test('kurocat spec: 官方皮肤的调色板通过校验', () => {
  assert.deepEqual(validateKurocat(BLACK), { ok: true, error: '' });
});

test('kurocat spec: 缺 palette / 名称 / 超版本都会被拒绝', () => {
  assert.equal(validateKurocat({ ...BLACK, palette: undefined }).ok, false);
  assert.equal(validateKurocat({ ...BLACK, name: '   ' }).ok, false);
  assert.equal(validateKurocat({ ...BLACK, formatVersion: 99 }).ok, false);
  assert.equal(
    validateKurocat({ ...BLACK, palette: { body: '#161618', nose: 'red' } }).ok,
    false,
  );
});

test('kurocat spec: resolveKurocat 补齐默认色与体型', () => {
  const resolved = resolveKurocat(BLACK);
  assert.ok(resolved.palette.whiskers);
  assert.ok(resolved.palette.crease);
  assert.equal(resolved.palette.legs?.r, resolved.palette.body?.r);
  assert.equal(resolved.shape.build, 'standard');
  assert.equal(resolved.shape.bodyWidth, 1);
  assert.equal(resolved.idleLegsTinted, false);
});

test('kurocat spec: 身体色映射到 furColor，headScale 映射到 headWidth', () => {
  const skin = kurocatToSkin({ ...BLACK, shape: { build: 'sleek', headScale: 1.12, bodyWidth: 1.2 } });
  assert.equal(skin.furColor, '#161618');
  assert.ok(Math.abs((skin.headWidth ?? 1) - 1.12) < 1e-6);
  assert.ok(Math.abs((skin.bodyChubbiness ?? 1) - 1.2) < 1e-6);
});

test('kurocat spec: 导出会保留未知字段并剔除隐藏图层', () => {
  const raw = {
    ...BLACK,
    regions: [
      {
        space: 'body',
        fill: '#F2EEE4',
        anchors: [
          { x: -30, y: -100 },
          { x: 30, y: -100 },
          { x: 30, y: 0 },
        ],
      },
      { space: 'head', fill: '#FFFFFF', anchors: [{ x: 0, y: 0 }, { x: 1, y: 1 }], _hidden: true },
    ],
    marks: [
      { space: 'tail', kind: 'stroke', color: '#8C5222', width: 3, points: [[28, -9], [28, 9]] },
    ],
    decorations: [{ png: PNG_1X1, anchor: 'headTop', offsetX: 0, offsetY: -6, scale: 1, rotation: 0 }],
    partTextures: { head: PNG_1X1 },
    partTextureOptions: { hideDefaultNose: true },
  };
  assert.equal(validateKurocat(raw).ok, true);
  const clean = sanitizeKurocatForExport(raw);
  assert.equal(clean.regions?.length, 1);
  assert.equal(clean.marks?.length, 1);
  assert.equal(clean.decorations?.length, 1);
  assert.equal(clean.partTextures?.head, PNG_1X1);
  assert.equal(clean.partTextureOptions?.hideDefaultNose, true);
  assert.equal(clean.palette?.body, '#161618');
});

test('kurocat spec: 皮肤导出回 kurocat 再导入，主色与体型不变', () => {
  const source = kurocatToSkin({
    ...BLACK,
    palette: { body: '#D8AA73', belly: '#F2EEE4', stripes: '#A57543', iris: '#D6B74E' },
    shape: { build: 'standard', headScale: 1.05, bodyWidth: 1.15, earSize: 1.1, tailLength: 1.2 },
  });
  const doc = skinToKurocat(source, { name: '橘白', author: '测试' });
  assert.equal(validateKurocat(doc).ok, true);
  const back = kurocatToSkin(doc);
  assert.equal(back.furColor.toLowerCase(), '#d8aa73');
  assert.ok(Math.abs((back.headWidth ?? 1) - 1.05) < 0.011);
  assert.ok(Math.abs((back.bodyChubbiness ?? 1) - 1.15) < 0.011);
  assert.ok(Math.abs((back.tailLengthScale ?? 1) - 1.2) < 0.011);
});

test('kurocat spec: pngInfo 能读出 1×1 PNG 的尺寸', () => {
  const info = pngInfo(PNG_1X1);
  assert.ok(info);
  assert.equal(info.width, 1);
  assert.equal(info.height, 1);
  assert.equal(pngInfo('not-a-png'), null);
});
