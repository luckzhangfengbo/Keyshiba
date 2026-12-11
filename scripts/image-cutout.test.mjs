import assert from 'node:assert/strict';
import test from 'node:test';

import { cutWhiteBackground } from '../src/imageCutout.ts';

/** 造一张 RGBA 图；`paint(x, y)` 返回 [r, g, b, a]。 */
function makeImage(width, height, paint) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [r, g, b, a] = paint(x, y);
      const offset = (y * width + x) * 4;
      data[offset] = r;
      data[offset + 1] = g;
      data[offset + 2] = b;
      data[offset + 3] = a;
    }
  }
  return { width, height, data };
}

function alphaAt(image, x, y) {
  return image.data[(y * image.width + x) * 4 + 3];
}

test('image-cutout: 四边白底被清成透明，主体保留', () => {
  const image = makeImage(7, 7, (x, y) => (x >= 2 && x <= 4 && y >= 2 && y <= 4 ? [230, 120, 60, 255] : [255, 255, 255, 255]));
  cutWhiteBackground(image);
  assert.equal(alphaAt(image, 0, 0), 0);
  assert.equal(alphaAt(image, 6, 6), 0);
  assert.equal(alphaAt(image, 3, 3), 255);
});

test('image-cutout: 被主体包住的白色高光不会被挖掉', () => {
  // 5×5 黑色环包住中心白点：白点与外界不连通，必须保留
  const image = makeImage(5, 5, (x, y) => {
    const ring = x === 0 || y === 0 || x === 4 || y === 4;
    if (ring) return [255, 255, 255, 255];
    if (x === 2 && y === 2) return [255, 255, 255, 255];
    return [20, 20, 20, 255];
  });
  cutWhiteBackground(image);
  assert.equal(alphaAt(image, 0, 0), 0);
  assert.equal(alphaAt(image, 1, 1), 255);
  assert.equal(alphaAt(image, 2, 2), 255, '眼里的白色高光要留着');
});

test('image-cutout: 彩色背景不在白底阈值内，不会被误删', () => {
  const image = makeImage(5, 5, (x, y) => {
    if (x === 0 || y === 0 || x === 4 || y === 4) return [120, 160, 200, 255];
    if (x === 2 && y === 2) return [250, 250, 250, 255];
    return [30, 30, 30, 255];
  });
  cutWhiteBackground(image);
  assert.equal(alphaAt(image, 0, 0), 255, '蓝灰背景不应被当成白底');
  assert.equal(alphaAt(image, 2, 2), 255, '内部近白像素没连通到边界，也不会被删');
});
