/**
 * 猫照检测 Node 冒烟脚本：在 Node 里跑同一条流水线
 * （CLIP 视觉塔 → 分组 softmax → analyzePalette → buildSkinFromDetection），
 * 打印检测结果与生成的 CatSkinConfig，用于调提示词与取色阈值。
 *
 * 用法：`node scripts/cat-detect-smoke.mjs <图片路径>`
 */
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const imagePath = process.argv[2];
if (!imagePath) {
  console.error('用法：node scripts/cat-detect-smoke.mjs <图片路径>');
  process.exit(1);
}

const { AutoProcessor, CLIPVisionModelWithProjection, RawImage, env } = await import('@huggingface/transformers');
const { LABEL_GROUPS } = await import('../src/catDetect/labels.ts');
const { CAT_BREEDS } = await import('../src/catDetect/catBreeds.ts');
const { CAT_DETECT_MODEL_ID, CAT_DETECT_MODEL_REVISION } = await import('../src/catDetect/modelSource.ts');
const { groupScores, argmax, patternFromScores } = await import('../src/catDetect/score.ts');
const { analyzePalette } = await import('../src/catDetect/palette.ts');
const { buildSkinFromDetection } = await import('../src/catDetect/toSkin.ts');

if (process.argv.includes('--modelscope')) {
  env.remoteHost = 'https://www.modelscope.cn';
  env.remotePathTemplate = 'models/{model}/resolve/master/';
}
env.allowLocalModels = false;

console.log(`模型: ${CAT_DETECT_MODEL_ID}@${CAT_DETECT_MODEL_REVISION}`);
const image = await RawImage.read(imagePath);
console.log(`图片: ${image.width}x${image.height}, channels=${image.channels}`);

const processor = await AutoProcessor.from_pretrained(CAT_DETECT_MODEL_ID, { revision: CAT_DETECT_MODEL_REVISION });
const vision = await CLIPVisionModelWithProjection.from_pretrained(CAT_DETECT_MODEL_ID, {
  revision: CAT_DETECT_MODEL_REVISION,
  dtype: 'q8',
});

const imageInputs = await processor(image);
const out = await vision(imageInputs);
const raw = out.image_embeds.data;
let norm = 0;
for (const v of raw) norm += v * v;
norm = Math.sqrt(norm) || 1;
const imageVec = Float32Array.from(raw, (v) => v / norm);

// 文本嵌入：优先用预计算，否则现场算
let textVecs;
const { TEXT_EMBEDDINGS } = await import('../src/catDetect/clipTextEmbeddings.ts');
const totalLabels = LABEL_GROUPS.reduce((acc, g) => acc + g.labels.length, 0);
if (TEXT_EMBEDDINGS.meta.modelId === CAT_DETECT_MODEL_ID && TEXT_EMBEDDINGS.meta.labelCount === totalLabels) {
  textVecs = TEXT_EMBEDDINGS.vectors.map((v) => Float32Array.from(v));
  console.log('文本嵌入: 使用预计算');
} else {
  console.log('文本嵌入: 预计算不可用，现场下载文本塔 …');
  const { AutoTokenizer, CLIPTextModelWithProjection } = await import('@huggingface/transformers');
  const tokenizer = await AutoTokenizer.from_pretrained(CAT_DETECT_MODEL_ID, { revision: CAT_DETECT_MODEL_REVISION });
  const textModel = await CLIPTextModelWithProjection.from_pretrained(CAT_DETECT_MODEL_ID, {
    revision: CAT_DETECT_MODEL_REVISION,
    dtype: 'q8',
  });
  const allLabels = LABEL_GROUPS.flatMap((g) => g.labels);
  const inputs = await tokenizer(allLabels, { padding: 'max_length', max_length: 77, truncation: true });
  const tOut = await textModel(inputs);
  const tRaw = tOut.text_embeds.data;
  const dim = tRaw.length / allLabels.length;
  textVecs = [];
  for (let i = 0; i < allLabels.length; i++) {
    const slice = tRaw.subarray(i * dim, (i + 1) * dim);
    let n = 0;
    for (const v of slice) n += v * v;
    n = Math.sqrt(n) || 1;
    textVecs.push(Float32Array.from(slice, (v) => v / n));
  }
}

let offset = 0;
const take = (id) => {
  const group = LABEL_GROUPS.find((g) => g.id === id);
  const scores = groupScores(imageVec, textVecs, offset, group.labels.length, 2);
  offset += group.labels.length;
  return scores;
};

const gate = take('gate');
const patternScores = take('pattern');
const breedScores = take('breed');
const ears = take('ears');

const BREED_KEYS = CAT_BREEDS.map((b) => b.key);
const breedRanking = breedScores
  .map((confidence, idx) => ({ key: BREED_KEYS[idx] ?? 'domestic-shorthair', confidence }))
  .sort((a, b) => b.confidence - a.confidence);

const { pattern, confidence: patternConfidence } = patternFromScores(patternScores);
const earIdx = argmax(ears);

const { palette } = analyzePalette({ data: image.data, width: image.width, height: image.height });

const result = {
  isCat: gate[0],
  breed: {
    top: breedRanking[0],
    alternatives: breedRanking.slice(1, 4),
    uncertain: breedRanking[0].confidence < 0.35,
  },
  pattern,
  patternConfidence,
  ears: earIdx === 1 ? 'folded' : earIdx === 2 ? 'large' : 'normal',
  palette,
};

console.log('\n=== 检测结果 ===');
console.log(JSON.stringify(result, null, 2));

const skin = buildSkinFromDetection(result, { name: '冒烟测试猫' });
console.log('\n=== 生成 CatSkinConfig ===');
console.log(JSON.stringify(skin, null, 2));
