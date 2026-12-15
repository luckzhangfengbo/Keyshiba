import type { CatPattern } from '../catSkins';

/**
 * CLIP 零样本打分：图像嵌入 × 预计算文本嵌入 → 每组 softmax 分布。
 * 纯函数，Node 可测（worker 与 scripts/cat-detect-smoke.mjs 共用）。
 */

export function softmax(values: number[]): number[] {
  const max = Math.max(...values);
  const exps = values.map((v) => Math.exp(v - max));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((e) => e / sum);
}

/**
 * @param imageVec    归一化的图像嵌入
 * @param textVecs    与 LABEL_GROUPS 展开顺序一致的归一化文本嵌入
 * @param labelOffset 该组在 textVecs 中的起始下标
 * @param labelCount  该组标签行数（含 ENSEMBLE 两条）
 * @param perLabel    每个逻辑标签占几行（ENSEMBLE = 2）
 */
export function groupScores(
  imageVec: Float32Array,
  textVecs: Float32Array[],
  labelOffset: number,
  labelCount: number,
  perLabel: number,
): number[] {
  const sims: number[] = [];
  for (let i = 0; i < labelCount; i++) {
    const vec = textVecs[labelOffset + i];
    let dot = 0;
    for (let k = 0; k < imageVec.length; k++) dot += imageVec[k] * vec[k];
    sims.push(dot * 100);
  }
  const probs = softmax(sims);
  const merged: number[] = [];
  for (let i = 0; i < labelCount; i += perLabel) {
    let acc = 0;
    for (let k = 0; k < perLabel; k++) acc += probs[i + k];
    merged.push(acc / perLabel);
  }
  const sum = merged.reduce((a, b) => a + b, 0) || 1;
  return merged.map((v) => v / sum);
}

export function argmax(values: number[]): number {
  let best = 0;
  for (let i = 1; i < values.length; i++) if (values[i] > values[best]) best = i;
  return best;
}

/** 花纹组逻辑下标 → CatPattern（与 labels.ts 的 pattern 组顺序一致）。 */
export const PATTERN_ORDER: readonly CatPattern[] = ['solid', 'tabby', 'calico', 'tuxedo', 'bicolor', 'siamese'];

export function patternFromScores(scores: number[]): { pattern: CatPattern; confidence: number } {
  const idx = argmax(scores);
  return { pattern: PATTERN_ORDER[idx] ?? 'solid', confidence: scores[idx] };
}
