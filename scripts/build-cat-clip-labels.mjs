/**
 * 生成 src/catDetect/clipTextEmbeddings.ts —— CLIP 文本塔嵌入预计算。
 *
 * 用法：`node scripts/build-cat-clip-labels.mjs`
 * 首次运行会从魔搭/HF 下载文本塔（int8 ≈ 64MB）并缓存；标签集变化后重跑一次即可。
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const { AutoTokenizer, CLIPTextModelWithProjection, env } = await import('@huggingface/transformers');
const { LABEL_GROUPS } = await import('../src/catDetect/labels.ts');
const { CAT_DETECT_MODEL_ID, CAT_DETECT_MODEL_REVISION } = await import('../src/catDetect/modelSource.ts');

// 国内网络可设 MODELScope 优先：node scripts/build-cat-clip-labels.mjs --modelscope
if (process.argv.includes('--modelscope')) {
  env.remoteHost = 'https://www.modelscope.cn';
  env.remotePathTemplate = 'models/{model}/resolve/master/';
}
env.allowLocalModels = false;

const allLabels = LABEL_GROUPS.flatMap((g) => g.labels);
console.log(`模型: ${CAT_DETECT_MODEL_ID}@${CAT_DETECT_MODEL_REVISION}`);
console.log(`标签行数: ${allLabels.length}`);

console.log('加载 tokenizer …');
const tokenizer = await AutoTokenizer.from_pretrained(CAT_DETECT_MODEL_ID, {
  revision: CAT_DETECT_MODEL_REVISION,
});
console.log('加载文本塔 …');
const textModel = await CLIPTextModelWithProjection.from_pretrained(CAT_DETECT_MODEL_ID, {
  revision: CAT_DETECT_MODEL_REVISION,
  dtype: 'q8',
});

console.log('计算文本嵌入 …');
const inputs = await tokenizer(allLabels, { padding: 'max_length', max_length: 77, truncation: true });
const out = await textModel(inputs);
const raw = out.text_embeds.data;
const dim = raw.length / allLabels.length;
if (!Number.isInteger(dim) || dim < 1) throw new Error(`嵌入维度异常: ${raw.length} / ${allLabels.length}`);

const round = (v) => Math.round(v * 10000) / 10000;
const vectors = [];
for (let i = 0; i < allLabels.length; i++) {
  const slice = raw.subarray(i * dim, (i + 1) * dim);
  let norm = 0;
  for (const v of slice) norm += v * v;
  norm = Math.sqrt(norm) || 1;
  vectors.push(Array.from(slice, (v) => round(v / norm)));
}

const generated = `/**
 * 由 scripts/build-cat-clip-labels.mjs 生成 —— 请勿手改。
 * 生成方式：\`node scripts/build-cat-clip-labels.mjs\`
 *
 * CLIP 文本塔嵌入预计算：标签集固定（labels.ts），构建期算好归一化嵌入，
 * 运行时只下载视觉塔（int8 ≈ 85MB），不再下载 43MB 的文本塔。
 * 标签或模型版本变化后 meta 不匹配，worker 会自动回落现场计算文本嵌入。
 */

export interface ClipTextEmbeddings {
  meta: {
    modelId: string;
    revision: string;
    labelCount: number;
    dim: number;
    generatedAt: string;
  };
  /** 与 labels.ts 的 LABEL_GROUPS 展开顺序一致的归一化文本嵌入（${dim} 维）。 */
  vectors: number[][];
}

export const TEXT_EMBEDDINGS: ClipTextEmbeddings = {
  meta: {
    modelId: ${JSON.stringify(CAT_DETECT_MODEL_ID)},
    revision: ${JSON.stringify(CAT_DETECT_MODEL_REVISION)},
    labelCount: ${allLabels.length},
    dim: ${dim},
    generatedAt: ${JSON.stringify(new Date().toISOString())},
  },
  vectors: ${JSON.stringify(vectors)},
};
`;

const target = path.join(root, 'src', 'catDetect', 'clipTextEmbeddings.ts');
writeFileSync(target, generated, 'utf8');
console.log(`已写入 ${target}（${(generated.length / 1024).toFixed(0)} KB，${dim} 维 × ${allLabels.length} 行）`);
