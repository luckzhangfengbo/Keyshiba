/// <reference lib="webworker" />
import type { CatDetectWorkerIn, CatDetectWorkerOut, CatPalette } from './types';
import { applyModelHost, CAT_DETECT_MODEL_ID, CAT_DETECT_MODEL_REVISION, HOST_COUNT } from './modelSource';
import { LABEL_GROUPS } from './labels';
import { CAT_BREEDS } from './catBreeds';
import { TEXT_EMBEDDINGS } from './clipTextEmbeddings';
import { analyzePalette } from './palette';
import { argmax, groupScores, patternFromScores } from './score';
import type { CatDetectResult } from './types';

/**
 * 猫照检测 Worker：CLIP 视觉塔 + 调色板分析，全程在后台线程跑。
 *
 * transformers.js 是懒加载的动态 import —— 只有真正用猫照功能才会下载这坨代码与模型。
 * 文本塔嵌入预计算在 clipTextEmbeddings.ts；若标签或模型版本对不上，自动回落下载文本塔。
 */

type ProgressFn = (stage: 'model' | 'vision', message?: string, loaded?: number, total?: number) => void;

function post(message: CatDetectWorkerOut): void {
  (self as unknown as Worker).postMessage(message);
}

interface TransformersModule {
  env: Record<string, unknown>;
  AutoProcessor: { from_pretrained(id: string, opts?: Record<string, unknown>): Promise<ProcessorLike> };
  RawImage: new (data: Uint8Array | Uint8ClampedArray, width: number, height: number, channels: number) => RawImageLike;
  CLIPVisionModelWithProjection: { from_pretrained(id: string, opts?: Record<string, unknown>): Promise<ModelLike> };
  AutoTokenizer?: { from_pretrained(id: string, opts?: Record<string, unknown>): Promise<TokenizerLike> };
  CLIPTextModelWithProjection?: { from_pretrained(id: string, opts?: Record<string, unknown>): Promise<ModelLike> };
}

interface RawImageLike {
  data: Uint8Array | Uint8ClampedArray;
  width: number;
  height: number;
  channels: number;
}

interface ProcessorLike {
  (image: RawImageLike): Promise<{ pixel_values: unknown }>;
}

interface TokenizerLike {
  (texts: string[], opts?: Record<string, unknown>): Promise<unknown>;
}

interface ModelLike {
  (inputs: unknown): Promise<{ image_embeds?: { data: Float32Array }; text_embeds?: { data: Float32Array } }>;
}

interface VisionBundle {
  module: TransformersModule;
  processor: ProcessorLike;
  vision: ModelLike;
}

let transformersPromise: Promise<TransformersModule> | null = null;
let visionBundlePromise: Promise<VisionBundle> | null = null;
let hostIndex = 0;

async function loadTransformers(): Promise<TransformersModule> {
  if (!transformersPromise) {
    transformersPromise = import('@huggingface/transformers') as unknown as Promise<TransformersModule>;
  }
  return transformersPromise;
}

async function loadVisionBundle(onProgress: ProgressFn): Promise<VisionBundle> {
  const bundlePromise = (async (): Promise<VisionBundle> => {
    const mod = await loadTransformers();
    applyModelHost(mod.env, hostIndex);
    const progress_callback = (info: { status?: string; progress?: number; loaded?: number; total?: number; file?: string }) => {
      if (info?.status === 'progress' && typeof info.total === 'number' && info.total > 0) {
        onProgress('model', info.file, info.loaded, info.total);
      }
    };
    const processor = await mod.AutoProcessor.from_pretrained(CAT_DETECT_MODEL_ID, { progress_callback });
    const vision = await mod.CLIPVisionModelWithProjection.from_pretrained(CAT_DETECT_MODEL_ID, {
      dtype: 'q8',
      progress_callback,
    });
    return { module: mod, processor, vision };
  })();
  visionBundlePromise = bundlePromise;
  // 加载失败时清掉缓存 promise，允许下次（可能换了源）重试。
  bundlePromise.catch(() => {
    if (visionBundlePromise === bundlePromise) visionBundlePromise = null;
  });
  return bundlePromise;
}

/** 预计算文本嵌入是否与当前标签集/模型版本匹配。 */
function embeddingsUsable(): boolean {
  return (
    TEXT_EMBEDDINGS.meta.modelId === CAT_DETECT_MODEL_ID &&
    TEXT_EMBEDDINGS.meta.revision === CAT_DETECT_MODEL_REVISION &&
    TEXT_EMBEDDINGS.meta.labelCount === LABEL_GROUPS.reduce((acc, g) => acc + g.labels.length, 0)
  );
}

async function computeTextEmbeddings(mod: TransformersModule): Promise<Float32Array[]> {
  const tokenizer = await mod.AutoTokenizer!.from_pretrained(CAT_DETECT_MODEL_ID);
  const textModel = await mod.CLIPTextModelWithProjection!.from_pretrained(CAT_DETECT_MODEL_ID, { dtype: 'q8' });
  const allLabels = LABEL_GROUPS.flatMap((g) => g.labels);
  const inputs = await tokenizer(allLabels, { padding: 'max_length', max_length: 77, truncation: true });
  const out = await textModel(inputs);
  const raw = out.text_embeds!.data;
  const dim = raw.length / allLabels.length;
  const vectors: Float32Array[] = [];
  for (let i = 0; i < allLabels.length; i++) {
    const slice = raw.subarray(i * dim, (i + 1) * dim);
    let norm = 0;
    for (let k = 0; k < slice.length; k++) norm += slice[k] * slice[k];
    norm = Math.sqrt(norm) || 1;
    const normalized = new Float32Array(slice.length);
    for (let k = 0; k < slice.length; k++) normalized[k] = slice[k] / norm;
    vectors.push(normalized);
  }
  return vectors;
}

/** 品种组标签顺序与 CAT_BREEDS 一致（labels.ts 同源生成），每条品种占 ENSEMBLE 两行。 */
const BREED_KEYS: string[] = CAT_BREEDS.map((b) => b.key);

async function detect(start: Extract<CatDetectWorkerIn, { type: 'start' }>): Promise<CatDetectResult> {
  const onProgress: ProgressFn = (stage, message, loaded, total) => {
    post({ type: 'progress', jobId: start.jobId, stage, message, loaded, total });
  };

  let bundle: VisionBundle;
  try {
    bundle = await loadVisionBundle(onProgress);
  } catch (error) {
    // 换下一个托管源重试一次
    hostIndex += 1;
    if (hostIndex < HOST_COUNT) {
      try {
        bundle = await loadVisionBundle(onProgress);
      } catch (retryError) {
        throw Object.assign(new Error(`模型加载失败：${String(retryError)}`), { code: 'model-load' as const });
      }
    } else {
      throw Object.assign(new Error(`模型加载失败：${String(error)}`), { code: 'model-load' as const });
    }
  }

  onProgress('vision');
  const { module, processor, vision } = bundle;
  const image = new module.RawImage(start.data, start.width, start.height, 4);
  const inputs = await processor(image);
  const out = await vision(inputs);
  const rawEmbed = out.image_embeds?.data;
  if (!rawEmbed || !rawEmbed.length) {
    throw Object.assign(new Error('视觉模型没有返回嵌入'), { code: 'unsupported' as const });
  }
  const dim = rawEmbed.length; // batch = 1
  const imageVec = new Float32Array(dim);
  let norm = 0;
  for (let k = 0; k < dim; k++) norm += rawEmbed[k] * rawEmbed[k];
  norm = Math.sqrt(norm) || 1;
  for (let k = 0; k < dim; k++) imageVec[k] = rawEmbed[k] / norm;

  const textVecs = embeddingsUsable() ? TEXT_EMBEDDINGS.vectors.map((v) => Float32Array.from(v)) : await computeTextEmbeddings(module);

  // 逐组取分布
  let offset = 0;
  const take = (groupId: 'gate' | 'pattern' | 'breed' | 'ears'): number[] => {
    const group = LABEL_GROUPS.find((g) => g.id === groupId)!;
    const scores = groupScores(imageVec, textVecs, offset, group.labels.length, 2);
    offset += group.labels.length;
    return scores;
  };

  const gate = take('gate');
  const pattern = take('pattern');
  const breed = take('breed');
  const ears = take('ears');

  post({ type: 'progress', jobId: start.jobId, stage: 'palette' });
  const { palette } = analyzePalette({ data: start.data, width: start.width, height: start.height });

  const breedRanking = breed
    .map((confidence, idx) => ({ key: BREED_KEYS[idx] ?? 'domestic-shorthair', confidence }))
    .sort((a, b) => b.confidence - a.confidence);

  const { pattern: catPattern } = patternFromScores(pattern);
  const earIdx = argmax(ears);

  return {
    isCat: gate[0],
    breed: {
      top: breedRanking[0],
      alternatives: breedRanking.slice(1, 4),
      uncertain: breedRanking[0].confidence < 0.35,
    },
    pattern: catPattern,
    patternConfidence: Math.max(...pattern),
    ears: earIdx === 1 ? 'folded' : earIdx === 2 ? 'large' : 'normal',
    palette: palette as CatPalette,
  };
}

self.onmessage = async (event: MessageEvent<CatDetectWorkerIn>) => {
  const msg = event.data;
  if (msg.type !== 'start') return;
  try {
    const result = await detect(msg);
    post({ type: 'done', jobId: msg.jobId, result });
  } catch (error) {
    const code = (error as { code?: string })?.code;
    post({
      type: 'error',
      jobId: msg.jobId,
      code: code === 'model-load' || code === 'unsupported' ? code : 'bad-image',
      message: error instanceof Error ? error.message : String(error),
    });
  }
};
