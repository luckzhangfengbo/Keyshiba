import assert from 'node:assert/strict';
import test from 'node:test';

import { RIG_HANDLES, rigDragToShape, rigHandleReadout } from '../src/rigHandles.ts';

const skin = () => ({ id: 'test', name: 'test', furColor: '#f2a452', eyeColorTop: '#5a94d6' });

test('rig: 七个手柄 id 不重复', () => {
  const ids = RIG_HANDLES.map((h) => h.id);
  assert.equal(new Set(ids).size, 7);
});

test('rig: 往上拖耳尖变高、往右拖变外倾', () => {
  const up = rigDragToShape('earTip', skin(), { dx: 0, dy: -70 });
  const right = rigDragToShape('earTip', skin(), { dx: 150, dy: 0 });
  assert.ok(up.earScale > 1);
  assert.ok(right.earTilt > 0);
});

test('rig: 脸左侧手柄往左拖变宽，且不超过上限', () => {
  const wider = rigDragToShape('headWidth', skin(), { dx: -90, dy: 0 });
  const maxed = rigDragToShape('headWidth', skin(), { dx: -9999, dy: 0 });
  assert.ok(wider.headWidth > 1);
  assert.equal(maxed.headWidth, 1.32);
});

test('rig: 体型、眼距、腿长都夹在允许区间', () => {
  const fat = rigDragToShape('bodyWidth', skin(), { dx: 9999, dy: 0 });
  const eyes = rigDragToShape('eyeSpacing', skin(), { dx: 9999, dy: 0 });
  const legs = rigDragToShape('legLength', skin(), { dx: 0, dy: 9999 });
  assert.equal(fat.bodyChubbiness, 1.25);
  assert.equal(eyes.eyeSpacing, 1.35);
  assert.equal(legs.legLengthScale, 1.2);
});

test('rig: 尾尖往外拖变长，短尾有自己的上限', () => {
  const longer = rigDragToShape('tailTip', skin(), { dx: 110, dy: 0 });
  assert.ok(longer.tailLengthScale > 1);

  const stub = { ...skin(), tailShape: 'stub' };
  const stubMax = rigDragToShape('tailTip', stub, { dx: 9999, dy: -9999 });
  assert.ok(stubMax.tailLengthScale <= 0.75);
});

test('rig: 读数跟着皮肤变化', () => {
  const before = rigHandleReadout('bodyWidth', skin());
  const after = rigHandleReadout('bodyWidth', { ...skin(), bodyChubbiness: 1.2 });
  assert.notEqual(before, after);
  assert.match(after, /1\.20/);
});
