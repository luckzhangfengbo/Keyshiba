import assert from 'node:assert/strict';
import test from 'node:test';

import {
  MAX_LAYERS,
  PixelLayerEngine,
  blendOpOf,
  cssToRgba,
  partRadiusToTexPx,
  partToTex,
  texToPart,
} from '../src/pixelLayers.ts';

/** 1×1 透明 PNG，让导出链路上的 pngInfo 校验能通过。 */
const TINY_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/** 最小 canvas 替身：记录笔触调用，像素存在内存里（getImageData 返回副本）。 */
function fakeCanvas(width, height) {
  const rec = { fills: 0, arcs: 0, composite: [] };
  let pixels = new Uint8ClampedArray(width * height * 4);
  const ctx = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '#000',
    clearRect() {},
    fillRect() {},
    drawImage(src, ...rest) {
      // 只模拟同尺寸整图拷贝（composite ← layer），足够验证合成结果非空
      if (src && typeof src.readPixels === 'function' && rest.length <= 2) {
        const srcPixels = src.readPixels();
        if (srcPixels.length === pixels.length) pixels = new Uint8ClampedArray(srcPixels);
      }
    },
    save() {},
    restore() {},
    setTransform() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    rect() {},
    quadraticCurveTo() {},
    bezierCurveTo() {},
    roundRect() {},
    ellipse() {},
    stroke() {},
    arc() {
      rec.arcs += 1;
    },
    clip() {},
    translate() {},
    rotate() {},
    scale() {},
    fill() {
      rec.fills += 1;
      rec.composite.push(ctx.globalCompositeOperation);
    },
    createRadialGradient() {
      return { addColorStop() {} };
    },
    createLinearGradient() {
      return { addColorStop() {} };
    },
    getImageData() {
      return { data: new Uint8ClampedArray(pixels), width, height };
    },
    putImageData(image) {
      pixels = new Uint8ClampedArray(image.data);
    },
  };
  return {
    width,
    height,
    rec,
    getContext: () => ctx,
    readPixels: () => new Uint8ClampedArray(pixels),
    toDataURL: () => `data:image/png;base64,${TINY_PNG}`,
  };
}

const makeEngine = () => new PixelLayerEngine({ createCanvas: fakeCanvas });

test('pixel-layers: 初始化 12 个部位，每个部位一层', () => {
  const engine = makeEngine();
  const keys = ['head', 'body', 'leftEar', 'rightEar', 'leftArm', 'rightArm', 'hindLeg', 'tail', 'leftIris', 'rightIris', 'leftHindPaw', 'rightHindPaw'];
  for (const key of keys) {
    const part = engine.getPart(key);
    assert.ok(part, key);
    assert.equal(part.layers.length, 1);
    assert.equal(part.activeLayerId, part.layers[0].id);
  }
  assert.equal(engine.getPart('head').width, 384);
  assert.equal(engine.getPart('leftIris').width, 128);
  engine.dispose();
});

test('pixel-layers: 新建图层插在当前层之上，超过上限返回 null', () => {
  const engine = makeEngine();
  const first = engine.getActiveLayer('head');
  const second = engine.addLayer('head', '第二层');
  assert.equal(engine.getLayers('head').length, 2);
  assert.equal(engine.getLayers('head')[1].id, second.id);
  assert.equal(engine.getActiveLayer('head').id, second.id);
  assert.notEqual(second.id, first.id);

  for (let i = engine.getLayers('head').length; i < MAX_LAYERS; i += 1) {
    assert.ok(engine.addLayer('head'));
  }
  assert.equal(engine.getLayers('head').length, MAX_LAYERS);
  assert.equal(engine.addLayer('head'), null);
  engine.dispose();
});

test('pixel-layers: 首层不能设剪贴，属性写入会夹取范围', () => {
  const engine = makeEngine();
  const bottom = engine.getLayers('head')[0];
  assert.equal(engine.setLayerProp('head', bottom.id, 'clipToBelow', true), false);
  const top = engine.addLayer('head');
  assert.equal(engine.setLayerProp('head', top.id, 'clipToBelow', true), true);
  assert.equal(engine.getLayers('head')[1].clipToBelow, true);

  engine.setLayerProp('head', top.id, 'opacity', 5);
  assert.equal(engine.getLayers('head')[1].opacity, 1);
  engine.setLayerProp('head', top.id, 'opacity', -1);
  assert.equal(engine.getLayers('head')[1].opacity, 0);
  engine.setLayerProp('head', top.id, 'blendMode', 'bogus');
  assert.equal(engine.getLayers('head')[1].blendMode, 'normal');
  engine.dispose();
});

test('pixel-layers: 只剩一层时删除等价于清空', () => {
  const engine = makeEngine();
  const only = engine.getLayers('tail')[0];
  assert.equal(engine.deleteLayer('tail', only.id), true);
  assert.equal(engine.getLayers('tail').length, 1);
  engine.dispose();
});

test('pixel-layers: 调整顺序后首层剪贴自动复位', () => {
  const engine = makeEngine();
  const bottom = engine.getLayers('body')[0];
  const top = engine.addLayer('body');
  engine.setLayerProp('body', top.id, 'clipToBelow', true);
  assert.equal(engine.getLayers('body').map((l) => l.id).join(','), `${bottom.id},${top.id}`);
  assert.equal(engine.moveLayer('body', top.id, -1), true);
  assert.equal(engine.getLayers('body')[0].id, top.id);
  assert.equal(engine.getLayers('body')[0].clipToBelow, false);
  engine.dispose();
});

test('pixel-layers: 撤销/重做能还原图层结构', () => {
  const engine = makeEngine();
  engine.addLayer('head', 'A');
  engine.addLayer('head', 'B');
  assert.equal(engine.getLayers('head').length, 3);
  assert.equal(engine.canUndo(), true);

  assert.equal(engine.undo(), true);
  assert.equal(engine.getLayers('head').length, 2);
  assert.equal(engine.undo(), true);
  assert.equal(engine.getLayers('head').length, 1);

  assert.equal(engine.canRedo(), true);
  assert.equal(engine.redo(), true);
  assert.equal(engine.getLayers('head').length, 2);
  engine.dispose();
});

test('pixel-layers: 工程序列化往返保留图层属性', () => {
  const engine = makeEngine();
  const layer = engine.getActiveLayer('head');
  engine.renameLayer('head', layer.id, '脸');
  engine.setLayerProp('head', layer.id, 'opacity', 0.6);
  engine.setLayerProp('head', layer.id, 'blendMode', 'multiply');
  const project = engine.serializeProject({ furColor: '#123456' });

  assert.equal(project.projectFormat, 1);
  assert.equal(Object.keys(project.parts).length, 12);
  assert.equal(project.parts.head.layers[0].name, '脸');
  assert.equal(project.parts.head.layers[0].png, null);
  assert.equal(project.skin.furColor, '#123456');

  const other = makeEngine();
  return other.restoreProject(project).then((ok) => {
    assert.equal(ok, true);
    const restored = other.getLayers('head')[0];
    assert.equal(restored.name, '脸');
    assert.ok(Math.abs(restored.opacity - 0.6) < 1e-6);
    assert.equal(restored.blendMode, 'multiply');
    other.dispose();
    engine.dispose();
  });
});

test('pixel-layers: 部位坐标与贴图像素互转可往返', () => {
  const point = { x: 12, y: -30 };
  const tex = partToTex('head', point);
  const back = texToPart('head', tex.x, tex.y);
  assert.ok(Math.abs(back.x - point.x) < 1e-6);
  assert.ok(Math.abs(back.y - point.y) < 1e-6);
  assert.equal(partToTex('head', { x: -76, y: -66 }).x, 0);
  assert.equal(partToTex('head', { x: 76, y: 66 }).y, 384);
});

test('pixel-layers: 未知混合模式回落到 source-over', () => {
  assert.equal(blendOpOf('multiply'), 'multiply');
  assert.equal(blendOpOf('bogus'), 'source-over');
});

test('pixel-layers: 颜色解析支持 hex / 八位 hex / rgba', () => {
  assert.deepEqual(cssToRgba('#ff0000'), [255, 0, 0, 255]);
  assert.deepEqual(cssToRgba('#00ff0080'), [0, 255, 0, 128]);
  assert.deepEqual(cssToRgba('rgba(10, 20, 30, 0.5)'), [10, 20, 30, 128]);
  assert.deepEqual(cssToRgba('rgb(100%, 50%, 0%)'), [255, 128, 0, 255]);
  assert.equal(cssToRgba('#00ff0080', 0.5)[3], 64);
  assert.deepEqual(cssToRgba('not-a-color'), [0, 0, 0, 255]);
});

test('pixel-layers: 笔刷半径换算按部位缩放取均值', () => {
  // head: 384/152 ≈ 2.526，384/132 ≈ 2.909
  const radius = partRadiusToTexPx('head', 2);
  assert.ok(Math.abs(radius - 2 * ((384 / 152 + 384 / 132) / 2)) < 1e-6);
  assert.ok(partRadiusToTexPx('head', 0) >= 0.7);
});

test('pixel-layers: 一笔画笔在收笔时进撤销栈，且只记一次', () => {
  const engine = makeEngine();
  const before = engine.getLayers('head')[0].canvas.rec.fills;
  const session = engine.beginBrushStroke('head', { x: 0, y: 0 }, { tool: 'pen', size: 6 });
  assert.ok(session);
  assert.equal(session.tool, 'pen');
  assert.equal(session.dirty, true);
  assert.ok(engine.getLayers('head')[0].canvas.rec.fills > before);

  engine.continueBrushStroke(session, { x: 12, y: 6 });
  assert.ok(session.pts.length > 1);
  assert.equal(engine.finishBrushStroke(session), true);
  assert.equal(engine.finishBrushStroke(session), false);
  assert.equal(engine.canUndo(), true);
  engine.dispose();
});

test('pixel-layers: 橡皮走 destination-out，Alpha 锁走 source-atop', () => {
  const engine = makeEngine();
  const layer = engine.getActiveLayer('tail');
  const eraser = engine.beginBrushStroke('tail', { x: 10, y: 0 }, { tool: 'eraser', size: 5 });
  assert.equal(layer.canvas.rec.composite.at(-1), 'destination-out');
  engine.finishBrushStroke(eraser);

  engine.setLayerProp('tail', layer.id, 'alphaLock', true);
  const pen = engine.beginBrushStroke('tail', { x: 20, y: 0 }, { tool: 'pen', size: 5 });
  assert.equal(layer.canvas.rec.composite.at(-1), 'source-atop');
  engine.finishBrushStroke(pen);
  engine.dispose();
});

test('pixel-layers: 油漆桶填满空图层，同色再点不再产生撤销', () => {
  const engine = makeEngine();
  assert.equal(engine.floodFillBucket('body', { x: 0, y: -40 }, '#ffffff', 1), true);
  const undoDepth = engine.canUndo();
  assert.equal(undoDepth, true);
  assert.equal(engine.floodFillBucket('body', { x: 0, y: -40 }, '#ffffff', 1), false);
  engine.dispose();
});

test('pixel-layers: 导入图片是浮动图层，提交才落进图层并进撤销栈', () => {
  const engine = makeEngine();
  const ft = engine.importImageAsLayer('head', { width: 100, height: 80 }, '贴纸');
  assert.ok(ft);
  assert.equal(ft.kind, 'import');
  assert.equal(engine.hasFloatingTransformFor('head'), true);
  assert.equal(engine.getLayers('head').length, 2);

  engine.updateFloatingTransform({ cx: 12, scaleX: 99, rot: 0.5 });
  assert.equal(engine.getFloatingTransform().cx, 12);
  assert.equal(engine.getFloatingTransform().scaleX, 8);
  assert.equal(engine.getFloatingTransform().rot, 0.5);

  assert.equal(engine.commitFloatingTransform(), true);
  assert.equal(engine.hasFloatingTransformFor('head'), false);
  assert.equal(engine.canUndo(), true);
  engine.dispose();
});

test('pixel-layers: 取消导入还原图层，删除导入移除图层', () => {
  const engine = makeEngine();
  engine.importImageAsLayer('body', { width: 20, height: 20 });
  assert.equal(engine.cancelFloatingTransform(), true);
  assert.equal(engine.getLayers('body').length, 1);

  engine.importImageAsLayer('tail', { width: 20, height: 20 });
  assert.equal(engine.deleteFloatingTransform(), true);
  assert.equal(engine.getLayers('tail').length, 1);
  assert.equal(engine.hasFloatingTransformFor('tail'), false);
  engine.dispose();
});

test('pixel-layers: 选区需要至少三个点，空图层不产生浮动内容', () => {
  const engine = makeEngine();
  assert.equal(engine.createSelectionFromPartPolygon('head', [{ x: 0, y: 0 }, { x: 10, y: 0 }]), null);
  assert.equal(
    engine.createSelectionFromPartPolygon('head', [
      { x: -10, y: -10 },
      { x: 10, y: -10 },
      { x: 10, y: 10 },
    ]),
    null,
  );
  assert.equal(engine.hasFloatingTransformFor('head'), false);
  engine.dispose();
});

test('pixel-layers: 导出贴图写回对象并清掉旧矢量花纹', () => {
  const engine = makeEngine();
  assert.deepEqual(engine.exportPartTextures(), {});
  engine.floodFillBucket('head', { x: 0, y: 0 }, '#ff8800', 1);
  const textures = engine.exportPartTextures();
  assert.equal(textures.head, TINY_PNG);

  const out = engine.applyToExportObject({
    formatVersion: 1,
    name: '测试',
    regions: [{ space: 'head', fill: '#ffffff', anchors: [{ x: 0, y: 0 }] }],
    marks: [{ space: 'head', kind: 'polygon', color: '#000000', points: [[0, 0]] }],
    palette: { body: '#112233' },
  });
  assert.deepEqual(Object.keys(out.partTextures), ['head']);
  assert.equal(out.partTextures.head, TINY_PNG);
  assert.equal(out.partTextureOptions.hideDefaultNose, true);
  assert.equal(out.partTextureOptions.hideDefaultMouth, true);
  assert.equal(out.regions, undefined);
  assert.equal(out.marks, undefined);
  assert.equal(out.palette.body, '#112233');
  engine.dispose();
});

test('pixel-layers: 只把用户动过笔的部位交给预览', () => {
  const engine = makeEngine();
  engine.rasterizeFromSkin({ furColor: '#ff0000', pawColor: '#ffffff' });
  // 自动铺的底色不能算手绘贴图，否则预览会被一整片纯色盖住
  assert.deepEqual(engine.getLiveTextures(), {});
  assert.equal(engine.isPartPainted('head'), false);

  engine.floodFillBucket('head', { x: 0, y: 0 }, '#00ff00', 1);
  assert.equal(engine.isPartPainted('head'), true);
  const live = engine.getLiveTextures();
  assert.deepEqual(Object.keys(live), ['head']);
  assert.ok(live.head);

  // 清空后仍然算"动过笔"，但合成图空了 → 交给渲染层的是 null
  engine.clearPart('head');
  assert.deepEqual(engine.getLiveTextures(), { head: null });
  engine.dispose();
});

test('pixel-layers: 选项可改可撤销，自动铺底层可按名字清掉', () => {
  const engine = makeEngine();
  assert.equal(engine.getOptions().hideDefaultNose, true);
  engine.setOption('hideDefaultNose', false);
  assert.equal(engine.getOptions().hideDefaultNose, false);
  engine.setOption('hideDefaultNose', false);
  assert.equal(engine.undo(), true);
  assert.equal(engine.getOptions().hideDefaultNose, true);

  engine.rasterizeFromSkin({ furColor: '#ff0000' });
  assert.equal(engine.getLayers('head')[0].name, '皮肤底色');
  assert.equal(engine.clearAutoBakedBaseLayers('head'), true);
  assert.equal(engine.getLayers('head')[0].name, '图层 1');
  assert.equal(engine.clearAutoBakedBaseLayers('head'), false);
  engine.dispose();
});


