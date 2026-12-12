import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ACCESSORY_OFFSET_LIMIT,
  KSPET_MAX_BYTES,
  buildKspet,
  normalizeColor,
  parseKspet,
  sanitizeCatId,
  serializeKspet,
  uniqueCatId,
} from '../src/kspet.ts';
import { resolveCustomSkin } from '../src/catSkins.ts';
import {
  adoptImportedDeskSkin,
  isCatDeskSkinLinked,
  removeCatDeskSkin,
  setCatDeskSkin,
} from '../src/customDeskSkins.ts';
import { isDeskSkinId } from '../src/deskSkins.ts';
import { WORKSHOP_PRESETS } from '../src/workshopPresets.ts';

const baseSkin = {
  id: 'custom-draft',
  name: '我的小猫',
  furColor: '#f4efe4',
  eyeColorTop: '#7cb6ef',
};

test('kspet: build → serialize → parse 往返一致', () => {
  const pet = buildKspet({
    name: '橘子',
    author: '测试',
    skin: { ...baseSkin, pattern: 'tabby', headWidth: 1.1 },
    accessories: [{ id: 'angel-halo', anchor: 'headTop', offsetX: 4, offsetY: -30, scale: 1.2, rotation: 5 }],
  });
  const text = serializeKspet(pet);
  const back = parseKspet(text);
  assert.equal(back.format, 'kspet');
  assert.equal(back.version, 1);
  assert.equal(back.name, '橘子');
  assert.equal(back.skin.pattern, 'tabby');
  assert.equal(back.skin.headWidth, 1.1);
  assert.equal(back.accessories.length, 1);
  assert.equal(back.accessories[0].anchor, 'headTop');
});

test('kspet: 异瞳左右眼配色往返保留，旧存档自动跟随左眼', () => {
  const pet = buildKspet({
    name: '异瞳',
    skin: {
      ...baseSkin,
      eyeColorTop: '#123456',
      eyeColorBottom: '#654321',
      rightEyeColorTop: '#ffaa00',
      rightEyeColorBottom: '#ffcc99',
    },
  });
  const back = parseKspet(serializeKspet(pet));
  assert.equal(back.skin.eyeColorTop, '#123456');
  assert.equal(back.skin.rightEyeColorTop, '#ffaa00');
  assert.equal(back.skin.rightEyeColorBottom, '#ffcc99');

  const legacy = parseKspet(JSON.stringify({ format: 'kspet', version: 1, skin: baseSkin }));
  assert.equal(legacy.skin.rightEyeColorTop, undefined);
  const resolved = resolveCustomSkin(legacy.skin);
  assert.equal(resolved.eyeColorTop, '#7cb6ef');
  assert.equal(resolved.rightEyeColorTop, '#7cb6ef');
  assert.equal(resolved.rightEyeColorBottom, '#7cb6ef');
});

test('kspet: 狗形态、头饰、眉型往返保留，非法值被丢掉', () => {
  const pet = buildKspet({
    name: '柯基',
    skin: { ...baseSkin, morphology: 'dog', headwear: 'santa-set', eyebrowStyle: 'angry' },
  });
  const back = parseKspet(serializeKspet(pet));
  assert.equal(back.skin.morphology, 'dog');
  assert.equal(back.skin.headwear, 'santa-set');
  assert.equal(back.skin.eyebrowStyle, 'angry');

  const bad = parseKspet(
    JSON.stringify({ ...pet, skin: { ...pet.skin, morphology: 'fish', headwear: 'crown', eyebrowStyle: 'x' } }),
  );
  assert.equal(bad.skin.morphology, undefined);
  assert.equal(bad.skin.headwear, undefined);
  assert.equal(bad.skin.eyebrowStyle, undefined);
});

test('kspet: 自制饰品内嵌 PNG 往返保留，假 PNG 与超大图被丢弃', () => {
  const png = `iVBORw0KGgo${'A'.repeat(64)}`;
  const pet = buildKspet({
    name: '自制饰品猫',
    skin: baseSkin,
    accessories: [
      { id: 'custom-abc123', anchor: 'face', offsetX: 3, offsetY: -2, scale: 1.1, rotation: 12, png, title: '我的墨镜' },
      { id: 'custom-big', anchor: 'headTop', offsetX: 0, offsetY: 0, scale: 1, rotation: 0, png: `iVBORw0KGgo${'A'.repeat(800 * 1024)}` },
      { id: 'custom-fake', anchor: 'neck', offsetX: 0, offsetY: 0, scale: 1, rotation: 0, png: 'bm90YXBuZw==' },
    ],
  });
  const back = parseKspet(serializeKspet(pet));
  assert.equal(back.accessories.length, 3);
  assert.equal(back.accessories[0].png, png);
  assert.equal(back.accessories[0].title, '我的墨镜');
  assert.equal(back.accessories[1].png, undefined);
  assert.equal(back.accessories[2].png, undefined);
});

test('kspet: 拒绝非宠物文件与过高版本', () => {
  assert.throws(() => parseKspet('{}'), /不是宠物文件|kspet/);
  assert.throws(() => parseKspet(JSON.stringify({ format: 'kspet', version: 99, skin: baseSkin })), /更新的版本/);
  assert.throws(() => parseKspet('not json'), /损坏/);
  assert.throws(() => parseKspet(''), /空的/);
});

test('kspet: 缺少 skin 或 furColor 时拒绝', () => {
  assert.throws(() => parseKspet(JSON.stringify({ format: 'kspet', version: 1 })), /皮肤参数/);
  assert.throws(
    () => parseKspet(JSON.stringify({ format: 'kspet', version: 1, skin: { id: 'x', name: 'x' } })),
    /furColor/,
  );
});

test('kspet: 数值越界被 clamp，包含 Rust 未校验的字段', () => {
  const pet = parseKspet(
    JSON.stringify({
      format: 'kspet',
      version: 1,
      skin: { ...baseSkin, headWidth: 9, bodyLengthScale: 9, tailLengthScale: 0.1, legLengthScale: 9, snoutLength: -3 },
    }),
  );
  assert.equal(pet.skin.headWidth, 1.32);
  assert.equal(pet.skin.bodyLengthScale, 1.6);
  assert.equal(pet.skin.tailLengthScale, 0.6);
  assert.equal(pet.skin.legLengthScale, 1.2);
  assert.equal(pet.skin.snoutLength, 0);
});

test('kspet: 8 位 hex 转成 rgba，非法颜色被丢弃', () => {
  assert.equal(normalizeColor('#11223380'), 'rgba(17, 34, 51, 0.5)');
  assert.equal(normalizeColor('#abc'), '#abc');
  assert.equal(normalizeColor('hsl(10 20% 30%)'), undefined);
  const pet = parseKspet(
    JSON.stringify({ format: 'kspet', version: 1, skin: { ...baseSkin, whiskerColor: '#FFFFFF80', noseColor: 'blue' } }),
  );
  assert.equal(pet.skin.whiskerColor, 'rgba(255, 255, 255, 0.5)');
  assert.equal(pet.skin.noseColor, undefined);
});

test('kspet: 饰品去重、限 8 个、锚点与缩放 clamp', () => {
  const accessories = Array.from({ length: 12 }, (_, i) => ({
    id: `acc-${i}`,
    anchor: i === 0 ? 'bogus' : 'neck',
    offsetX: ACCESSORY_OFFSET_LIMIT + 999,
    scale: 99,
    rotation: -999,
  }));
  accessories.push({ id: 'acc-0', anchor: 'face', offsetX: 0, scale: 1, rotation: 0 });
  const pet = parseKspet(JSON.stringify({ format: 'kspet', version: 1, skin: baseSkin, accessories }));
  assert.equal(pet.accessories.length, 8);
  assert.equal(pet.accessories[0].anchor, 'headTop');
  assert.equal(pet.accessories[0].offsetX, ACCESSORY_OFFSET_LIMIT);
  assert.equal(pet.accessories[0].scale, 4);
  assert.equal(pet.accessories[0].rotation, -180);
  assert.equal(new Set(pet.accessories.map((a) => a.id)).size, 8);
});

test('kspet: id 净化与冲突后缀', () => {
  assert.equal(sanitizeCatId('我的猫'), 'custom-cat');
  assert.equal(sanitizeCatId('Custom Cat!!'), 'custom-cat');
  assert.equal(sanitizeCatId(''), 'custom-cat');
  assert.equal(sanitizeCatId('a'.repeat(40)).length, 36);
  assert.equal(uniqueCatId('kuro-orange', []), 'kuro-orange');
  assert.equal(uniqueCatId('kuro-orange', ['kuro-orange']), 'kuro-orange-2');
  assert.equal(uniqueCatId('kuro-orange', ['kuro-orange', 'kuro-orange-2']), 'kuro-orange-3');
});

test('kspet: 部位贴图与选项往返保留，非法贴图被丢弃', () => {
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const pet = buildKspet({
    name: '手绘猫',
    skin: baseSkin,
    partTextures: {
      head: png,
      body: `data:image/png;base64,${png}`,
      tail: 'not-a-png',
      nope: png,
    },
    partTextureOptions: { hideDefaultNose: true, hideDefaultMouth: false },
  });
  assert.deepEqual(Object.keys(pet.partTextures).sort(), ['body', 'head']);
  assert.equal(pet.partTextures.head, png);
  assert.equal(pet.partTextures.body, png);
  assert.deepEqual(pet.partTextureOptions, { hideDefaultNose: true });

  const back = parseKspet(serializeKspet(pet));
  assert.equal(back.partTextures.head, png);
  assert.equal(back.partTextureOptions.hideDefaultNose, true);
});

test('kspet: 序列化体积上限', () => {
  const spots = Array.from({ length: 64 }, () => ({
    part: 'body',
    x: 1.23456,
    y: 2.34567,
    rx: 12.345,
    ry: 23.456,
    rotation: 45.678,
    color: '#AABBCC',
    opacity: 0.9,
  }));
  const pet = buildKspet({ name: '大花猫', skin: { ...baseSkin, spots } });
  assert.ok(serializeKspet(pet).length < KSPET_MAX_BYTES);
});

test('预设：121 条全部可以打包并通过校验', () => {
  assert.equal(WORKSHOP_PRESETS.length, 121);
  const ids = new Set();
  for (const preset of WORKSHOP_PRESETS) {
    assert.ok(preset.title.length > 0, `${preset.slug} 缺标题`);
    assert.ok(preset.author.length > 0, `${preset.slug} 缺作者`);
    assert.ok(/^#[0-9a-f]{6}$/i.test(preset.skin.furColor), `${preset.slug} furColor 非法`);
    assert.ok(/^(#([0-9a-f]{3}|[0-9a-f]{6})|rgba?\()/i.test(preset.skin.eyeColorTop), `${preset.slug} 瞳色非法`);
    assert.ok(preset.id.length <= 36, `${preset.slug} id 过长`);
    assert.ok(!ids.has(preset.id), `${preset.slug} id 重复`);
    ids.add(preset.id);
    const pet = buildKspet({ name: preset.title, author: preset.author, skin: preset.skin });
    const back = parseKspet(serializeKspet(pet));
    assert.equal(back.skin.id, preset.id);
  }
});

test('预设：近似标记比例合理', () => {
  const approx = WORKSHOP_PRESETS.filter((p) => p.approx).length;
  assert.ok(approx > 60 && approx < 121, `approx 数量异常：${approx}`);
});

test('kspet: 随包键鼠主题落成本机可解析的 id', () => {
  // 内置主题：原样使用，带不带 look 都一样
  assert.equal(adoptImportedDeskSkin({ id: 'olivia' })?.id, 'olivia');
  assert.equal(adoptImportedDeskSkin({ id: 'classic', look: { key: '#ffffff' } })?.id, 'classic');
  // 未知 id 又没 look：不写设置，避免留下解析不了的死 id
  assert.equal(adoptImportedDeskSkin({ id: 'custom-abc-def' }), undefined);
  assert.equal(adoptImportedDeskSkin(null), undefined);

  const adopted = adoptImportedDeskSkin({
    id: 'custom-m1x2y3-abcde',
    name: '我的配色',
    look: { key: '#112233', accent: '#ff8800', matMotif: 'dots' },
  });
  assert.ok(adopted);
  assert.equal(adopted.id, 'custom-m1x2y3-abcde');
  assert.ok(isDeskSkinId(adopted.id));

  // 来源 id 形状不合规（手改文件/旧版本）时换成本机生成的 custom- id
  const renamed = adoptImportedDeskSkin({ id: 'Bad Id/../x', look: { key: '#112233' } });
  assert.ok(renamed && /^custom-[a-z0-9-]+$/.test(renamed.id));
  assert.ok(isDeskSkinId(renamed.id));
});

test('kspet: 删除最后一只猫后键鼠主题不再被引用', () => {
  const previous = globalThis.localStorage;
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => void store.set(key, String(value)),
    removeItem: (key) => void store.delete(key),
    clear: () => store.clear(),
    key: (index) => [...store.keys()][index] ?? null,
    get length() {
      return store.size;
    },
  };
  try {
    setCatDeskSkin('cat-a', 'custom-demo');
    setCatDeskSkin('cat-b', 'custom-demo');
    assert.equal(isCatDeskSkinLinked('custom-demo'), true);
    assert.equal(removeCatDeskSkin('cat-a'), 'custom-demo');
    assert.equal(isCatDeskSkinLinked('custom-demo'), true);
    assert.equal(removeCatDeskSkin('cat-b'), 'custom-demo');
    assert.equal(isCatDeskSkinLinked('custom-demo'), false);
    assert.equal(removeCatDeskSkin('cat-b'), undefined);
  } finally {
    if (previous === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previous;
  }
});
