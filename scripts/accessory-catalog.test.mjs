import assert from 'node:assert/strict';
import test from 'node:test';

import { ACCESSORIES, ACCESSORY_BASE_URL } from '../src/accessoryCatalog.ts';

const ANCHORS = new Set(['headTop', 'face', 'neck', 'tailTip']);

test('饰品目录：116 条、id 唯一、字段完整', () => {
  assert.equal(ACCESSORIES.length, 116);
  const ids = new Set();
  for (const item of ACCESSORIES) {
    assert.ok(item.id.length > 0, '缺少 id');
    assert.ok(!ids.has(item.id), `id 重复：${item.id}`);
    ids.add(item.id);
    assert.ok(item.title.length > 0, `${item.id} 缺标题`);
    assert.ok(item.author.length > 0, `${item.id} 缺作者`);
    assert.ok(ANCHORS.has(item.anchor), `${item.id} 锚点非法：${item.anchor}`);
    assert.ok(item.scale >= 0.05 && item.scale <= 4, `${item.id} scale 越界`);
    assert.ok(Math.abs(item.offsetX) <= 120 && Math.abs(item.offsetY) <= 120, `${item.id} 偏移越界`);
    assert.ok(Math.abs(item.rotation) <= 180, `${item.id} 旋转越界`);
  }
});

test('饰品目录：图片地址指向官方 CDN 且不落本地文件', () => {
  for (const item of ACCESSORIES) {
    assert.equal(item.sourceUrl, `${ACCESSORY_BASE_URL}${item.slug}/accessory.png`);
    assert.ok(item.sourceUrl.startsWith('https://workshop.kurocat.cc/community-accessories/'));
  }
});

test('饰品目录：四类锚点都有覆盖', () => {
  const counts = new Map();
  for (const item of ACCESSORIES) counts.set(item.anchor, (counts.get(item.anchor) ?? 0) + 1);
  assert.ok((counts.get('headTop') ?? 0) > 40);
  assert.ok((counts.get('neck') ?? 0) > 20);
  assert.ok((counts.get('face') ?? 0) > 10);
  assert.ok((counts.get('tailTip') ?? 0) > 5);
});
