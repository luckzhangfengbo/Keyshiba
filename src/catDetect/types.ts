import type { CatPattern } from '../catSkins';

/** 调色板分析结果：全部为白平衡校正后的 #rrggbb。 */
export interface CatPalette {
  /** 主毛色（画面中占比最高的非白色簇）。 */
  fur: string;
  /** 次毛色（与主色差异明显的第二大簇，可能为 null）。 */
  secondary: string | null;
  /** 白色/奶白占比（0-1），null 表示没有可信的白色簇。 */
  white: string | null;
  whiteRatio: number;
  /** 瞳色（高饱和且远离毛色的簇，取不到为 null）。 */
  eye: string | null;
  /** 深色重点色（暹罗/重点色/深色斑块用，取不到为 null）。 */
  point: string | null;
  /** 前 5 主色色板（供结果面板展示与人工改选）。 */
  swatches: string[];
  /** 纯算法启发式花纹（模型不可用时的兜底）。 */
  heuristicPattern: CatPattern;
}

export interface BreedScore {
  key: string;
  confidence: number;
}

export interface CatDetectResult {
  /** 「是猫」的置信度（0-1），低于阈值视为没找到猫。 */
  isCat: number;
  breed: {
    top: BreedScore;
    alternatives: BreedScore[];
    /** 模型不太确定（低于置信阈值）时为 true。 */
    uncertain: boolean;
  };
  pattern: CatPattern | null;
  patternConfidence: number;
  ears: 'normal' | 'folded' | 'large';
  palette: CatPalette;
}

// ---- 主线程 <-> Worker 消息 ----

export interface CatDetectStartMessage {
  type: 'start';
  jobId: number;
  /** RGBA 像素（可转移的 ArrayBuffer 视图）。 */
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export type CatDetectWorkerIn = CatDetectStartMessage;

export type CatDetectProgressStage = 'model' | 'vision' | 'palette';

export interface CatDetectProgressMessage {
  type: 'progress';
  jobId: number;
  stage: CatDetectProgressStage;
  message?: string;
  loaded?: number;
  total?: number;
}

export interface CatDetectDoneMessage {
  type: 'done';
  jobId: number;
  result: CatDetectResult;
}

export type CatDetectErrorCode = 'no-cat' | 'model-load' | 'bad-image' | 'unsupported';

export interface CatDetectErrorMessage {
  type: 'error';
  jobId: number;
  code: CatDetectErrorCode;
  message: string;
}

export type CatDetectWorkerOut = CatDetectProgressMessage | CatDetectDoneMessage | CatDetectErrorMessage;
