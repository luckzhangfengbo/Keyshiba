import type { CatTailShape } from './catSkins';

export interface TailOffsetPoint {
  x: number;
  y: number;
}

export interface TailRestOffsets {
  /** First control point offset from the hip anchor. */
  cp1: TailOffsetPoint;
  /** Second control point offset from the hip anchor. */
  cp2: TailOffsetPoint;
  /** Tail tip offset from the hip anchor. */
  end: TailOffsetPoint;
  /** Stroke width in logical px. */
  width: number;
  /** How far the tail can stretch onto the keys (0..1). Short tails reach less. */
  reach: number;
  /** Tail-tip pom-pom radius in logical px, 0 means none. */
  pom: number;
}

const BASE: TailRestOffsets = {
  cp1: { x: 34, y: 4 },
  cp2: { x: 38, y: -34 },
  end: { x: 70, y: -35 },
  width: 16,
  reach: 1,
  pom: 0,
};

const SHAPES: Record<CatTailShape, TailRestOffsets> = {
  default: BASE,
  plume: {
    cp1: { x: 38, y: 2 },
    cp2: { x: 48, y: -40 },
    end: { x: 82, y: -42 },
    width: 22,
    reach: 1,
    pom: 13,
  },
  curl: {
    cp1: { x: 34, y: -8 },
    cp2: { x: 62, y: -44 },
    end: { x: 44, y: -18 },
    width: 16,
    reach: 1,
    pom: 0,
  },
  stub: {
    cp1: { x: 16, y: 2 },
    cp2: { x: 20, y: -16 },
    end: { x: 28, y: -14 },
    width: 19,
    reach: 0.35,
    pom: 0,
  },
};

/** Clamp a raw tail length scale into the range allowed for a given shape. */
export function clampTailLengthScale(shape: CatTailShape, lengthScale: number): number {
  const hi = shape === 'stub' ? 0.75 : 1.4;
  const lo = 0.6;
  const v = Number.isFinite(lengthScale) ? lengthScale : 1;
  return Math.max(lo, Math.min(hi, v));
}

/** Resting tail geometry for a shape, scaled by tailLengthScale. */
export function tailRestOffsets(shape: CatTailShape, lengthScale: number): TailRestOffsets {
  const src = SHAPES[shape] ?? BASE;
  const k = clampTailLengthScale(shape, lengthScale);
  return {
    cp1: { x: src.cp1.x * k, y: src.cp1.y * k },
    cp2: { x: src.cp2.x * k, y: src.cp2.y * k },
    end: { x: src.end.x * k, y: src.end.y * k },
    width: src.width,
    reach: src.reach,
    pom: src.pom,
  };
}
