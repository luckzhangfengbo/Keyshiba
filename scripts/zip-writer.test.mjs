import assert from 'node:assert/strict';
import test from 'node:test';

import { createZip, crc32 } from '../src/zipWriter.ts';
import { buildSubmissionPack, readmeText } from '../src/workshopPack.ts';

const decoder = new TextDecoder();

/** 只认 store 方法的读取器，用来确认偏移/长度写对了。 */
function readZip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocd = bytes.length - 22;
  assert.equal(view.getUint32(eocd, true), 0x06054b50, 'EOCD 签名');
  const count = view.getUint16(eocd + 10, true);
  const cdOffset = view.getUint32(eocd + 16, true);
  const entries = [];
  let cursor = cdOffset;
  for (let i = 0; i < count; i += 1) {
    assert.equal(view.getUint32(cursor, true), 0x02014b50, '中央目录签名');
    const size = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLen));
    const localNameLen = view.getUint16(localOffset + 26, true);
    const start = localOffset + 30 + localNameLen;
    entries.push({ name, text: decoder.decode(bytes.subarray(start, start + size)) });
    cursor += 46 + nameLen;
  }
  return entries;
}

test('zip: crc32 与标准值一致', () => {
  assert.equal(crc32(new TextEncoder().encode('hello')), 0x3610a686);
  assert.equal(crc32(new Uint8Array()), 0);
});

test('zip: 多文件往返，文件名与内容都对得上', () => {
  const zip = createZip(
    [
      { name: 'a.txt', data: new TextEncoder().encode('hi') },
      { name: '目录/b.json', data: new TextEncoder().encode('{"k":1}') },
    ],
    new Date(2026, 0, 2, 3, 4, 6),
  );
  const entries = readZip(zip);
  assert.deepEqual(
    entries.map((entry) => entry.name),
    ['a.txt', '目录/b.json'],
  );
  assert.equal(entries[0].text, 'hi');
  assert.equal(entries[1].text, '{"k":1}');
});

test('pack: 元信息、kspet 与预览图都进包', () => {
  const zip = buildSubmissionPack({
    title: '橙子猫',
    author: '测试员',
    kspet: '{"format":"kspet"}',
    tags: ['橘白猫', '圆脸'],
    deskSkin: 'abyss',
    accessories: 2,
    customAccessories: 1,
    previewDataUrl: 'data:image/png;base64,aGVsbG8=',
    createdAt: new Date('2026-01-02T03:04:05.000Z'),
  });
  assert.equal(zip.fileName, '橙子猫-submission.zip');
  const entries = readZip(zip.zip);
  assert.deepEqual(
    entries.map((entry) => entry.name).sort(),
    ['README.txt', 'meta.json', 'preview.png', '橙子猫.kspet'].sort(),
  );
  const meta = JSON.parse(entries.find((entry) => entry.name === 'meta.json').text);
  assert.equal(meta.format, 'keyshiba-submission');
  assert.equal(meta.title, '橙子猫');
  assert.equal(meta.customAccessories, 1);
  assert.ok(meta.files.includes('preview.png'));
  assert.equal(entries.find((entry) => entry.name === 'preview.png').text, 'hello');
});

test('pack: 没有预览图时不塞空文件；README 双语', () => {
  const pack = buildSubmissionPack({
    title: '   ',
    author: '',
    kspet: '{}',
    tags: [],
    deskSkin: 'classic',
    accessories: 0,
    customAccessories: 0,
  });
  assert.equal(pack.fileName, 'my-cat-submission.zip');
  assert.equal(pack.meta.author, '匿名铲屎官');
  assert.deepEqual(pack.meta.files, ['my-cat.kspet', 'meta.json', 'README.txt']);
  assert.match(readmeText(pack.meta, 'zh'), /匿名铲屎官/);
  assert.match(readmeText(pack.meta, 'en'), /anonymous/);
});

test('pack: 传入简介时 meta.json 与 pack.meta 都带上它', () => {
  const description = '一只爱敲键盘的柴犬猫';
  const pack = buildSubmissionPack({
    title: '简介猫',
    author: '测试员',
    description,
    kspet: '{"format":"kspet"}',
    tags: [],
    deskSkin: 'classic',
    accessories: 0,
    customAccessories: 0,
  });
  const metaEntry = readZip(pack.zip).find((entry) => entry.name === 'meta.json');
  assert.equal(JSON.parse(metaEntry.text).description, description);
  assert.equal(pack.meta.description, description);
  assert.match(readmeText(pack.meta, 'zh'), new RegExp(`简介：${description}`));
  assert.match(readmeText(pack.meta, 'en'), new RegExp(`Description: ${description}`));
});
