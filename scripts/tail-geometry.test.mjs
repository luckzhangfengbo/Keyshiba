import assert from 'node:assert/strict';
import test from 'node:test';

import { clampTailLengthScale, tailRestOffsets } from '../src/tailGeometry.ts';

test('tail-geometry: 四种尾型的尾尖轮廓互不相同', () => {
  const shapes = ['default', 'plume', 'curl', 'stub'];
  const ends = shapes.map((s) => tailRestOffsets(s, 1).end);
  const keys = new Set(ends.map((p) => `${p.x},${p.y}`));
  assert.equal(keys.size, shapes.length);
});

test('tail-geometry: 尾巴长度系数越大尾尖越远', () => {
  const short = tailRestOffsets('default', 0.7);
  const long = tailRestOffsets('default', 1.3);
  assert.ok(Math.hypot(long.end.x, long.end.y) > Math.hypot(short.end.x, short.end.y));
});

test('tail-geometry: stub 拍键伸展最小且长度上限更低', () => {
  assert.ok(tailRestOffsets('stub', 1).reach < tailRestOffsets('default', 1).reach);
  assert.ok(clampTailLengthScale('stub', 1.4) <= 0.75);
  assert.equal(clampTailLengthScale('default', 1.4), 1.4);
});
