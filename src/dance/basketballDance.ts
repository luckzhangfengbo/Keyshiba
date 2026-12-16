/**
 * Basketball dance track sampled from DesktopDance's captured dribbling routine
 * (see the `source` field in basketballMotion.json).
 *
 * The track is one 16.8 s loop captured at 25 fps. Every joint is expressed in a fixed
 * frame: origin at the dancer's stance centre on the floor, +x to the viewer's right,
 * +y up, in "body heights" (neck-to-ankle). That keeps each joint's true path relative
 * to the floor, so the cat can reproduce the whole body 1:1, legs included.
 */
import track from './basketballMotion.json';

export interface BasketballDanceSample {
  /** > 0 once the dancer has turned their back to the camera. */
  face: number;
  /** Hip vertical velocity, body heights per second (+ = rising). */
  rise: number;
  /** Neck offset relative to the hip centre (+ = leaning to screen right). */
  lean: number;
  headYaw: number;
  headPitch: number;
  hipL: Point;
  kneeL: Point;
  ankleL: Point;
  hipR: Point;
  kneeR: Point;
  ankleR: Point;
  wriL: Point;
  wriR: Point;
  ball: Point;
}

export interface Point {
  x: number;
  y: number;
}

type Pair = [number, number];

interface MotionTrack {
  fps: number;
  frames: number;
  duration: number;
  face: number[];
  vy: number[];
  lean: number[];
  headYaw: number[];
  headPitch: number[];
  hipL: Pair[];
  kneeL: Pair[];
  ankleL: Pair[];
  hipR: Pair[];
  kneeR: Pair[];
  ankleR: Pair[];
  wriL: Pair[];
  wriR: Pair[];
  ball: Pair[];
}

const data = track as unknown as MotionTrack;
const FRAME_COUNT = data.frames;
const LAST_FRAME = Math.max(0, FRAME_COUNT - 1);

export const BASKETBALL_DANCE_DURATION = data.duration;

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

function sampleScalar(arr: number[], frame: number): number {
  const i0 = Math.min(Math.floor(frame), LAST_FRAME);
  const i1 = Math.min(i0 + 1, LAST_FRAME);
  return lerp(arr[i0], arr[i1], frame - i0);
}

function samplePair(arr: Pair[], frame: number, out: Point): void {
  const i0 = Math.min(Math.floor(frame), LAST_FRAME);
  const i1 = Math.min(i0 + 1, LAST_FRAME);
  const t = frame - i0;
  out.x = lerp(arr[i0][0], arr[i1][0], t);
  out.y = lerp(arr[i0][1], arr[i1][1], t);
}

const scratch: BasketballDanceSample = {
  face: 0,
  rise: 0,
  lean: 0,
  headYaw: 0,
  headPitch: 0,
  hipL: { x: 0, y: 0 },
  kneeL: { x: 0, y: 0 },
  ankleL: { x: 0, y: 0 },
  hipR: { x: 0, y: 0 },
  kneeR: { x: 0, y: 0 },
  ankleR: { x: 0, y: 0 },
  wriL: { x: 0, y: 0 },
  wriR: { x: 0, y: 0 },
  ball: { x: 0, y: 0 },
};

/** Sample the loop at `timeSec` (wraps around). The returned object is reused between calls. */
export function sampleBasketballDance(timeSec: number): BasketballDanceSample {
  if (!Number.isFinite(timeSec) || FRAME_COUNT < 2) return scratch;
  const loop = ((timeSec % data.duration) + data.duration) % data.duration;
  const frame = loop * data.fps;
  scratch.face = sampleScalar(data.face, frame);
  scratch.rise = sampleScalar(data.vy, frame);
  scratch.lean = sampleScalar(data.lean, frame);
  scratch.headYaw = sampleScalar(data.headYaw, frame);
  scratch.headPitch = sampleScalar(data.headPitch, frame);
  samplePair(data.hipL, frame, scratch.hipL);
  samplePair(data.kneeL, frame, scratch.kneeL);
  samplePair(data.ankleL, frame, scratch.ankleL);
  samplePair(data.hipR, frame, scratch.hipR);
  samplePair(data.kneeR, frame, scratch.kneeR);
  samplePair(data.ankleR, frame, scratch.ankleR);
  samplePair(data.wriL, frame, scratch.wriL);
  samplePair(data.wriR, frame, scratch.wriR);
  samplePair(data.ball, frame, scratch.ball);
  return scratch;
}

/** DesktopDance scales the routine by song tempo: 100 BPM = normal speed, clamped to 0.75x–1.4x. */
export function basketballDanceSpeedForBpm(bpm: number | null | undefined): number {
  if (!bpm || !Number.isFinite(bpm) || bpm <= 0) return 1;
  return Math.min(1.4, Math.max(0.75, bpm / 100));
}
