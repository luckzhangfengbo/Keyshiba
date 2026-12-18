import * as THREE from 'three';
import {
  isLightColor,
  resolveCatContour,
  type CatContourResolved,
  type CatEarShape,
  type CatSkinConfig,
  type CatSticker,
  type CatTailShape,
} from './catSkins';
import { formatBubbleForVk, type KeyboardLayoutId, type KeySpec } from './keyboardLayout';
import { STICKER_BASE_SIZE, ensureStickerPngs, stickerImageElement, stickerVisual } from './accessoryArt';
import type { PadPoint } from './trackpad';
import type { CatHitZone, PartTextureState, PeekEdge } from './catEngine';
import { decodePartTextures } from './catEngine';
import { DEFAULT_TAIL_KEY_IDS, type KeyboardOrientation, type TailKeyMode } from './tailKeyTypes';
import type { PetInteractionEvent, PetTapZone } from './petInteraction';
import { catAudio, sampleTailYowlMouth } from './audio';
import { debugLog } from './debugLog';
import { CastHandover, disposeSharedActorLayer } from './siameseHandover';
import {
  castContact,
  dogHandoverDuration,
  isCastSkin,
  isDogCastSkin,
} from './handoverLite/cast';
import siameseYowl from './handoverLite/yowl.json';
import { HandoverStage, type HandoverStageHost } from './handoverStage';
import { TREAT_FLAVORS, type TreatFlavor, type TreatPhase, type TreatStatusSnapshot } from './treatTypes';
import { computeAnchoredScreenGaze, type ScreenGazeAnchorPoint } from './obsEyeAnchor';
import { buildRoyalCrown3D, WEARABLE_CROWN_CALIBRATION } from './fishingCatches3d';
import {
  BASKETBALL_DANCE_DURATION,
  basketballDanceSpeedForBpm,
  sampleBasketballDance,
  type BasketballDanceSample,
} from './dance/basketballDance';
import {
  FurShaderSystem,
  resolveFurPalette3D,
  type FurPalette3D,
  type RenderStyle3D,
} from './furShader3d';
import {
  KeyboardAndMouse3D,
  Spring1D,
  Spring3D,
  TaperTube3D,
  approach,
  clamp,
  mergeStaticGeometries,
  mix,
  smoothstep,
  makeRoundedSlabGeo,
  type GamepadInputState,
} from './keyboard3d';
import type { RigHandleId } from './rigHandles';
import type { DeskSkinId } from './deskSkins';
import type { CatNameTagConfig } from './catNameTag';
import { getTagFontFamily, NAME_TAG_PALETTE, NAME_TAG_STRAPS, sanitizeTagName } from './catNameTag';
import { CatNameTag3D } from './catNameTag3d';
import {
  getSkinSet,
  normalizePetOutfit,
  type PetOutfitBag,
  type PetOutfitDef,
  type PetOutfitEarMuffs,
  type PetOutfitHat,
  type PetOutfitId,
  type PetOutfitTailLight,
} from './petOutfits';
import { DeskProps3D } from './deskProps3d';
import { AmbientFx3D } from './ambientFx3d';
import { CupSteamSim } from './ambientFx';
import { DEFAULT_DESK_PROPS, isNightHour, snowGroundRect, snowTrail3d, type AmbientSettings, type DeskPropId, type DeskPropsSettings } from './deskScene';

export type CollarColorId = 'none' | 'red' | 'blue' | 'pink' | 'green' | 'christmas';

const COLLAR_COLORS: Record<Exclude<CollarColorId, 'none'>, string> = {
  red: '#d9483b',
  blue: '#3d7cc9',
  pink: '#e57b98',
  green: '#4fa368',
  christmas: '#c43b31',
};

const EYE_MAX_RX = 0.175;
const EYE_MAX_RY = 0.160;
const Z_SCALE = 0.82;
const BODY_H = 1.98;

/** TOY 礼帽标签的 CanvasTexture（白底深字，毛绒挂饰系列）。 */
function makeToyLabelTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 40;
  const g = canvas.getContext('2d');
  if (g) {
    g.fillStyle = '#f5f2ea';
    g.fillRect(0, 0, 96, 40);
    g.fillStyle = '#2c2f36';
    g.font = 'bold 26px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('TOY', 48, 21);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  return tex;
}

/** 释放毛绒挂饰配件组的几何体与材质（含贴图）。 */
function disposePlushGroupResources(group: THREE.Group): void {
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        const withMap = mat as THREE.MeshBasicMaterial | THREE.MeshStandardMaterial;
        if (withMap.map) withMap.map.dispose();
        mat.dispose();
      }
    }
  });
}

const HEAD_CY = 1.56;

/** Logical sticker pixels → world units (a 56 px head-top sticker ≈ half a head width). */
const STICKER_WORLD_PER_PX = 0.0095;

/** 工坊 3D 编辑层用的投影结果：坐标相对 canvas，pxPerLogical 供拖拽换算。 */
export interface AccessoryScreenPoint {
  id: string;
  x: number;
  y: number;
  /** 1 个饰品逻辑像素在当前镜头下占多少 CSS 像素。 */
  pxPerLogical: number;
}

/** Reference-film cardboard box: 2D illustration space is 640x512 drawn into a
 *  512x410 canvas; the billboard is BOX_WORLD_W x BOX_WORLD_H world units. */
const BOX_ART_W = 640;
const BOX_ART_H = 512;
const BOX_CANVAS_W = 512;
const BOX_CANVAS_H = 410;
const BOX_WORLD_W = 3.25;
const BOX_WORLD_H = 2.60;
const BOX_CENTER_Y = 1.15;
const BOX_PX_PER_WORLD = BOX_ART_H / BOX_WORLD_H;
const BOX_PLANE_Z_OFFSET = 0.72;
/** Opaque box-interior layer sits behind the pet (the pet's back is at ~-0.55). */
const BOX_BACK_Z_OFFSET = -0.58;

interface DogBoxLayer {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  mesh: THREE.Mesh;
  zOffset: number;
}

type DogBoxDrawParams = {
  design: 'cardboard' | 'airmail';
  mainOpen: number;
  sideOpen: number;
  collapse: number;
  tilt: number;
  holeY: number;
  hole: number;
};

interface PawTrack3D {
  side: -1 | 1;
  pos: THREE.Vector3;
  from: THREE.Vector3;
  last: THREE.Vector3;
  spring: Spring3D;
  keyId: string | null;
  t0: number;
  dur: number;
  down: boolean;
  lastActive: number;
  tuckWeight: number;
}

interface Popup3D {
  keyId: string;
  sprite: THREE.Sprite;
  baseW: number;
  baseH: number;
  t0: number;
  upAt: number | null;
  side: -1 | 1;
}

interface Fx3D {
  sprite: THREE.Sprite;
  kind: 'bang' | 'dust' | 'z' | 'heart' | 'sparkle' | 'sneeze' | 'clash' | 'sweat';
  vel: THREE.Vector3;
  t0: number;
  dur: number;
  size: number;
  baseX: number;
}

interface IdleAct3D {
  kind: 'tilt' | 'ear' | 'slowBlink' | 'look' | 'tail' | 'doze' | 'yawn' | 'stretch' | 'groom' | 'knead';
  t0: number;
  dur: number;
  side: -1 | 1;
}

interface SimpleLimb3D {
  fill: TaperTube3D;
  caps: THREE.Mesh[];
  update(point: (t: number, out: THREE.Vector3) => void, radius: (t: number) => number): void;
}

/**
 * Limb end caps are plain spheres, so they carry no `along` attribute and the fur shader reads
 * them as along=0 (limb root). Bake the correct value per instance so tail/arm tips keep their
 * tip colour while still allowing clean per-instance GPU disposal.
 */
function createCapGeometry(along: number): THREE.SphereGeometry {
  const geo = new THREE.SphereGeometry(1, 10, 8);
  const count = geo.attributes.position.count;
  geo.setAttribute('along', new THREE.BufferAttribute(new Float32Array(count).fill(along), 1));
  return geo;
}

function createCleanLimb(
  parent: THREE.Object3D,
  opts: {
    segments: number;
    radial: number;
    fill: THREE.Material;
    capGeoStart: THREE.BufferGeometry;
    capGeoEnd: THREE.BufferGeometry;
    order?: number;
    capStart?: boolean;
    capEnd?: boolean;
    /** 肢体贴图坐标：只有需要贴手绘纹样的尾巴/手臂开启。 */
    limbUv?: boolean;
  },
): SimpleLimb3D {
  const order = opts.order ?? 0;
  const fill = new TaperTube3D(opts.segments, opts.radial, opts.fill, order, {
    limbUv: opts.limbUv === true,
  });
  parent.add(fill.mesh);

  const caps: THREE.Mesh[] = [];
  const capTs: number[] = [];
  if (opts.capStart !== false) capTs.push(0);
  if (opts.capEnd !== false) capTs.push(1);
  for (let i = 0; i < capTs.length; i++) {
    const cap = new THREE.Mesh(capTs[i] >= 1 ? opts.capGeoEnd : opts.capGeoStart, opts.fill);
    cap.renderOrder = order;
    parent.add(cap);
    caps.push(cap);
  }
  const tmp = new THREE.Vector3();

  return {
    fill,
    caps,
    update(point, radius) {
      fill.update(point, radius);
      capTs.forEach((t, idx) => {
        point(t, tmp);
        const r = Math.max(0.002, radius(t));
        caps[idx].position.copy(tmp);
        caps[idx].scale.setScalar(r);
      });
    },
  };
}

/** Smooth limb path through hip -> knee -> ankle (Catmull-Rom with clamped ends: rounded knee, no sharp kink). */
function limbThroughPoints(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, t: number, out: THREE.Vector3): void {
  const s = t < 0.5 ? 0 : 1;
  const u = t < 0.5 ? t * 2 : (t - 0.5) * 2;
  const p0 = a;
  const p1 = s === 0 ? a : b;
  const p2 = s === 0 ? b : c;
  const p3 = c;
  const u2 = u * u;
  const u3 = u2 * u;
  out.set(
    0.5 * (2 * p1.x + (-p0.x + p2.x) * u + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * u2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * u3),
    0.5 * (2 * p1.y + (-p0.y + p2.y) * u + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * u2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * u3),
    0.5 * (2 * p1.z + (-p0.z + p2.z) * u + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * u2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * u3),
  );
}

function withTowardEye(mat: THREE.Material, lift: number): THREE.Material {
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace(
      '#include <project_vertex>',
      `vec4 mvPosition = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        mvPosition = instanceMatrix * mvPosition;
      #endif
      mvPosition = modelViewMatrix * mvPosition;
      mvPosition.xyz -= normalize(mvPosition.xyz) * ${lift.toFixed(4)};
      gl_Position = projectionMatrix * mvPosition;`,
    );
  };
  return mat;
}

const spriteTexCache = new Map<string, { tex: THREE.CanvasTexture; aspect: number }>();
const MAX_POPUP_TEX_CACHE = 20;
let popupProbeCtx: CanvasRenderingContext2D | null = null;

function disposeCanvasTexture(tex: THREE.CanvasTexture): void {
  const img = tex.image as HTMLCanvasElement | undefined;
  if (img && typeof img.width === 'number' && typeof img.height === 'number') {
    img.width = 1;
    img.height = 1;
  }
  tex.dispose();
}

function disposeSpriteTexCache(): void {
  for (const entry of spriteTexCache.values()) {
    disposeCanvasTexture(entry.tex);
  }
  spriteTexCache.clear();
}

function evictIdlePopupTextures(): void {
  for (const [key, entry] of spriteTexCache) {
    if (key.startsWith('pop:')) {
      disposeCanvasTexture(entry.tex);
      spriteTexCache.delete(key);
    }
  }
}

function getPopupTexture(text: string): { tex: THREE.CanvasTexture; aspect: number } {
  const key = `pop:${text}`;
  const hit = spriteTexCache.get(key);
  if (hit) return hit;

  if (spriteTexCache.size >= MAX_POPUP_TEX_CACHE) {
    for (const [oldKey, oldEntry] of spriteTexCache) {
      if (oldKey.startsWith('pop:')) {
        disposeCanvasTexture(oldEntry.tex);
        spriteTexCache.delete(oldKey);
        break;
      }
    }
  }

  const h = 110;
  const font = '700 48px "Segoe UI", system-ui, sans-serif';
  if (!popupProbeCtx) {
    const probeCanvas = document.createElement('canvas');
    probeCanvas.width = 1;
    probeCanvas.height = 1;
    popupProbeCtx = probeCanvas.getContext('2d')!;
  }
  popupProbeCtx.font = font;
  const w = Math.max(114, Math.ceil(popupProbeCtx.measureText(text).width) + 52);

  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const r = 24;
  g.fillStyle = '#fbfaf3';
  g.strokeStyle = '#24262e';
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(r + 4, 5);
  g.lineTo(w - r - 4, 5);
  g.quadraticCurveTo(w - 4, 5, w - 4, r + 5);
  g.lineTo(w - 4, h - r - 5);
  g.quadraticCurveTo(w - 4, h - 5, w - r - 4, h - 5);
  g.lineTo(r + 4, h - 5);
  g.quadraticCurveTo(4, h - 5, 4, h - r - 5);
  g.lineTo(4, r + 5);
  g.quadraticCurveTo(4, 5, r + 4, 5);
  g.closePath();
  g.fill();
  g.stroke();

  g.fillStyle = '#181a20';
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, w / 2, h / 2 + 2);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const entry = { tex, aspect: w / h };
  spriteTexCache.set(key, entry);
  return entry;
}

function getFxTexture(
  kind: 'z' | 'anger' | 'bang' | 'dust' | 'heart' | 'sparkle' | 'sneeze' | 'sweat' | 'clash' | 'dizzyStar',
): THREE.CanvasTexture {
  const key = `fx:${kind}`;
  const hit = spriteTexCache.get(key);
  if (hit) return hit.tex;

  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d')!;
  if (kind === 'z') {
    g.font = '800 84px "Segoe UI", system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 14;
    g.strokeStyle = '#15161c';
    g.strokeText('Z', 64, 68);
    g.fillStyle = '#f8f8f2';
    g.fillText('Z', 64, 68);
  } else if (kind === 'anger') {
    g.lineCap = 'round';
    const drawArcs = () => {
      for (const [cx, cy, a0, a1] of [
        [24, 24, 0.1, 1.45],
        [104, 24, 1.7, 3.05],
        [104, 104, 3.25, 4.6],
        [24, 104, 4.82, 6.18],
      ]) {
        g.beginPath();
        g.arc(cx, cy, 31, a0, a1);
        g.stroke();
      }
    };
    g.strokeStyle = '#14151a';
    g.lineWidth = 28;
    drawArcs();
    g.stroke();
    g.strokeStyle = '#e5483d';
    g.lineWidth = 14;
    drawArcs();
    g.stroke();
  } else if (kind === 'bang') {
    g.beginPath();
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      const r = i % 2 ? 26 : 58;
      if (i === 0) g.moveTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
      else g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
    }
    g.closePath();
    g.fillStyle = '#fbfaf3';
    g.fill();
    g.strokeStyle = '#1d1d1b';
    g.lineWidth = 7;
    g.stroke();
  } else if (kind === 'heart') {
    g.beginPath();
    g.moveTo(64, 108);
    g.bezierCurveTo(6, 62, 16, 12, 64, 42);
    g.bezierCurveTo(112, 12, 122, 62, 64, 108);
    g.closePath();
    g.fillStyle = '#ffcb52';
    g.fill();
    g.strokeStyle = '#241f1c';
    g.lineWidth = 9;
    g.lineJoin = 'round';
    g.stroke();
  } else if (kind === 'sparkle') {
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const r = i % 2 === 0 ? 54 : 15;
      if (i === 0) g.moveTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
      else g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
    }
    g.closePath();
    g.fillStyle = '#fff5b8';
    g.fill();
    g.strokeStyle = '#332e22';
    g.lineWidth = 6;
    g.lineJoin = 'round';
    g.stroke();
  } else if (kind === 'sneeze') {
    g.beginPath();
    g.arc(64, 64, 38, 0, Math.PI * 2);
    g.fillStyle = '#e7f5ff';
    g.fill();
    g.strokeStyle = '#fbfaf3';
    g.lineWidth = 10;
    g.stroke();
  } else if (kind === 'sweat') {
    g.beginPath();
    g.moveTo(64, 14);
    g.bezierCurveTo(92, 54, 102, 76, 94, 96);
    g.bezierCurveTo(86, 114, 42, 114, 34, 96);
    g.bezierCurveTo(26, 76, 36, 54, 64, 14);
    g.closePath();
    g.fillStyle = '#58c8ff';
    g.fill();
    g.strokeStyle = '#182433';
    g.lineWidth = 10;
    g.lineJoin = 'round';
    g.stroke();
    g.beginPath();
    g.ellipse(52, 74, 8, 16, -0.22, 0, Math.PI * 2);
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.fill();
  } else if (kind === 'dizzyStar') {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const r = i % 2 === 0 ? 52 : 23;
      const x = 64 + Math.cos(a) * r;
      const y = 64 + Math.sin(a) * r;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath();
    g.fillStyle = '#ffe14d';
    g.fill();
    g.strokeStyle = '#251d14';
    g.lineWidth = 10;
    g.lineJoin = 'round';
    g.stroke();
    g.beginPath();
    g.arc(54, 52, 9, 0, Math.PI * 2);
    g.fillStyle = 'rgba(255, 255, 255, 0.78)';
    g.fill();
  } else if (kind === 'clash') {
    g.beginPath();
    g.moveTo(74, 10);
    g.lineTo(36, 62);
    g.lineTo(62, 62);
    g.lineTo(48, 118);
    g.lineTo(94, 56);
    g.lineTo(68, 56);
    g.closePath();
    g.fillStyle = '#ffd63b';
    g.fill();
    g.strokeStyle = '#201812';
    g.lineWidth = 10;
    g.lineJoin = 'round';
    g.stroke();
  } else {
    g.beginPath();
    g.arc(64, 64, 44, 0, Math.PI * 2);
    g.fillStyle = '#f4f1e6';
    g.fill();
    g.strokeStyle = '#b9b4a4';
    g.lineWidth = 8;
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  spriteTexCache.set(key, { tex, aspect: 1 });
  return tex;
}

function makeSoftShadowTex(): THREE.CanvasTexture {
  const key = 'shadow:cat';
  const hit = spriteTexCache.get(key);
  if (hit) return hit.tex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(128, 128, 28, 128, 128, 122);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.50)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.22)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  spriteTexCache.set(key, { tex, aspect: 1 });
  return tex;
}

function makeBlushTexture(): THREE.CanvasTexture {
  const key = 'blush:soft';
  const hit = spriteTexCache.get(key);
  if (hit) return hit.tex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.55, 'rgba(255, 255, 255, 0.52)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  spriteTexCache.set(key, { tex, aspect: 1 });
  return tex;
}

/** 1×1 全透明贴图：没有手绘眼睛时占位，避免采样未绑定的 sampler。 */
let blankEyePaintTex: THREE.DataTexture | null = null;
function blankEyePaintTexture(): THREE.DataTexture {
  if (!blankEyePaintTex) {
    blankEyePaintTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat);
    blankEyePaintTex.needsUpdate = true;
  }
  return blankEyePaintTex;
}

/**
 * Analytical anti-aliased GLSL eye shader reproducing original KeyShiba's signature eyes:
 * - Luminous lemon-chartreuse almond-oval with subtle cheeky outward tilt (±0.10 rad)
 * - Clean calm Black Cat stare (no distracting permanent dots), popping starlight catchlights in Curious mode
 * - Zero-seam slanted grumpy upper eyelid clip revealing real 3D shaded fur/mask underneath
 * - Strict inside-iris pupil clipping & real 3D depthTest occlusion when orbiting behind the cat
 */
function createEyeShaderMaterial(side: -1 | 1): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    extensions: { derivatives: true } as unknown as THREE.ShaderMaterialParameters['extensions'],
    uniforms: {
      uSide: { value: side },
      uScale: { value: new THREE.Vector2(0.156 / EYE_MAX_RX, 0.136 / EYE_MAX_RY) },
      uTilt: { value: side * -0.09 },
      uEyeTop: { value: new THREE.Color('#d7f346') },
      uEyeBottom: { value: new THREE.Color('#bde62c') },
      uPupilCol: { value: new THREE.Color('#0c0d0f') },
      uLashCol: { value: new THREE.Color('#0b0c10') },
      uPupilCenter: { value: new THREE.Vector2(0, 0) },
      uPupilRad: { value: new THREE.Vector2(0.43, 0.67) },
      uPupilShape: { value: 0 },
      uCross: { value: 0 },
      uRestSquint: { value: 0 },
      uCurious: { value: 0 },
      uDizzy: { value: 0 },
      uDizzyPhase: { value: 0 },
      uShineAmt: { value: 0 },
      uIs3D: { value: 1 },
      uLimbalAmt: { value: 0.28 },
      // 手绘眼睛：.leftIris/.rightIris 贴图 + 「隐藏默认瞳孔」。
      uIrisTex: { value: blankEyePaintTexture() },
      uIrisAmt: { value: 0 },
      uHidePupil: { value: 0 },
    },
    transparent: true,
    depthTest: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    side: THREE.FrontSide,
    vertexShader: `
      varying vec2 vEye;
      varying vec2 vEyeUv;
      void main() {
        vEye = uv * 2.0 - 1.0;
        vEyeUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      #if __VERSION__ >= 300 || defined(GL_OES_standard_derivatives)
        #define EYE_FWIDTH(x) fwidth(x)
      #else
        #define EYE_FWIDTH(x) 0.026
      #endif
      uniform float uSide;
      uniform vec2 uScale;
      uniform float uTilt;
      uniform vec3 uEyeTop;
      uniform vec3 uEyeBottom;
      uniform vec3 uPupilCol;
      uniform vec3 uLashCol;
      uniform vec2 uPupilCenter;
      uniform vec2 uPupilRad;
      uniform float uPupilShape;
      uniform float uCross;
      uniform float uRestSquint;
      uniform float uCurious;
      uniform float uDizzy;
      uniform float uDizzyPhase;
      uniform float uShineAmt;
      uniform float uIs3D;
      uniform float uLimbalAmt;
      uniform sampler2D uIrisTex;
      uniform float uIrisAmt;
      uniform float uHidePupil;
      varying vec2 vEye;
      varying vec2 vEyeUv;

      void main() {
        // Apply KeyShiba's subtle cheeky outward eye tilt
        float ct = cos(uTilt);
        float st = sin(uTilt);
        vec2 rotEye = vec2(vEye.x * ct - vEye.y * st, vEye.x * st + vEye.y * ct);
        vec2 p = rotEye / max(uScale, vec2(0.05));

        float r = length(p);
        float aa = max(EYE_FWIDTH(r), 0.016);
        float outerMask = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, r);
        if (outerMask < 0.004) discard;

        // Zero-seam upper eyelid (grumpy angled brow + optional Tibetan-fox resting half-lidded squint)
        float lidAlpha = 1.0;
        float lashMask = 0.0;
        float lidShadow = 0.0;
        if (uCross > 0.01 || uRestSquint > 0.01) {
          float crossY = uCross > 0.01 ? (mix(1.18, 0.22, uCross) + uSide * p.x * 0.34 * uCross) : 2.0;
          float restY = uRestSquint > 0.01 ? mix(1.06, -0.08, uRestSquint) : 2.0;
          float lidY = min(crossY, restY);
          float lidAmt = max(uCross, uRestSquint);
          float lashH = 0.105 * smoothstep(0.05, 0.32, lidAmt);
          float lidDist = p.y - lidY;
          if (lidDist > lashH + aa) discard;
          lidAlpha = 1.0 - smoothstep(lashH - aa, lashH + aa, lidDist);
          lashMask = smoothstep(-aa, aa, lidDist);
          lidShadow = smoothstep(-0.24, 0.0, lidDist) * 0.22 * lidAmt;
        }

        // Luminous glass-cabochon iris gradient
        float ty = clamp(0.5 - p.y * 0.5, 0.0, 1.0);
        vec3 col = mix(uEyeTop, uEyeBottom, ty);
        if (uIs3D > 0.5) {
          col *= mix(1.0, 0.88, smoothstep(0.26, 0.94, p.y));
          float crescent = smoothstep(0.08, 0.85, -p.y) * (1.0 - smoothstep(0.68, 0.94, r));
          col = mix(col, min(col * 1.18 + vec3(0.04), vec3(1.0)), crescent * 0.36);
        }
        float limbal = smoothstep(0.84, 0.98, r);
        col = mix(col, col * 0.50 + vec3(0.01), limbal * uLimbalAmt);

        // 手绘眼睛：贴图按整只眼睛的方框铺上来（画布里自带瞳孔/高光），透明像素保留渐变虹膜。
        if (uIrisAmt > 0.5) {
          vec4 paint = texture2D(uIrisTex, vEyeUv);
          col = mix(col, paint.rgb, clamp(paint.a, 0.0, 1.0));
        }

        // Crisp analytical pupil strictly clipped inside iris boundary (oval / round / sharp cat slit / dot / star)
        if (uHidePupil < 0.5) {
        vec2 pd = (p - uPupilCenter) / max(uPupilRad, vec2(0.05));
        float pr;
        if (uPupilShape > 1.5 && uPupilShape < 2.5) {
          // Sharp vertical feline slit
          float pinch = max(0.24, 1.0 - 0.66 * clamp(pd.y * pd.y, 0.0, 1.0));
          pr = length(vec2(pd.x / pinch, pd.y));
        } else {
          pr = length(pd);
        }
        float paa = max(EYE_FWIDTH(pr), 0.032);
        float pupilMask = (1.0 - smoothstep(1.0 - paa, 1.0 + paa, pr)) * (1.0 - smoothstep(0.90, 0.96, r));
        col = mix(col, uPupilCol, pupilMask);

        if (uPupilShape > 3.5) {
          // Sparkling 4-point star highlight inside pupil
          vec2 sp = max(abs(pd) * 1.18, vec2(1e-4));
          float starR = pow(pow(sp.x, 0.52) + pow(sp.y, 0.52), 1.92);
          float starMask = (1.0 - smoothstep(0.68, 0.84, starR)) * pupilMask;
          col = mix(col, vec3(1.0), starMask * 0.92);
        }
        }

        col *= (1.0 - lidShadow);

        // Specular catchlights (off on calm Black Cat for iconic KeyShiba gaze; sparkles in Curious & light breeds!)
        if (uShineAmt > 0.02 && uHidePupil < 0.5) {
          float sAmt = clamp(uShineAmt, 0.0, 1.35);
          vec2 d1 = p - (uPupilCenter * 0.42 + vec2(-0.28, 0.32));
          float r1 = 0.205 * sAmt;
          float h1 = 1.0 - smoothstep(r1 - 0.026, r1 + 0.020, length(d1));

          vec2 d2 = p - (uPupilCenter * 0.34 + vec2(0.29, -0.30));
          float r2 = 0.10 * sAmt;
          float h2 = 1.0 - smoothstep(r2 - 0.022, r2 + 0.018, length(d2));

          float h3 = 0.0;
          if (uCurious > 0.15) {
            vec2 d3 = p - (uPupilCenter * 0.30 + vec2(-0.36, -0.17));
            float r3 = 0.085 * uCurious;
            h3 = 1.0 - smoothstep(r3 - 0.020, r3 + 0.016, length(d3));
          }
          float hi = clamp(max(h1, max(h2, h3)), 0.0, 1.0) * (1.0 - smoothstep(0.90, 0.97, r));
          col = mix(col, vec3(1.0), hi * min(1.0, uShineAmt * 1.15));
        }

        // Hypnotic spinning Archimedean spiral eyes (蚊香眼 🌀) when shaken dizzy!
        if (uDizzy > 0.01) {
          float turns = 2.25;
          float ang = atan(p.y, p.x);
          float spiralCoord = r * turns + (uSide * ang - uDizzyPhase) / 6.2831853;
          float dArm = abs(fract(spiralCoord + 0.5) - 0.5);
          float fw = max(EYE_FWIDTH(r) * turns, 0.045);
          float armW = mix(0.24, 0.19, r);
          float armMask = 1.0 - smoothstep(armW - fw, armW + fw, dArm);
          float centerDot = 1.0 - smoothstep(0.06, 0.12, r);
          float spiralMask = max(armMask, centerDot) * (1.0 - smoothstep(0.84, 0.94, r));
          vec3 dizzyBg = min(mix(uEyeTop, uEyeBottom, ty) * 1.08 + vec3(0.03), vec3(1.0));
          dizzyBg = mix(dizzyBg, dizzyBg * 0.50 + vec3(0.01), limbal * uLimbalAmt);
          vec3 dizzyCol = mix(dizzyBg, uPupilCol, spiralMask);
          vec2 glintPos = vec2(cos(uDizzyPhase * 0.45 * uSide), sin(uDizzyPhase * 0.45 * uSide)) * 0.34;
          float glint = (1.0 - smoothstep(0.11, 0.17, length(p - glintPos))) * (1.0 - smoothstep(0.84, 0.94, r));
          dizzyCol = mix(dizzyCol, vec3(1.0), glint * 0.52);
          col = mix(col, dizzyCol, uDizzy);
        }

        col = mix(col, uLashCol, lashMask);

        float alpha = outerMask * lidAlpha;
        if (alpha < 0.008) discard;
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * Lightweight studio-lit plastic / plush / brushed-metal shader for 3D gaming headphones.
 * Matches KeyShiba's volumetric fur key light in `3d` mode and switches cleanly to flat cel colors in `3d-flat`.
 */
function createHeadsetMaterial(
  hexColor: string,
  specStrength = 0.22,
  rimStrength = 0.24,
  rimHex = '#8ea2c4',
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uBase: { value: new THREE.Color(hexColor) },
      uRim: { value: new THREE.Color(rimHex) },
      uSpec: { value: specStrength },
      uRimAmt: { value: rimStrength },
      uIs3D: { value: 1 },
    },
    vertexShader: `
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalV = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uBase;
      uniform vec3 uRim;
      uniform float uSpec;
      uniform float uRimAmt;
      uniform float uIs3D;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      void main() {
        vec3 col = uBase;
        if (uIs3D > 0.5) {
          vec3 N = normalize(vNormalV);
          vec3 V = normalize(vViewPos);
          vec3 L = normalize(vec3(-0.35, 0.72, 0.60));
          float ndl = dot(N, L);
          float wrap = clamp(ndl * 0.52 + 0.58, 0.22, 1.15);
          col = uBase * mix(0.62, 1.18, wrap);
          vec3 H = normalize(L + V);
          float spec = pow(max(dot(N, H), 0.0), 26.0) * uSpec;
          float fres = pow(1.0 - max(dot(N, V), 0.0), 2.4) * uRimAmt;
          col += vec3(spec) + uRim * fres;
        }
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * Satin laminated foil / creamy puree 3D material sampling a crisp procedural CanvasTexture
 * under the exact same studio key light as KeyShiba's volumetric fur.
 */
function createTexturedTreatMaterial(
  tex: THREE.CanvasTexture,
  specStrength = 0.20,
  rimStrength = 0.16,
  rimHex = '#ffffff',
  specPower = 30.0,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: tex },
      uRim: { value: new THREE.Color(rimHex) },
      uSpec: { value: specStrength },
      uSpecPow: { value: specPower },
      uRimAmt: { value: rimStrength },
      uIs3D: { value: 1 },
    },
    vertexShader: `
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalV = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform vec3 uRim;
      uniform float uSpec;
      uniform float uSpecPow;
      uniform float uRimAmt;
      uniform float uIs3D;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      varying vec2 vUv;
      void main() {
        vec3 baseCol = texture2D(uMap, vUv).rgb;
        vec3 col = baseCol;
        if (uIs3D > 0.5) {
          vec3 N = normalize(vNormalV);
          vec3 V = normalize(vViewPos);
          vec3 L = normalize(vec3(-0.32, 0.74, 0.58));
          float ndl = dot(N, L);
          float wrap = clamp(ndl * 0.44 + 0.64, 0.34, 1.12);
          col = baseCol * mix(0.70, 1.12, wrap);
          vec3 H = normalize(L + V);
          float spec = pow(max(dot(N, H), 0.0), uSpecPow) * uSpec;
          float fres = pow(1.0 - max(dot(N, V), 0.0), 2.6) * uRimAmt;
          col += vec3(spec) + uRim * fres;
        }
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

function buildTreatPouchTexture(flavor: TreatFlavor): THREE.CanvasTexture {
  const spec = TREAT_FLAVORS[flavor];
  const W = 512;
  const H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;

  // CylinderGeometry rotated Y(PI) then Z(-PI/2) puts:
  //   u = 0.50 (x = 256) facing straight at camera (+Z),
  //   y = H (bottom of canvas) = nozzle end (x=0), y = 0 (top) = tail end (x=1).
  // 1) Creamy pearl-ivory gourmet top foil base
  g.fillStyle = spec.pouchBase;
  g.fillRect(0, 0, W, H);

  // 2) Rich vibrant flavor-color lower panel (y = 0 .. 264) with satin sheen + playful subtle stripes
  const tailGrad = g.createLinearGradient(0, 0, 0, 268);
  tailGrad.addColorStop(0.0, spec.tubeDark);
  tailGrad.addColorStop(0.28, spec.tubePrimary);
  tailGrad.addColorStop(0.88, spec.tubePrimary);
  tailGrad.addColorStop(1.0, spec.tubeLight);
  g.fillStyle = tailGrad;
  g.fillRect(0, 0, W, 262);

  // Subtle decorative diagonal gourmet foil stripes on the colored lower panel
  g.save();
  g.beginPath();
  g.rect(0, 0, W, 262);
  g.clip();
  g.fillStyle = 'rgba(255, 255, 255, 0.08)';
  for (let i = -H; i < W + H; i += 34) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + 14, 0);
    g.lineTo(i - 100, 262);
    g.lineTo(i - 114, 262);
    g.closePath();
    g.fill();
  }
  g.restore();

  // 3) Appetizing colored nozzle collar band (y = 446..512)
  const tipGrad = g.createLinearGradient(0, 444, 0, 512);
  tipGrad.addColorStop(0.0, spec.pouchBase);
  tipGrad.addColorStop(0.36, spec.tubeLight);
  tipGrad.addColorStop(1.0, spec.tubePrimary);
  g.fillStyle = tipGrad;
  g.fillRect(0, 444, W, 68);

  // 4) Brushed champagne-gold divider trims
  g.fillStyle = spec.stripeColor;
  g.fillRect(0, 258, W, 11);
  g.fillStyle = 'rgba(255, 252, 240, 0.85)';
  g.fillRect(0, 269, W, 3);
  g.fillStyle = spec.stripeColor;
  g.fillRect(0, 441, W, 7);

  // 5) Satin foil specular highlight band across width
  const sheen = g.createLinearGradient(0, 0, W, 0);
  sheen.addColorStop(0.0, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.35, 'rgba(255,255,255,0.20)');
  sheen.addColorStop(0.46, 'rgba(255,255,255,0.03)');
  sheen.addColorStop(0.64, 'rgba(0,0,0,0.07)');
  sheen.addColorStop(1.0, 'rgba(255,255,255,0)');
  g.fillStyle = sheen;
  g.fillRect(0, 0, W, H);

  const drawPill = (rx: number, ry: number, rw: number, rh: number, rr: number) => {
    g.beginPath();
    g.moveTo(rx + rr, ry);
    g.arcTo(rx + rw, ry, rx + rw, ry + rh, rr);
    g.arcTo(rx + rw, ry + rh, rx, ry + rh, rr);
    g.arcTo(rx, ry + rh, rx, ry, rr);
    g.arcTo(rx, ry, rx + rw, ry, rr);
    g.closePath();
  };

  // 6) Front showcase graphics centered at u = 0.50 (+Z camera-facing center)
  const drawFaceLabel = (cx: number) => {
    // Upper ivory half: bold Japanese gourmet flavor pill + English tag
    g.save();
    g.translate(cx, 356);
    g.rotate(-Math.PI * 0.5);

    g.fillStyle = spec.tubePrimary;
    drawPill(-68, -28, 136, 40, 20);
    g.fill();
    g.strokeStyle = spec.stripeColor;
    g.lineWidth = 3;
    g.stroke();

    g.fillStyle = '#fffdf8';
    g.font = '900 24px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(spec.shortName, 0, -7);

    g.fillStyle = spec.tubeDark;
    g.font = '800 13px "Segoe UI", system-ui, sans-serif';
    g.fillText(`★ ${spec.labelEn} ★`, 0, 27);
    g.restore();

    // Lower vibrant panel: BIG custom illustrated ingredient mascot badge!
    g.save();
    g.translate(cx, 132);
    g.rotate(-Math.PI * 0.5);

    // Cream circular gourmet emblem medallion with gold rim so logo POPS loudly from any distance!
    g.fillStyle = 'rgba(255, 250, 240, 0.96)';
    g.beginPath();
    g.ellipse(0, 0, 74, 52, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = spec.stripeColor;
    g.lineWidth = 4.5;
    g.stroke();

    if (flavor === 'chicken') {
      // HUGE golden crispy roasted Chicken Drumstick emblem!
      // Ivory bone shaft + twin knuckles on right
      g.fillStyle = '#f8f3e6';
      g.strokeStyle = '#92400e';
      g.lineWidth = 3.5;
      g.beginPath();
      drawPill(8, -9, 36, 18, 7);
      g.fill();
      g.stroke();
      for (const ky of [-8, 8]) {
        g.beginPath();
        g.arc(44, ky, 9.5, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
      // Plump golden-amber crispy drumstick meat on left
      const meatGrad = g.createRadialGradient(-22, -10, 6, -14, 0, 42);
      meatGrad.addColorStop(0, '#fbbf24');
      meatGrad.addColorStop(0.55, '#d97706');
      meatGrad.addColorStop(1, '#9a3412');
      g.fillStyle = meatGrad;
      g.beginPath();
      g.moveTo(16, -9);
      g.bezierCurveTo(6, -34, -46, -36, -50, -2);
      g.bezierCurveTo(-52, 34, 4, 34, 16, 9);
      g.closePath();
      g.fill();
      g.stroke();
      // Glossy crispy glaze highlights
      g.fillStyle = 'rgba(255, 248, 220, 0.72)';
      g.beginPath();
      g.ellipse(-22, -13, 14, 5.5, -0.25, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.arc(-4, -14, 3.8, 0, Math.PI * 2);
      g.fill();
    } else if (flavor === 'lobster') {
      // HUGE vibrant King Lobster emblem with twin big red claws & fanned tail!
      const lobRed = '#e11d48';
      const lobDark = '#881337';
      const lobHi = '#fb7185';
      g.strokeStyle = lobDark;
      g.lineWidth = 3;

      // Sweeping golden-red antennae
      g.strokeStyle = '#ea580c';
      g.lineWidth = 2.6;
      for (const s of [-1, 1]) {
        g.beginPath();
        g.moveTo(-26, s * 6);
        g.quadraticCurveTo(-48, s * 22, -62, s * 14);
        g.stroke();
      }

      // Twin big snapping lobster claws extending left-front!
      g.strokeStyle = lobDark;
      g.lineWidth = 2.8;
      for (const s of [-1, 1]) {
        g.fillStyle = lobRed;
        g.beginPath();
        g.ellipse(-34, s * 24, 18, 11, s * 0.35, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        // Pincer notch highlight
        g.fillStyle = '#fff5ec';
        g.beginPath();
        g.moveTo(-50, s * 25);
        g.lineTo(-39, s * 21);
        g.lineTo(-42, s * 29);
        g.closePath();
        g.fill();
      }

      // 3-blade royal tail fan on right
      g.fillStyle = '#f97316';
      for (const dy of [-13, 0, 13]) {
        g.beginPath();
        g.ellipse(47, dy, 13, 7, dy * 0.03, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }

      // Segmented lobster carapace + abdomen
      g.fillStyle = lobRed;
      g.beginPath();
      g.ellipse(-6, 0, 26, 17, 0, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      for (let seg = 0; seg < 3; seg++) {
        g.fillStyle = seg % 2 === 0 ? '#ef4444' : lobRed;
        g.beginPath();
        g.ellipse(16 + seg * 10, 0, 9.5, 13 - seg * 2.1, 0, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
      // Gloss sheen + cute bead eyes
      g.fillStyle = lobHi;
      g.beginPath();
      g.ellipse(-10, -7, 12, 4, -0.15, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#0f172a';
      for (const s of [-1, 1]) {
        g.beginPath();
        g.arc(-28, s * 6, 3.2, 0, Math.PI * 2);
        g.fill();
      }
    } else {
      // HUGE vibrant leaping Salmon / gourmet fish emblem with rich color marbling!
      const isSalmon = flavor === 'salmon';
      const bodyTop = isSalmon ? '#4a7c9b' : spec.tubeDark;
      const bodyMain = isSalmon ? '#fb7185' : spec.tubePrimary;
      const bellyCol = isSalmon ? '#fed7aa' : spec.tubeLight;

      // Forked shimmering tail fin on right
      g.fillStyle = isSalmon ? '#f97316' : spec.tubePrimary;
      g.strokeStyle = '#1e293b';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(26, 0);
      g.lineTo(54, -22);
      g.quadraticCurveTo(44, 0, 54, 22);
      g.closePath();
      g.fill();
      g.stroke();

      // Dorsal & ventral fins
      g.fillStyle = isSalmon ? '#fb923c' : spec.tubeLight;
      g.beginPath();
      g.moveTo(-12, -18);
      g.quadraticCurveTo(4, -36, 18, -16);
      g.closePath();
      g.fill();
      g.stroke();

      // Main plump fish body with gradient
      const fg = g.createLinearGradient(0, -24, 0, 24);
      fg.addColorStop(0, bodyTop);
      fg.addColorStop(0.45, bodyMain);
      fg.addColorStop(1, bellyCol);
      g.fillStyle = fg;
      g.beginPath();
      g.ellipse(-8, 0, 42, 22, 0, 0, Math.PI * 2);
      g.fill();
      g.stroke();

      // Crisp creamy white salmon marbling stripes!
      g.strokeStyle = 'rgba(255, 250, 242, 0.85)';
      g.lineWidth = 3.2;
      for (const sx of [-18, -6, 6, 17]) {
        g.beginPath();
        g.moveTo(sx - 3, -15);
        g.quadraticCurveTo(sx + 5, 0, sx - 2, 15);
        g.stroke();
      }

      // Cute bright eye + happy mouth line
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(-32, -5, 6.2, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#0f172a';
      g.beginPath();
      g.arc(-33.5, -5, 3.4, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(-34.8, -6.5, 1.3, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  };
  drawFaceLabel(W * 0.5);

  // Subtle pinched flat laminated heat-seal side edges at u = 0.25 (top) and u = 0.75 (bottom)
  for (const sx of [W * 0.25, W * 0.75]) {
    g.fillStyle = 'rgba(232, 227, 218, 0.72)';
    g.fillRect(sx - 10, 0, 20, H);
    g.fillStyle = 'rgba(130, 122, 114, 0.22)';
    g.fillRect(sx - 11, 0, 2, H);
    g.fillRect(sx + 9, 0, 2, H);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function buildTreatPureeTexture(flavor: TreatFlavor): THREE.CanvasTexture {
  const spec = TREAT_FLAVORS[flavor];
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = spec.pureeColor;
  g.fillRect(0, 0, S, S);
  // Subtle organic meat-mousse micro-specks & creamy swirl shading
  let seed = flavor.charCodeAt(0) * 137 + 19;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 64; i++) {
    g.fillStyle = i % 3 === 0 ? spec.pureeHighlight : spec.pureeSpeck;
    g.globalAlpha = 0.14 + rand() * 0.16;
    g.beginPath();
    g.ellipse(rand() * S, rand() * S, 2 + rand() * 5, 1.5 + rand() * 3, rand() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildTreatCrimpTexture(): THREE.CanvasTexture {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = '#cfd5dd';
  g.fillRect(0, 0, S, S);
  // Fine brushed metallic heat-seal crimp grooves!
  for (let y = 0; y < S; y += 6) {
    g.fillStyle = 'rgba(255,255,255,0.42)';
    g.fillRect(0, y, S, 2);
    g.fillStyle = 'rgba(72,82,96,0.22)';
    g.fillRect(0, y + 3, S, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

interface WebGLRendererAttempt {
  api: 'webgl2' | 'webgl1';
  contextName: 'webgl2' | 'webgl' | 'experimental-webgl';
  antialias: boolean;
  attrs: WebGLContextAttributes;
}

function createResilientWebGLRenderer(canvas: HTMLCanvasElement): THREE.WebGLRenderer {
  // Linux / KylinOS V10 SP1 builds alias `three` -> `three@0.162.0` (the last release with full
  // WebGL 1.0 support), allowing WebKitGTK 2.28-2.38 and legacy OpenGL drivers to render full 3D.
  const rev = Number.parseInt(String(THREE.REVISION), 10);
  const supportsWebGL1 = Number.isFinite(rev) && rev <= 162;

  const attempts: WebGLRendererAttempt[] = [
    {
      api: 'webgl2',
      contextName: 'webgl2',
      antialias: true,
      attrs: {
        alpha: true,
        antialias: true,
        depth: true,
        stencil: false,
        premultipliedAlpha: true,
        powerPreference: 'low-power',
        failIfMajorPerformanceCaveat: false,
      },
    },
    {
      api: 'webgl2',
      contextName: 'webgl2',
      antialias: false,
      attrs: {
        alpha: true,
        antialias: false,
        depth: true,
        stencil: false,
        premultipliedAlpha: true,
        failIfMajorPerformanceCaveat: false,
      },
    },
    {
      api: 'webgl2',
      contextName: 'webgl2',
      antialias: false,
      attrs: { alpha: true, antialias: false },
    },
  ];

  if (supportsWebGL1) {
    for (const contextName of ['webgl', 'experimental-webgl'] as const) {
      attempts.push(
        {
          api: 'webgl1',
          contextName,
          antialias: true,
          attrs: {
            alpha: true,
            antialias: true,
            depth: true,
            stencil: false,
            premultipliedAlpha: true,
            failIfMajorPerformanceCaveat: false,
          },
        },
        {
          api: 'webgl1',
          contextName,
          antialias: false,
          attrs: {
            alpha: true,
            antialias: false,
            depth: true,
            stencil: false,
            premultipliedAlpha: true,
            failIfMajorPerformanceCaveat: false,
          },
        },
        {
          api: 'webgl1',
          contextName,
          antialias: false,
          attrs: { alpha: true, antialias: false },
        },
      );
    }
  }

  const errors: string[] = [];
  for (const attempt of attempts) {
    let gl: WebGLRenderingContext | WebGL2RenderingContext | null = null;
    try {
      gl = canvas.getContext(attempt.contextName, attempt.attrs) as
        | WebGLRenderingContext
        | WebGL2RenderingContext
        | null;
    } catch (err) {
      errors.push(`${attempt.contextName}(aa=${attempt.antialias}): ${String(err)}`);
      continue;
    }
    if (!gl || gl.isContextLost()) {
      errors.push(`${attempt.contextName}(aa=${attempt.antialias}): null`);
      continue;
    }

    try {
      const renderer = new THREE.WebGLRenderer({
        canvas,
        context: gl as WebGLRenderingContext,
        antialias: attempt.antialias,
        alpha: true,
        depth: true,
        stencil: false,
        premultipliedAlpha: true,
        powerPreference: 'low-power',
      });
      let glVer = 'unknown';
      let glRen = 'unknown';
      try {
        glVer = String(gl.getParameter(gl.VERSION) || 'unknown');
        glRen = String(gl.getParameter(gl.RENDERER) || 'unknown');
      } catch {
        // Ignore restricted GL parameter reads
      }
      console.info(
        `[KeyShiba-3D] initialized: api=${attempt.api} aa=${attempt.antialias} rev=${THREE.REVISION} version=${glVer} renderer=${glRen}`,
      );
      return renderer;
    } catch (err) {
      errors.push(`${attempt.contextName}(aa=${attempt.antialias}) renderer: ${String(err)}`);
    }
  }

  throw new Error(`WebGL unavailable (${errors.slice(0, 6).join('; ')})`);
}

/**
 * Original KeyShiba 3D Engine:
 * Sculpted directly from KeyShiba's iconic continuous BODY_SLICES mochi-pear silhouette
 * (NO KeyCat white sticker rim, NO bobblehead neck seam, NO tall KeyCat ears, NO wired mouse).
 */
export class KeyShibaEngine3D {
  public showKeyBubbles = true;
  public privacyMode = false;

  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly desk: KeyboardAndMouse3D;
  private readonly furSystem = new FurShaderSystem();

  private readonly catRoot = new THREE.Group();
  private readonly homePos = new THREE.Vector3(0.02, 0, -0.02);
  private readonly capGeoStart = createCapGeometry(0);
  private readonly capGeoEnd = createCapGeometry(1);
  private bodyGeo: THREE.BufferGeometry;
  private earGeo: THREE.BufferGeometry;
  private disposed = false;
  private readonly bodyMesh: THREE.Mesh;
  private outlineSamplePts: THREE.Vector3[];
  private currentContour: CatContourResolved = resolveCatContour(null);
  private lastContourKey = '';
  private tailFluffy = false;
  private tailShape: CatTailShape = 'default';
  private tailLengthScale = 1;
  // 犬类形态下尾巴根部前移进臀部椭球（猫为零向量）；同时作为卷尾/断尾的缩放枢轴
  private readonly tailRootOffset = new THREE.Vector3();
  private legLengthScale = 1;
  private morphology: 'cat' | 'dog' = 'cat';
  private bodyLengthScale = 1;
  private snoutStretch = 1;
  private armThicknessMul = 1;
  private snoutSY = 0.74;
  private snoutCenterZ = 0;
  private earMountX = 0.295;
  private earMountY = 0.255;
  private earMountZ = -0.015;
  private earBaseTilt = 0.06;
  private earBaseScale = 1.0;
  private eyePatchRx = EYE_MAX_RX;
  private eyePatchRy = EYE_MAX_RY;
  private noseBaseY = -0.042;
  private mouthEnabled = true;
  private whiskerMesh!: THREE.Mesh;
  private eyebrowMesh!: THREE.Mesh;
  private noseMesh!: THREE.Mesh;
  private mouthTube!: TaperTube3D;
  private blepMesh!: THREE.Mesh;
  private snoutMesh!: THREE.Mesh;
  private browDotMesh!: THREE.Mesh;
  private muzzleTuftMesh!: THREE.Mesh;
  private blazeMesh!: THREE.Mesh;
  private readonly eyebrowMat = new THREE.MeshBasicMaterial({
    color: '#4a3d35',
    depthTest: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  private readonly blepMat = new THREE.MeshBasicMaterial({
    color: '#f489a0',
    depthTest: true,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  private readonly yawnGroup = new THREE.Group();
  private readonly yowlGroup = new THREE.Group();
  private readonly lickTongueMesh!: THREE.Mesh;
  private readonly catShadow!: THREE.Mesh;
  private readonly hindPaws: Array<{
    mesh: THREE.Mesh;
    baseX: number;
    baseY: number;
    baseZ: number;
    outfitCuff: THREE.Group | null;
    outfitPants: SimpleLimb3D | null;
  }> = [];
  private readonly tailHitMeshes: THREE.Object3D[] = [];

  // Head mount tracks exact head pivot inside the continuous one-piece body mesh
  private readonly headMount = new THREE.Group();
  private readonly headsetGroup = new THREE.Group();
  private readonly headsetShaderMats: THREE.ShaderMaterial[] = [];
  private readonly headsetLedMat = new THREE.MeshBasicMaterial({ color: '#d4f53d' });
  private readonly headsetMicLedMat = new THREE.MeshBasicMaterial({ color: '#52f7d4' });
  private readonly sHeadset = new Spring1D(0, 5.4, 0.70);
  private headsetOn = false;
  private readonly collarGroup = new THREE.Group();
  private readonly collarMat: THREE.MeshBasicMaterial;
  private readonly bellGroup = new THREE.Group();
  private readonly collarY = 1.32;
  private readonly collarR: number;
  private readonly scarfGroup = new THREE.Group();
  private readonly scarfMat: THREE.MeshBasicMaterial;
  private readonly scarfDarkMat: THREE.MeshBasicMaterial;
  private readonly scarfLightMat: THREE.MeshBasicMaterial;
  private readonly scarfTailGroup = new THREE.Group();
  /** 圣诞红白条纹：沿围巾带的白色织纹段（仅 collarId==='christmas' 时显示）。 */
  private readonly scarfStripeGroup = new THREE.Group();
  private readonly scarfStripeMats: THREE.MeshBasicMaterial[] = [];
  private readonly scarfStripeLimbs: { update: (point: (t: number, out: THREE.Vector3) => void, radius: (t: number) => number) => void }[] = [];
  /** 圣诞三件套·毛衣：围巾正下方的红色针织小外套（含白绒边与金铃铛），随 scarfGroup 同步摆动。 */
  private readonly sweaterGroup = new THREE.Group();
  private readonly scarfTextTex: THREE.CanvasTexture;
  private readonly scarfTextMat: THREE.MeshBasicMaterial;
  private readonly scarfTextMesh: THREE.Mesh;
  private scarfTagConfig: CatNameTagConfig = {
    enabled: false,
    collarEnabled: false,
    name: '',
    strap: 'red',
    withBell: true,
    size: 'standard',
    fontStyle: 'rounded',
    showPawIcon: false,
  };
  private readonly nameTag3d: CatNameTag3D;

  private readonly ears: Array<{ group: THREE.Group; mesh: THREE.Mesh; s: -1 | 1; tilt: number }> = [];
  private readonly eyes: Array<{
    s: -1 | 1;
    mesh: THREE.Mesh;
    mat: THREE.ShaderMaterial;
    closedArc: THREE.Mesh;
    closedArcTube: TaperTube3D;
    squintSlit: THREE.Mesh;
    squintSlitTube: TaperTube3D;
    happyArc: THREE.Mesh;
    happyArcTube: TaperTube3D;
    blush: THREE.Mesh;
  }> = [];
  private readonly faceGroup = new THREE.Group();

  // Shared materials updated on skin switch
  private readonly pawMat: THREE.ShaderMaterial;
  private readonly toeMat = new THREE.MeshBasicMaterial({ color: '#343640', depthTest: true });
  private readonly lidArcMat = new THREE.MeshBasicMaterial({
    color: '#F2C14E',
    depthTest: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  private readonly squintMat = new THREE.MeshBasicMaterial({
    color: '#F2C14E',
    depthTest: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  private readonly whiskerMat = new THREE.MeshBasicMaterial({
    color: '#d4d8e0',
    transparent: true,
    opacity: 0.62,
    depthTest: true,
    depthWrite: false,
  });
  private readonly noseMat = new THREE.MeshBasicMaterial({
    color: '#ee8e9e',
    depthTest: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  private readonly mouthMat = new THREE.MeshBasicMaterial({
    color: '#5c524c',
    depthTest: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  private readonly blushMat = new THREE.MeshBasicMaterial({
    color: '#f4889e',
    map: makeBlushTexture(),
    transparent: true,
    opacity: 0,
    depthTest: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  private readonly tuckLineMat = new THREE.MeshBasicMaterial({
    color: '#aeb4c0',
    transparent: true,
    opacity: 0.36,
    depthTest: true,
    depthWrite: false,
  });
  // Breed sculpt materials (snout blob / shiba brow dots / schnauzer beard tuft)
  private readonly snoutMat = new THREE.MeshBasicMaterial({
    color: '#f7f1e0',
    vertexColors: true,
    depthTest: true,
  });
  private readonly eyebrowDotMat = new THREE.MeshBasicMaterial({
    color: '#f2e3c4',
    depthTest: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  private readonly muzzleTuftMat = new THREE.MeshBasicMaterial({
    color: '#e3e1da',
    depthTest: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  private readonly blazeMat = new THREE.MeshBasicMaterial({
    color: '#f9f4e8',
    depthTest: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  // Articulated sleek arms & graceful tail
  private readonly arms: Array<{
    s: -1 | 1;
    limb: SimpleLimb3D;
    paw: THREE.Mesh;
    tuckArc: THREE.Mesh;
    shoulderLocal: THREE.Vector3;
    shoulder: THREE.Vector3;
    c1: THREE.Vector3;
    c2: THREE.Vector3;
    hand: THREE.Vector3;
    outfitCuff: THREE.Group | null;
    outfitSleeve: SimpleLimb3D | null;
  }> = [];
  private readonly tailLimb: SimpleLimb3D;
  private readonly tailCurve: THREE.CatmullRomCurve3;
  // Sleek graceful KeyShiba tail curving smoothly out to the right & gently curling up at tip
  private readonly tailRestPts = [
    new THREE.Vector3(0.56, 0.24, -0.14),
    new THREE.Vector3(0.84, 0.16, -0.18),
    new THREE.Vector3(1.10, 0.24, -0.20),
    new THREE.Vector3(1.26, 0.42, -0.18),
    new THREE.Vector3(1.36, 0.56, -0.16),
    new THREE.Vector3(1.48, 0.62, -0.14),
  ];
  private readonly tailSleepPts = [
    new THREE.Vector3(0.56, 0.12, -0.14),
    new THREE.Vector3(0.96, 0.10, 0.02),
    new THREE.Vector3(1.14, 0.10, 0.30),
    new THREE.Vector3(1.04, 0.10, 0.58),
    new THREE.Vector3(0.82, 0.10, 0.72),
    new THREE.Vector3(0.56, 0.10, 0.76),
  ];
  private readonly tailThumpPts = [
    new THREE.Vector3(0.56, 0.24, -0.14),
    new THREE.Vector3(0.84, 0.12, -0.12),
    new THREE.Vector3(1.08, 0.06, -0.02),
    new THREE.Vector3(1.26, 0.05, 0.10),
    new THREE.Vector3(1.42, 0.05, 0.18),
    new THREE.Vector3(1.56, 0.06, 0.22),
  ];
  private readonly tailStretchPts = [
    new THREE.Vector3(0.54, 0.28, -0.16),
    new THREE.Vector3(0.76, 0.56, -0.24),
    new THREE.Vector3(0.92, 0.92, -0.28),
    new THREE.Vector3(0.98, 1.24, -0.26),
    new THREE.Vector3(0.90, 1.46, -0.20),
    new THREE.Vector3(0.76, 1.54, -0.14),
  ];
  private readonly tailScruffPts = [
    new THREE.Vector3(0.50, 0.14, -0.16),
    new THREE.Vector3(0.68, -0.06, -0.18),
    new THREE.Vector3(0.78, -0.26, -0.16),
    new THREE.Vector3(0.82, -0.44, -0.12),
    new THREE.Vector3(0.76, -0.56, -0.06),
    new THREE.Vector3(0.66, -0.62, 0.0),
  ];
  private readonly tailRecoilPts = [
    new THREE.Vector3(0.52, 0.16, -0.12),
    new THREE.Vector3(0.68, 0.12, 0.04),
    new THREE.Vector3(0.72, 0.10, 0.22),
    new THREE.Vector3(0.62, 0.10, 0.36),
    new THREE.Vector3(0.46, 0.10, 0.42),
    new THREE.Vector3(0.32, 0.10, 0.42),
  ];

  private readonly angerSprite: THREE.Sprite;
  private readonly dizzyStars: THREE.Sprite[] = [];
  private readonly popups: Popup3D[] = [];
  private readonly fxList: Fx3D[] = [];
  private readonly petMeshes: THREE.Object3D[] = [];
  private readonly raycaster = new THREE.Raycaster();

  // 240Hz Springs
  private readonly sShift = new Spring1D(0, 1.85, 0.72);
  private readonly sHunch = new Spring1D(0, 1.75, 0.78);
  private readonly sSquash = new Spring1D(0, 2.3, 0.54);
  private readonly sYaw = new Spring1D(0, 2.8, 0.72);
  private readonly sPitch = new Spring1D(-0.04, 2.6, 0.70);
  private readonly sRoll = new Spring1D(0, 2.4, 0.62);
  private readonly sGazeX = new Spring1D(0, 9.2, 0.94);
  private readonly sGazeY = new Spring1D(0, 9.2, 0.94);
  private readonly sEars = new Spring1D(0, 5.2, 0.36);
  private readonly sCross = new Spring1D(0, 1.8, 0.88);
  private readonly sCurious = new Spring1D(0, 3.6, 0.74);
  private readonly sDeskHop = new Spring1D(0, 9.2, 0.34);
  private readonly sScruff = new Spring1D(0, 5.0, 0.72);
  private readonly sScruffSwing = new Spring1D(0, 2.9, 0.24);
  private readonly sTailRecoil = new Spring1D(0, 7.6, 0.42);
  private readonly sPeek = new Spring1D(0, 4.4, 0.72);
  private readonly sPeekHover = new Spring1D(0, 5.8, 0.74);

  // Turntable 360° orbit camera springs (0 = iconic KeyShiba elevated front angle)
  private orbitAzimuthTarget = 0;
  private orbitElevTarget = 24.5;
  private readonly sOrbitAz = new Spring1D(0, 4.2, 0.86);
  private readonly sOrbitEl = new Spring1D(24.5, 4.2, 0.86);
  private readonly camAnchor = new THREE.Vector3(0.06, 0.82, 0.36);

  // ---------- 桌面摆件 + 环境氛围 ----------
  private deskProps3d!: DeskProps3D;
  private ambientFx!: AmbientFx3D;
  private readonly cupSteam = new CupSteamSim();
  private deskPropsOn: DeskPropsSettings = { ...DEFAULT_DESK_PROPS };
  /** 猫去喝水的片段：开始时刻（-1 = 没在进行） */
  private drinkStart = -1;
  private drinkAmt = 0;
  private drinkSide = 1;
  private drinkSipFired = false;
  private nextDrinkAt = 40;
  /** 雪天猫盯着雪花看 */
  private snowGazeAmt = 0;
  private snowGazeX = 0;
  private snowGazeY = -0.2;
  private snowGazePickAt = 0;
  private snowTrailLaid = false;
  private snowStampedAct: IdleAct3D | null = null;

  // State machine
  private currentSkin: CatSkinConfig | null = null;
  private privacyTypingAt = -Infinity;
  private currentPalette: FurPalette3D | null = null;
  private renderStyle: RenderStyle3D = '3d';
  private collarId: CollarColorId = 'none';
  private chromaKeyBg: string | null = null;
  private embedded = false;
  /** 工坊预览：禁用会闭眼/改尾姿的自动睡眠与 idle 小剧场，保证控件改动始终可见。 */
  private stablePreview = false;
  private renderScale = 1.0;
  private tailKeyMode: TailKeyMode = 'smart';
  private tailKeyIdSet = new Set<string>(DEFAULT_TAIL_KEY_IDS);
  private bend = { x: 0, z: 0, squash: 0, bellySwell: 0 };
  private headRot = { pitch: -0.04, yaw: 0, roll: 0 };

  // Basketball dance (motion track from DesktopDance): while dancing the cat stands up on
  // the keyboard, stretches a little taller and reproduces the captured routine with the
  // whole body (legs included). Whatever cat is active stays as-is.
  private danceOn = false;
  private danceTime = 0;
  private danceElapsed = 0;
  private danceBlend = 0;
  private danceStand = 0;
  private danceSquash = 0;
  private danceBallOnFloor = false;
  private danceMusicPending = false;
  private danceMusicPendingFor = 0;
  private danceHadMusic = false;
  private danceRestScaleY = 0.9;
  private readonly sDanceYaw = new Spring1D(0, 3.4, 0.82);
  private readonly danceBall = new THREE.Group();
  private readonly danceBallSeamMat = new THREE.MeshBasicMaterial({ color: '#2b1a10' });
  private readonly danceBallMat = new THREE.MeshBasicMaterial({ color: '#e9782b' });
  private readonly danceBallHiMat = new THREE.MeshBasicMaterial({ color: '#f6a45c' });
  private readonly danceLegs: Array<{ side: number; limb: SimpleLimb3D; foot: THREE.Mesh }> = [];
  private readonly danceHip = new THREE.Vector3();
  private readonly danceKnee = new THREE.Vector3();
  private readonly danceAnkle = new THREE.Vector3();
  private readonly danceTmp = new THREE.Vector3();
  private readonly danceRootTarget = new THREE.Vector3();
  private readonly danceBallWorld = new THREE.Vector3();
  private static readonly DANCE_BALL_RADIUS = 0.19;
  /** Dancer frame on the keyboard: floor height, stance centre, and world units per body height. */
  private static readonly DANCE_FLOOR_Y = 0.211;
  private static readonly DANCE_ORIGIN_X = 0.24;
  private static readonly DANCE_ORIGIN_Z = 1.0;
  private static readonly DANCE_SCALE = 1.5;
  private static readonly DANCE_STRETCH_Y = 1.12;
  /** Leg spacing as a fraction of shoulder width (the captured hips sit almost on one line). */
  private static readonly DANCE_STANCE = 0.58;

  private paws: { L: PawTrack3D; R: PawTrack3D };
  private tailTap = {
    keyId: null as string | null,
    t0: -100,
    dur: 0.17,
    from: 0,
    down: false,
    landAt: -100,
    reach: 0,
    hover: 0.12,
    tip: new THREE.Vector3(),
  };

  private rafId: number | null = null;
  private idleTimer: number | null = null;
  private isIdlePacing = false;
  private running = false;
  private displaySleeping = false;
  private deepSleepSinceMs = 0;
  private deepSleepFrozen = false;
  private lastFrameMs = 0;
  private nextActiveFrameMs = 0;
  private directRafMs: number | null = null;
  private refreshMs = 1000 / 60;
  private gameActive = false;
  private lastCamKey = '';
  private elapsed = 0;
  private lastInput = 0;
  private lastKey = -100;
  private lastMouse = -100;
  private lastMouseNX = 0.5;
  private lastMouseNY = 0.5;
  private hasGlobalScreenCursor = false;
  private eyeGazeMode: 'screen' | 'window' = 'screen';
  private screenGazeAnchor: ScreenGazeAnchorPoint | null = null;
  private cursorOverCat = false;
  private lastCursorRelX = 0.49;
  private lastCursorRelY = 0.37;
  private leftMouseDown = false;
  private rightMouseDown = false;
  private cursorNdc = new THREE.Vector2(0, 0);
  private cursorActiveAt = -100;
  private pointerSamples: Array<{ t: number; dist: number }> = [];
  private lastSampleX: number | null = null;
  private lastSampleY: number | null = null;
  private lastSampleT = -100;

  private petting = false;
  private petUntil = -100;
  private petX = 0;
  private rub = 0;
  private petStrokePrevX: number | null = null;
  private petStrokePrevY: number | null = null;
  private petStrokeDirX = 0;
  private petStrokeDirY = 0;
  private petStrokeTravel = 0;
  private petStrokeCount = 0;
  private petStrokeLastT = -100;
  private squintAmt = 0;
  private asleep = false;
  private sleepAmt = 0;
  private wakeAt = -100;
  private nextBlink = 2.8;
  private nextZ = 0;
  private privacyClose = 0;

  private strokes: number[] = [];
  private excite = 0;
  private tailPhase = 0;
  private annoy = 0;
  private lastPoke = -100;
  private isCross = false;
  private crossSince = -100;
  private crossHuffDir: -1 | 1 = -1;
  private thumpPhase = 0;
  private thumpLift = 0;
  private thumpLash = 0;
  private lastSlam = -100;
  private curiousUntil = -100;
  private idleAct: IdleAct3D | null = null;
  private nextIdleAct = 4.5;

  // Rich idle vignettes + interactive states (3D parity with 2D!)
  private dozeLidClose = 0;
  private dozeNod = 0;
  private dozeJoltFired = false;
  private yawnAmt = 0;
  private stretchAmt = 0;
  private groomAmt = 0;
  private groomLickAmt = 0;
  private groomEarPressL = 0;
  private groomEarPressR = 0;
  private groomSparkleFired = false;
  private kneadAmt = 0;
  private kneadPhase = 0;
  private hadHeartyPet = false;
  private petEndedAt = -100;
  private yawnDoneThisIdle = false;
  private dozeDoneThisIdle = false;

  private isDragging = false;
  private scruffDemoUntil = -100;
  private scruffAmt = 0;
  private scruffSwing = 0;
  private scruffDragVelX = 0;
  private dizzyUntil = -100;
  private dizzyAmt = 0;
  private dizzyPhase = 0;
  private dizzyWobblePhase = 0;
  private dizzyStarPhase = 0;
  private lastDizzySfxAt = -100;
  private scruffShakeXDir: -1 | 0 | 1 = 0;
  private scruffShakeXOpp = 0;
  private scruffShakeXTimes: number[] = [];
  private scruffShakeYDir: -1 | 0 | 1 = 0;
  private scruffShakeYOpp = 0;
  private scruffShakeYTimes: number[] = [];
  private scruffShakeLastAt = -100;
  private boopStartAt = -100;
  private boopUntil = -100;
  private boopAmt = 0;
  private boopCrossEye = 0;
  private boopSneezeFired = false;
  private boopShake = 0;
  private chinUntil = -100;
  private chinAmt = 0;
  private nextHeartAt = 0;
  private tailRecoil = 0;
  private tailGlanceUntil = -100;
  private tailGlanceAmt = 0;
  private tailPokeTimes: number[] = [];
  private tailLastPokeCurve: THREE.CatmullRomCurve3 | null = null;
  private tailLastPokeAt = -100;
  private tailYowlStartAt = -100;
  private tailYowlAmt = 0;
  private tailYowlWidth = 1;

  // Screen-edge peek mode (cat hides desk & lower torso off-edge, peeking ONLY its head & gripping paws!)
  private peekEdge: PeekEdge = 'none';
  private peekPreviewEdge: PeekEdge = 'none';
  private peekVisualEdge: 'left' | 'right' = 'left';
  private peekAmt = 0;
  private peekHover = 0;
  private peekHoveredNow = false;

  private readonly tmpV1 = new THREE.Vector3();
  private readonly tmpV2 = new THREE.Vector3();
  private readonly tmpV3 = new THREE.Vector3();
  private readonly tmpVec2 = new THREE.Vector2();
  private readonly tmpTailAttached = new THREE.Vector3();
  private readonly tmpTailLoose = new THREE.Vector3();
  private readonly tmpTailScratch = new THREE.Vector3();
  private readonly tmpTailShapeRoot = new THREE.Vector3();
  private readonly tmpTailPath = [
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
  ];
  private readonly tmpPawLocal = new THREE.Vector3();
  private readonly tmpPawQuatBase = new THREE.Quaternion();
  private readonly tmpPawQuatPriv = new THREE.Quaternion();
  private readonly tmpPawEuler = new THREE.Euler();
  private readonly tmpTailRingQuat = new THREE.Quaternion();
  private readonly tmpArmOff = new THREE.Vector3();
  private readonly tmpFxPos = new THREE.Vector3();
  private readonly tmpMat4 = new THREE.Matrix4();
  private readonly tmpPeekC1 = new THREE.Vector3();
  private readonly tmpPeekC2 = new THREE.Vector3();
  private readonly tmpGpL = new THREE.Vector3();
  private readonly tmpGpR = new THREE.Vector3();
  private readonly tmpGpTail = new THREE.Vector3();
  private readonly gpTailTipSmooth = new THREE.Vector3();
  private gpTailReach = 0;
  private gpTailHasPos = false;
  private lastGamepadInput = -100;
  private gpLastButtons = 0;
  private gpLastLtActive = false;
  private gpLastRtActive = false;
  private gpStickX = 0;
  private gpStickY = 0;
  private gpInputLive = false;
  private fpsCap = 0;
  private sleepTrimSent = false;
  public onDeepSleep: (() => void) | null = null;
  public onInteractionSync: ((ev: PetInteractionEvent) => void) | null = null;
  public onTreatUpdate: ((status: TreatStatusSnapshot) => void) | null = null;

  // Interactive "喂猫条" (Churu squeeze-tube treat) 3D prop & 5-phase state machine
  private treatGroup = new THREE.Group();
  private treatPropBuilt = false;
  private treatBodyMesh!: THREE.Mesh;
  private treatNozzleMesh!: THREE.Mesh;
  private treatRolledMesh!: THREE.Mesh;
  private treatPureeMesh!: THREE.Mesh;
  private treatTailCharmGroup = new THREE.Group();
  private treatCharmChicken = new THREE.Group();
  private treatCharmFish = new THREE.Group();
  private treatCharmLobster = new THREE.Group();
  private treatLobsterClaws = new THREE.Group();
  private treatFishDorsal!: THREE.Mesh;
  private treatFishTailMat!: THREE.ShaderMaterial;
  private treatBodyMat!: THREE.ShaderMaterial;
  private treatPureeMat!: THREE.ShaderMaterial;
  private externalRenderHook: ((dt: number) => void) | null = null;
  private crownGroup: THREE.Group | null = null;
  private crownVisible = false;
  private plushGroup: THREE.Group | null = null;
  private stickerHeadGroup: THREE.Group | null = null;
  private stickerTailGroup: THREE.Group | null = null;
  // —— 套装·宠物装扮（帽子/耳麦挂头部、斜挎包挂 scarfGroup、尾巴灯挂 scene） ——
  private petOutfitId: PetOutfitId = 'none';
  private outfitBuiltFor: PetOutfitId | null = null;
  private outfitHeadGroup: THREE.Group | null = null;
  private outfitBagGroup: THREE.Group | null = null;
  private outfitBagPivot: THREE.Group | null = null;
  private outfitMuffsActive = false;
  private outfitTailLightOn = false;
  private readonly outfitTailLight = new THREE.Group();
  private outfitTailLightGlowMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  private outfitTailLightShellMat = new THREE.MeshBasicMaterial({ color: '#888888' });
  // 全身装扮：长袖 / 裤管 / 裤腰 / 爪套 / 脚套 / 尾布套 / 尾环（所有套装共用几何，只换主题色）
  private readonly outfitPawMainMat = new THREE.MeshBasicMaterial({ color: '#7ac0c8', side: THREE.DoubleSide });
  private readonly outfitPawTrimMat = new THREE.MeshBasicMaterial({ color: '#ffe3ea', side: THREE.DoubleSide });
  private readonly outfitTailRingMat = new THREE.MeshBasicMaterial({ color: '#7ac0c8' });
  private readonly outfitTailRings: THREE.Mesh[] = [];
  private readonly outfitWaistBandGroup = new THREE.Group();
  private outfitTailSleeve: SimpleLimb3D | null = null;
  private outfitFullBodyOn = false;
  private outfitTailDecorOn = false;
  // 圣诞毛衣材质引用：套装外套直接复用该几何换主题色
  private sweaterCoatMat!: THREE.MeshBasicMaterial;
  private sweaterTrimMat!: THREE.MeshBasicMaterial;
  private sweaterBellMat!: THREE.MeshBasicMaterial;
  private readonly treatPouchTexCache = new Map<TreatFlavor, THREE.CanvasTexture>();
  private readonly treatPureeTexCache = new Map<TreatFlavor, THREE.CanvasTexture>();
  private treatActive = false;
  private treatFlavor: TreatFlavor = 'tuna';
  private treatPhase: TreatPhase = 'idle';
  private treatAmount = 1.0;
  private treatFedCount = 0;
  private treatAutoDemo = false;
  private treatAutoStartMs = 0;
  private treatSqueezing = false;
  private treatHasPointer = false;
  private treatPointerClientX = 0;
  private treatPointerClientY = 0;
  private treatNearTime = 0;
  private treatSwatUntil = -100;
  private treatSwatSide: -1 | 1 = 1;
  private treatAfterglowUntil = -100;
  private treatLickAmt = 0;
  private treatHugAmt = 0;
  private treatBlissAmt = 0;
  private treatImpatientAmt = 0;
  private treatPopScale = 0;
  private treatLickPhase = 0;
  private treatPawBouncePhase = 0;
  private treatSniffPhase = 0;
  private treatLastLickCycle = 0;
  private treatNextHeartAt = 0;
  private treatLastEmitMs = 0;
  private readonly treatPos = new THREE.Vector3(0.65, 1.32, 0.56);
  private readonly treatGoalPos = new THREE.Vector3(0.65, 1.32, 0.56);
  private readonly treatMouthWorld = new THREE.Vector3(0, 1.36, 0.25);
  private readonly treatDirVec = new THREE.Vector3(0.86, -0.42, 0.24).normalize();
  private readonly treatGripL = new THREE.Vector3();
  private readonly treatGripR = new THREE.Vector3();
  private readonly treatPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.56);
  private readonly treatHit = new THREE.Vector3();
  private readonly treatNdc = new THREE.Vector2();
  private readonly treatQuat = new THREE.Quaternion();
  private readonly treatXAxis = new THREE.Vector3(1, 0, 0);
  private readonly desktopStage?: HandoverStage;
  private readonly viewportSize = new THREE.Vector2();
  private film: {
    player: CastHandover;
    previous: CatSkinConfig;
    nextSkin: CatSkinConfig;
    visible: boolean;
    yowled: boolean;
  } | null = null;
  private handoverCoalesceTimer: number | null = null;
  private pendingHandoverFrom: CatSkinConfig | null = null;
  private pendingHandoverTarget: CatSkinConfig | null = null;
  /** Dog-only 3D shift-change film: the reference 4-flap cardboard-box swap —
   *  sink → close → vanish → reappear → open → rise → flatten. */
  private dogFilm: {
    from: CatSkinConfig;
    next: CatSkinConfig;
    startAt: number;
    switched: boolean;
    hits: number;
  } | null = null;
  private readonly dogFilmOffset = new THREE.Vector3();
  private dogFilmTilt = 0;
  private dogFilmYaw = 0;
  private dogFilmSniff = 0;
  /** 2.5D cardboard-box billboard pair: the BACK layer is the opaque box
   *  interior (behind the pet), the FRONT layer is the printed box shell with
   *  the mouth opening punched through (in front of the pet). The pet is
   *  sandwiched between them, so the opening always shows cardboard behind
   *  the head — never the desktop background. */
  private dogBox: {
    back: DogBoxLayer;
    front: DogBoxLayer;
  } | null = null;
  /** Frozen geometry-cloned stand-in of the resident dog during the shift-change fight. */
  private dogGhost: THREE.Group | null = null;
  private dogGhostX = 0;
  private dogGhostY = 0;
  private dogGhostTilt = 0;
  private dogGhostYaw = 0;
  private readonly handleContextRestored = (): void => {
    this.applyChromaKeyState();
    // WebGL 上下文恢复后强制重放键盘/鼠标/桌垫与宠物装扮，
    // 避免驱动在长时间待机回收资源后画面停在默认皮肤。
    this.reapplySkinState();
    this.wakeRendering();
  };

  constructor(
    canvas: HTMLCanvasElement,
    options?: { embedded?: boolean; stageHost?: HandoverStageHost; stablePreview?: boolean },
  ) {
    this.canvas = canvas;
    this.embedded = Boolean(options?.embedded);
    this.stablePreview = Boolean(options?.stablePreview);
    if (!this.embedded && options?.stageHost) {
      this.desktopStage = new HandoverStage(options.stageHost, canvas, () => {
        if (!this.disposed) this.resize();
      });
    }
    this.renderer = createResilientWebGLRenderer(canvas);
    this.renderer.setPixelRatio(Math.min(1.25, window.devicePixelRatio || 1));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.camera = new THREE.PerspectiveCamera(22, 1.35, 0.1, 100);
    this.desk = new KeyboardAndMouse3D(this.scene);
    this.desk.setGamepadHome(this.homePos.x, this.homePos.z + 0.98);
    this.deskProps3d = new DeskProps3D();
    this.ambientFx = new AmbientFx3D();
    this.deskProps3d.root.visible = false;
    this.ambientFx.root.visible = false;
    this.desk.deskGroup.add(this.deskProps3d.root, this.ambientFx.root);
    this.pawMat = this.furSystem.createMaterial('PAW');

    // 1) Original KeyShiba Continuous One-Piece Mochi-Pear Silhouette (exact BODY_SLICES proportions!)
    this.catRoot.position.copy(this.homePos);
    this.catRoot.scale.setScalar(0.90);
    this.scene.add(this.catRoot);

    // Soft studio contact shadow underneath the plush sitting body
    this.catShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.15, 1.75),
      new THREE.MeshBasicMaterial({
        map: makeSoftShadowTex(),
        transparent: true,
        depthWrite: false,
        opacity: 0.78,
      }),
    );
    this.catShadow.rotation.x = -Math.PI / 2;
    this.catShadow.position.set(0, 0.003, 0.02);
    this.catRoot.add(this.catShadow);

    // Exact measured KeyShiba BODY_SLICES (forehead 49 -> cheeks 60 -> plush neck 52 -> chest 62 -> belly 70 -> thighs 73 -> base 46)
    const bodyCurve = new THREE.CatmullRomCurve3(
      [
        [0.0, 0.0],
        [0.46, 0.006],
        [0.60, 0.06],
        [0.74, 0.19],
        [0.80, 0.43], // widest soft thighs!
        [0.76, 0.67], // plump belly
        [0.68, 0.91], // mid chest
        [0.60, 1.12], // upper chest
        [0.57, 1.32], // gentle plush neck (NO skinny KeyCat neck!)
        [0.65, 1.50], // chubby cheeks widest
        [0.61, 1.69], // eye line
        [0.52, 1.87], // forehead
        [0.34, 1.948], // crown shoulder
        [0.0, BODY_H], // smooth rounded crown peak
      ].map(([r, y]) => new THREE.Vector3(r, y, 0)),
      false,
      'centripetal',
    );
    this.outlineSamplePts = bodyCurve.getSpacedPoints(360);
    const profile = bodyCurve
      .getSpacedPoints(48)
      .map((q) => new THREE.Vector2(Math.max(0, q.x), q.y));
    profile[0].x = 0;
    profile[profile.length - 1].x = 0;

    this.bodyGeo = new THREE.LatheGeometry(profile, 56);
    // Bake Z_SCALE directly into geometry so 3D head-tilt vertex rotation has ZERO ellipse distortion!
    const bPos = this.bodyGeo.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      bPos.setZ(i, bPos.getZ(i) * Z_SCALE);
    }
    this.bodyGeo.computeVertexNormals();
    this.bodyGeo.setAttribute('rest', this.bodyGeo.attributes.position.clone());

    this.bodyMesh = new THREE.Mesh(this.bodyGeo, this.furSystem.createMaterial('CAT_BODY'));
    this.bodyMesh.frustumCulled = false;
    this.catRoot.add(this.bodyMesh);
    this.petMeshes.push(this.bodyMesh);

    // 2) Subtle Grounded Side Hind Paws tucked cleanly beside lower thighs (dangle softly when scruffed!)
    const pawGeo = this.makePlushPawGeo();
    for (const s of [-1, 1] as const) {
      // 后爪单独一份材质：.kspet 的 leftHindPaw / rightHindPaw 贴图只该落在后爪上。
      const hp = new THREE.Mesh(pawGeo, this.furSystem.createMaterial('PAW', s));
      hp.scale.set(0.185, 0.11, 0.165);
      const bx = s * 0.56;
      const by = 0.065;
      const bz = 0.34;
      hp.position.set(bx, by, bz);
      hp.rotation.y = s * 0.24;
      this.catRoot.add(hp);
      const outfitCuff = this.makeOutfitBand(this.outfitPawMainMat, this.outfitPawTrimMat);
      hp.add(outfitCuff);
      // 裤管：从大腿根接到后脚，不再只有脚踝一圈细带。
      const outfitPants = createCleanLimb(this.catRoot, {
        segments: 8,
        radial: 10,
        fill: this.outfitPawMainMat,
        capGeoStart: this.capGeoStart,
        capGeoEnd: this.capGeoEnd,
        order: 17,
      });
      outfitPants.update(
        (u, out) => out.set(mix(bx * 0.82, bx, u), mix(0.52, by + 0.03, u), mix(bz * 0.58, bz, u)),
        (u) => mix(0.17, 0.12, u),
      );
      outfitPants.fill.mesh.visible = false;
      for (const c of outfitPants.caps) c.visible = false;
      this.hindPaws.push({ mesh: hp, baseX: bx, baseY: by, baseZ: bz, outfitCuff, outfitPants });
    }

    // 3) Optional 3D Collar + Swinging Gold Bell (off by default to stay 100% pure original KeyShiba!)
    this.collarR = this.radiusAtY(this.collarY);
    const COLLAR_LIFT = 0.055;
    this.collarMat = withTowardEye(
      new THREE.MeshBasicMaterial({ color: '#d9483b' }),
      COLLAR_LIFT,
    ) as THREE.MeshBasicMaterial;
    const bellMat = withTowardEye(new THREE.MeshBasicMaterial({ color: '#edb938' }), COLLAR_LIFT);
    const band = createCleanLimb(this.collarGroup, {
      segments: 38,
      radial: 8,
      fill: this.collarMat,
      capGeoStart: this.capGeoStart,
      capGeoEnd: this.capGeoEnd,
      order: 2,
    });
    band.update(
      (t, out) => {
        const a = mix(-1.35, 1.35, t);
        out.set(
          Math.sin(a) * (this.collarR + 0.012),
          0.012 * (1 - Math.cos(a)),
          Math.cos(a) * (this.collarR + 0.012) * Z_SCALE,
        );
      },
      (t) => 0.032 * (0.28 + 0.72 * smoothstep(0, 0.22, Math.min(t, 1 - t))),
    );
    {
      const RB = 0.068;
      const ball = new THREE.Mesh(new THREE.SphereGeometry(RB, 20, 14), bellMat);
      const makeDecal = (color: string) =>
        withTowardEye(new THREE.MeshBasicMaterial({ color, depthTest: false }), COLLAR_LIFT + 0.01);
      const slit = new THREE.Mesh(new THREE.PlaneGeometry(0.068, 0.012), makeDecal('#1d1d1b'));
      slit.position.set(0, -0.020, Math.sqrt(RB * RB - 0.02 * 0.02) + 0.002);
      slit.rotation.x = -0.33;
      const glint = new THREE.Mesh(new THREE.CircleGeometry(0.014, 12), makeDecal('#fff6d8'));
      glint.position.set(-0.020, 0.022, Math.sqrt(RB * RB - 0.02 * 0.02 - 0.022 * 0.022) + 0.002);
      glint.rotation.set(-0.35, -0.35, 0);
      const loop = new THREE.Mesh(
        new THREE.TorusGeometry(0.019, 0.006, 8, 16),
        withTowardEye(new THREE.MeshBasicMaterial({ color: '#1d1d1b' }), COLLAR_LIFT),
      );
      loop.position.y = RB + 0.009;
      const hang = new THREE.Group();
      hang.position.y = -(RB + 0.016);
      hang.add(ball, slit, glint, loop);
      this.bellGroup.add(hang);
      this.bellGroup.position.set(0, -0.012, (this.collarR + 0.044) * Z_SCALE);
    }
    this.collarGroup.add(this.bellGroup);
    this.collarGroup.visible = false;
    this.catRoot.add(this.collarGroup);

    // 3a) KeyShiba knitted scarf (always-on accent accessory — mirrors Scarf2D, replaces the 3D collar!)
    {
      const R = this.collarR + 0.018;
      const SCARF_LIFT = 0.05;
      this.scarfMat = withTowardEye(
        new THREE.MeshBasicMaterial({ color: '#F59E42' }),
        SCARF_LIFT,
      ) as THREE.MeshBasicMaterial;
      this.scarfDarkMat = withTowardEye(
        new THREE.MeshBasicMaterial({ color: '#b4691a' }),
        SCARF_LIFT,
      ) as THREE.MeshBasicMaterial;
      this.scarfLightMat = withTowardEye(
        new THREE.MeshBasicMaterial({ color: '#fcd9a0' }),
        SCARF_LIFT + 0.004,
      ) as THREE.MeshBasicMaterial;

      const scarfProfile = (r: number, yOff: number) => ({
        point: (t: number, out: THREE.Vector3) => {
          const a = mix(-1.35, 1.35, t);
          out.set(Math.sin(a) * r, yOff + 0.014 * (1 - Math.cos(a)), Math.cos(a) * r * Z_SCALE);
        },
        width: (t: number) => 0.05 * (0.3 + 0.7 * smoothstep(0, 0.22, Math.min(t, 1 - t))),
      });

      // Main accent band
      const band = createCleanLimb(this.scarfGroup, {
        segments: 38,
        radial: 10,
        fill: this.scarfMat,
        capGeoStart: this.capGeoStart,
        capGeoEnd: this.capGeoEnd,
        order: 2,
      });
      const main = scarfProfile(R, 0);
      band.update(main.point, main.width);

      // Darker under-band (knit shadow layer)
      const under = createCleanLimb(this.scarfGroup, {
        segments: 38,
        radial: 10,
        fill: this.scarfDarkMat,
        capGeoStart: this.capGeoStart,
        capGeoEnd: this.capGeoEnd,
        order: 2,
      });
      const dark = scarfProfile(R - 0.001, -0.042);
      under.update(dark.point, dark.width);

      // Light top highlight stripe (knit sheen)
      const sheen = createCleanLimb(this.scarfGroup, {
        segments: 38,
        radial: 8,
        fill: this.scarfLightMat,
        capGeoStart: this.capGeoStart,
        capGeoEnd: this.capGeoEnd,
        order: 3,
      });
      const light = scarfProfile(R + 0.004, 0.03);
      sheen.update(light.point, (t) => 0.012 * (0.3 + 0.7 * smoothstep(0, 0.22, Math.min(t, 1 - t))));

      // Hanging tail with fringes (front-right, sways with head motion in placeHeadAndCollar)
      const tailLimb = createCleanLimb(this.scarfTailGroup, {
        segments: 14,
        radial: 8,
        fill: this.scarfMat,
        capGeoStart: this.capGeoStart,
        capGeoEnd: this.capGeoEnd,
        order: 2,
      });
      tailLimb.update(
        (t, out) => out.set(t * 0.012, -t * 0.15, 0.014 * Math.sin(t * Math.PI)),
        (t) => 0.05 * (1 - 0.22 * t),
      );
      for (let i = -1; i <= 1; i++) {
        const fringe = new THREE.Mesh(
          new THREE.CylinderGeometry(0.006, 0.0035, 0.05, 6),
          this.scarfLightMat,
        );
        fringe.position.set(0.012 + i * 0.017, -0.182, 0.014);
        fringe.rotation.z = i * 0.16;
        this.scarfTailGroup.add(fringe);
      }
      this.scarfTailGroup.position.set(R * 0.55, -0.02, R * 0.8 * Z_SCALE);
      this.scarfGroup.add(this.scarfTailGroup);

      // 绣字平面：名牌文字贴在围巾带正面
      const textCanvas = document.createElement('canvas');
      textCanvas.width = 256;
      textCanvas.height = 64;
      this.scarfTextTex = new THREE.CanvasTexture(textCanvas);
      this.scarfTextMat = withTowardEye(
        new THREE.MeshBasicMaterial({ map: this.scarfTextTex, transparent: true, depthTest: false }),
        SCARF_LIFT + 0.008,
      ) as THREE.MeshBasicMaterial;
      this.scarfTextMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.075), this.scarfTextMat);
      this.scarfTextMesh.renderOrder = 4;
      this.scarfTextMesh.position.set(0, 0.012, (R + 0.02) * Z_SCALE);
      this.scarfTextMesh.visible = false;
      this.scarfGroup.add(this.scarfTextMesh);

      this.scarfGroup.visible = true;
      this.catRoot.add(this.scarfGroup);

      // 圣诞红白条纹织纹：5 段白色弧带贴在围巾主带外缘（仅 collarId === 'christmas' 时可见）
      {
        const stripeMat = withTowardEye(
          new THREE.MeshBasicMaterial({ color: '#fcf6eb' }),
          SCARF_LIFT + 0.006,
        ) as THREE.MeshBasicMaterial;
        this.scarfStripeMats.push(stripeMat);
        for (let i = 0; i < 5; i++) {
          const c0 = 0.08 + i * 0.18;
          const limb = createCleanLimb(this.scarfStripeGroup, {
            segments: 6,
            radial: 8,
            fill: stripeMat,
            capGeoStart: this.capGeoStart,
            capGeoEnd: this.capGeoEnd,
            order: 4,
          });
          limb.update(
            (t, out) => {
              const a = mix(-1.35, 1.35, c0 + t * 0.075);
              out.set(Math.sin(a) * (R + 0.006), 0.014 * (1 - Math.cos(a)), Math.cos(a) * (R + 0.006) * Z_SCALE);
            },
            () => 0.028,
          );
          this.scarfStripeLimbs.push(limb);
        }
        this.scarfStripeGroup.visible = false;
        this.scarfGroup.add(this.scarfStripeGroup);
      }

      // 圣诞三件套·小外套（大肥鱼同款效果）：围巾正下方两段式红色针织外套
      // + 白色羊羔绒下摆 + 金铃铛扣（挂在 scarfGroup 上随头部姿态同步）。
      // 每段半径按该高度的身体半径取值外扩，避免下半段陷入变宽的身体。
      {
        const sweaterMat = withTowardEye(
          new THREE.MeshBasicMaterial({ color: '#c43b31' }),
          SCARF_LIFT - 0.002,
        ) as THREE.MeshBasicMaterial;
        const trimMat = withTowardEye(
          new THREE.MeshBasicMaterial({ color: '#f6f1e6' }),
          SCARF_LIFT,
        ) as THREE.MeshBasicMaterial;
        const bellMat = withTowardEye(
          new THREE.MeshBasicMaterial({ color: '#e8b45c' }),
          SCARF_LIFT + 0.002,
        ) as THREE.MeshBasicMaterial;
        // 材质引用留存：套装外套复用毛衣几何换主题色（this.sweaterCoatMat 等）
        this.sweaterCoatMat = sweaterMat;
        this.sweaterTrimMat = trimMat;
        this.sweaterBellMat = bellMat;
        // 一整片外套壳：沿身体半径逐层采样，360° 包住胸腹到臀部（连续衣身，不是只包前胸的小围兜）
        const Y_LEVELS = [-0.20, -0.27, -0.34, -0.41, -0.48, -0.55, -0.60, -0.66];
        const A_STEPS = 40;
        const coatR = (y: number) => this.radiusAtY(this.collarY + y) + 0.026;
        const positions: number[] = [];
        for (const y of Y_LEVELS) {
          const r = coatR(y);
          for (let i = 0; i <= A_STEPS; i++) {
            const a = mix(-Math.PI, Math.PI, i / A_STEPS);
            positions.push(Math.sin(a) * r, y + 0.014 * (1 - Math.cos(a)), Math.cos(a) * r * Z_SCALE);
          }
        }
        const indices: number[] = [];
        for (let j = 0; j < Y_LEVELS.length - 1; j++) {
          for (let i = 0; i < A_STEPS; i++) {
            const p = j * (A_STEPS + 1) + i;
            indices.push(p, p + 1, p + A_STEPS + 1, p + 1, p + A_STEPS + 2, p + A_STEPS + 1);
          }
        }
        const coatGeo = new THREE.BufferGeometry();
        coatGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        coatGeo.setIndex(indices);
        coatGeo.computeVertexNormals();
        sweaterMat.side = THREE.DoubleSide;
        const coatMesh = new THREE.Mesh(coatGeo, sweaterMat);
        this.sweaterGroup.add(coatMesh);
        // 白色羊羔绒下摆
        const trimBand = createCleanLimb(this.sweaterGroup, {
          segments: 40,
          radial: 10,
          fill: trimMat,
          capGeoStart: this.capGeoStart,
          capGeoEnd: this.capGeoEnd,
          capStart: false,
          capEnd: false,
          order: 2,
        });
        const hemY = -0.66;
        const hemR = coatR(hemY) + 0.014;
        trimBand.update(
          (t: number, out: THREE.Vector3) => {
            const a = mix(-Math.PI, Math.PI, t);
            out.set(Math.sin(a) * hemR, hemY + 0.014 * (1 - Math.cos(a)), Math.cos(a) * hemR * Z_SCALE);
          },
          () => 0.046,
        );
        // 金铃铛扣：胸口大铃铛 + 腹部小圆扣（大肥鱼同款）
        const bell = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 10), bellMat);
        bell.position.set(0, -0.36, (coatR(-0.36) + 0.05) * Z_SCALE);
        this.sweaterGroup.add(bell);
        const button = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), bellMat);
        button.position.set(0, -0.52, (coatR(-0.52) + 0.05) * Z_SCALE);
        this.sweaterGroup.add(button);
        this.sweaterGroup.visible = false;
        this.scarfGroup.add(this.sweaterGroup);

        // 裤腰 + 裤脚饰边：和长袖/裤管共用主题色，挂围巾节点随身体呼吸。
        this.outfitWaistBandGroup.visible = false;
        this.scarfGroup.add(this.outfitWaistBandGroup);
        // 短裤/胯部衣壳：把外套下摆和裤腰连起来，360° 包住下半身，避免露出一圈黑身体。
        const shortsLevels = [-0.66, -0.72, -0.78, -0.84];
        const shortsSteps = 40;
        const shortsPositions: number[] = [];
        for (const y of shortsLevels) {
          const r = this.radiusAtY(this.collarY + y) + 0.030;
          for (let i = 0; i <= shortsSteps; i++) {
            const a = mix(-Math.PI, Math.PI, i / shortsSteps);
            shortsPositions.push(Math.sin(a) * r, y + 0.012 * (1 - Math.cos(a)), Math.cos(a) * r * Z_SCALE);
          }
        }
        const shortsIndices: number[] = [];
        for (let j = 0; j < shortsLevels.length - 1; j++) {
          for (let i = 0; i < shortsSteps; i++) {
            const p = j * (shortsSteps + 1) + i;
            shortsIndices.push(p, p + 1, p + shortsSteps + 1, p + 1, p + shortsSteps + 2, p + shortsSteps + 1);
          }
        }
        const shortsGeo = new THREE.BufferGeometry();
        shortsGeo.setAttribute('position', new THREE.Float32BufferAttribute(shortsPositions, 3));
        shortsGeo.setIndex(shortsIndices);
        shortsGeo.computeVertexNormals();
        const shortsMesh = new THREE.Mesh(shortsGeo, this.outfitPawMainMat);
        shortsMesh.renderOrder = 18;
        this.outfitWaistBandGroup.add(shortsMesh);
        const waistY = -0.86;
        const waistR = (y: number) => this.radiusAtY(this.collarY + y) + 0.030;
        const waistBand = createCleanLimb(this.outfitWaistBandGroup, {
          segments: 40,
          radial: 10,
          fill: this.outfitPawMainMat,
          capGeoStart: this.capGeoStart,
          capGeoEnd: this.capGeoEnd,
          capStart: false,
          capEnd: false,
          order: 20,
        });
        waistBand.update(
          (t, out) => {
            const a = mix(-Math.PI, Math.PI, t);
            out.set(Math.sin(a) * waistR(waistY), waistY + 0.012 * (1 - Math.cos(a)), Math.cos(a) * waistR(waistY) * Z_SCALE);
          },
          () => 0.052,
        );
        const trimY = -0.94;
        const waistTrim = createCleanLimb(this.outfitWaistBandGroup, {
          segments: 40,
          radial: 8,
          fill: this.outfitPawTrimMat,
          capGeoStart: this.capGeoStart,
          capGeoEnd: this.capGeoEnd,
          capStart: false,
          capEnd: false,
          order: 21,
        });
        waistTrim.update(
          (t, out) => {
            const a = mix(-Math.PI, Math.PI, t);
            out.set(Math.sin(a) * waistR(trimY), trimY + 0.010 * (1 - Math.cos(a)), Math.cos(a) * waistR(trimY) * Z_SCALE);
          },
          () => 0.030,
        );
      }
    }

    // 3b) Optional Customizable 3D Cat Collar Name Tag
    this.nameTag3d = new CatNameTag3D(this.collarR);
    this.catRoot.add(this.nameTag3d.collarTagRoot);

    // 4) Head Mount (tracks exact head center y=HEAD_CY inside continuous body mesh!)
    this.headMount.position.set(0, HEAD_CY, 0);
    this.catRoot.add(this.headMount);

    // 5) Compact Rounded KeyShiba 3D Ears (snug, slightly upright triangular cat tips; dynamically reshaped per earShape!)
    this.earGeo = this.buildEarGeometry('cat');
    this.syncEarPaintBox();
    for (const s of [-1, 1] as const) {
      const g = new THREE.Group();
      g.position.set(s * 0.295, 0.255, -0.015);
      g.rotation.set(-0.06, 0, -s * 0.06);
      g.scale.set(1.0, 1.04, 1.0);
      const mesh = new THREE.Mesh(this.earGeo, this.furSystem.createMaterial('EAR', s));
      mesh.scale.set(1, 1, 0.56);
      g.add(mesh);
      this.headMount.add(g);
      this.ears.push({ group: g, mesh, s, tilt: 0.06 });
      this.petMeshes.push(mesh);
    }

    // 6) Curved Surface-Conforming KeyShiba Eyes + Petting Lazy Slits + Closed Sleep Arcs + Soft Blush
    for (const s of [-1, 1] as const) {
      const lx = s * 0.232;
      const ly = 0.105; // headMount local -> world y = 1.665 (exact KeyShiba eye line!)

      const eyeGeo = this.makeCurvedFacePatchGeo(lx, ly, EYE_MAX_RX, EYE_MAX_RY, 0.024, 20);
      const eyeMat = createEyeShaderMaterial(s);
      const eyeMesh = new THREE.Mesh(eyeGeo, eyeMat);
      eyeMesh.renderOrder = 10;

      // Gentle U-shaped closed arc for sleep / password privacy / blink
      const closedArc = new TaperTube3D(18, 6, this.lidArcMat, 14);
      closedArc.update(
        (t, out) => {
          const x = lx + mix(-0.132, 0.132, t);
          const y = ly - 0.042 * Math.sin(t * Math.PI);
          out.set(x, y, this.surfaceZ(x, y) + 0.028);
        },
        (t) => 0.012 + 0.005 * Math.sin(t * Math.PI),
      );
      closedArc.mesh.visible = false;

      // Original KeyShiba sleek thin lazy-slanted horizontal squint slits when petting!
      const squintSlit = new TaperTube3D(18, 6, this.squintMat, 14);
      squintSlit.update(
        (t, out) => {
          const x = lx + mix(-0.132, 0.132, t);
          const y = ly - 0.012 * Math.sin(t * Math.PI) - s * (t - 0.5) * 0.016;
          out.set(x, y, this.surfaceZ(x, y) + 0.028);
        },
        (t) => 0.011 + 0.004 * Math.sin(t * Math.PI),
      );
      squintSlit.mesh.visible = false;

      // Cozy upturned happy curved arc (◠) for yawn, stretch & chin-scratch bliss!
      const happyArc = new TaperTube3D(18, 6, this.lidArcMat, 14);
      happyArc.update(
        (t, out) => {
          const x = lx + mix(-0.128, 0.128, t);
          const y = ly - 0.014 + 0.050 * Math.sin(t * Math.PI);
          out.set(x, y, this.surfaceZ(x, y) + 0.028);
        },
        (t) => 0.012 + 0.005 * Math.sin(t * Math.PI),
      );
      happyArc.mesh.visible = false;

      const blushGeo = this.makeCurvedFacePatchGeo(lx + s * 0.06, ly - 0.155, 0.10, 0.056, 0.016, 8);
      const blush = new THREE.Mesh(blushGeo, this.blushMat);
      blush.renderOrder = 9;
      blush.visible = false;

      this.headMount.add(blush, eyeMesh, closedArc.mesh, squintSlit.mesh, happyArc.mesh);
      this.eyes.push({
        s,
        mesh: eyeMesh,
        mat: eyeMat,
        closedArc: closedArc.mesh,
        closedArcTube: closedArc,
        squintSlit: squintSlit.mesh,
        squintSlitTube: squintSlit,
        happyArc: happyArc.mesh,
        happyArcTube: happyArc,
        blush,
      });
    }

    // 7) Dainty Short KeyShiba Cheek Whiskers + Optional Sculpted Eyebrows (1 static draw call each!)
    this.whiskerMesh = new THREE.Mesh(this.buildWhiskersGeometry(), this.whiskerMat);
    this.whiskerMesh.renderOrder = 12;
    this.eyebrowMesh = new THREE.Mesh(new THREE.BufferGeometry(), this.eyebrowMat);
    this.eyebrowMesh.renderOrder = 13;
    this.eyebrowMesh.visible = false;
    this.headMount.add(this.whiskerMesh, this.eyebrowMesh);

    // 8) Delicate 3D Nose, Sculpted Mouth & Optional Blep Tongue
    {
      const NY = -0.042;
      this.noseMesh = new THREE.Mesh(this.buildNoseGeometry('cat', 1.0), this.noseMat);
      this.noseMesh.position.set(0, NY, this.surfaceZ(0, NY) + 0.024);
      this.noseMesh.renderOrder = 12;

      this.mouthTube = new TaperTube3D(24, 4, this.mouthMat, 12);
      this.updateMouthTube('w', 1.0, NY, 0.0);

      const blepShape = new THREE.Shape();
      blepShape.moveTo(-0.024, 0.0);
      blepShape.bezierCurveTo(-0.028, -0.052, 0.028, -0.052, 0.024, 0.0);
      blepShape.closePath();
      this.blepMesh = new THREE.Mesh(new THREE.ShapeGeometry(blepShape, 10), this.blepMat);
      this.blepMesh.position.set(0, NY - 0.036, this.surfaceZ(0, NY - 0.046) + 0.022);
      this.blepMesh.renderOrder = 11;
      this.blepMesh.visible = false;

      // 8b) Breed sculpt meshes (hidden on cats; rebuilt per contour in applyContourGeometry)
      this.snoutMesh = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 14), this.snoutMat);
      this.snoutMesh.visible = false;
      this.browDotMesh = new THREE.Mesh(new THREE.BufferGeometry(), this.eyebrowDotMat);
      this.browDotMesh.visible = false;
      this.muzzleTuftMesh = new THREE.Mesh(new THREE.BufferGeometry(), this.muzzleTuftMat);
      this.muzzleTuftMesh.visible = false;
      this.blazeMesh = new THREE.Mesh(new THREE.BufferGeometry(), this.blazeMat);
      this.blazeMesh.visible = false;
      this.blazeMesh.renderOrder = 11;
      this.faceGroup.add(this.snoutMesh, this.browDotMesh, this.muzzleTuftMesh, this.blazeMesh);

      this.faceGroup.add(this.noseMesh, this.mouthTube.mesh, this.blepMesh);
      this.headMount.add(this.faceGroup);

      // 8a) Expressive 3D Yawn Mouth (cat "ω" upper lip anchored strictly BELOW nose + soft rounded jaw & nested pink tongue!)
      const yawnY = -0.092;
      const yawnZ = Math.max(this.surfaceZ(0, yawnY), this.surfaceZ(0, yawnY - 0.06)) + 0.030;
      const yawnShape = new THREE.Shape();
      yawnShape.moveTo(0, -0.008);
      yawnShape.quadraticCurveTo(0.036, 0.005, 0.068, -0.014);
      yawnShape.bezierCurveTo(0.082, -0.048, 0.058, -0.104, 0, -0.104);
      yawnShape.bezierCurveTo(-0.058, -0.104, -0.082, -0.048, -0.068, -0.014);
      yawnShape.quadraticCurveTo(-0.036, 0.005, 0, -0.008);
      const yawnOuter = new THREE.Mesh(
        new THREE.ShapeGeometry(yawnShape, 18),
        new THREE.MeshBasicMaterial({
          color: '#6d2c3e',
          depthTest: true,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
        }),
      );
      yawnOuter.renderOrder = 15;

      const tongueShape = new THREE.Shape();
      tongueShape.moveTo(-0.046, -0.064);
      tongueShape.quadraticCurveTo(0, -0.045, 0.046, -0.064);
      tongueShape.bezierCurveTo(0.042, -0.097, -0.042, -0.097, -0.046, -0.064);
      const yawnTongue = new THREE.Mesh(
        new THREE.ShapeGeometry(tongueShape, 14),
        new THREE.MeshBasicMaterial({
          color: '#ff9bb3',
          depthTest: true,
          polygonOffset: true,
          polygonOffsetFactor: -4,
          polygonOffsetUnits: -4,
        }),
      );
      yawnTongue.position.set(0, 0, 0.004);
      yawnTongue.renderOrder = 16;
      this.yawnGroup.add(yawnOuter, yawnTongue);
      this.yawnGroup.position.set(0, yawnY, yawnZ);
      this.yawnGroup.rotation.x = 0.14;
      this.yawnGroup.visible = false;
      this.headMount.add(this.yawnGroup);

      // 8b) Expressive 3D Cat Yowl Mouth ("老吴~" angry meow — plush feline "ω" upper muzzle lip, tapered rounded lower jaw & nested pink tongue!)
      const yowlShape = new THREE.Shape();
      yowlShape.moveTo(0, -0.009);
      yowlShape.quadraticCurveTo(0.032, 0.004, 0.062, -0.014);
      yowlShape.bezierCurveTo(0.072, -0.044, 0.048, -0.094, 0, -0.094);
      yowlShape.bezierCurveTo(-0.048, -0.094, -0.072, -0.044, -0.062, -0.014);
      yowlShape.quadraticCurveTo(-0.032, 0.004, 0, -0.009);
      const yowlOuter = new THREE.Mesh(
        new THREE.ShapeGeometry(yowlShape, 18),
        new THREE.MeshBasicMaterial({
          color: '#632234',
          depthTest: true,
          polygonOffset: true,
          polygonOffsetFactor: -4,
          polygonOffsetUnits: -4,
        }),
      );
      yowlOuter.renderOrder = 16;

      const yowlTongueShape = new THREE.Shape();
      yowlTongueShape.moveTo(-0.039, -0.056);
      yowlTongueShape.quadraticCurveTo(0, -0.040, 0.039, -0.056);
      yowlTongueShape.bezierCurveTo(0.035, -0.088, -0.035, -0.088, -0.039, -0.056);
      const yowlTongue = new THREE.Mesh(
        new THREE.ShapeGeometry(yowlTongueShape, 14),
        new THREE.MeshBasicMaterial({
          color: '#ff8fa8',
          depthTest: true,
          polygonOffset: true,
          polygonOffsetFactor: -5,
          polygonOffsetUnits: -5,
        }),
      );
      yowlTongue.position.set(0, 0, 0.004);
      yowlTongue.renderOrder = 17;
      this.yowlGroup.add(yowlOuter, yowlTongue);
      this.yowlGroup.position.set(0, yawnY, yawnZ + 0.001);
      this.yowlGroup.rotation.x = 0.14;
      this.yowlGroup.visible = false;
      this.headMount.add(this.yowlGroup);

      this.lickTongueMesh = new THREE.Mesh(
        new THREE.CircleGeometry(0.040, 16),
        new THREE.MeshBasicMaterial({
          color: '#ff9bb3',
          depthTest: true,
          polygonOffset: true,
          polygonOffsetFactor: -4,
          polygonOffsetUnits: -4,
        }),
      );
      this.lickTongueMesh.scale.set(0.88, 1.08, 1);
      this.lickTongueMesh.position.set(0, -0.112, this.surfaceZ(0, -0.112) + 0.032);
      this.lickTongueMesh.renderOrder = 16;
      this.lickTongueMesh.visible = false;
      this.headMount.add(this.lickTongueMesh);
    }

    // 8b) Sculpted 3D Gaming Headset (auto-equipped on PC game detection or manual toggle!)
    this.buildGamingHeadset();

    // 9) Graceful Tapered 3D KeyShiba Tail (ZERO white border!)
    this.tailCurve = new THREE.CatmullRomCurve3(
      this.tailRestPts.map((q) => q.clone()),
      false,
      'catmullrom',
      0.5,
    );
    this.tailLimb = createCleanLimb(this.scene, {
      segments: 22,
      radial: 10,
      fill: this.furSystem.createMaterial('TAIL'),
      capGeoStart: this.capGeoStart,
      capGeoEnd: this.capGeoEnd,
      capStart: false,
      limbUv: true,
    });
    this.tailHitMeshes.push(this.tailLimb.fill.mesh, ...this.tailLimb.caps);
    // 套装·尾巴布套 + 主题环：复用同一条 tailCurve，逐帧吸附到尾巴中段。
    this.outfitTailSleeve = createCleanLimb(this.scene, {
      segments: 16,
      radial: 10,
      fill: this.outfitPawMainMat,
      capGeoStart: this.capGeoStart,
      capGeoEnd: this.capGeoEnd,
      capStart: false,
      capEnd: false,
      order: 19,
    });
    this.outfitTailSleeve.update(
      (u, out) => this.tailCurve.getPoint(0.18 + u * 0.66, out),
      (u) => this.tailRadiusAt(0.18 + u * 0.66) + 0.016,
    );
    this.outfitTailSleeve.fill.mesh.visible = false;
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.14, 8, 20), this.outfitTailRingMat);
      ring.renderOrder = 22;
      ring.visible = false;
      this.scene.add(ring);
      this.outfitTailRings.push(ring);
    }

    // 10) Sleek Unified KeyShiba Arms + Soft Sculpted Plush Paws (tuck neatly onto front belly when idle!)
    const singleToeGeo = new THREE.PlaneGeometry(0.024, 0.28);
    singleToeGeo.rotateX(-Math.PI / 2);
    const mergedToesGeo = mergeStaticGeometries([
      { geo: singleToeGeo, matrix: new THREE.Matrix4().makeTranslation(-0.28, 0.68, 0.70) },
      { geo: singleToeGeo, matrix: new THREE.Matrix4().makeTranslation(0.28, 0.68, 0.70) },
    ]);
    singleToeGeo.dispose();

    for (const s of [-1, 1] as const) {
      const limb = createCleanLimb(this.scene, {
        segments: 16,
        radial: 10,
        fill: this.furSystem.createMaterial('ARM', s),
        capGeoStart: this.capGeoStart,
        capGeoEnd: this.capGeoEnd,
        order: 18,
        limbUv: true,
      });
      const paw = new THREE.Mesh(pawGeo, this.pawMat);
      paw.renderOrder = 20;
      const toes = new THREE.Mesh(mergedToesGeo, this.toeMat);
      toes.renderOrder = 21;
      paw.add(toes);

      const tuckArc = new THREE.Mesh();
      tuckArc.visible = false;
      this.scene.add(paw);
      const outfitCuff = this.makeOutfitBand(this.outfitPawMainMat, this.outfitPawTrimMat);
      this.scene.add(outfitCuff);
      // 长袖：沿前臂曲线铺满肩到腕，爪套只作为袖口收尾。
      const outfitSleeve = createCleanLimb(this.scene, {
        segments: 12,
        radial: 10,
        fill: this.outfitPawMainMat,
        capGeoStart: this.capGeoStart,
        capGeoEnd: this.capGeoEnd,
        order: 19,
      });
      outfitSleeve.update(
        (u, out) => out.set(s * (0.54 - 0.26 * u), 0.78 - 0.44 * u, 0.22 + 0.32 * u),
        (u) => mix(0.136, 0.100, u),
      );
      outfitSleeve.fill.mesh.visible = false;
      for (const c of outfitSleeve.caps) c.visible = false;
      this.arms.push({
        s,
        limb,
        paw,
        tuckArc,
        outfitCuff,
        outfitSleeve,
        // Cozy mid-lower plush flank shoulder (matches approved 2D 0.65/±43 proportions — shorter, cuter arms!)
        shoulderLocal: new THREE.Vector3(s * 0.54, 0.78, 0.22),
        shoulder: new THREE.Vector3(),
        c1: new THREE.Vector3(),
        c2: new THREE.Vector3(),
        hand: new THREE.Vector3(),
      });
    }

    const mkTrack = (side: -1 | 1): PawTrack3D => {
      const pos = new THREE.Vector3(side * 0.28, 0.34, 0.62);
      return {
        side,
        pos,
        from: pos.clone(),
        last: pos.clone(),
        spring: new Spring3D(pos, 3.6, 0.78),
        keyId: null,
        t0: -100,
        dur: 0.08,
        down: false,
        lastActive: -100,
        tuckWeight: 1,
      };
    };
    this.paws = { L: mkTrack(-1), R: mkTrack(1) };

    // 11) Comic anger mark 💢 sprite & orbiting golden dizzy stars ⭐ halo
    this.angerSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: getFxTexture('anger'), depthTest: false, transparent: true }),
    );
    this.angerSprite.renderOrder = 45;
    this.angerSprite.visible = false;
    this.scene.add(this.angerSprite);

    for (let i = 0; i < 3; i++) {
      const star = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: getFxTexture('dizzyStar'), depthTest: false, transparent: true }),
      );
      star.renderOrder = 46;
      star.visible = false;
      this.scene.add(star);
      this.dizzyStars.push(star);
    }

    // 12) Sculpted 3D Churu Squeeze-Tube Cat Treat ("喂猫条") — lazily built on first startTreatMode()
    // so idle startup never allocates 512x512 pouch / 128x128 puree / crimp textures or shaders!
    this.treatGroup.visible = false;

    this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
    this.applyChromaKeyState();
    this.resize();
  }

  /**
   * Builds sculpted over-ear gaming headphones on `headMount`:
   * - Arched padded headband curves cleanly behind the cat's ears (zero ear clipping!)
   * - Plush memory-foam cushions hug the chubby cheeks with brushed-titanium yokes
   * - Luminous KeyShiba-lime / cyan-RGB breathing LED rings + curved boom microphone
   */
  private buildGamingHeadset(): void {
    const shellMat = createHeadsetMaterial('#242934', 0.28, 0.28, '#8da4c9');
    const padMat = createHeadsetMaterial('#384050', 0.12, 0.16, '#7f8da6');
    const metalMat = createHeadsetMaterial('#a2afc4', 0.58, 0.34, '#e6f0ff');
    const boomMat = createHeadsetMaterial('#202530', 0.20, 0.20, '#7889a6');
    this.headsetShaderMats.push(shellMat, padMat, metalMat, boomMat);

    // Collect static headset meshes by material and merge into 6 single draw calls (was 23 draw calls / 10.2k tris!)
    const shellParts: Array<{ geo: THREE.BufferGeometry; matrix?: THREE.Matrix4 }> = [];
    const padParts: Array<{ geo: THREE.BufferGeometry; matrix?: THREE.Matrix4 }> = [];
    const metalParts: Array<{ geo: THREE.BufferGeometry; matrix?: THREE.Matrix4 }> = [];
    const ledParts: Array<{ geo: THREE.BufferGeometry; matrix?: THREE.Matrix4 }> = [];
    const disposeLater: THREE.BufferGeometry[] = [];

    const makeLocalMat = (
      pos: [number, number, number],
      rot: [number, number, number],
      scl: [number, number, number],
    ) => {
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2]));
      m.compose(new THREE.Vector3(...pos), q, new THREE.Vector3(...scl));
      return m;
    };

    // 1) Main outer headband arch curving smoothly behind the upright cat ears!
    const archCurve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(-0.675, 0.09, -0.015),
        new THREE.Vector3(-0.635, 0.33, -0.068),
        new THREE.Vector3(-0.36, 0.495, -0.106),
        new THREE.Vector3(0.0, 0.535, -0.114),
        new THREE.Vector3(0.36, 0.495, -0.106),
        new THREE.Vector3(0.635, 0.33, -0.068),
        new THREE.Vector3(0.675, 0.09, -0.015),
      ],
      false,
      'centripetal',
    );
    const bandGeo = new THREE.TubeGeometry(archCurve, 28, 0.046, 10, false);
    const bPos = bandGeo.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      const z = bPos.getZ(i);
      const y = bPos.getY(i);
      const crownW = smoothstep(0.18, 0.52, y);
      bPos.setZ(i, z - crownW * 0.012);
    }
    bandGeo.computeVertexNormals();
    shellParts.push({ geo: bandGeo });
    disposeLater.push(bandGeo);

    // Soft plush inner headband cushion under the crown
    const padPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 12; i++) {
      const u = mix(0.24, 0.76, i / 12);
      const p = archCurve.getPoint(u);
      padPts.push(new THREE.Vector3(p.x * 0.96, p.y - 0.036, p.z + 0.012));
    }
    const innerPadGeo = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(padPts, false, 'centripetal'),
      16,
      0.032,
      8,
      false,
    );
    padParts.push({ geo: innerPadGeo });
    disposeLater.push(innerPadGeo);

    // Brushed-titanium headband slider arms
    for (const s of [-1, 1] as const) {
      const sliderPts = [
        archCurve.getPoint(s < 0 ? 0.02 : 0.98),
        archCurve.getPoint(s < 0 ? 0.09 : 0.91),
        archCurve.getPoint(s < 0 ? 0.16 : 0.84),
      ];
      const sliderGeo = new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(sliderPts),
        8,
        0.052,
        8,
        false,
      );
      metalParts.push({ geo: sliderGeo });
      disposeLater.push(sliderGeo);
    }

    // 2) Sculpted Over-Ear Plush Earcups (Left -1 & Right +1)
    const cushionGeo = new THREE.TorusGeometry(0.145, 0.058, 12, 20);
    cushionGeo.rotateY(Math.PI / 2);

    const shellGeo = new THREE.SphereGeometry(0.185, 16, 12);
    const rimGeo = new THREE.TorusGeometry(0.155, 0.022, 10, 20);
    rimGeo.rotateY(Math.PI / 2);

    const ledRingGeo = new THREE.TorusGeometry(0.112, 0.015, 8, 22);
    ledRingGeo.rotateY(Math.PI / 2);

    const centerCapGeo = new THREE.CylinderGeometry(0.068, 0.078, 0.032, 14);
    centerCapGeo.rotateZ(Math.PI / 2);

    const dotGeo = new THREE.SphereGeometry(0.024, 10, 8);
    const yokeGeo = new THREE.CylinderGeometry(0.036, 0.042, 0.09, 10);
    disposeLater.push(cushionGeo, shellGeo, rimGeo, ledRingGeo, centerCapGeo, dotGeo, yokeGeo);

    for (const s of [-1, 1] as const) {
      const cupMat = makeLocalMat([s * 0.652, 0.045, 0.012], [0, s * 0.08, -s * 0.10], [1, 1, 1]);
      const pushCup = (
        arr: Array<{ geo: THREE.BufferGeometry; matrix?: THREE.Matrix4 }>,
        geo: THREE.BufferGeometry,
        pos: [number, number, number],
        rot: [number, number, number],
        scl: [number, number, number],
      ) => {
        arr.push({ geo, matrix: cupMat.clone().multiply(makeLocalMat(pos, rot, scl)) });
      };

      pushCup(padParts, cushionGeo, [0, 0, 0], [0, 0, 0], [0.95, 1.18, 0.94]);
      pushCup(shellParts, shellGeo, [s * 0.048, 0, 0], [0, 0, 0], [0.56, 1.12, 0.90]);
      pushCup(metalParts, rimGeo, [s * 0.068, 0, 0], [0, 0, 0], [0.85, 1.12, 0.91]);
      pushCup(metalParts, centerCapGeo, [s * 0.132, 0, 0], [0, 0, 0], [1.0, 1.08, 0.92]);
      pushCup(ledParts, ledRingGeo, [s * 0.138, 0, 0], [0, 0, 0], [1.0, 1.10, 0.92]);
      pushCup(ledParts, dotGeo, [s * 0.150, 0, 0], [0, 0, 0], [0.45, 1.0, 1.0]);
      pushCup(metalParts, yokeGeo, [s * 0.032, 0.195, -0.025], [0, 0, s * 0.16], [1, 1, 1]);
    }

    // 3) Sleek Curved Gaming Boom Microphone extending from the left earcup (-X)
    const micCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.64, -0.065, 0.075),
      new THREE.Vector3(-0.585, -0.148, 0.31),
      new THREE.Vector3(-0.415, -0.168, 0.495),
      new THREE.Vector3(-0.235, -0.132, 0.562),
    ]);
    const micArm = new THREE.Mesh(new THREE.TubeGeometry(micCurve, 16, 0.017, 8, false), boomMat);
    this.headsetGroup.add(micArm);

    const micJointGeo = new THREE.SphereGeometry(0.032, 10, 8);
    metalParts.push({
      geo: micJointGeo,
      matrix: makeLocalMat([-0.645, -0.062, 0.072], [0, 0, 0], [1, 1, 1]),
    });
    disposeLater.push(micJointGeo);

    const micTipGeo = new THREE.SphereGeometry(0.044, 12, 10);
    padParts.push({
      geo: micTipGeo,
      matrix: makeLocalMat([-0.222, -0.128, 0.568], [0, -0.35, 0.22], [1.32, 0.88, 0.88]),
    });
    disposeLater.push(micTipGeo);

    this.headsetGroup.add(
      new THREE.Mesh(mergeStaticGeometries(shellParts), shellMat),
      new THREE.Mesh(mergeStaticGeometries(padParts), padMat),
      new THREE.Mesh(mergeStaticGeometries(metalParts), metalMat),
      new THREE.Mesh(mergeStaticGeometries(ledParts), this.headsetLedMat),
    );
    for (const g of disposeLater) g.dispose();

    const micLed = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), this.headsetMicLedMat);
    micLed.position.set(-0.172, -0.118, 0.588);
    this.headsetGroup.add(micLed);

    this.headsetGroup.visible = false;
    this.headMount.add(this.headsetGroup);
  }

  /** 通用爪套/脚套：主题色软环 + 撞色收边 + 小扣，复用所有套装。 */
  private makeOutfitBand(mainMat: THREE.Material, trimMat: THREE.Material): THREE.Group {
    const group = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.16, 8, 22), mainMat);
    ring.rotation.x = Math.PI / 2;
    ring.renderOrder = 22;
    group.add(ring);
    const trimRing = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.055, 8, 22), trimMat);
    trimRing.rotation.x = Math.PI / 2;
    trimRing.position.y = 0.09;
    trimRing.renderOrder = 23;
    group.add(trimRing);
    const stud = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), trimMat);
    stud.position.set(0, 0.12, 1.02);
    stud.renderOrder = 23;
    group.add(stud);
    group.visible = false;
    return group;
  }

  private setOutfitLimbVisible(limb: SimpleLimb3D | null, visible: boolean): void {
    if (!limb) return;
    limb.fill.mesh.visible = visible;
    for (const c of limb.caps) c.visible = visible;
  }

  /** 前臂长袖：用与手臂完全相同的曲线，只把半径外扩（装扮本身不做动态）。 */
  private syncArmOutfitSleeve(
    arm: { s: -1 | 1; outfitSleeve: SimpleLimb3D | null },
    point: (u: number, out: THREE.Vector3) => void,
    radius: (u: number) => number,
  ): void {
    const sleeve = arm.outfitSleeve;
    if (!sleeve) return;
    const visible = this.outfitFullBodyOn;
    this.setOutfitLimbVisible(sleeve, visible);
    if (!visible) return;
    const t0 = 0.12;
    const t1 = 0.92;
    sleeve.update(
      (u, out) => point(t0 + u * (t1 - t0), out),
      (u) => radius(t0 + u * (t1 - t0)) + 0.018,
    );
  }

  private makePlushPawGeo(): THREE.SphereGeometry {
    const g = new THREE.SphereGeometry(1, 18, 12);
    const q = g.attributes.position;
    for (let i = 0; i < q.count; i++) {
      const x = q.getX(i);
      const y = q.getY(i);
      const z = q.getZ(i);
      q.setXYZ(i, x * (1 + 0.10 * z), y < 0 ? y * 0.48 : y, z);
    }
    g.computeVertexNormals();
    return g;
  }

  /** Exact piecewise-linear radius of our continuous KeyShiba Lathe profile at body-local height y ∈ [0, BODY_H]. */
  private radiusAtY(y: number): number {
    if (this.morphology === 'dog') {
      if (y >= 1.34) {
        const rx = KeyShibaEngine3D.DOG_HEAD_RX * this.currentContour.headWidth;
        const dy = (y - HEAD_CY) / KeyShibaEngine3D.DOG_HEAD_RY;
        return Math.max(0.05, rx * Math.sqrt(Math.max(0.02, 1 - dy * dy)));
      }
      return Math.max(0.05, 0.36 * this.currentContour.bodyChubbiness);
    }
    const cy = clamp(y, 0, BODY_H);
    const pts = this.outlineSamplePts;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if ((cy >= a.y && cy <= b.y) || (cy <= a.y && cy >= b.y)) {
        const span = b.y - a.y;
        const t = Math.abs(span) > 1e-6 ? clamp((cy - a.y) / span, 0, 1) : 0;
        return mix(a.x, b.x, t);
      }
    }
    return pts[pts.length - 1].x;
  }

  private buildNoseGeometry(shape: CatContourResolved['noseShape'], scale: number): THREE.BufferGeometry {
    const sc = Math.max(0.45, Math.min(1.9, scale));
    const s = new THREE.Shape();
    if (shape === 'round') {
      s.absellipse(0, 0, 0.042 * sc, 0.032 * sc, 0, Math.PI * 2, false, 0);
    } else if (shape === 'wide') {
      s.moveTo(-0.060 * sc, 0.014 * sc);
      s.quadraticCurveTo(0, 0.028 * sc, 0.060 * sc, 0.014 * sc);
      s.quadraticCurveTo(0.054 * sc, -0.022 * sc, 0, -0.030 * sc);
      s.quadraticCurveTo(-0.054 * sc, -0.022 * sc, -0.060 * sc, 0.014 * sc);
    } else if (shape === 'small') {
      s.absellipse(0, 0, 0.025 * sc, 0.019 * sc, 0, Math.PI * 2, false, 0);
    } else {
      s.moveTo(-0.040 * sc, 0.011 * sc);
      s.quadraticCurveTo(0, 0.023 * sc, 0.040 * sc, 0.011 * sc);
      s.quadraticCurveTo(0.044 * sc, 0.003 * sc, 0.011 * sc, -0.022 * sc);
      s.quadraticCurveTo(0, -0.028 * sc, -0.011 * sc, -0.022 * sc);
      s.quadraticCurveTo(-0.044 * sc, 0.003 * sc, -0.040 * sc, 0.011 * sc);
    }
    return new THREE.ShapeGeometry(s, 10);
  }

  private updateMouthTube(
    shape: CatContourResolved['mouthShape'],
    scale: number,
    noseY: number,
    offsetY: number,
  ): void {
    const sc = Math.max(0.5, Math.min(1.8, scale));
    const baseY = noseY - 0.032 - offsetY * 0.048;
    const halfW = 0.064 * sc;
    const thick = 0.0050 * Math.max(0.8, Math.sqrt(sc));
    if (shape === 'smile') {
      this.mouthTube.update(
        (t, out) => {
          const x = mix(-halfW * 1.05, halfW * 1.05, t);
          const y = baseY + 0.006 - 0.034 * sc * Math.sin(t * Math.PI);
          out.set(x, y, this.faceSurfaceZ(x, y, 0.024));
        },
        () => thick,
      );
    } else if (shape === 'flat') {
      this.mouthTube.update(
        (t, out) => {
          const x = mix(-halfW * 0.95, halfW * 0.95, t);
          const y = baseY - 0.008 + 0.004 * Math.sin(t * Math.PI);
          out.set(x, y, this.faceSurfaceZ(x, y, 0.024));
        },
        () => thick,
      );
    } else if (shape === 'open') {
      const rx = 0.030 * sc;
      const ry = 0.034 * sc;
      const cy = baseY - 0.018 * sc;
      this.mouthTube.update(
        (t, out) => {
          const a = t * Math.PI * 2;
          const x = Math.cos(a) * rx;
          const y = cy + Math.sin(a) * ry;
          out.set(x, y, this.faceSurfaceZ(x, y, 0.024));
        },
        () => thick * 1.05,
      );
    } else {
      this.mouthTube.update(
        (t, out) => {
          const x = mix(-halfW, halfW, t);
          const y = baseY - 0.020 * sc * Math.sin((Math.abs(x) / Math.max(0.01, halfW)) * Math.PI);
          out.set(x, y, this.faceSurfaceZ(x, y, 0.024));
        },
        () => thick,
      );
    }
  }

  private buildEyebrowsGeometry(contour: CatContourResolved): THREE.BufferGeometry {
    if (contour.eyebrowStyle === 'none') return new THREE.BufferGeometry();
    const geos: Array<{ geo: THREE.BufferGeometry }> = [];
    const eScale = contour.eyeScale;
    const eAspect = contour.eyeAspect;
    const lyEye = 0.105 - contour.eyeOffsetY * 0.085;
    const browY = lyEye + 0.136 * eScale * eAspect + 0.056;
    const span = 0.095 * Math.max(0.75, eScale);
    for (const s of [-1, 1] as const) {
      const lx = s * 0.232 * contour.eyeSpacing;
      const tube = new TaperTube3D(12, 5, this.eyebrowMat, 13);
      if (contour.eyebrowStyle === 'thick') {
        // Shiba / Husky adorable oval dot brow
        tube.update(
          (t, out) => {
            const x = lx + s * mix(-0.040, 0.026, t) * eScale;
            const y = browY + 0.010 * Math.sin(t * Math.PI) + s * (t - 0.5) * 0.012;
            out.set(x, y, this.surfaceZ(x, y) + 0.028);
          },
          (t) => (0.014 + 0.015 * Math.sin(t * Math.PI)) * Math.max(0.75, eScale),
        );
      } else if (contour.eyebrowStyle === 'angry') {
        tube.update(
          (t, out) => {
            const x = lx + s * mix(-span, span, t);
            const y = browY + mix(-0.028, 0.032, t);
            out.set(x, y, this.surfaceZ(x, y) + 0.028);
          },
          (t) => 0.011 + 0.005 * Math.sin(t * Math.PI),
        );
      } else if (contour.eyebrowStyle === 'worried') {
        tube.update(
          (t, out) => {
            const x = lx + s * mix(-span, span, t);
            const y = browY + mix(0.028, -0.028, t) + 0.008 * Math.sin(t * Math.PI);
            out.set(x, y, this.surfaceZ(x, y) + 0.028);
          },
          (t) => 0.009 + 0.004 * Math.sin(t * Math.PI),
        );
      } else {
        tube.update(
          (t, out) => {
            const x = lx + s * mix(-span, span, t);
            const y = browY - 0.008 + 0.028 * Math.sin(t * Math.PI);
            out.set(x, y, this.surfaceZ(x, y) + 0.028);
          },
          (t) => 0.008 + 0.003 * Math.sin(t * Math.PI),
        );
      }
      geos.push({ geo: tube.mesh.geometry });
    }
    const merged = mergeStaticGeometries(geos);
    for (const item of geos) item.geo.dispose();
    return merged;
  }

  /** 耳朵贴图投影框：正方形框（半边长 + 中心 y），让 256×256 的耳朵贴图保比例铺满耳廓。 */
  private syncEarPaintBox(): void {
    this.earGeo.computeBoundingBox();
    const box = this.earGeo.boundingBox;
    if (!box) return;
    const halfW = Math.max(Math.abs(box.min.x), Math.abs(box.max.x));
    const halfH = Math.max(halfW, (box.max.y - box.min.y) / 2);
    const v = this.furSystem.uniforms.uEarBox.value as THREE.Vector4;
    v.set(halfH, (box.max.y + box.min.y) / 2, halfW, 0);
  }

  private buildEarGeometry(shape: CatEarShape): THREE.BufferGeometry {
    let earPts: Array<[number, number]>;
    switch (shape) {
      case 'round':
        // Semicircular tiger / panda / bear rounded ear
        earPts = [
          [0.16, -0.04],
          [0.21, 0.02],
          [0.22, 0.09],
          [0.20, 0.16],
          [0.155, 0.215],
          [0.09, 0.252],
          [0.032, 0.268],
          [0.0, 0.272],
        ];
        break;
      case 'tall':
        // Tall pointed fox / bunny / corgi ear
        earPts = [
          [0.19, -0.05],
          [0.18, 0.06],
          [0.155, 0.18],
          [0.12, 0.30],
          [0.072, 0.40],
          [0.032, 0.455],
          [0.010, 0.472],
          [0.0, 0.478],
        ];
        break;
      case 'small':
        // Compact perky Tibetan fox / sea otter ear
        earPts = [
          [0.18, -0.04],
          [0.165, 0.03],
          [0.14, 0.10],
          [0.105, 0.165],
          [0.062, 0.215],
          [0.026, 0.242],
          [0.0, 0.250],
        ];
        break;
      case 'wide':
        // Corgi / shiba upright ear: broad base, gently tapered, softly rounded tip.
        // (Old fennec-sized flare made corgis look like fox-cats.)
        earPts = [
          [0.215, -0.05],
          [0.205, 0.03],
          [0.185, 0.12],
          [0.150, 0.205],
          [0.105, 0.270],
          [0.078, 0.310],
          [0.046, 0.332],
          [0.0, 0.338],
        ];
        break;
      case 'folded':
        // Schnauzer / terrier button ear: small triangular flap with a folded tip,
        // seated on the crown instead of floating above it.
        earPts = [
          [0.165, -0.05],
          [0.160, 0.02],
          [0.145, 0.09],
          [0.118, 0.155],
          [0.078, 0.205],
          [0.032, 0.232],
          [0.0, 0.238],
        ];
        break;
      case 'floppy':
        // Retriever ear: a narrow, elongated teardrop hanging beside the cheek.
        // The old wide round flap read as a Mickey-Mouse disc stuck to the head.
        earPts = [
          [0.075, 0.10],
          [0.115, 0.02],
          [0.140, -0.09],
          [0.148, -0.23],
          [0.138, -0.37],
          [0.110, -0.50],
          [0.060, -0.58],
          [0.0, -0.61],
        ];
        break;
      default:
        earPts = [
          [0.23, -0.05],
          [0.21, 0.03],
          [0.18, 0.12],
          [0.135, 0.21],
          [0.082, 0.28],
          [0.036, 0.322],
          [0.012, 0.336],
          [0.0, 0.340],
        ];
        break;
    }
    const earSplinePts = [
      new THREE.Vector2(0, earPts[0][1]),
      ...earPts.map(([r, y]) => new THREE.Vector2(r, y)),
    ];
    const geo = new THREE.LatheGeometry(new THREE.SplineCurve(earSplinePts).getSpacedPoints(20), 26);
    if (shape === 'folded') {
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const foldU = smoothstep(0.10, 0.24, y);
        const ny = y - foldU * foldU * 0.05;
        const nz = z + foldU * 0.08;
        pos.setXYZ(i, x, ny, nz);
      }
      geo.computeVertexNormals();
    } else if (shape === 'floppy') {
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const droopU = smoothstep(0.06, -0.60, y);
        pos.setXYZ(i, x, y, z * 0.78 + droopU * 0.10);
      }
      geo.computeVertexNormals();
    }
    geo.setAttribute('rest', geo.attributes.position.clone());
    return geo;
  }

  private buildWhiskersGeometry(): THREE.BufferGeometry {
    const hw = this.currentContour.headWidth;
    const wLen = this.currentContour.whiskerLength;
    if (wLen <= 0.01) return new THREE.BufferGeometry();
    const xBase = 0.38 * mix(1.0, hw, 0.55);
    const whiskerGeos: Array<{ geo: THREE.BufferGeometry }> = [];
    for (const s of [-1, 1] as const) {
      for (let i = 0; i < 3; i++) {
        const tube = new TaperTube3D(8, 4, this.whiskerMat, 12);
        const y0 = -0.085 - i * 0.048;
        const x0 = s * xBase;
        const z0 = this.surfaceZ(x0, y0) + 0.012;
        const a = new THREE.Vector3(x0, y0, z0);
        const c = new THREE.Vector3(s * (xBase + 0.10 * wLen), y0 - (0.008 + i * 0.006) * wLen, z0 - 0.03 * wLen);
        const b = new THREE.Vector3(s * (xBase + 0.20 * wLen), y0 - (0.022 + i * 0.016) * wLen, z0 - 0.09 * wLen);
        tube.update(
          (t, out) => {
            const u = 1 - t;
            out.set(
              u * u * a.x + 2 * u * t * c.x + t * t * b.x,
              u * u * a.y + 2 * u * t * c.y + t * t * b.y,
              u * u * a.z + 2 * u * t * c.z + t * t * b.z,
            );
          },
          (t) => 0.0042 * (1 - 0.35 * t),
        );
        whiskerGeos.push({ geo: tube.mesh.geometry });
      }
    }
    const merged = mergeStaticGeometries(whiskerGeos);
    for (const w of whiskerGeos) w.geo.dispose();
    return merged;
  }

  /** Constant anchors of the breed snout blob (headMount-local). */
  private static readonly SNOUT_CY = -0.055;
  private static readonly SNOUT_SX = 1.30;
  private static readonly SNOUT_R = 0.145;

  /**
   * Front surface z for snout-anchored features (nose / mouth / tongue).
   * On the snout blob surface when a breed snout is active, else the plain face surface.
   */
  private faceSurfaceZ(x: number, y: number, lift = 0.024): number {
    if (this.currentContour.snoutLength > 0.02) {
      const rx = KeyShibaEngine3D.SNOUT_R * KeyShibaEngine3D.SNOUT_SX;
      const ry = KeyShibaEngine3D.SNOUT_R * this.snoutSY;
      const rz = KeyShibaEngine3D.SNOUT_R * this.snoutStretch;
      const dx = x / rx;
      const dy = (y - KeyShibaEngine3D.SNOUT_CY) / ry;
      const q = 1 - dx * dx - dy * dy;
      if (q > 0.02) return this.snoutCenterZ + rz * Math.sqrt(q) + lift * 0.55;
    }
    return this.surfaceZ(x, y) + lift;
  }

  /** Shorter/thicker, extended or curled tail silhouettes per breed. */
  private tailRadiusAt(u: number): number {
    // Dog tails taper to a soft point (cats keep their blunt rounded tip).
    const base = (this.morphology === 'dog' ? mix(0.076, 0.014, u) : mix(0.068, 0.044, u))
      * (1 - 0.12 * Math.sin(u * Math.PI));
    let mul = this.tailFluffy ? 1.38 : 1.0;
    if (this.tailShape === 'plume') mul *= 1.35 - 0.25 * u;
    else if (this.tailShape === 'curl') mul *= 1.10 - 0.35 * u;
    else if (this.tailShape === 'stub') mul *= 1.30 - 0.95 * u;
    return base * mul;
  }

  /** Curl / lengthen / stub the blended tail posture point (root-relative, raw local space). */
  private applyTailShape(pt: THREE.Vector3, w: number, root: THREE.Vector3): void {
    if (this.tailShape === 'default' && this.tailLengthScale === 1) return;
    const stub = this.tailShape === 'stub';
    // A docked tail is a tiny nub, NOT a scaled-down full cat tail.
    // 其它尾型（含 default）都要响应尾长控件，不能把 default 固定成 1。
    const ls = stub ? Math.min(this.tailLengthScale, 0.30) : this.tailLengthScale;
    if (ls !== 1) {
      const k = mix(1, ls, w);
      pt.x = root.x + (pt.x - root.x) * k;
      pt.y = root.y + (pt.y - root.y) * k;
      pt.z = root.z + (pt.z - root.z) * k;
    }
    if (stub) {
      pt.y = root.y + (pt.y - root.y) * 0.30;
    } else if (this.tailShape === 'plume') {
      // Retrievers carry a low, friendly plume rather than a high cat-like flag.
      pt.y = root.y + (pt.y - root.y) * 0.55;
    }
    if (this.tailShape === 'curl') {
      const t = smoothstep(0.30, 1.0, w);
      if (t > 0.002) {
        // 猫卷尾绕背甩过头顶（2.9 rad）；犬只收 ~0.6 rad，沿体侧上卷保持正面可见
        const th = t * (this.morphology === 'dog' ? 0.6 : 2.9);
        const dx = pt.x - root.x;
        const dy = pt.y - root.y;
        const dz = pt.z - root.z;
        const cs = Math.cos(th);
        const sn = Math.sin(th);
        pt.x = root.x + dx * cs - dy * sn * 0.85;
        pt.y = root.y + dx * sn * 0.85 + dy * cs;
        pt.z = root.z + dz * (1 - t * 0.3);
      }
    }
  }

  /** Raw-local tail root (posture[0]) blended between rest & sleep poses (+ dog rump offset). */
  private tailShapeRoot(out: THREE.Vector3): THREE.Vector3 {
    return out
      .copy(this.tailRestPts[0])
      .lerp(this.tailSleepPts[0], this.sleepAmt)
      .add(this.tailRootOffset);
  }

  /** Dog head ellipsoid anchors (catRoot-local, before Z_SCALE baking). */
  private static readonly DOG_HEAD_CZ = 0.06;
  private static readonly DOG_HEAD_RX = 0.50;
  private static readonly DOG_HEAD_RY = 0.46;
  private static readonly DOG_HEAD_RZ = 0.46;

  /**
   * Independent canine skeleton: a horizontal elongated torso, four visible
   * legs, a real neck and a forward-set head. Merged into the single bodyMesh
   * geometry so the fur shader, hit zone, breathing/head-turn deformation and
   * all accessory anchors keep working. Front legs remain the animated `arms`.
   */
  private buildDogBodyGeometry(contour: CatContourResolved): THREE.BufferGeometry {
    const hw = contour.headWidth;
    const chubby = contour.bodyChubbiness;
    const bl = contour.bodyLengthScale;
    const lift = (contour.legLengthScale - 1) * 0.30;
    const parts: Array<{ geo: THREE.BufferGeometry; matrix: THREE.Matrix4 }> = [];
    const ellipsoid = (px: number, py: number, pz: number, sx: number, sy: number, sz: number): void => {
      const m = new THREE.Matrix4().makeScale(sx, sy, sz * Z_SCALE);
      m.setPosition(px, py, pz * Z_SCALE);
      parts.push({ geo: new THREE.SphereGeometry(1, 20, 14), matrix: m });
    };

    ellipsoid(
      0,
      HEAD_CY + lift * 0.35,
      KeyShibaEngine3D.DOG_HEAD_CZ,
      KeyShibaEngine3D.DOG_HEAD_RX * hw,
      KeyShibaEngine3D.DOG_HEAD_RY,
      KeyShibaEngine3D.DOG_HEAD_RZ,
    );
    ellipsoid(0, 1.20 + lift * 0.6, 0.02, 0.35 * chubby, 0.32, 0.34);
    ellipsoid(0, 0.86 + lift, 0.20, 0.46 * chubby, 0.43, 0.43);
    ellipsoid(0, 0.84 + lift, -0.42 * bl, 0.42 * chubby, 0.38, 0.70 * bl);
    ellipsoid(0, 0.90 + lift, -0.84 * bl, 0.40 * chubby, 0.40, 0.38);
    for (const s of [-1, 1] as const) {
      ellipsoid(s * 0.34, 0.80 + lift, 0.26, 0.20, 0.25, 0.21);
      ellipsoid(s * 0.31, 0.60 + lift * 0.5, -0.72 * bl, 0.20, 0.28, 0.22);
      ellipsoid(s * 0.30, 0.28, -0.64 * bl, 0.135, 0.24, 0.145);
      ellipsoid(s * 0.30, 0.09, -0.54 * bl, 0.17, 0.09, 0.20);
    }

    const merged = mergeStaticGeometries(parts);
    for (const p of parts) p.geo.dispose();
    merged.setAttribute('rest', merged.attributes.position.clone());
    return merged;
  }

  /** Hind paw anchor positions follow the canine rear legs, restored for cats. */
  private syncHindPawAnchors(contour: CatContourResolved): void {
    const bl = contour.bodyLengthScale;
    for (let i = 0; i < this.hindPaws.length; i++) {
      const hp = this.hindPaws[i];
      const s = i === 0 ? -1 : 1;
      if (contour.morphology === 'dog') {
        hp.baseX = s * 0.30;
        hp.baseY = 0.09;
        hp.baseZ = -0.54 * bl * Z_SCALE;
      } else {
        hp.baseX = s * 0.56;
        hp.baseY = 0.065;
        hp.baseZ = 0.34;
      }
      hp.mesh.position.set(hp.baseX, hp.baseY, hp.baseZ * this.legLengthScale);
    }
  }

  /** Two soft oval brow dots (Shiba "M" points / Schnauzer bushy white brows). */
  private buildEyebrowDotsGeometry(): THREE.BufferGeometry {
    const geos: Array<{ geo: THREE.BufferGeometry }> = [];
    const bushy = this.currentContour.eyebrowStyle === 'thick';
    const cx = 0.245;
    const cy = bushy ? 0.305 : 0.288;
    const rx = bushy ? 0.100 : 0.052;
    const ry = bushy ? 0.042 : 0.034;
    for (const s of [-1, 1] as const) {
      const dot = new THREE.CircleGeometry(1, 20);
      const pos = dot.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = s * cx + pos.getX(i) * rx;
        const y = cy + pos.getY(i) * ry;
        pos.setXYZ(i, x, y, this.surfaceZ(x, y) + 0.042);
      }
      dot.computeVertexNormals();
      geos.push({ geo: dot });
    }
    const merged = mergeStaticGeometries(geos);
    for (const g of geos) g.geo.dispose();
    return merged;
  }

  /** Cream forehead blaze, conformed to the curved face + muzzle surface. */
  private buildFaceBlazeGeometry(): THREE.BufferGeometry {
    const geo = new THREE.PlaneGeometry(2, 2, 14, 14);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i);
      const v = pos.getY(i);
      const y = 0.20 + v * 0.19;
      const t = (y - 0.20) / 0.19;
      const halfW = 0.10 - 0.048 * t * t;
      const x = u * halfW;
      pos.setXYZ(i, x, y, this.faceSurfaceZ(x, y, 0.022));
    }
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  }

  /** Muzzle blob with baked vertex-color shading (scene has no dynamic lights). */
  private buildSnoutGeometry(): THREE.SphereGeometry {
    const geo = new THREE.SphereGeometry(KeyShibaEngine3D.SNOUT_R, 24, 16);
    geo.scale(1, 1, this.snoutStretch);
    const nrm = geo.attributes.normal;
    const colors = new Float32Array(nrm.count * 3);
    for (let i = 0; i < nrm.count; i++) {
      const nz = Math.max(0, nrm.getZ(i));
      // Soft cream shading: the old 0.74 floor baked dark edges onto the muzzle and read
      // as a grey ball stuck on the face. Keep it bright with only a gentle center lift.
      const shade = (0.90 + 0.10 * nz) * (1 - 0.05 * Math.abs(nrm.getX(i)));
      colors[i * 3] = shade;
      colors[i * 3 + 1] = shade;
      colors[i * 3 + 2] = shade;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
  }

  /** Schnauzer beard: a rounded, fluffy cream ruff (not thin fang-like strands). */
  private buildMuzzleTuftGeometry(): THREE.BufferGeometry {
    const geos: Array<{ geo: THREE.BufferGeometry }> = [];
    const beardZ =
      this.snoutCenterZ + KeyShibaEngine3D.SNOUT_R * this.snoutStretch * 0.62 + 0.024;
    const puffs: Array<[number, number, number, number, number]> = [
      [0, -0.205, 0.110, 0.062, 0.055],
      [-0.070, -0.190, 0.072, 0.058, 0.050],
      [0.070, -0.190, 0.072, 0.058, 0.050],
      // Scalloped lower edge: soft shaggy beard instead of a perfect white ball.
      [-0.072, -0.245, 0.045, 0.040, 0.042],
      [0, -0.260, 0.048, 0.045, 0.042],
      [0.072, -0.245, 0.045, 0.040, 0.042],
    ];
    for (const [x, y, rx, ry, rz] of puffs) {
      const puff = new THREE.SphereGeometry(1, 16, 12);
      puff.scale(rx, ry, rz);
      puff.translate(x, y, beardZ + 0.02);
      geos.push({ geo: puff });
    }
    const merged = mergeStaticGeometries(geos);
    for (const g of geos) g.geo.dispose();
    return merged;
  }

  private applyContourGeometry(skin: CatSkinConfig): void {
    const contour = resolveCatContour(skin);
    this.currentContour = contour;
    this.tailFluffy = Boolean(skin.tailFluffy);
    this.tailShape = contour.tailShape;
    this.tailLengthScale = contour.tailLengthScale;
    this.legLengthScale = contour.legLengthScale;
    this.morphology = contour.morphology;
    this.bodyLengthScale = contour.bodyLengthScale;
    if (contour.morphology === 'dog') {
      const bl = contour.bodyLengthScale;
      const lift = (contour.legLengthScale - 1) * 0.30;
      this.tailRootOffset.set(-0.46, 0.74 + lift, 0.14 - 0.66 * bl);
    } else {
      this.tailRootOffset.set(0, 0, 0);
    }
    this.snoutStretch = 1 + contour.snoutLength * 0.9;
    this.armThicknessMul = contour.morphology === 'dog' ? 1.18 : 1;
    this.syncHindPawAnchors(contour);
    for (const arm of this.arms) {
      arm.shoulderLocal.set(
        arm.s * (contour.morphology === 'dog' ? 0.34 : 0.54),
        contour.morphology === 'dog' ? 0.82 : 0.78,
        contour.morphology === 'dog' ? 0.26 : 0.22,
      );
    }

    const key = [
      contour.faceShape,
      contour.headWidth.toFixed(3),
      contour.jawSquareness.toFixed(3),
      contour.earShape,
      contour.earScale.toFixed(3),
      contour.earSpacing.toFixed(3),
      contour.earTilt.toFixed(3),
      contour.eyeScale.toFixed(3),
      contour.eyeAspect.toFixed(3),
      contour.eyeSpacing.toFixed(3),
      contour.eyeOffsetY.toFixed(3),
      contour.noseShape,
      contour.noseScale.toFixed(3),
      contour.noseOffsetY.toFixed(3),
      contour.mouthShape,
      contour.mouthScale.toFixed(3),
      contour.mouthOffsetY.toFixed(3),
      contour.whiskerLength.toFixed(3),
      contour.eyebrowStyle,
      contour.blushScale.toFixed(3),
      contour.bodyChubbiness.toFixed(3),
      contour.snoutLength.toFixed(3),
      contour.tailShape,
      contour.tailLengthScale.toFixed(3),
      contour.legLengthScale.toFixed(3),
      String(contour.eyebrowDots),
      String(contour.muzzleTuft),
      String(contour.faceBlaze),
      contour.morphology,
      contour.bodyLengthScale.toFixed(3),
    ].join('|');
    if (key === this.lastContourKey) return;
    this.lastContourKey = key;

    const hw = contour.headWidth;
    const jawSq = contour.jawSquareness;
    const chubby = contour.bodyChubbiness;
    const isFox = contour.faceShape === 'fox';
    const isWide = contour.faceShape === 'wide';
    const isOval = contour.faceShape === 'oval';

    const ctrlPts: Array<[number, number]> = [
      [0.0, 0.0],
      [0.46 * mix(1, chubby, 0.65), 0.006],
      [0.60 * chubby, 0.06],
      [0.74 * chubby, 0.19],
      [0.80 * chubby, 0.43],
      [0.76 * chubby, 0.67],
      [0.68 * chubby, 0.91],
      [0.60 * mix(chubby, hw, 0.25), 1.12],
      [0.57 * mix(chubby, hw, 0.55) * (1 + jawSq * 0.06 - (isFox ? 0.08 : 0)), 1.32],
      [0.65 * hw * (isFox ? 0.90 : isWide ? 1.04 : 1.0) * (1 + jawSq * 0.05), 1.50],
      [0.61 * hw * (1 + jawSq * 0.08) * (isOval ? 0.96 : 1.0), 1.69],
      [0.52 * hw * (1 + jawSq * 0.18) * (isOval ? 0.95 : 1.0), 1.87],
      [0.34 * hw * (1 + jawSq * 0.38), 1.948 - jawSq * 0.018 + (isOval ? 0.025 : 0)],
      [0.0, BODY_H - jawSq * 0.022 + (isOval ? 0.04 : 0)],
    ];

    const bodyCurve = new THREE.CatmullRomCurve3(
      ctrlPts.map(([r, y]) => new THREE.Vector3(r, y, 0)),
      false,
      'centripetal',
    );
    this.outlineSamplePts = bodyCurve.getSpacedPoints(360);
    const profile = bodyCurve
      .getSpacedPoints(48)
      .map((q) => new THREE.Vector2(Math.max(0, q.x), q.y));
    profile[0].x = 0;
    profile[profile.length - 1].x = 0;

    let nextBodyGeo: THREE.BufferGeometry;
    if (contour.morphology === 'dog') {
      nextBodyGeo = this.buildDogBodyGeometry(contour);
    } else {
      const lathe = new THREE.LatheGeometry(profile, 56);
      const bPos = lathe.attributes.position;
      for (let i = 0; i < bPos.count; i++) {
        let x = bPos.getX(i);
        const y = bPos.getY(i);
        let z = bPos.getZ(i);
        if (jawSq > 0.02) {
          const headMask = smoothstep(1.24, 1.46, y) * (1 - smoothstep(1.90, 1.97, y));
          const sq = jawSq * headMask;
          if (sq > 0.005) {
            const r = Math.hypot(x, z);
            if (r > 1e-5) {
              const cx = Math.abs(x / r);
              const cz = Math.abs(z / r);
              const n = mix(2.0, 4.4, sq);
              const k = 1 / Math.pow(Math.pow(cx, n) + Math.pow(cz, n), 1 / n);
              x *= mix(1.0, k, 0.85);
              z *= mix(1.0, k, 0.72);
            }
          }
        }
        bPos.setXYZ(i, x, y, z * Z_SCALE);
      }
      lathe.computeVertexNormals();
      lathe.setAttribute('rest', lathe.attributes.position.clone());
      nextBodyGeo = lathe;
    }
    const oldBodyGeo = this.bodyGeo;
    this.bodyGeo = nextBodyGeo;
    this.bodyMesh.geometry = nextBodyGeo;
    oldBodyGeo.dispose();

    // Update 3D ear geometry & mount offsets so ears sit cleanly on flat/wide/square crowns or fold/droop naturally
    const nextEarGeo = this.buildEarGeometry(contour.earShape);
    const oldEarGeo = this.earGeo;
    this.earGeo = nextEarGeo;
    this.syncEarPaintBox();
    this.earMountX =
      (contour.earShape === 'floppy'
        ? 0.50 * hw + jawSq * 0.055
        : 0.295 * mix(1.0, hw, 0.78) +
          jawSq * 0.075 +
          (contour.earShape === 'round'
            ? 0.05
            : contour.earShape === 'folded'
              ? 0.03
              : 0)) *
      contour.earSpacing;
    this.earMountY =
      (contour.earShape === 'floppy'
        ? 0.30 + jawSq * 0.04
        : 0.255 +
          jawSq * 0.105 +
          (contour.earShape === 'round'
            ? 0.068
            : contour.earShape === 'small'
              ? 0.065
              : contour.earShape === 'folded'
                ? 0.075
                : 0)) +
      (isOval ? 0.028 : 0);
    // Dog floppy/folded ears hang over the cheeks: mounted behind the head they get
    // occluded and only a round nub pokes out. Drape them in front of the face instead.
    this.earMountZ = contour.morphology === 'dog' && (contour.earShape === 'floppy' || contour.earShape === 'folded')
      ? 0.33
      : -0.015;
    this.earBaseTilt =
      (contour.earShape === 'wide'
        ? 0.24
        : contour.earShape === 'round'
          ? 0.30
          : contour.earShape === 'small'
            ? 0.14
            : contour.earShape === 'folded'
              ? 0.30
              : contour.earShape === 'floppy'
                ? -0.08
                : 0.06) + contour.earTilt;
    this.earBaseScale = contour.earScale;
    for (const e of this.ears) {
      e.mesh.geometry = nextEarGeo;
      e.tilt = this.earBaseTilt;
      e.group.scale.set(this.earBaseScale, this.earBaseScale * 1.04, this.earBaseScale);
    }
    oldEarGeo.dispose();

    // Re-conform curved eyes, blush, closed arcs, squint slits, nose, mouth, blep, eyebrows & whiskers onto the new face surface
    const eScale = contour.eyeScale;
    const eAspect = contour.eyeAspect;
    this.eyePatchRx = EYE_MAX_RX * Math.max(1.0, eScale * 1.05);
    this.eyePatchRy = EYE_MAX_RY * Math.max(1.0, eScale * eAspect * 1.05);
    const lyEye = 0.105 - contour.eyeOffsetY * 0.085;
    const bScale = contour.blushScale;

    for (const e of this.eyes) {
      const lx = e.s * 0.232 * contour.eyeSpacing;
      const ly = lyEye;
      const oldEye = e.mesh.geometry;
      e.mesh.geometry = this.makeCurvedFacePatchGeo(lx, ly, this.eyePatchRx, this.eyePatchRy, 0.024, 20);
      oldEye.dispose();

      const oldBlush = e.blush.geometry;
      e.blush.geometry = this.makeCurvedFacePatchGeo(
        lx + e.s * (0.06 * hw),
        ly - 0.155,
        0.10 * bScale,
        0.056 * bScale,
        0.016,
        8,
      );
      oldBlush.dispose();

      const arcHalf = 0.132 * eScale;
      e.closedArcTube.update(
        (t, out) => {
          const x = lx + mix(-arcHalf, arcHalf, t);
          const y = ly - 0.042 * eScale * Math.sin(t * Math.PI);
          out.set(x, y, this.surfaceZ(x, y) + 0.028);
        },
        (t) => 0.012 + 0.005 * Math.sin(t * Math.PI),
      );

      e.squintSlitTube.update(
        (t, out) => {
          const x = lx + mix(-arcHalf, arcHalf, t);
          const y = ly - 0.012 * eScale * Math.sin(t * Math.PI) - e.s * (t - 0.5) * 0.016 * eScale;
          out.set(x, y, this.surfaceZ(x, y) + 0.028);
        },
        (t) => 0.011 + 0.004 * Math.sin(t * Math.PI),
      );

      const happyHalf = 0.128 * eScale;
      e.happyArcTube.update(
        (t, out) => {
          const x = lx + mix(-happyHalf, happyHalf, t);
          const y = ly - 0.014 + 0.050 * eScale * Math.sin(t * Math.PI);
          out.set(x, y, this.surfaceZ(x, y) + 0.028);
        },
        (t) => 0.012 + 0.005 * Math.sin(t * Math.PI),
      );
    }

    // Breed snout blob (protruding muzzle for dogs; hidden on cats)
    const snoutL = contour.snoutLength;
    if (snoutL > 0.02) {
      this.snoutSY = 0.58 + snoutL * 0.07;
      const snoutCY = KeyShibaEngine3D.SNOUT_CY;
      const faceZ = this.surfaceZ(0, snoutCY);
      // Tuck the wide muzzle into the face so it reads as a soft muzzle, not a snout balloon.
      this.snoutCenterZ = faceZ - 0.055 + snoutL * 0.045;
      const oldSnoutGeo = this.snoutMesh.geometry;
      this.snoutMesh.geometry = this.buildSnoutGeometry();
      oldSnoutGeo.dispose();
      this.snoutMesh.scale.set(KeyShibaEngine3D.SNOUT_SX, this.snoutSY, 1);
      this.snoutMesh.position.set(0, snoutCY, this.snoutCenterZ);
      this.snoutMesh.visible = true;
    } else {
      this.snoutMesh.visible = false;
    }

    // Dogs carry the nose on the upper muzzle; cats keep the tiny nose at face center.
    const NY = (this.morphology === 'dog' ? 0.008 : -0.042) - contour.noseOffsetY * 0.055;
    this.noseBaseY = NY;
    const oldNoseGeo = this.noseMesh.geometry;
    this.noseMesh.geometry = this.buildNoseGeometry(contour.noseShape, contour.noseScale);
    oldNoseGeo.dispose();
    this.noseMesh.position.set(0, NY, this.faceSurfaceZ(0, NY, 0.012));

    const mouthAnchorY = -0.092 - contour.mouthOffsetY * 0.048;
    const yawnZ = Math.max(
      this.faceSurfaceZ(0, mouthAnchorY, 0.030),
      this.faceSurfaceZ(0, mouthAnchorY - 0.06, 0.030),
    );
    this.yawnGroup.position.set(0, mouthAnchorY, yawnZ);
    this.yowlGroup.position.set(0, mouthAnchorY, yawnZ + 0.001);
    this.lickTongueMesh.position.set(0, -0.112, this.faceSurfaceZ(0, -0.112, 0.032));
    this.updateMouthTube(contour.mouthShape, contour.mouthScale, NY, contour.mouthOffsetY);

    const blepY = NY - 0.034 - contour.mouthOffsetY * 0.048;
    this.blepMesh.position.set(0, blepY, this.faceSurfaceZ(0, blepY - 0.02, 0.022));
    this.blepMesh.scale.setScalar(contour.mouthScale);

    const oldWhiskers = this.whiskerMesh.geometry;
    this.whiskerMesh.geometry = this.buildWhiskersGeometry();
    oldWhiskers.dispose();
    this.whiskerMesh.visible = contour.whiskerLength > 0.01;

    const oldBrows = this.eyebrowMesh.geometry;
    this.eyebrowMesh.geometry = this.buildEyebrowsGeometry(contour);
    oldBrows.dispose();
    this.eyebrowMesh.visible = contour.eyebrowStyle !== 'none';

    const oldDots = this.browDotMesh.geometry;
    this.browDotMesh.geometry = contour.eyebrowDots ? this.buildEyebrowDotsGeometry() : new THREE.BufferGeometry();
    oldDots.dispose();
    this.browDotMesh.visible = contour.eyebrowDots;

    const oldTuft = this.muzzleTuftMesh.geometry;
    this.muzzleTuftMesh.geometry = contour.muzzleTuft ? this.buildMuzzleTuftGeometry() : new THREE.BufferGeometry();
    oldTuft.dispose();
    this.muzzleTuftMesh.visible = contour.muzzleTuft;

    const oldBlaze = this.blazeMesh.geometry;
    this.blazeMesh.geometry = contour.faceBlaze ? this.buildFaceBlazeGeometry() : new THREE.BufferGeometry();
    oldBlaze.dispose();
    this.blazeMesh.visible = contour.faceBlaze;
  }

  /** Mathematically exact Z depth on the front face of our Lathe/squircle body at headMount-local (x, y). */
  private surfaceZ(x: number, y: number): number {
    if (this.morphology === 'dog') {
      const rx = KeyShibaEngine3D.DOG_HEAD_RX * this.currentContour.headWidth;
      const dx = clamp(x / rx, -0.985, 0.985);
      const dy = clamp(y / KeyShibaEngine3D.DOG_HEAD_RY, -0.985, 0.985);
      const q = Math.max(0, 1 - dx * dx - dy * dy);
      return (KeyShibaEngine3D.DOG_HEAD_CZ + KeyShibaEngine3D.DOG_HEAD_RZ * Math.sqrt(q)) * Z_SCALE;
    }
    const ly = HEAD_CY + y;
    const R = Math.max(0.05, this.radiusAtY(ly));
    const ux = clamp(x / R, -0.985, 0.985);
    const jawSq = this.currentContour.jawSquareness;
    if (jawSq > 0.02) {
      const headMask = smoothstep(1.24, 1.46, ly) * (1 - smoothstep(1.90, 1.97, ly));
      const sq = jawSq * headMask;
      if (sq > 0.005) {
        const n = mix(2.0, 4.4, sq);
        const uz = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(ux), n)), 1 / n);
        return R * Z_SCALE * uz;
      }
    }
    return R * Z_SCALE * Math.sqrt(Math.max(0, 1 - ux * ux));
  }

  private makeCurvedFacePatchGeo(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    zOffset: number,
    segs = 16,
  ): THREE.PlaneGeometry {
    const geo = new THREE.PlaneGeometry(2, 2, segs, segs);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i);
      const v = pos.getY(i);
      const x = cx + u * rx;
      const y = cy + v * ry;
      pos.setXYZ(i, x, y, this.surfaceZ(x, y) + zOffset);
    }
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  }

  private spineWeight(y: number): number {
    return smoothstep(0.14, 1.75, y) ** 1.45;
  }

  private sinkWeight(y: number): number {
    return smoothstep(0.18, BODY_H, y);
  }

  private attachLocal(local: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    const w = this.spineWeight(local.y);
    const swell =
      1 +
      this.bend.bellySwell * smoothstep(1.30, 0.65, local.y) * smoothstep(0.0, 0.25, local.y);
    return out
      .set(
        local.x * swell + this.bend.x * w,
        local.y * (1 - this.bend.squash * this.sinkWeight(local.y)),
        local.z * swell + this.bend.z * w,
      )
      .applyMatrix4(this.catRoot.matrixWorld);
  }

  /**
   * Pushes spine bend + rigid head rotation to the GPU CAT_BODY vertex shader (zero CPU loop,
   * zero computeVertexNormals, zero per-frame PCIe vertex upload!).
   */
  private deformCatBody(): void {
    this.furSystem.setBodyDeform(
      this.bend.x,
      this.bend.z,
      this.bend.squash,
      this.bend.bellySwell,
      this.headRot.pitch,
      this.headRot.yaw,
      this.headRot.roll,
    );
  }

  private placeHeadAndCollar(): void {
    const wHead = this.spineWeight(HEAD_CY);
    const sHead = this.sinkWeight(HEAD_CY);
    this.headMount.position.set(
      this.bend.x * wHead,
      HEAD_CY * (1 - this.bend.squash * sHead),
      this.bend.z * wHead,
    );
    this.headMount.rotation.set(this.headRot.pitch, this.headRot.yaw, this.headRot.roll, 'YXZ');

    const y = this.collarY - 0.18 * clamp(this.headRot.pitch + 0.06, 0, 0.45);
    const s = this.radiusAtY(y) / Math.max(0.05, this.collarR);
    const w = this.spineWeight(y);
    const dw = (this.spineWeight(y + 0.01) - this.spineWeight(y - 0.01)) / 0.02;
    const tx = clamp(Math.atan(this.bend.z * dw) * 0.45, -0.16, 0.16);
    const tz = clamp(-Math.atan(this.bend.x * dw) * 0.45, -0.16, 0.16);
    const liftY = y * (1 - this.bend.squash * this.sinkWeight(y));
    if (this.collarGroup.visible) {
      this.collarGroup.scale.set(s, 1, s);
      this.collarGroup.position.set(this.bend.x * w, liftY, this.bend.z * w);
      this.collarGroup.rotation.set(tx, 0, tz);
      this.bellGroup.rotation.set(-tx, 0, -tz);
    }
    if (this.scarfGroup.visible) {
      this.scarfGroup.scale.set(s, 1, s);
      this.scarfGroup.position.set(this.bend.x * w, liftY, this.bend.z * w);
      this.scarfGroup.rotation.set(tx, 0, tz);
      // 垂角随头部俯仰与呼吸轻摆（对应 Scarf2D 的惯性摆动）
      this.scarfTailGroup.rotation.set(
        0.16 + this.headRot.pitch * 0.55 + Math.sin(this.elapsed * 1.7) * 0.05,
        0,
        -tz * 1.4 + Math.sin(this.elapsed * 1.15) * 0.045,
      );
      // 睡姿会把身体压扁并鼓肚子；外套/挎包挂在围巾节点上，必须跟随同一形变，
      // 否则会被撑大的躯干吞进去，看起来像「睡觉时衣服没了」。
      // 装扮本身保持静止（不做呼吸/摆动），只在身体形变时跟随。
      const outfitSwell = 1 + this.bend.bellySwell * 0.9;
      const outfitSquash = 1 - this.bend.squash * 0.65;
      if (this.sweaterGroup.parent) {
        this.sweaterGroup.scale.set(outfitSwell, outfitSquash, outfitSwell);
      }
      if (this.outfitWaistBandGroup.parent) {
        this.outfitWaistBandGroup.scale.set(outfitSwell, outfitSquash, outfitSwell);
      }
      if (this.outfitBagPivot) {
        const p = this.outfitBagPivot;
        const baseY = Number(p.userData.baseY ?? p.position.y);
        const baseYaw = Number(p.userData.baseYaw ?? 0);
        const baseTilt = Number(p.userData.baseTilt ?? 0);
        p.scale.set(outfitSwell, outfitSquash, outfitSwell);
        p.rotation.set(0, baseYaw, baseTilt);
        p.position.y = baseY;
      }
    }
  }

  // ---- Public API ----

  public resize(): void {
    const parent = this.canvas.parentElement;
    const w = Math.max(1, parent ? parent.clientWidth : this.canvas.clientWidth || 640);
    const h = Math.max(1, parent ? parent.clientHeight : this.canvas.clientHeight || 420);
    const g = this.desktopStage?.geometry;
    // Cap expanded full-monitor handover stage at 1.0 DPR (-56% 4x MSAA SwapChain GPU Commit)
    // and seated HiDPI desk at 1.25 DPR (-31% permanent WebGL MSAA backbuffer while staying 1:1 on 125% Windows).
    const targetDpr = g ? 1.0 : Math.min(1.25, window.devicePixelRatio || 1);
    const dprChanged = Math.abs(this.renderer.getPixelRatio() - targetDpr) > 1e-3;
    if (dprChanged) this.renderer.setPixelRatio(targetDpr);
    this.renderer.getSize(this.viewportSize);
    if (dprChanged || w !== this.viewportSize.x || h !== this.viewportSize.y) {
      this.renderer.setSize(w, h, false);
    }
    if (g) {
      // Anchor camera.aspect to the un-expanded base stage before applying setViewOffset so
      // a prior wide-window resize (e.g. delayed Wayland/KWin shrink, #210) never stretches framing.
      this.camera.aspect = g.baseWidth / Math.max(1, g.baseHeight);
      // Extend the original frustum beyond the desk. Its original pixels and
      // the camera distance calculated from its aspect keep their placement.
      this.camera.setViewOffset(g.baseWidth, g.baseHeight, -g.offsetX, -g.offsetY, w, h);
    } else {
      if (this.camera.view?.enabled) this.camera.clearViewOffset();
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
    this.lastCamKey = '';
    if (g && !this.disposed) this.renderer.render(this.scene, this.camera);
  }

  public renderSnapshot(): void {
    if (!this.disposed && !this.isContextLost()) this.renderer.render(this.scene, this.camera);
  }

  public onDesktopStageCancelled(id: number): void {
    if (this.desktopStage?.owns(id)) this.cancelHandover();
  }

  public start(): void {
    if (this.disposed) return;
    this.running = true;
    if (this.displaySleeping || this.rafId !== null || this.idleTimer !== null) return;
    this.lastFrameMs = performance.now();
    this.nextActiveFrameMs = 0;
    this.directRafMs = null;
    this.isIdlePacing = false;
    this.deepSleepFrozen = false;
    this.rafId = requestAnimationFrame(this.renderFrame);
  }

  public stop(): void {
    this.running = false;
    // This engine is no longer rendering. A hidden decoder must not keep
    // advancing independently and reveal a stale character when we resume.
    if (this.isHandoverActive()) this.cancelHandover();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.idleTimer !== null) {
      window.clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    this.isIdlePacing = false;
    this.deepSleepFrozen = false;
    this.nextActiveFrameMs = 0;
    this.directRafMs = null;
  }

  public setDisplaySleeping(sleeping: boolean): void {
    const next = Boolean(sleeping);
    if (this.displaySleeping === next) return;
    this.displaySleeping = next;
    if (next) {
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      if (this.idleTimer !== null) {
        window.clearTimeout(this.idleTimer);
        this.idleTimer = null;
      }
      this.isIdlePacing = false;
      this.deepSleepFrozen = false;
      this.nextActiveFrameMs = 0;
      this.directRafMs = null;
      this.releaseCachedResources();
    } else if (this.running && !this.disposed && this.rafId === null && this.idleTimer === null) {
      this.deepSleepSinceMs = 0;
      this.deepSleepFrozen = false;
      this.lastFrameMs = performance.now();
      this.rafId = requestAnimationFrame(this.renderFrame);
    }
    if (!next && !this.disposed) {
      // 显示休眠期间材质可能在暂停态被更新；醒来第一帧前强制重建一次皮肤状态。
      this.reapplySkinState();
    }
  }

  public setGameActive(active: boolean): void {
    const next = Boolean(active);
    if (this.gameActive === next) return;
    this.gameActive = next;
    if (!next && !this.disposed && this.idleTimer !== null && !this.isIdlePacing) {
      window.clearTimeout(this.idleTimer);
      this.idleTimer = null;
      this.nextActiveFrameMs = 0;
      this.rafId = requestAnimationFrame(this.renderFrame);
    }
  }

  public setFpsCap(cap: number): void {
    this.fpsCap = cap === 30 ? 30 : cap === 60 ? 60 : 0;
  }

  public setEyeGazeMode(mode: 'screen' | 'window'): void {
    const next = mode === 'window' ? 'window' : 'screen';
    if (this.eyeGazeMode !== next) {
      this.eyeGazeMode = next;
      this.cursorActiveAt = this.elapsed;
      this.wakeRendering();
    }
  }

  public setScreenGazeAnchor(anchor: ScreenGazeAnchorPoint | null): void {
    const next = anchor
      ? {
          x: clamp(Number.isFinite(anchor.x) ? anchor.x : 0.5, 0, 1),
          y: clamp(Number.isFinite(anchor.y) ? anchor.y : 0.5, 0, 1),
        }
      : null;
    if (this.screenGazeAnchor?.x === next?.x && this.screenGazeAnchor?.y === next?.y) {
      return;
    }
    this.screenGazeAnchor = next;
    this.cursorActiveAt = this.elapsed;
    this.wakeRendering();
  }

  public isContextLost(): boolean {
    if (this.disposed) return true;
    try {
      return this.renderer.getContext().isContextLost();
    } catch {
      return true;
    }
  }

  public releaseCachedResources(): void {
    if (this.disposed) return;
    if (this.popups.length === 0) {
      evictIdlePopupTextures();
    }
    if (!this.treatActive && this.treatPopScale <= 0.01) {
      for (const tex of this.treatPouchTexCache.values()) disposeCanvasTexture(tex);
      this.treatPouchTexCache.clear();
      for (const tex of this.treatPureeTexCache.values()) disposeCanvasTexture(tex);
      this.treatPureeTexCache.clear();
    }
  }

  /**
   * Flush Three.js internal render lists & cached textures immediately after external
   * overlays (e.g. DesktopFishingController's 3D sailboat world) are disposed so V8 GC
   * and Chromium's GPU process reclaim freed buffers promptly.
   */
  public onExternalResourcesDisposed(): void {
    if (this.disposed) return;
    try {
      this.renderer.renderLists.dispose();
    } catch {
      // ignore on context loss
    }
    this.releaseCachedResources();
    if (!this.displaySleeping && !this.isContextLost()) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cancelHandover();
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.stop();
    this.nameTag3d.dispose();
    this.deskProps3d.dispose();
    this.ambientFx.dispose();
    this.desk.dispose();
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material;
      if (Array.isArray(mat)) {
        for (const m of mat) {
          const anyMat = m as unknown as { map?: THREE.Texture | null };
          anyMat.map?.dispose();
          m.dispose();
        }
      } else if (mat) {
        const anyMat = mat as unknown as { map?: THREE.Texture | null };
        anyMat.map?.dispose();
        mat.dispose();
      }
    });
    for (const tex of this.treatPouchTexCache.values()) disposeCanvasTexture(tex);
    this.treatPouchTexCache.clear();
    for (const tex of this.treatPureeTexCache.values()) disposeCanvasTexture(tex);
    this.treatPureeTexCache.clear();
    this.capGeoStart.dispose();
    this.capGeoEnd.dispose();
    disposeSharedActorLayer();
    disposeSpriteTexCache();
    this.renderer.dispose();
    try {
      this.renderer.forceContextLoss();
    } catch {
      // Ignore if context already lost
    }
  }

  private readonly renderFrame = (nowMs: number): void => {
    if (this.disposed) return;
    const frameId = this.rafId;

    // Continuously track native display VSync interval across direct rAF pairs so dragging
    // from a 60 Hz monitor onto a 90/120/144/240 Hz display updates pacing immediately (PR #141).
    if (this.directRafMs !== null && nowMs > this.directRafMs) {
      const gap = nowMs - this.directRafMs;
      if (gap >= 2.5 && gap <= 25) {
        this.refreshMs = Math.min(1000 / 60, gap);
      }
    }
    this.directRafMs = nowMs;

    // Phase-locked pure VSync rAF cadence gating while active (30 FPS eco or 60 FPS cap):
    // skips WebGL draw calls on surplus high-Hz VSync edges without Windows unfocused setTimeout 15.6ms jitter!
    const gameEcoActive = this.gameActive && this.fpsCap !== 60;
    const eco30 = gameEcoActive || this.fpsCap === 30;
    if (!this.isIdlePacing && this.nextActiveFrameMs > 0) {
      const margin = Math.min(2.2, this.refreshMs * 0.35);
      if (nowMs + margin < this.nextActiveFrameMs) {
        this.rafId = requestAnimationFrame(this.renderFrame);
        return;
      }
    }

    const workStart = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;
    this.update(dt);
    this.externalRenderHook?.(dt);
    if (this.externalRenderHook && !this.privacyMode && !this.treatActive) {
      this.updateNameTag3D(dt);
      this.catRoot.updateMatrixWorld(true);
    }
    this.renderer.render(this.scene, this.camera);

    if (this.rafId !== frameId) return;

    const headsetSettling =
      Math.abs(this.sHeadset.v) > 0.02 ||
      Math.abs(this.sHeadset.x - (this.headsetOn ? 1 : 0)) > 0.01;

    // Sleep particles continue drawing at the idle rate.
    const busy =
      this.elapsed - this.lastInput < 3.0 ||
      this.elapsed - this.cursorActiveAt < 2.4 ||
      this.isCross ||
      this.petting ||
      this.idleAct !== null ||
      this.scruffAmt > 0.02 ||
      this.dizzyAmt > 0.02 ||
      (this.peekAmt > 0.01 && this.peekAmt < 0.99) ||
      Math.abs(this.sPeek.v) > 0.02 ||
      Math.abs(this.sPeekHover.v) > 0.02 ||
      this.boopAmt > 0.02 ||
      this.chinAmt > 0.02 ||
      this.tailGlanceAmt > 0.02 ||
      this.tailYowlAmt > 0.02 ||
      this.tailRecoil > 0.02 ||
      this.isHandoverActive() ||
      this.treatActive ||
      this.danceOn ||
      this.danceBlend > 0.01 ||
      Boolean(this.externalRenderHook) ||
      this.treatPopScale > 0.01 ||
      this.treatLickAmt > 0.01 ||
      this.treatBlissAmt > 0.01 ||
      this.elapsed < this.curiousUntil ||
      (this.desk.isGamepadActive() && (this.gpInputLive || this.gpTailReach > 0.02 || this.elapsed - this.lastGamepadInput < 1.25)) ||
      this.popups.length > 0 ||
      this.fxList.some((fx) => fx.kind !== 'z') ||
      (this.sleepAmt > 0.02 && this.sleepAmt < 0.98) ||
      (this.privacyClose > 0.01 && this.privacyClose < 0.99) ||
      (this.privacyMode && this.elapsed - this.privacyTypingAt < 0.5) ||
      headsetSettling ||
      Math.abs(this.sOrbitAz.v) > 0.05 ||
      Math.abs(this.sOrbitEl.v) > 0.05;

    // Trigger one-time OS working-set trim & progressive deep-sleep hibernation once deeply asleep
    // (10 FPS -> 4 FPS @ 30s -> 2 FPS @ 5m -> true 0 FPS @ 10m; exact parity with 2D catEngine #161!)
    if (this.sleepAmt > 0.96) {
      if (this.deepSleepSinceMs === 0) {
        this.deepSleepSinceMs = nowMs;
      }
      if (!this.sleepTrimSent) {
        this.sleepTrimSent = true;
        this.releaseCachedResources();
        this.onDeepSleep?.();
      }
    } else if (this.sleepAmt < 0.2) {
      this.sleepTrimSent = false;
      this.deepSleepSinceMs = 0;
      this.deepSleepFrozen = false;
    } else if (this.sleepAmt <= 0.95) {
      this.deepSleepSinceMs = 0;
      this.deepSleepFrozen = false;
    }

    // Smart adaptive frame pacing:
    // - While active/busy: phase-locked pure VSync rAF (immediately respects 60/30 FPS cap across
    //   60/90/120/144/240 Hz live monitor switches with zero Windows unfocused setTimeout jitter!)
    // - While a handover is preparing (`pending`): pace the stationary 3D cat at ~15 FPS so
    //   slow/integrated GPUs (e.g. Loongson / WebKitGTK) devote main-thread & GPU bandwidth to
    //   asset decoding + stage expansion; `onReady` immediately wakes full-speed playback.
    // - Idle awake: ~18 FPS (55ms); Deep sleep: ~12 FPS (85ms) via low-power timer
    const handoverPending =
      this.film !== null && !this.film.visible && this.film.player.state === 'pending';
    if (busy && !handoverPending) {
      if (gameEcoActive) {
        // Heavy GPU / CAD / game foreground: release VSync rAF between frames so Chromium's
        // compositor & Windows DWM/MPO/VRR stay idle instead of waking at 120-240 Hz over DirectX viewports.
        this.nextActiveFrameMs = 0;
        this.directRafMs = null;
        const workMs = performance.now() - workStart;
        const sleepMs = Math.max(8, Math.round(42 - workMs - this.refreshMs * 0.35));
        this.rafId = null;
        this.isIdlePacing = false;
        this.idleTimer = window.setTimeout(() => {
          this.idleTimer = null;
          if (this.disposed) return;
          this.rafId = requestAnimationFrame(this.renderFrame);
        }, sleepMs);
        return;
      }
      const interval = 1000 / (eco30 ? 30 : 60);
      const prev = this.nextActiveFrameMs;
      this.nextActiveFrameMs =
        prev > 0 && nowMs - prev < interval ? prev + interval : nowMs + interval;
      this.isIdlePacing = false;
      this.rafId = requestAnimationFrame(this.renderFrame);
      return;
    }

    this.nextActiveFrameMs = 0;
    this.directRafMs = null;
    const workMs = performance.now() - workStart;
    const sleepDurMs =
      this.sleepAmt > 0.96 && this.deepSleepSinceMs > 0
        ? Math.max(0, nowMs - this.deepSleepSinceMs)
        : 0;

    // After 10 minutes of uninterrupted deep sleep with no remaining FX/popups, freeze WebGL at
    // true 0 FPS so Windows/macOS/Linux GPU processes shed swapchain & command-buffer RAM.
    if (
      !this.embedded &&
      !handoverPending &&
      !this.externalRenderHook &&
      sleepDurMs >= 600_000 &&
      this.popups.length === 0 &&
      this.fxList.length === 0
    ) {
      this.rafId = null;
      this.idleTimer = null;
      this.isIdlePacing = true;
      this.deepSleepFrozen = true;
      this.releaseCachedResources();
      this.onDeepSleep?.();
      return;
    }

    const targetMs = handoverPending
      ? 66
      : this.sleepAmt > 0.96
        ? sleepDurMs >= 300_000
          ? 500
          : sleepDurMs >= 30_000
            ? 250
            : gameEcoActive
              ? 110
              : 100
        : gameEcoActive
          ? 75
          : 55;
    const sleepMs = Math.max(4, Math.round(targetMs - workMs - this.refreshMs * 0.35));

    this.rafId = null;
    this.isIdlePacing = true;
    this.idleTimer = window.setTimeout(() => {
      this.idleTimer = null;
      this.isIdlePacing = false;
      if (this.disposed || this.displaySleeping || !this.running) return;
      this.rafId = requestAnimationFrame(this.renderFrame);
    }, sleepMs);
  };

  public setCatSkin(skin: CatSkinConfig): void {
    this.clearPendingHandoverCoalesce(true);
    if (this.film) this.releaseCastHandover();
    this.currentSkin = skin;
    if (skin.id === 'dafeiyu') {
      if (this.treatActive) this.stopTreatMode();
      if (this.crownGroup) this.crownGroup.visible = false;
      this.scarfGroup.visible = false;
      this.applyPlushAccessories(skin);
      this.applyStickerAccessories(skin);
      // 换肤后套装装扮按新物种降级/重建（大肥鱼独立造型在此分支提前返回）
      this.rebuildOutfitForSkin();
      return;
    }
    if (this.crownGroup) this.crownGroup.visible = this.crownVisible;
    const contourLog = resolveCatContour(skin);
    debugLog(
      'skin3d',
      `apply skin=${skin.id} morphology=${contourLog.morphology} ear=${contourLog.earShape} tail=${contourLog.tailShape}/len${contourLog.tailLengthScale} legLen=${contourLog.legLengthScale} bodyLen=${contourLog.bodyLengthScale} snout=${contourLog.snoutLength} blaze=${contourLog.faceBlaze} browDots=${contourLog.eyebrowDots} tuft=${contourLog.muzzleTuft}`,
    );
    this.applyContourGeometry(skin);
    const p = resolveFurPalette3D(skin, this.renderStyle);
    this.currentPalette = p;
    this.furSystem.applyPalette(p, skin.spots || []);
    void this.applySkinPartTextures(skin);
    this.desk.setAccentColors(p.accent, p.accentRight);
    this.setScarfColor(skin.accentColor || p.accent);
    // KeyShiba: 围巾为常驻配饰——选色=固定色，未选色（none）=跟随角色 accent 配色
    if (this.collarId !== 'none') {
      this.setScarfColor(NAME_TAG_STRAPS[this.collarId]?.color || COLLAR_COLORS[this.collarId]);
    }
    this.scarfGroup.visible = true;
    this.updateScarfTextTexture();
    this.desk.setStyle(this.renderStyle);

    this.toeMat.color.set(p.toe);
    this.whiskerMat.color.set(p.whisker);
    this.whiskerMat.opacity = p.whiskerOpacity;
    this.blushMat.color.set(p.blush || '#f4889e');
    this.lidArcMat.color.set(p.lid);
    this.squintMat.color.set(p.squintLine);
    this.tuckLineMat.color.set(p.isDarkFur ? '#b2b8c4' : '#7b6e64');
    this.tuckLineMat.opacity = p.isDarkFur ? 0.36 : 0.24;

    this.applyFaceVisibility();
    if (p.nose) this.noseMat.color.set(p.nose);
    if (p.mouth) this.mouthMat.color.set(p.mouth);
    this.eyebrowMat.color.set(p.eyebrow || p.lid);
    this.snoutMat.color.set(skin.snoutColor || skin.bellyBibColor || '#f2e8d8');
    this.eyebrowDotMat.color.set(skin.eyebrowDotColor || skin.bellyBibColor || '#f2e3c4');
    this.muzzleTuftMat.color.set(skin.muzzleTuftColor || skin.bellyBibColor || '#e8e4dc');
    this.blazeMat.color.set(skin.bellyBibColor || '#f9f4e8');

    const pupilShapeCode =
      this.currentContour.pupilShape === 'round'
        ? 1
        : this.currentContour.pupilShape === 'slit'
          ? 2
          : this.currentContour.pupilShape === 'dot'
            ? 3
            : this.currentContour.pupilShape === 'star'
              ? 4
              : 0;

    const lashCol = p.isDarkFur ? '#0b0c10' : p.lid;
    for (const e of this.eyes) {
      const topCol = e.s === 1 && p.rightEyeTop ? p.rightEyeTop : p.eyeTop;
      const botCol = e.s === 1 && p.rightEyeBottom ? p.rightEyeBottom : p.eyeBottom;
      (e.mat.uniforms.uEyeTop.value as THREE.Color).set(topCol);
      (e.mat.uniforms.uEyeBottom.value as THREE.Color).set(botCol);
      (e.mat.uniforms.uPupilCol.value as THREE.Color).set(p.pupil);
      (e.mat.uniforms.uLashCol.value as THREE.Color).set(lashCol);
      e.mat.uniforms.uRestSquint.value = this.currentContour.eyeSquint;
      e.mat.uniforms.uPupilShape.value = pupilShapeCode;
      e.mat.uniforms.uIs3D.value = this.renderStyle === '3d' ? 1.0 : 0.0;
      e.mat.uniforms.uLimbalAmt.value = p.isDarkFur ? 0.22 : 0.56;
    }
    this.applyPlushAccessories(skin);
    this.applyStickerAccessories(skin);
    // 换肤后套装装扮按新头型/体型重新适配（帽檐高度、包位、尾灯显隐）
    this.rebuildOutfitForSkin();
    this.wakeRendering();
  }

  /**
   * 工坊饰品同步：只重建贴纸配件，不重跑整套皮肤材质。
   * 佩戴 / 取下 / 拖动 / 缩放 / 旋转后调用；2D 与 3D 共用同一份 worn 列表。
   */
  public setStickerAccessories(items: CatSticker[]): void {
    if (!this.currentSkin) return;
    this.currentSkin = {
      ...this.currentSkin,
      accessories: items.slice(0, 8).map((item) => ({ ...item })),
    };
    this.applyStickerAccessories(this.currentSkin);
    this.wakeRendering();
  }

  private partTexHideNose = false;
  private partTexHideMouth = false;
  private manualPartTextures = false;
  private paintLoadToken = 0;
  private readonly eyePaintTextures = new Map<'leftIris' | 'rightIris', THREE.CanvasTexture>();

  /** 贴图画板：把头上身的合成图交给毛发着色器，并按开关让默认鼻/嘴让位。 */
  public setPartTextures(state: PartTextureState | null): void {
    this.manualPartTextures = Boolean(state);
    const textures = state?.textures ?? {};
    this.applyPaintTextures(textures, state?.options);
    this.wakeRendering();
  }

  /** 皮肤自带贴图（`.kspet` 导入的宠物）：解码后交给毛发着色器。 */
  private async applySkinPartTextures(skin: CatSkinConfig): Promise<void> {
    const token = ++this.paintLoadToken;
    const textures = await decodePartTextures(skin.partTextures);
    if (token !== this.paintLoadToken || this.manualPartTextures) return;
    const options = skin.partTextureOptions;
    this.applyPaintTextures(textures, {
      hideDefaultPupil: Boolean(options?.hideDefaultPupil),
      hideDefaultNose: options?.hideDefaultNose !== false,
      hideDefaultMouth: options?.hideDefaultMouth !== false,
    });
    this.wakeRendering();
  }

  /** 全部位手绘贴图：部位各自投影，眼睛贴图单独交给眼睛着色器。 */
  private applyPaintTextures(
    textures: Partial<Record<string, HTMLCanvasElement | null>>,
    options?: { hideDefaultPupil?: boolean; hideDefaultNose?: boolean; hideDefaultMouth?: boolean },
  ): void {
    this.furSystem.setPaintTextures({
      head: textures.head ?? null,
      body: textures.body ?? null,
      leftEar: textures.leftEar ?? null,
      rightEar: textures.rightEar ?? null,
      leftArm: textures.leftArm ?? null,
      rightArm: textures.rightArm ?? null,
      tail: textures.tail ?? null,
      leftHindPaw: textures.leftHindPaw ?? null,
      rightHindPaw: textures.rightHindPaw ?? null,
    });
    const headPainted = Boolean(textures.head);
    this.partTexHideNose = headPainted && Boolean(options?.hideDefaultNose);
    this.partTexHideMouth = headPainted && Boolean(options?.hideDefaultMouth);
    this.applyEyePaint(textures, Boolean(options?.hideDefaultPupil));
    this.applyFaceVisibility();
  }

  /** 手绘眼睛：左右虹膜贴图各绑一只眼睛；勾了「隐藏默认瞳孔」就把解析瞳孔让位给画。 */
  private applyEyePaint(
    textures: Partial<Record<string, HTMLCanvasElement | null>>,
    hideDefaultPupil: boolean,
  ): void {
    for (const e of this.eyes) {
      const key: 'leftIris' | 'rightIris' = e.s === 1 ? 'rightIris' : 'leftIris';
      const canvas = textures[key] ?? null;
      const prev = this.eyePaintTextures.get(key);
      let tex: THREE.CanvasTexture | null = null;
      if (canvas) {
        if (prev && prev.image === canvas) {
          prev.needsUpdate = true;
          tex = prev;
        } else {
          prev?.dispose();
          tex = new THREE.CanvasTexture(canvas);
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = 4;
          this.eyePaintTextures.set(key, tex);
        }
      }
      e.mat.uniforms.uIrisTex.value = tex ?? blankEyePaintTexture();
      e.mat.uniforms.uIrisAmt.value = tex ? 1 : 0;
      e.mat.uniforms.uHidePupil.value = tex && hideDefaultPupil ? 1 : 0;
    }
  }

  private applyFaceVisibility(): void {
    const p = this.currentPalette;
    const showNose = Boolean(p?.nose) && this.currentContour.noseShape !== 'none' && !this.partTexHideNose;
    this.mouthEnabled =
      Boolean(p?.mouth) && this.currentContour.mouthShape !== 'none' && !this.partTexHideMouth;
    this.faceGroup.visible = showNose || this.mouthEnabled;
    this.noseMesh.visible = showNose;
    this.mouthTube.mesh.visible = this.mouthEnabled;
    this.blepMesh.visible = this.mouthEnabled && this.currentContour.mouthShape === 'blep';
  }

  public setRenderStyle(style: RenderStyle3D): void {
    if (this.renderStyle === style) return;
    if (this.film || this.dogFilm) this.cancelHandover();
    this.renderStyle = style;
    const is3d = style === '3d' ? 1 : 0;
    for (const m of this.headsetShaderMats) {
      m.uniforms.uIs3D.value = is3d;
    }
    this.nameTag3d.setRenderStyle3D(style === '3d');
    if (this.currentSkin) {
      this.setCatSkin(this.currentSkin);
    }
  }

  public isHandoverActive(): boolean {
    return this.film !== null || this.dogFilm !== null || this.handoverCoalesceTimer !== null;
  }

  private clearPendingHandoverCoalesce(endStage = false): void {
    const hadPending = this.handoverCoalesceTimer !== null;
    if (this.handoverCoalesceTimer !== null) {
      window.clearTimeout(this.handoverCoalesceTimer);
      this.handoverCoalesceTimer = null;
    }
    this.pendingHandoverFrom = null;
    this.pendingHandoverTarget = null;
    if (endStage && hadPending && !this.film) {
      void this.desktopStage?.end();
    }
  }

  private setOutfitVisibility(visible: boolean): void {
    const fullBody = visible && this.outfitFullBodyOn;
    for (const arm of this.arms) {
      if (arm.outfitCuff) arm.outfitCuff.visible = fullBody;
      this.setOutfitLimbVisible(arm.outfitSleeve, fullBody);
    }
    for (const hp of this.hindPaws) {
      if (hp.outfitCuff) hp.outfitCuff.visible = fullBody;
      this.setOutfitLimbVisible(hp.outfitPants, fullBody);
    }
    this.outfitWaistBandGroup.visible = fullBody;
    this.setOutfitLimbVisible(this.outfitTailSleeve, visible && this.outfitTailDecorOn);
    for (const ring of this.outfitTailRings) ring.visible = visible && this.outfitTailDecorOn;
    this.outfitTailLight.visible = visible && this.outfitTailLightOn;
    if (this.stickerTailGroup) this.stickerTailGroup.visible = visible;
  }

  private setSeatedCatVisible(visible: boolean): void {
    const show = visible;
    this.catRoot.visible = show;
    this.tailLimb.fill.mesh.visible = show;
    for (const c of this.tailLimb.caps) c.visible = show;
    for (const arm of this.arms) {
      arm.limb.fill.mesh.visible = show;
      for (const c of arm.limb.caps) c.visible = show;
      arm.paw.visible = show;
    }
    this.setOutfitVisibility(show);
    if (this.stickerTailGroup) this.stickerTailGroup.visible = show;
    if (!show) {
      this.angerSprite.visible = false;
      this.treatGroup.visible = false;
      for (const st of this.dizzyStars) st.visible = false;
    }
  }

  public cancelHandover(): void {
    const pendingTarget = this.pendingHandoverTarget;
    this.clearPendingHandoverCoalesce(true);
    if (this.dogFilm) {
      this.releaseDogHandover(false);
    } else if (this.film) {
      this.finishCastHandover(false);
    } else if (pendingTarget) {
      this.setCatSkin(pendingTarget);
      this.resetSeatedRestPose();
    }
  }

  private finishCastHandover(completed: boolean): void {
    if (!this.film) return;
    const { nextSkin } = this.film;
    this.releaseCastHandover(completed);
    this.setCatSkin(nextSkin);
    this.resetSeatedRestPose();
    // Motion sampled during the film belongs to the previous cat. Fresh
    // pointer input (or a button still held) can engage the new cat's paw.
    if (completed) this.lastMouse = -Infinity;
    this.lastInput = this.elapsed;
  }

  private releaseCastHandover(allowYowlTail = false, keepStage = false): void {
    const film = this.film;
    if (!film) return;
    this.film = null;
    film.player.dispose();
    if (!keepStage) {
      void this.desktopStage?.end();
    }
    if (film.yowled && !allowYowlTail) catAudio.stopHandoverYowl();
    this.setSeatedCatVisible(true);
    // Reclaim decoded handover bitmap working set shortly after returning to the 3D seated cat
    if (!keepStage && typeof window !== 'undefined' && this.onDeepSleep) {
      window.setTimeout(() => {
        if (!this.disposed && !this.film && this.handoverCoalesceTimer === null) {
          this.onDeepSleep?.();
        }
      }, 2500);
    }
  }

  private handoverInterrupted(): boolean {
    return (
      this.privacyMode ||
      this.treatActive ||
      this.peekEdge !== 'none' ||
      this.peekPreviewEdge !== 'none' ||
      this.isDragging ||
      this.scruffAmt > 0.25
    );
  }

  private matchesCastView(): boolean {
    return (
      this.renderStyle === '3d' &&
      Math.abs(this.orbitAzimuthTarget) < 2 &&
      Math.abs(this.orbitElevTarget - 24.5) < 2 &&
      Math.abs(this.sOrbitAz.x) < 2 &&
      Math.abs(this.sOrbitEl.x - 24.5) < 2
    );
  }

  /** Snaps the live seated cat (body deform, head, ears, eyes, arms, tail) into its neutral idle rest pose. */
  private resetSeatedRestPose(): void {
    this.catRoot.position.copy(this.homePos);
    this.catRoot.rotation.set(0, 0, 0);
    this.catRoot.scale.setScalar(0.90);
    this.bend.x = 0;
    this.bend.z = 0;
    this.bend.squash = 0;
    this.bend.bellySwell = 0;
    this.headRot.pitch = -0.04;
    this.headRot.yaw = 0;
    this.headRot.roll = 0;
    this.tailYowlStartAt = -100;
    this.tailYowlAmt = 0;
    this.tailYowlWidth = 1;
    this.deformCatBody();
    this.placeHeadAndCollar();
    this.yawnGroup.visible = false;
    this.yowlGroup.visible = false;
    this.mouthTube.mesh.visible = this.mouthEnabled;

    const floppy = this.currentContour.earShape === 'floppy';
    for (const e of this.ears) {
      if (floppy) {
        e.group.rotation.z = -e.s * e.tilt;
        e.group.rotation.x = -0.02;
        e.group.position.set(e.s * this.earMountX, this.earMountY, this.earMountZ);
      } else {
        e.group.rotation.z = -e.s * e.tilt;
        e.group.rotation.x = -0.06;
        e.group.position.set(e.s * this.earMountX, this.earMountY, this.earMountZ);
      }
    }

    const eScale = this.currentContour.eyeScale;
    const eAspect = this.currentContour.eyeAspect;
    const pMul = this.currentContour.pupilScale * eScale;
    const irisRx = 0.156 * eScale;
    const irisRy = Math.max(0.02, 0.136 * eScale * eAspect);
    const pRx = clamp(0.064 * pMul, 0.024, irisRx - 0.018);
    const pRy = clamp(0.094 * pMul * eAspect, 0.032, irisRy - 0.008);
    for (const e of this.eyes) {
      e.mesh.visible = true;
      e.closedArc.visible = false;
      e.happyArc.visible = false;
      e.squintSlit.visible = false;
      (e.mat.uniforms.uScale.value as THREE.Vector2).set(irisRx / this.eyePatchRx, irisRy / this.eyePatchRy);
      e.mat.uniforms.uTilt.value = e.s * -(0.06 + this.currentContour.eyeTilt);
      (e.mat.uniforms.uPupilCenter.value as THREE.Vector2).set(0, 0);
      (e.mat.uniforms.uPupilRad.value as THREE.Vector2).set(pRx / irisRx, pRy / irisRy);
      e.mat.uniforms.uCross.value = 0;
      e.mat.uniforms.uCurious.value = 0;
      e.mat.uniforms.uDizzy.value = 0;
    }

    this.catRoot.updateMatrixWorld(true);
    for (const arm of this.arms) {
      const pawTrack = arm.s < 0 ? this.paws.L : this.paws.R;
      this.tmpPawLocal.set(arm.s * 0.24, 0.16, 0.54);
      this.attachLocal(this.tmpPawLocal, pawTrack.pos);
      pawTrack.last.copy(pawTrack.pos);
      pawTrack.spring.x.copy(pawTrack.pos);
      pawTrack.spring.v.set(0, 0, 0);
      this.attachLocal(arm.shoulderLocal, arm.shoulder);
      arm.hand.copy(pawTrack.pos);
      arm.c1.copy(arm.shoulder).lerp(arm.hand, 0.36);
      arm.c2.copy(arm.shoulder).lerp(arm.hand, 0.72);
      const armPoint = (uu: number, out: THREE.Vector3): void => {
        const m = 1 - uu;
        const m2 = m * m;
        const u2 = uu * uu;
        out.set(
          m2 * m * arm.shoulder.x + 3 * m2 * uu * arm.c1.x + 3 * m * u2 * arm.c2.x + u2 * uu * arm.hand.x,
          m2 * m * arm.shoulder.y + 3 * m2 * uu * arm.c1.y + 3 * m * u2 * arm.c2.y + u2 * uu * arm.hand.y,
          m2 * m * arm.shoulder.z + 3 * m2 * uu * arm.c1.z + 3 * m * u2 * arm.c2.z + u2 * uu * arm.hand.z,
        );
      };
      const armRadius = (uu: number): number =>
        mix(0.118, 0.082, smoothstep(0.0, 0.88, uu)) * mix(1.0, 0.76, 1 - uu * 0.4) * this.armThicknessMul;
      arm.limb.update(armPoint, armRadius);
      this.syncArmOutfitSleeve(arm, armPoint, armRadius);
      arm.paw.position.set(arm.hand.x, arm.hand.y - 0.010, arm.hand.z + 0.014);
      arm.paw.scale.set(0.120, 0.078, 0.112);
      arm.paw.rotation.set(0, 0, 0);
    }
    for (let i = 0; i < this.tailRestPts.length; i++) {
      this.tmpTailScratch.copy(this.tailRestPts[i]).add(this.tailRootOffset);
      this.applyTailShape(this.tmpTailScratch, i / (this.tailRestPts.length - 1), this.tailShapeRoot(this.tmpTailShapeRoot));
      this.attachLocal(this.tmpTailScratch, this.tailCurve.points[i]);
    }
    this.tailLimb.update(
      (uu, out) => this.tailCurve.getPoint(uu, out),
      (uu) => this.tailRadiusAt(uu),
    );
  }

  private launchCastHandover(prevSkin: CatSkinConfig, nextSkin: CatSkinConfig): void {
    if (
      !this.disposed &&
      isCastSkin(prevSkin) &&
      isCastSkin(nextSkin) &&
      prevSkin.id !== nextSkin.id &&
      this.matchesCastView() &&
      !this.handoverInterrupted()
    ) {
      if (this.currentSkin?.id !== prevSkin.id) this.setCatSkin(prevSkin);
      const stage = this.desktopStage;
      const pixelsPerWorldUnit = () =>
        (this.canvas.height * this.camera.projectionMatrix.elements[5]) /
        (2 * this.camera.position.distanceTo(this.camAnchor));
      const player = new CastHandover(
        this.camAnchor,
        prevSkin.id,
        nextSkin.id,
        pixelsPerWorldUnit,
        stage
          ? async (film) => {
              const expanded = await stage.begin();
              if (this.film?.player !== film || this.disposed) return false;
              const g = stage.geometry;
              return expanded && g !== null && g.width > g.baseWidth + 80 ? true : 'narrow';
            }
          : undefined,
        () => ({ collar: this.collarId, headphones: this.headsetOn }),
        () => {
          if (!this.disposed && !this.film && this.handoverCoalesceTimer === null) {
            this.onDeepSleep?.();
          }
        },
        () => {
          if (!this.disposed) {
            this.onDeepSleep?.();
          }
        },
        () => {
          if (!this.disposed) {
            this.wakeRendering();
          }
        },
      );
      if (player.state !== 'failed') {
        this.film = { player, previous: prevSkin, nextSkin, visible: false, yowled: false };
        this.scene.add(player.mesh);
        this.asleep = false;
        this.idleAct = null;
        this.lastInput = this.elapsed;
        catAudio.prewarmHandoverYowl();
        this.wakeRendering();
        return;
      }
      player.dispose();
    }
    void this.desktopStage?.end();
    this.setCatSkin(nextSkin);
    this.wakeRendering();
  }

  /** Spawn a frozen full clone of the resident dog (geometry AND materials deep-copied,
   *  so the later setCatSkin recolor/dispose cannot touch it), letting the old dog be
   *  shown being fought and launched away while the live rig becomes the newcomer. */
  private spawnDogGhost(): void {
    this.releaseDogGhost();
    const cloneMat = (m: THREE.Material | THREE.Material[]): THREE.Material | THREE.Material[] =>
      Array.isArray(m) ? (m.map((x) => cloneMat(x)) as THREE.Material[]) : m.clone();
    const ghost = this.catRoot.clone(true);
    ghost.traverse((o) => {
      const drawn = o as unknown as {
        isMesh?: boolean;
        isSprite?: boolean;
        isPoints?: boolean;
        geometry?: THREE.BufferGeometry & { userData: Record<string, unknown> };
        material?: THREE.Material | THREE.Material[];
      };
      if (drawn.isMesh || drawn.isSprite || drawn.isPoints) {
        if (drawn.geometry) {
          const g = drawn.geometry.clone();
          g.userData.dogGhostClone = true;
          drawn.geometry = g;
        }
        if (drawn.material) drawn.material = cloneMat(drawn.material);
      }
    });
    this.catRoot.updateMatrixWorld(true);
    this.catRoot.matrixWorld.decompose(ghost.position, ghost.quaternion, ghost.scale);
    this.dogGhost = ghost;
    this.scene.add(ghost);
  }

  private releaseDogGhost(): void {
    const ghost = this.dogGhost;
    if (!ghost) return;
    this.dogGhost = null;
    this.scene.remove(ghost);
    ghost.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if ((mesh as THREE.Mesh).isMesh && mesh.geometry?.userData?.dogGhostClone) {
        mesh.geometry.dispose();
      }
    });
  }

  /** The tail / arms / front paws are separate scene-level meshes (they are
   *  positioned from catRoot.matrixWorld, not parented to it). During the box
   *  film they would poke out of the side of the cardboard shell, so hide just
   *  those loose parts and keep the body/head inside the box visible through
   *  the mouth opening. */
  private setDogFilmLoosePartsVisible(visible: boolean): void {
    this.tailLimb.fill.mesh.visible = visible;
    for (const c of this.tailLimb.caps) c.visible = visible;
    for (const arm of this.arms) {
      arm.limb.fill.mesh.visible = visible;
      for (const c of arm.limb.caps) c.visible = visible;
      arm.paw.visible = visible;
    }
    this.setOutfitVisibility(visible);
  }

  /** Build the 2.5D cardboard-box billboard: a canvas-drawn, four-flap 2D
   *  illustration (matching the reference film, not a 3D crate) placed in
   *  front of the 3D pet. The pet shows through a punched-out silhouette hole. */
  private spawnDogBox(): void {
    this.releaseDogBox();
    const makeLayer = (zOffset: number, renderOrder: number): DogBoxLayer | null => {
      const canvas = document.createElement('canvas');
      canvas.width = BOX_CANVAS_W;
      canvas.height = BOX_CANVAS_H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.generateMipmaps = false;
      const material = new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        // Depth-test ON: the keyboard (nearer to the camera) naturally clips
        // the shell's lower edge, while the pet behind each plane is covered
        // by the opaque panels instead of sticking out underneath.
        depthTest: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(BOX_WORLD_W, BOX_WORLD_H), material);
      mesh.renderOrder = renderOrder;
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.scene.add(mesh);
      return { canvas, ctx, texture, mesh, zOffset };
    };
    const back = makeLayer(BOX_BACK_Z_OFFSET, 59);
    const front = makeLayer(BOX_PLANE_Z_OFFSET, 60);
    if (!back || !front) {
      if (back) this.disposeDogBoxLayer(back);
      if (front) this.disposeDogBoxLayer(front);
      return;
    }
    this.dogBox = { back, front };
    this.syncDogBoxTransform();
  }

  /** Keep both billboards locked to one screen-space drawing grid even though
   *  they sit at different depths (perspective + camera elevation). */
  private syncDogBoxTransform(): void {
    const b = this.dogBox;
    if (!b) return;
    const dx = this.camera.position.x - this.camAnchor.x;
    const dy = this.camera.position.y - this.camAnchor.y;
    const dz = this.camera.position.z - this.camAnchor.z;
    const dist = Math.max(1, Math.hypot(dx, dy, dz));
    const el = Math.asin(clamp(dy / dist, -1, 1));
    for (const layer of [b.back, b.front]) {
      const relZ = layer.zOffset;
      const depthScale = Math.max(0.5, (dist - relZ * Math.cos(el)) / dist);
      layer.mesh.position.set(
        this.homePos.x,
        BOX_CENTER_Y + relZ * Math.tan(el),
        this.homePos.z + relZ,
      );
      layer.mesh.scale.setScalar(depthScale);
    }
  }

  /** Shared setup for both box billboards: clear the canvas, lock it to the
   *  screen-space art grid and apply the collapse (flatten + tilt + fade). */
  private beginDogBoxLayer(
    layer: DogBoxLayer,
    p: DogBoxDrawParams,
  ): CanvasRenderingContext2D | null {
    const ctx = layer.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
    ctx.setTransform(BOX_CANVAS_W / BOX_ART_W, 0, 0, BOX_CANVAS_H / BOX_ART_H, 0, 0);
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - p.collapse);
    // The box flattens into a tray and vanishes (reference frames 56-58).
    ctx.translate(320, 470);
    ctx.rotate(p.tilt);
    ctx.scale(1, 1 - 0.94 * p.collapse);
    ctx.translate(-320, -470);
    return ctx;
  }

  private finishDogBoxLayer(layer: DogBoxLayer): void {
    layer.ctx.restore();
    layer.texture.needsUpdate = true;
  }

  /** Rear billboard (behind the pet): opaque interior walls, floor and rear
   *  flap. This is what makes the box mouth read as "inside a box" — the pet
   *  stands in front of cardboard instead of the desk background. */
  private drawDogBoxBack(p: DogBoxDrawParams): void {
    const b = this.dogBox;
    if (!b) return;
    const ctx = this.beginDogBoxLayer(b.back, p);
    if (!ctx) return;
    const line = '#6d4b2c';
    const bottom = '#a97442';
    const back = '#b98854';

    // Opaque interior: walls plus lower walls down to the front-wall seam, so
    // no desk background can leak through anywhere behind the pet.
    ctx.fillStyle = bottom;
    ctx.fillRect(120, 70, 400, 290);

    // Interior floor, in perspective between the four walls.
    if (p.mainOpen > 0.001) {
      ctx.save();
      ctx.globalAlpha *= p.mainOpen;
      ctx.beginPath();
      ctx.moveTo(120, 250);
      ctx.lineTo(520, 250);
      ctx.lineTo(470, 190);
      ctx.lineTo(170, 190);
      ctx.closePath();
      ctx.fillStyle = bottom;
      ctx.fill();
      ctx.strokeStyle = line;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // Rear flap, standing up from the floor seam while the lid opens.
    const backH = 120 * p.mainOpen;
    if (backH > 1) {
      ctx.save();
      ctx.globalAlpha *= p.mainOpen;
      ctx.fillStyle = back;
      ctx.fillRect(152, 190 - backH, 336, backH);
      ctx.strokeStyle = line;
      ctx.lineWidth = 2;
      ctx.strokeRect(152, 190 - backH, 336, backH);
      ctx.fillStyle = '#d8ae7c';
      ctx.fillRect(152, 190 - backH, 336, 3);
      ctx.restore();
    }
    this.finishDogBoxLayer(b.back);
  }

  /** Front billboard (in front of the pet): side flaps, closed lid, printed
   *  front wall, front flap, then the mouth opening punched through. */
  private drawDogBoxFront(p: DogBoxDrawParams): void {
    const b = this.dogBox;
    if (!b) return;
    const ctx = this.beginDogBoxLayer(b.front, p);
    if (!ctx) return;
    const line = '#6d4b2c';
    const inner = '#c99a5e';
    const poly = (pts: number[][], fill: string, stroke = line, lw = 2): void => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.stroke();
    };
    const lerpPoly = (a: number[][], c: number[][], t: number): number[][] =>
      a.map((v, i) => [v[0] + (c[i][0] - v[0]) * t, v[1] + (c[i][1] - v[1]) * t]);


    const leftOpen = [
      [120, 250],
      [170, 190],
      [75, 35],
      [25, 95],
    ];
    const leftFold = [
      [120, 250],
      [170, 190],
      [188, 214],
      [158, 236],
    ];
    const rightOpen = [
      [520, 250],
      [470, 190],
      [565, 35],
      [615, 95],
    ];
    const rightFold = [
      [520, 250],
      [470, 190],
      [452, 214],
      [482, 236],
    ];
    const lp = lerpPoly(leftFold, leftOpen, p.sideOpen);
    const rp = lerpPoly(rightFold, rightOpen, p.sideOpen);
    poly(lp, inner);
    poly(rp, inner);
    ctx.strokeStyle = '#e3bd8d';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(lp[3][0], lp[3][1]);
    ctx.lineTo(lp[2][0], lp[2][1]);
    ctx.moveTo(rp[3][0], rp[3][1]);
    ctx.lineTo(rp[2][0], rp[2][1]);
    ctx.stroke();

    const frontTop = 360 - 110 * (1 - p.mainOpen);
    if (p.mainOpen < 0.999) {
      // Closed lid: a full opaque panel over the opening (not just a thin
      // trapezoid), so the shut box hides the pet completely.
      ctx.save();
      ctx.globalAlpha *= 1 - p.mainOpen;
      ctx.fillStyle = p.design === 'airmail' ? '#f2e7cf' : '#e7c48d';
      ctx.fillRect(120, 70, 400, 180);
      ctx.strokeStyle = line;
      ctx.lineWidth = 2;
      ctx.strokeRect(120, 70, 400, 180);
      ctx.fillStyle = p.design === 'airmail' ? '#d76b62' : '#f3e6c8';
      ctx.fillRect(140, 150, 360, 9);
      ctx.restore();
    }

    // ---- Front layer: printed front wall + folded front flap ----
    const drawStripes = (x: number, y: number, w: number, h: number): void => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      for (let i = -h; i < w + h; i += 15) {
        ctx.strokeStyle = Math.floor(i / 15) % 2 === 0 ? '#d76b62' : '#5b8db8';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(x + i, y);
        ctx.lineTo(x + i + h, y + h);
        ctx.stroke();
      }
      ctx.restore();
    };
    ctx.save();
    ctx.beginPath();
    ctx.rect(120, frontTop, 400, 512 - frontTop);
    ctx.clip();
    ctx.fillStyle = p.design === 'airmail' ? '#f7efdd' : '#e7c48d';
    ctx.fillRect(120, 250, 400, 262);
    if (p.design === 'airmail') {
      drawStripes(120, 250, 18, 220);
      drawStripes(502, 250, 18, 220);
      drawStripes(120, 452, 400, 18);
      // Brown corner protectors
      for (const [cx, cy] of [
        [120, 250],
        [500, 250],
        [120, 450],
        [500, 450],
      ]) {
        ctx.fillStyle = '#b07f4c';
        ctx.fillRect(cx, cy, 20, 20);
        ctx.fillStyle = '#f0cf94';
        ctx.beginPath();
        ctx.arc(cx + 10, cy + 10, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      // Round air-mail stamp
      ctx.strokeStyle = '#c9bda6';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(215, 405, 20, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#d76b62';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(190, 405);
      ctx.lineTo(240, 405);
      ctx.stroke();
    } else {
      // Paw print
      ctx.fillStyle = '#a97642';
      ctx.beginPath();
      ctx.ellipse(190, 420, 20, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      for (const [tx, ty] of [
        [172, 402],
        [190, 396],
        [208, 402],
        [220, 412],
      ]) {
        ctx.beginPath();
        ctx.arc(tx, ty, 7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Shipping label
    ctx.fillStyle = '#fffdf6';
    ctx.fillRect(325, 392, 95, 48);
    ctx.strokeStyle = '#d8cbb0';
    ctx.lineWidth = 2;
    ctx.strokeRect(325, 392, 95, 48);
    ctx.fillStyle = p.design === 'airmail' ? '#d76b62' : '#e0a45a';
    ctx.fillRect(336, 399, 45, 5);
    ctx.fillStyle = '#9aa4ad';
    ctx.fillRect(336, 409, 72, 2);
    ctx.fillRect(336, 415, 72, 2);
    ctx.fillStyle = '#4b4b4b';
    for (let i = 0; i < 12; i++) ctx.fillRect(336 + i * 6, 424, 2 + (i % 3), 10);
    ctx.restore();
    ctx.strokeStyle = line;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(120, frontTop);
    ctx.lineTo(120, 512);
    ctx.moveTo(520, frontTop);
    ctx.lineTo(520, 512);
    ctx.moveTo(120, 470);
    ctx.lineTo(520, 470);
    ctx.stroke();

    const flapTop = 360 - 110 * p.mainOpen;
    if (flapTop < 359) {
      ctx.fillStyle = inner;
      ctx.fillRect(120, flapTop, 400, 360 - flapTop);
      ctx.strokeStyle = line;
      ctx.lineWidth = 2;
      ctx.strokeRect(120, flapTop, 400, 360 - flapTop);
      ctx.fillStyle = '#dcb17b';
      ctx.fillRect(120, flapTop, 400, 4);
      ctx.strokeStyle = line;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(120, 360);
      ctx.lineTo(520, 360);
      ctx.stroke();
    }

    // ---- Mouth opening: punched THROUGH every panel (including the front
    // flap), so the pet's head/shoulders are visible from inside the box while
    // the printed front wall below y=360 still hides its lower body. ----
    if (p.hole > 0.01) {
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.ellipse(320, p.holeY, 130 * p.hole, 120 * p.hole, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#000';
      ctx.fill();
      ctx.restore();
    }

    this.finishDogBoxLayer(b.front);
  }

  private disposeDogBoxLayer(layer: DogBoxLayer): void {
    this.scene.remove(layer.mesh);
    layer.mesh.geometry.dispose();
    (layer.mesh.material as THREE.Material).dispose();
    layer.texture.dispose();
  }

  private releaseDogBox(): void {
    const b = this.dogBox;
    if (!b) return;
    this.dogBox = null;
    this.disposeDogBoxLayer(b.back);
    this.disposeDogBoxLayer(b.front);
  }

  /** Release the 3D dog shift-change film and land on the incoming dog. */
  private releaseDogHandover(_completed: boolean): void {
    const film = this.dogFilm;
    if (!film) return;
    this.dogFilm = null;
    this.dogFilmOffset.set(0, 0, 0);
    this.dogFilmTilt = 0;
    this.dogFilmYaw = 0;
    this.dogFilmSniff = 0;
    this.releaseDogBox();
    this.releaseDogGhost();
    this.setDogFilmLoosePartsVisible(true);
    this.catShadow.visible = true;
    this.dogGhostX = 0;
    this.dogGhostY = 0;
    this.dogGhostTilt = 0;
    this.dogGhostYaw = 0;
    void this.desktopStage?.end();
    catAudio.stopDogFight();
    this.setCatSkin(film.next);
    this.resetSeatedRestPose();
    this.lastMouse = -Infinity;
    this.lastInput = this.elapsed;
    this.wakeRendering();
  }

  /** Dog shift change: the reference four-flap cardboard-box swap (resident
   *  sinks in, flaps shut, box vanishes, a closed box appears, flaps open, the
   *  newcomer rises out, box flattens). Reuses the cat film's stage expansion /
   *  interruption / cancel infrastructure with its own frame-accurate timeline. */
  private launchDogHandover(prevSkin: CatSkinConfig, nextSkin: CatSkinConfig): void {
    if (
      this.disposed ||
      !isDogCastSkin(prevSkin) ||
      !isDogCastSkin(nextSkin) ||
      prevSkin.id === nextSkin.id ||
      !this.matchesCastView() ||
      this.handoverInterrupted()
    ) {
      void this.desktopStage?.end();
      this.setCatSkin(nextSkin);
      this.resetSeatedRestPose();
      this.wakeRendering();
      return;
    }
    if (this.currentSkin?.id !== prevSkin.id) this.setCatSkin(prevSkin);
    this.resetSeatedRestPose();
    void this.desktopStage?.begin();
    this.dogFilm = {
      from: prevSkin,
      next: nextSkin,
      startAt: this.elapsed,
      switched: false,
      hits: 0,
    };
    this.asleep = false;
    this.idleAct = null;
    this.lastInput = this.elapsed;
    this.spawnDogBox();
    this.wakeRendering();
  }

  /** Advance the reference-film four-flap box swap. Returns false when released. */
  private tickDogHandover(t: number, dt: number): boolean {
    const film = this.dogFilm;
    if (!film) return false;
    const e = t - film.startAt;
    if (this.handoverInterrupted() || !this.matchesCastView() || e >= dogHandoverDuration) {
      const done = e >= dogHandoverDuration && !this.handoverInterrupted() && this.matchesCastView();
      this.releaseDogHandover(done);
      return false;
    }

    const ease = (a: number, b: number, v: number): number => {
      const u = clamp((v - a) / Math.max(0.001, b - a), 0, 1);
      return u * u * (3 - 2 * u);
    };

    // Frame-accurate timeline measured off the reference film (20 fps, frames
    // 15-58): lift 0.10 → open box appears 0.10 → sink 0.30 → side flaps close
    // 0.15 → front/back flaps close 0.10 → closed hold 0.35 → vanish 0.10 →
    // new closed box 0.22 → flaps open 0.14 → empty hold 0.16 → rise 0.40 →
    // flatten 0.10 → settle. No dropping crate, no hopping, no sliding away.
    const T_LIFT = 0.10;
    const T_BOX_IN = 0.10;
    const T_SINK_END = 0.40;
    const T_SIDE_CLOSE = 0.55;
    const T_CLOSE = 0.65;
    const T_HOLD = 1.00;
    const T_GAP = 1.10;
    const T_NEW_HOLD = 1.32;
    const T_MAIN_OPEN = 1.40;
    const T_SIDE_OPEN = 1.46;
    const T_EMPTY = 1.62;
    const T_RISE_END = 2.02;
    const T_FLAT = 2.12;
    // The pet stays PUT (only a tiny dip); it is the cardboard shell that
    // encloses it. Ever pushing the 3D rig down 0.75 units made the whole dog
    // lie on the keyboard below the box, which is exactly what the reference
    // film never does.
    const HIDE_Y = -0.08;

    this.tailPhase += dt * 11;
    this.dogFilmYaw = 0;
    this.dogFilmTilt = 0;
    this.dogFilmSniff = 0;
    this.dogGhostYaw = 0;
    // Keep every loose limb tucked inside the box for the whole film (a skin
    // swap mid-film must not resurrect the tail / paws outside the shell).
    this.setDogFilmLoosePartsVisible(false);
    this.catShadow.visible = false;

    // One-shot sfx: box in → flaps shut → new box in → flaps open.
    let stage = 0;
    if (e >= T_BOX_IN) stage++;
    if (e >= T_CLOSE) stage++;
    if (e >= T_GAP) stage++;
    if (e >= T_SIDE_OPEN) stage++;
    if (stage !== film.hits) {
      for (let k = film.hits + 1; k <= stage; k++) {
        if (k === 1) catAudio.playBoxHop();
        else if (k === 2) catAudio.playBoxThud();
        else if (k === 3) catAudio.playBoxHop();
        else if (k === 4) catAudio.playBoxPop();
      }
      film.hits = stage;
    }

    // The skin swap happens during the blank gap when no box is on screen.
    if (e >= T_HOLD && !film.switched) {
      film.switched = true;
      this.setCatSkin(film.next);
      this.resetSeatedRestPose();
    }

    let mainOpen = 0;
    let sideOpen = 0;
    let collapse = 0;
    let tilt = 0;
    let visible = false;
    let offsetY = 0;
    // The mouth opening shrinks to zero as the resident goes in, and opens
    // again as the newcomer comes out. While shut, the opaque shell hides the
    // pet completely (head, body, paws AND the scene-level tail/arms).
    let hole = 0;
    // The dog series in the reference film uses the cream air-mail box (both
    // the outgoing and the incoming box); the brown paw/barcode box belongs to
    // the cat series, so a dog→dog shift change keeps one design throughout.
    const design: 'cardboard' | 'airmail' = 'airmail';

    if (e < T_LIFT) {
      // 1) Resident lifts slightly, no box yet.
      offsetY = 0.12 * (e / T_LIFT);
    } else if (e < T_SINK_END) {
      // 2) Four-flap box pops in fully open around the resident; its head is
      //    visible through the mouth, then the opening closes over it.
      visible = true;
      mainOpen = 1;
      sideOpen = 1;
      const u = ease(T_BOX_IN, T_SINK_END, e);
      offsetY = 0.12 * (1 - u) + HIDE_Y * u;
      hole = 1 - u;
    } else if (e < T_SIDE_CLOSE) {
      // 3) Side flaps fold inward first.
      visible = true;
      mainOpen = 1;
      sideOpen = 1 - ease(T_SINK_END, T_SIDE_CLOSE, e);
      offsetY = HIDE_Y;
    } else if (e < T_CLOSE) {
      // 4) Front/back flaps fold shut.
      visible = true;
      mainOpen = 1 - ease(T_SIDE_CLOSE, T_CLOSE, e);
      sideOpen = 0;
      offsetY = HIDE_Y;
    } else if (e < T_HOLD) {
      // 5) Closed box holds with a tiny tilt.
      visible = true;
      tilt = 0.05 * Math.sin(((e - T_CLOSE) / (T_HOLD - T_CLOSE)) * Math.PI * 2);
      offsetY = HIDE_Y;
    } else if (e < T_GAP) {
      // 6) Old box is gone: empty keyboard.
      offsetY = HIDE_Y;
    } else if (e < T_NEW_HOLD) {
      // 7) New closed box appears with a small settling tilt.
      visible = true;
      tilt = 0.03 * (1 - ease(T_GAP, T_NEW_HOLD, e));
      offsetY = HIDE_Y;
    } else if (e < T_MAIN_OPEN) {
      // 8) Front/back flaps flip open.
      visible = true;
      mainOpen = ease(T_NEW_HOLD, T_MAIN_OPEN, e);
      offsetY = HIDE_Y;
    } else if (e < T_SIDE_OPEN) {
      // 9) Side flaps pop out into the V.
      visible = true;
      mainOpen = 1;
      sideOpen = ease(T_MAIN_OPEN, T_SIDE_OPEN, e);
      offsetY = HIDE_Y;
    } else if (e < T_EMPTY) {
      // 10) Open box, empty, brief hold.
      visible = true;
      mainOpen = 1;
      sideOpen = 1;
      offsetY = HIDE_Y;
    } else if (e < T_RISE_END) {
      // 11) Newcomer rises straight up out of the box: the mouth opens from
      //     a point to full size, so its head emerges first, then shoulders.
      visible = true;
      mainOpen = 1;
      sideOpen = 1;
      const u = ease(T_EMPTY, T_RISE_END, e);
      offsetY = HIDE_Y * (1 - u);
      hole = u;
    } else if (e < T_FLAT) {
      // 12) Box flattens into a tray and fades out.
      visible = true;
      mainOpen = 1;
      sideOpen = 1;
      hole = 1;
      collapse = ease(T_RISE_END, T_FLAT, e);
    } else {
      // 13) Settled pet, box gone (reference goes straight to idle at 2.15s).
      hole = 1;
      offsetY = 0;
    }

    this.dogFilmOffset.set(0, offsetY, 0);
    const box = this.dogBox;
    if (box) {
      box.back.mesh.visible = visible;
      box.front.mesh.visible = visible;
      this.syncDogBoxTransform();
      if (visible) {
        const holeY =
          256 - (HEAD_CY * 0.9 + offsetY - BOX_CENTER_Y) * BOX_PX_PER_WORLD;
        this.drawDogBoxBack({ design, mainOpen, sideOpen, collapse, tilt, holeY, hole });
        this.drawDogBoxFront({ design, mainOpen, sideOpen, collapse, tilt, holeY, hole });
      }
    }
    return true;
  }

  /** The incoming pet approaches the resident's tail from the right, then takes its place at the desk. */
  public transitionToSkin(nextSkin: CatSkinConfig, prevSkinOverride?: CatSkinConfig): void {
    // Rapid re-selection during a dog film: land on the current target, then
    // start a fresh dog-to-dog shift change (dogs use their own launcher).
    if (this.dogFilm) {
      if (this.dogFilm.next.id === nextSkin.id) return;
      this.releaseDogHandover(false);
      this.transitionToSkin(nextSkin, this.currentSkin ?? undefined);
      return;
    }

    const activeFilm = this.film;
    const hadPending = this.handoverCoalesceTimer !== null;
    const fromSkin =
      this.pendingHandoverFrom ??
      (activeFilm ? (activeFilm.visible ? activeFilm.nextSkin : activeFilm.previous) : undefined) ??
      prevSkinOverride ??
      this.currentSkin;

    if (!fromSkin) {
      this.clearPendingHandoverCoalesce(true);
      this.setCatSkin(nextSkin);
      this.resetSeatedRestPose();
      this.wakeRendering();
      return;
    }

    const bothCats = isCastSkin(fromSkin) && isCastSkin(nextSkin);
    const bothDogs = isDogCastSkin(fromSkin) && isDogCastSkin(nextSkin);
    const canHandover =
      !this.disposed &&
      (bothCats || bothDogs) &&
      this.matchesCastView() &&
      !this.handoverInterrupted();

    if (!canHandover || fromSkin.id === nextSkin.id) {
      this.clearPendingHandoverCoalesce(true);
      if (this.film) this.releaseCastHandover(false, false);
      this.setCatSkin(nextSkin);
      this.resetSeatedRestPose();
      this.wakeRendering();
      return;
    }

    if (activeFilm || hadPending) {
      // Keep the expanded desktopStage open across rapid consecutive switches so
      // Win32 window resize + DXGI SwapChain reallocation never thrash, and coalesce
      // rapid clicks (140ms) so mashing through cats only prepares the final target once.
      if (this.handoverCoalesceTimer !== null) {
        window.clearTimeout(this.handoverCoalesceTimer);
        this.handoverCoalesceTimer = null;
      }
      if (activeFilm) {
        this.releaseCastHandover(false, true);
        if (this.currentSkin?.id !== fromSkin.id) {
          this.currentSkin = fromSkin;
          this.applyContourGeometry(fromSkin);
          const p = resolveFurPalette3D(fromSkin, this.renderStyle);
          this.currentPalette = p;
          this.furSystem.applyPalette(p, fromSkin.spots || []);
        }
        this.resetSeatedRestPose();
      }
      this.pendingHandoverFrom = fromSkin;
      this.pendingHandoverTarget = nextSkin;
      this.handoverCoalesceTimer = window.setTimeout(() => {
        this.handoverCoalesceTimer = null;
        const from = this.pendingHandoverFrom;
        const to = this.pendingHandoverTarget;
        this.pendingHandoverFrom = null;
        this.pendingHandoverTarget = null;
        if (!this.disposed && from && to) {
          if (isDogCastSkin(from) && isDogCastSkin(to)) this.launchDogHandover(from, to);
          else this.launchCastHandover(from, to);
        } else {
          void this.desktopStage?.end();
          if (to && !this.disposed) this.setCatSkin(to);
        }
      }, 140);
      this.wakeRendering();
      return;
    }

    if (bothDogs) this.launchDogHandover(fromSkin, nextSkin);
    else this.launchCastHandover(fromSkin, nextSkin);
  }

  public setCollar(id: CollarColorId): void {
    this.collarId = id;
    // KeyShiba: 挂饰为针织围巾 —— 选色=固定色；无=跟随角色 accent 配色
    this.collarGroup.visible = false;
    if (id !== 'none') {
      // 与 2D 围巾使用同一色板（NAME_TAG_STRAPS）
      const strapColor = NAME_TAG_STRAPS[id]?.color;
      this.setScarfColor(strapColor || COLLAR_COLORS[id]);
    } else if (this.currentSkin) {
      this.setScarfColor(this.currentSkin.accentColor || this.currentPalette?.accent || '#F59E42');
    }
    // 圣诞款：红白条纹织纹（2D Scarf2D 同步绘制）
    this.scarfStripeGroup.visible = id === 'christmas';
    if (this.currentSkin?.id !== 'dafeiyu') {
      this.scarfGroup.visible = true;
      this.updateScarfTextTexture();
    }
  }

  /** 3D 针织围巾颜色（跟随皮肤 accent 色，对应 2D 的 Scarf2D）。 */
  public setScarfColor(color: string): void {
    const hex = /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#F59E42';
    const c = new THREE.Color(hex);
    this.scarfMat.color.copy(c);
    this.scarfDarkMat.color.copy(c).offsetHSL(0, -0.05, -0.16);
    this.scarfLightMat.color.copy(c).offsetHSL(0, 0.02, 0.14);
  }

  public setNameTag(config: Partial<CatNameTagConfig>): void {
    this.scarfTagConfig = { ...this.scarfTagConfig, ...config };
    this.updateScarfTextTexture();
  }

  /** 把名牌文字绣到围巾带正面的贴图上（透明底 CanvasTexture）。 */
  private updateScarfTextTexture(): void {
    const canvas = this.scarfTextTex.image as HTMLCanvasElement;
    const g = canvas.getContext('2d');
    if (!g) return;
    const name = sanitizeTagName(this.scarfTagConfig.name || '');
    const show = this.scarfTagConfig.enabled === true && name.length > 0;
    g.clearRect(0, 0, canvas.width, canvas.height);
    if (show) {
      const family = getTagFontFamily(this.scarfTagConfig.fontStyle ?? 'rounded');
      // 绣字线色使用固定鱼牌调色板（与 2D Scarf2D 一致）
      const pal = NAME_TAG_PALETTE;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      let px = 42;
      g.font = `700 ${px}px ${family}`;
      while (px > 18 && g.measureText(name).width > canvas.width - 26) {
        px -= 2;
        g.font = `700 ${px}px ${family}`;
      }
      g.lineJoin = 'round';
      g.lineCap = 'round';
      g.strokeStyle = pal.textOutlineColor;
      g.lineWidth = 8;
      g.strokeText(name, canvas.width / 2, canvas.height / 2 + 2, canvas.width - 26);
      g.strokeStyle = 'rgba(0,0,0,0.35)';
      g.lineWidth = 2.5;
      g.strokeText(name, canvas.width / 2, canvas.height / 2 + 1, canvas.width - 26);
      g.fillStyle = pal.textColor;
      g.fillText(name, canvas.width / 2, canvas.height / 2, canvas.width - 26);
      this.scarfTextTex.needsUpdate = true;
    }
    this.scarfTextMesh.visible = show && this.scarfGroup.visible;
  }

  public getNameTagConfig(): Readonly<CatNameTagConfig> {
    return this.nameTag3d.getConfig();
  }

  public hitTestNameTagAtClientPoint(clientX: number, clientY: number): boolean {
    if (this.nameTag3d.hitMeshes.length === 0) return false;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) return false;
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);
    this.camera.updateMatrixWorld(false);
    this.raycaster.setFromCamera(this.tmpVec2.set(nx, ny), this.camera);
    if (this.scarfGroup.visible && this.raycaster.intersectObject(this.scarfGroup, true).length > 0) {
      return true;
    }
    return this.raycaster.intersectObjects(this.nameTag3d.hitMeshes, false).length > 0;
  }

  public onNameTagPointerMove(clientX: number, clientY: number): boolean {
    const over = this.hitTestNameTagAtClientPoint(clientX, clientY);
    this.nameTag3d.setHovered(over);
    if (over) this.wakeRendering();
    return over;
  }

  public callCatByName(): void {
    if (this.privacyMode) return;
    this.wake('gentle');
    this.wakeAt = -100;
    this.isCross = false;
    this.annoy = 0;
    this.curiousUntil = this.elapsed + 2.8;
    this.sCurious.kick(2.6);
    this.sEars.kick(2.9);
    this.sRoll.kick((Math.random() < 0.5 ? -1 : 1) * 1.15);
    this.sSquash.kick(0.45);
    this.nameTag3d.triggerGlint();
    this.nameTag3d.kickTag(1.15);
    const hx = this.catRoot.position.x + this.headMount.position.x;
    const hy = this.catRoot.position.y + this.headMount.position.y;
    const hz = this.catRoot.position.z + this.headMount.position.z;
    for (let i = 0; i < 2; i++) {
      this.spawnFx(
        'heart',
        new THREE.Vector3(hx + (i === 0 ? -0.34 : 0.34), hy + 0.44 + i * 0.08, hz + 0.25),
        new THREE.Vector3((i === 0 ? -0.14 : 0.14), 0.52 + i * 0.12, 0.04),
        0.22,
        1.15 + i * 0.18,
      );
      this.spawnFx(
        'sparkle',
        new THREE.Vector3(hx + (i === 0 ? 0.44 : -0.44), hy + 0.22 + i * 0.14, hz + 0.30),
        new THREE.Vector3((i === 0 ? 0.08 : -0.08), 0.28, 0.02),
        0.19,
        0.78 + i * 0.14,
      );
    }
    this.wakeRendering();
  }

  private updateNameTag3D(dt: number): void {
    const y = this.collarY - 0.18 * clamp(this.headRot.pitch + 0.06, 0, 0.45);
    const w = this.spineWeight(y);
    const dw = (this.spineWeight(y + 0.01) - this.spineWeight(y - 0.01)) / 0.02;
    this.nameTag3d.update({
      dt,
      collarY: y,
      collarRadiusAtY: this.radiusAtY(y),
      spineWeight: w,
      spineSlope: dw,
      sinkWeight: this.sinkWeight(y),
      bendX: this.bend.x,
      bendZ: this.bend.z,
      squash: this.bend.squash,
      bellySwell: this.bend.bellySwell,
      bodyChubbiness: this.currentContour.bodyChubbiness,
      sleepAmt: this.sleepAmt,
      scruffAmt: this.scruffAmt,
      scruffSwing: this.scruffSwing,
    });
  }

  public setHeadphones(active: boolean): void {
    const next = Boolean(active);
    if (next !== this.headsetOn) {
      this.headsetOn = next;
      if (next) {
        this.sHeadset.kick(1.8);
      }
      this.wakeRendering();
    }
  }

  /** 当前套装的装扮五件参数（'none' → null）。 */
  private outfitDef(): PetOutfitDef | null {
    return this.petOutfitId === 'none' ? null : (getSkinSet(this.petOutfitId)?.outfit ?? null);
  }

  /** 头部装扮（帽子+耳麦）的等比缩放：与挂饰组同一套适配规则（头半宽/0.64，犬类椭球头另算）。 */
  private outfitHeadFit(): number {
    const contour = this.currentContour;
    const isDog = contour.morphology === 'dog';
    const headHalfW = isDog ? KeyShibaEngine3D.DOG_HEAD_RX * contour.headWidth : 0.64 * contour.headWidth;
    return clamp(headHalfW / 0.64, 0.72, 1.45);
  }

  /**
   * 套装·宠物装扮：帽子 + 耳麦挂 headMount（复用挂饰组的等比缩放与「帽檐高于眼线」约束），
   * 外套复用圣诞毛衣几何换主题色，斜挎包挂 scarfGroup（随身体摆动），
   * 尾巴装饰灯挂 scene 并在姿态同步时吸附 tailCurve 尾尖。
   */
  public setPetOutfit(raw: string, force = false): void {
    const next = normalizePetOutfit(raw);
    if (!force && next === this.outfitBuiltFor) return;
    this.petOutfitId = next;
    this.outfitBuiltFor = next;
    this.rebuildOutfitForSkin();
    this.wakeRendering();
  }

  /** 换肤/体型变化后重建装扮（帽/耳麦随头型重新适配，外套/尾灯按体型显隐）。 */
  private rebuildOutfitForSkin(): void {
    const def = this.outfitDef();
    const isFish = this.currentSkin?.id === 'dafeiyu';
    this.rebuildOutfitHeadGear(def, isFish);
    this.refreshOutfitJacket(def, isFish);
    this.rebuildOutfitBag(def, isFish);
    this.refreshOutfitTailLight(def, isFish);
    // 圣诞套装走挂饰路径（outfit=null），但爪套/尾环仍按红白金主题补齐。
    const fullBodyDef: PetOutfitDef | null =
      def ??
      (this.currentSkin?.headwear === 'santa-set'
        ? {
            jacket: { main: '#c43b31', trim: '#f6f1e6' },
            bag: { body: '#c43b31', strap: '#f6f1e6', accent: '#e8b45c' },
            tailLight: { glow: '#fff3c9', shell: '#c43b31' },
          }
        : null);
    this.refreshOutfitPawCovers(fullBodyDef, isFish);
    this.refreshOutfitTailDecor(fullBodyDef, isFish);
  }

  private rebuildOutfitHeadGear(def: PetOutfitDef | null, isFish: boolean): void {
    if (this.outfitHeadGroup) {
      this.headMount.remove(this.outfitHeadGroup);
      disposePlushGroupResources(this.outfitHeadGroup);
      this.outfitHeadGroup = null;
    }
    this.outfitMuffsActive = false;
    if (!def || isFish) return;
    // 头上已有挂饰头饰（圣诞帽/连帽/礼帽等）时不再叠戴套装帽子，避免双重帽
    const charmHat = this.currentSkin?.headwear;
    const group = new THREE.Group();
    // 帽子与耳麦分子组：帽檐高度（不挡眼）断言只针对帽体，耳罩本就位于耳侧
    const hatGroup = new THREE.Group();
    hatGroup.name = 'outfit-hat';
    if (def.hat && !charmHat) {
      this.buildOutfitHat(hatGroup, def.hat);
    }
    const muffsGroup = new THREE.Group();
    muffsGroup.name = 'outfit-muffs';
    if (def.earMuffs) {
      this.buildOutfitEarMuffs(muffsGroup, def.earMuffs);
      this.outfitMuffsActive = true;
    }
    if (hatGroup.children.length) group.add(hatGroup);
    if (muffsGroup.children.length) group.add(muffsGroup);
    if (group.children.length === 0) return;
    const fit = this.outfitHeadFit();
    group.scale.setScalar(fit);
    // 犬类头部整体前移（独立于连续猫身 Lathe），帽子同步前移才能罩住头
    if (this.currentContour.morphology === 'dog') group.position.z = KeyShibaEngine3D.DOG_HEAD_CZ * Z_SCALE;
    this.outfitHeadGroup = group;
    this.headMount.add(group);
  }

  private buildOutfitHat(group: THREE.Group, hat: PetOutfitHat): void {
    const mainMat = new THREE.MeshBasicMaterial({ color: hat.main });
    const accentMat = new THREE.MeshBasicMaterial({ color: hat.accent });
    if (hat.style === 'beanie') {
      // 毛线帽：浅碗壳（下缘 0.14，高于眼线）+ 翻折帽边 + 顶球
      const shell = new THREE.Mesh(
        new THREE.SphereGeometry(0.64, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.5),
        mainMat,
      );
      shell.scale.set(1.0, 0.82, Z_SCALE);
      shell.position.set(0, 0.14, 0);
      group.add(shell);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.585, 0.062, 10, 32), accentMat);
      band.rotation.x = Math.PI / 2;
      band.scale.set(1, Z_SCALE, 1);
      band.position.set(0, 0.17, 0);
      group.add(band);
      const pom = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), accentMat);
      pom.position.set(0, 0.66, 0);
      group.add(pom);
    } else if (hat.style === 'sailor') {
      // 水手帽：平顶盘 + 宽帽檐 + 荧光缎带（帽檐 0.30，远高于眼线）
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.74, 0.022, 28), mainMat);
      brim.scale.set(1, 1, Z_SCALE);
      brim.position.set(0, 0.30, 0);
      group.add(brim);
      const crown = new THREE.Mesh(
        new THREE.SphereGeometry(0.55, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5),
        mainMat,
      );
      crown.scale.set(1, 0.60, Z_SCALE);
      crown.position.set(0, 0.34, 0);
      group.add(crown);
      const ribbon = new THREE.Mesh(new THREE.TorusGeometry(0.50, 0.036, 8, 28), accentMat);
      ribbon.rotation.x = Math.PI / 2;
      ribbon.scale.set(1, Z_SCALE, 1);
      ribbon.position.set(0, 0.36, 0);
      group.add(ribbon);
    } else if (hat.style === 'witch') {
      // 女巫尖帽：宽帽檐（0.34，高于眼线）+ 高锥尖顶 + 橙色帽带 + 方扣
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.79, 0.022, 30), mainMat);
      brim.scale.set(1, 1, Z_SCALE);
      brim.position.set(0, 0.34, 0);
      group.add(brim);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.52, 22), mainMat);
      cone.position.set(0.02, 0.60, 0);
      cone.rotation.z = 0.10;
      group.add(cone);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.315, 0.028, 8, 28), accentMat);
      band.rotation.x = Math.PI / 2;
      band.scale.set(1, Z_SCALE, 1);
      band.position.set(0.01, 0.39, 0);
      group.add(band);
      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.064, 0.024), accentMat);
      buckle.position.set(0.01, 0.39, 0.335 * Z_SCALE);
      group.add(buckle);
    } else {
      // 贝雷帽：压扁圆盘微斜 + 帽口包边 + 顶蒂
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.60, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.5),
        mainMat,
      );
      dome.scale.set(1.02, 0.36, Z_SCALE);
      dome.position.set(0, 0.42, 0);
      dome.rotation.z = 0.06;
      group.add(dome);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.045, 8, 30), accentMat);
      rim.rotation.x = Math.PI / 2;
      rim.scale.set(1, Z_SCALE, 1);
      rim.position.set(0, 0.43, 0);
      group.add(rim);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.06, 10), accentMat);
      stem.position.set(0, 0.64, 0);
      group.add(stem);
    }
  }

  private buildOutfitEarMuffs(group: THREE.Group, muffs: PetOutfitEarMuffs): void {
    // 主题配色耳麦：头带拱 + 左右耳罩（替默认耳机，见 headset 动画的 outfitMuffsActive 分支）
    const shellMat = new THREE.MeshBasicMaterial({ color: muffs.shell });
    const cushionMat = new THREE.MeshBasicMaterial({ color: muffs.cushion });
    const bandArc = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.030, 8, 24, Math.PI), shellMat);
    bandArc.position.set(0, 0.30, 0);
    group.add(bandArc);
    for (const side of [-1, 1] as const) {
      const cup = new THREE.Mesh(new THREE.SphereGeometry(0.155, 16, 12), shellMat);
      cup.scale.set(1, 1.18, 0.62);
      cup.position.set(side * 0.655, 0.02, 0.01);
      group.add(cup);
      const cushion = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 10), cushionMat);
      cushion.scale.set(1, 1.2, 0.6);
      cushion.position.set(side * 0.585, 0.02, 0.01);
      group.add(cushion);
    }
  }

  private refreshOutfitJacket(def: PetOutfitDef | null, isFish: boolean): void {
    if (!this.sweaterGroup.parent) return;
    const santa = this.currentSkin?.headwear === 'santa-set';
    const outfitJacket = !!def?.jacket && !santa;
    // 大肥鱼为独立物种造型，外套沿旧规则降级
    this.sweaterGroup.visible = !isFish && (santa || outfitJacket);
    if (outfitJacket && def?.jacket) {
      this.sweaterCoatMat.color.set(def.jacket.main);
      this.sweaterTrimMat.color.set(def.jacket.trim);
      this.sweaterBellMat.color.set(def.jacket.trim);
    } else if (santa) {
      // 圣诞挂饰自带外套：恢复默认红白金配色
      this.sweaterCoatMat.color.set('#c43b31');
      this.sweaterTrimMat.color.set('#f6f1e6');
      this.sweaterBellMat.color.set('#e8b45c');
    }
  }

  private rebuildOutfitBag(def: PetOutfitDef | null, isFish: boolean): void {
    if (this.outfitBagGroup) {
      this.scarfGroup.remove(this.outfitBagGroup);
      disposePlushGroupResources(this.outfitBagGroup);
      this.outfitBagGroup = null;
      this.outfitBagPivot = null;
    }
    if (!def?.bag || isFish) return;
    const group = new THREE.Group();
    // LV 风格的结构包：焦糖老花帆布包身 + 深棕皮革翻盖/提手 + 黄铜五金；
    // 包体不跟套装换色，否则整只包会被衣服颜色吃掉，失去皮具的层次。
    const strapMat = new THREE.MeshBasicMaterial({ color: '#4a2d1b' });
    const bodyMat = new THREE.MeshBasicMaterial({ color: '#9a7343' });
    const accentMat = new THREE.MeshBasicMaterial({ color: '#7d5330' });
    const edgeMat = new THREE.MeshBasicMaterial({ color: '#452a19' });
    const hardwareMat = new THREE.MeshBasicMaterial({ color: '#e7c35a' });
    // 肩带：从右肩斜跨到左髋，半径要压在外套壳（+0.026~0.030）之外，否则整条会被毛衣吞掉
    const strapY0 = -0.16;
    const strapY1 = -0.52;
    const radiusAt = (y: number) => this.radiusAtY(this.collarY + y) + 0.054;
    const strapPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const y = mix(strapY0, strapY1, t);
      const a = mix(-1.04, 0.84, t);
      const r = radiusAt(y);
      strapPts.push(new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r * Z_SCALE));
    }
    const strapCurve = new THREE.CatmullRomCurve3(strapPts);
    const strapMesh = new THREE.Mesh(new THREE.TubeGeometry(strapCurve, 28, 0.034, 8), strapMat);
    strapMesh.renderOrder = 24;
    group.add(strapMesh);

    // 包体：带厚度、侧围、翻盖和五金的结构包；摆动轴放在包体中心。
    const bagW = 0.41;
    const bagD = 0.26;
    const bagH = 0.29;
    const aBag = 0.78;
    const yBag = -0.56;
    const rBag = this.radiusAtY(this.collarY + yBag) + 0.032;
    // 沿身体外法线把包推离外套，避免半个包体埋进衣服里。
    const outX = Math.sin(aBag);
    const outZ = Math.cos(aBag) * Z_SCALE;
    const outLen = Math.hypot(outX, outZ) || 1;
    const bagX = Math.sin(aBag) * rBag * 0.98 + (outX / outLen) * 0.075;
    const bagZ = (Math.cos(aBag) * rBag + 0.10) * Z_SCALE + (outZ / outLen) * 0.075;
    const bagCenterY = yBag + bagH / 2 + 0.005;
    const baseYaw = -0.55;
    const baseTilt = -0.05;
    const bagPivot = new THREE.Group();
    bagPivot.position.set(bagX, bagCenterY, bagZ);
    bagPivot.rotation.set(0, baseYaw, baseTilt);
    bagPivot.userData.baseY = bagCenterY;
    bagPivot.userData.baseYaw = baseYaw;
    bagPivot.userData.baseTilt = baseTilt;
    group.add(bagPivot);
    this.outfitBagPivot = bagPivot;

    const slab = (w: number, d: number, h: number, r: number, mat: THREE.Material, order = 24): THREE.Mesh => {
      const geo = makeRoundedSlabGeo(w, d, h, r, 0);
      geo.translate(0, -h / 2, 0);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = order;
      return mesh;
    };

    // 正面圆角轮廓 + 厚度挤出：包体和翻盖从正面看是圆角皮具，不再是一块方板。
    const frontSlab = (w: number, h: number, d: number, r: number, mat: THREE.Material, order = 24): THREE.Mesh => {
      const s = new THREE.Shape();
      const x0 = -w / 2;
      const y0 = -h / 2;
      s.moveTo(x0 + r, y0);
      s.lineTo(x0 + w - r, y0);
      s.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r);
      s.lineTo(x0 + w, y0 + h - r);
      s.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h);
      s.lineTo(x0 + r, y0 + h);
      s.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r);
      s.lineTo(x0, y0 + r);
      s.quadraticCurveTo(x0, y0, x0 + r, y0);
      const geo = new THREE.ExtrudeGeometry(s, {
        depth: d,
        bevelEnabled: true,
        bevelThickness: 0.007,
        bevelSize: 0.007,
        bevelSegments: 2,
        curveSegments: 10,
      });
      geo.translate(0, 0, -d / 2);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = order;
      return mesh;
    };

    const body = frontSlab(bagW, bagH, bagD, 0.055, bodyMat, 24);
    bagPivot.add(body);

    // 两侧风琴围 + 五金铆钉：侧围比正面深一档，侧转时能看出包体厚度
    for (const side of [-1, 1] as const) {
      const gusset = slab(0.052, bagD * 0.90, bagH * 0.88, 0.018, accentMat, 25);
      gusset.position.set(side * (bagW / 2 - 0.006), 0, 0);
      bagPivot.add(gusset);
      const stud = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), hardwareMat);
      stud.position.set(side * (bagW / 2 + 0.018), 0.025, 0);
      stud.renderOrder = 28;
      bagPivot.add(stud);
    }

    // 顶部皮革包边：抬到帆布顶面之上，从上方俯视时包口是深色皮革而不是露出帆布
    const topBand = slab(bagW * 1.01, bagD * 0.96, 0.026, 0.024, edgeMat, 26);
    topBand.position.set(0, bagH / 2 + 0.004, 0);
    bagPivot.add(topBand);

    // 翻盖：深色皮革盖面压在浅色帆布上，形成「深盖 + 浅身」的立体层次
    const flapH = 0.138;
    const flapY = bagH / 2 - flapH / 2 - 0.006;
    const flapZ = bagD / 2 + 0.022;
    const flap = frontSlab(bagW * 1.01, flapH, 0.048, 0.044, edgeMat, 27);
    flap.position.set(0, flapY, flapZ);
    bagPivot.add(flap);

    // 翻盖皮带 + 金属扣：浅一档的皮革皮带压在盖面上，扣件装在下端
    const tabH = 0.196;
    for (const side of [-1, 1] as const) {
      const tab = frontSlab(0.042, tabH, 0.016, 0.010, accentMat, 29);
      tab.position.set(side * 0.112, bagH / 2 - tabH / 2 - 0.002, flapZ + 0.030);
      bagPivot.add(tab);
      const buckle = frontSlab(0.052, 0.026, 0.014, 0.006, hardwareMat, 31);
      buckle.position.set(side * 0.112, bagH / 2 - tabH + 0.014, flapZ + 0.036);
      bagPivot.add(buckle);
    }

    // 中央金属锁扣：落在盖底正中，压住翻盖下缘
    const clasp = frontSlab(0.062, 0.046, 0.026, 0.012, hardwareMat, 31);
    clasp.position.set(0, flapY - flapH / 2 - 0.018, flapZ + 0.026);
    bagPivot.add(clasp);

    // 底边皮革滚边：沿包底一圈，增加厚度和结构感
    const bottomPiping = new THREE.Mesh(new THREE.TorusGeometry(bagW / 2 - 0.020, 0.012, 8, 32), edgeMat);
    bottomPiping.rotation.x = Math.PI / 2;
    bottomPiping.scale.y = bagD / bagW;
    bottomPiping.position.y = -bagH / 2 + 0.014;
    bottomPiping.renderOrder = 26;
    bagPivot.add(bottomPiping);

    // 顶部提手 + 五金环：提手用比包口浅一档的皮革色，半圆两端压进顶部包边
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.017, 10, 24, Math.PI), accentMat);
    handle.position.set(0, bagH / 2 + 0.038, 0.020);
    handle.renderOrder = 27;
    bagPivot.add(handle);
    for (const side of [-1, 1] as const) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.019, 0.007, 8, 16), hardwareMat);
      ring.position.set(side * 0.086, bagH / 2 + 0.012, 0.020);
      ring.renderOrder = 30;
      bagPivot.add(ring);
    }

    this.outfitBagGroup = group;
    this.scarfGroup.add(group);
  }

  private refreshOutfitTailLight(def: PetOutfitDef | null, isFish: boolean): void {
    if (!this.outfitTailLight.parent && !isFish) {
      this.scene.add(this.outfitTailLight);
    }
    const light = def?.tailLight;
    if (!light || isFish) {
      this.outfitTailLightOn = false;
      this.outfitTailLight.visible = false;
      return;
    }
    const tl: PetOutfitTailLight = light;
    this.buildOutfitTailLightMeshes();
    this.outfitTailLightOn = true;
    this.outfitTailLight.visible = true;
    this.outfitTailLightGlowMat.color.set(tl.glow);
    this.outfitTailLightShellMat.color.set(tl.shell);
    const haloMat = this.outfitTailLight.userData.haloMat as THREE.MeshBasicMaterial | undefined;
    if (haloMat) haloMat.color.set(tl.glow);
  }

  private buildOutfitTailLightMeshes(): void {
    if (this.outfitTailLight.children.length > 0) return;
    // 内核发光球 + 外层光晕 + 包壳环（场景无动态光，用 Basic 高亮色模拟发光）
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.048, 14, 12), this.outfitTailLightGlowMat);
    this.outfitTailLight.add(core);
    const haloMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    this.outfitTailLight.userData.haloMat = haloMat;
    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 12), haloMat);
    this.outfitTailLight.add(halo);
    const shell = new THREE.Mesh(new THREE.TorusGeometry(0.064, 0.014, 8, 18), this.outfitTailLightShellMat);
    shell.rotation.x = Math.PI / 2;
    this.outfitTailLight.add(shell);
  }

  /** 全身装扮·长袖/裤管/裤腰/爪套：所有套装按外套/挎包主色自动配色，大肥鱼不参与。 */
  private refreshOutfitPawCovers(def: PetOutfitDef | null, isFish: boolean): void {
    const main = def?.jacket?.main ?? def?.bag?.body ?? '#7ac0c8';
    const trim = def?.jacket?.trim ?? def?.bag?.accent ?? '#ffe3ea';
    this.outfitPawMainMat.color.set(main);
    this.outfitPawTrimMat.color.set(trim);
    this.outfitFullBodyOn = !!def && !isFish;
    this.setOutfitVisibility(this.catRoot.visible);
  }

  /** 全身装扮·尾巴布套 + 主题环：沿 tailCurve 分段吸附，颜色追随尾灯/外套滚边。 */
  private refreshOutfitTailDecor(def: PetOutfitDef | null, isFish: boolean): void {
    const glow = def?.tailLight?.glow ?? def?.jacket?.trim ?? '#ffe3ea';
    this.outfitTailRingMat.color.set(glow);
    this.outfitTailDecorOn = !!def && !isFish;
    this.setOutfitVisibility(this.catRoot.visible);
  }

  public setTabletActive(active: boolean): void {
    const next = Boolean(active);
    if (next !== this.desk.isTabletActive()) {
      this.desk.setTabletActive(next);
      this.lastCamKey = '';
      this.wakeRendering();
    }
  }

  public isBasketballDancing(): boolean {
    return this.danceOn;
  }

  public toggleBasketballDance(): void {
    this.setBasketballDance(!this.danceOn);
  }

  /**
   * Start/stop the basketball dance. The active cat stays unchanged; while dancing it stands
   * up and follows the captured routine until the music ends (or until called with false).
   */
  public setBasketballDance(on: boolean): void {
    const next = Boolean(on);
    if (next === this.danceOn) return;
    this.danceOn = next;
    if (next) {
      this.wake('gentle');
      this.danceTime = 0;
      this.danceElapsed = 0;
      this.danceHadMusic = false;
      this.ensureDanceBall();
      this.ensureDanceLegs();
      if (this.danceBlend < 0.01) this.danceRestScaleY = this.catRoot.scale.y;
      // The music is decoded on demand: hold the first pose until it is playing (or known to be unavailable).
      this.danceMusicPending = true;
      this.danceMusicPendingFor = 0;
      this.sDeskHop.kick(0.16);
      this.sSquash.kick(0.28);
      catAudio.startDanceMusic((playing) => {
        this.danceMusicPending = false;
        if (this.danceOn) this.danceHadMusic = playing;
      });
    } else {
      this.danceMusicPending = false;
      catAudio.stopDanceMusic();
    }
    this.wakeRendering();
  }

  private ensureDanceBall(): void {
    if (this.danceBall.parent) return;
    const r = KeyShibaEngine3D.DANCE_BALL_RADIUS;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 20), this.danceBallMat);
    const seam = (rx: number, ry: number): THREE.Mesh => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.008, 6, 48), this.danceBallSeamMat);
      m.rotation.set(rx, ry, 0);
      return m;
    };
    const highlight = new THREE.Mesh(new THREE.SphereGeometry(r * 0.42, 16, 12), this.danceBallHiMat);
    highlight.position.set(-r * 0.3, r * 0.38, r * 0.78);
    this.danceBall.add(ball, seam(0, 0), seam(Math.PI / 2, 0), seam(0, Math.PI / 2), highlight);
    this.danceBall.visible = false;
    this.scene.add(this.danceBall);
  }

  /** One fur tube per hind leg (hip -> knee -> ankle), built like the arms and hidden outside the dance. */
  private ensureDanceLegs(): void {
    if (this.danceLegs.length) return;
    for (const hp of this.hindPaws) {
      const side = hp.baseX >= 0 ? 1 : -1;
      const limb = createCleanLimb(this.catRoot, {
        segments: 10,
        radial: 10,
        fill: this.furSystem.createMaterial('ARM', side),
        capGeoStart: this.capGeoStart,
        capGeoEnd: this.capGeoEnd,
        order: 18,
        limbUv: true,
      });
      limb.fill.mesh.visible = false;
      for (const c of limb.caps) c.visible = false;
      this.danceLegs.push({ side, limb, foot: hp.mesh });
    }
  }

  /** Advance the dance clock and return the current motion sample (null once fully faded out). */
  private updateBasketballDance(dt: number): BasketballDanceSample | null {
    const on = this.danceOn;
    this.danceBlend += ((on ? 1 : 0) - this.danceBlend) * approach(on ? 4.5 : 7, dt);
    if (!on && this.danceBlend < 0.004) {
      this.danceBlend = 0;
      this.danceStand = 0;
      this.sDanceYaw.step(0, dt);
      this.danceBall.visible = false;
      this.danceBallOnFloor = false;
      this.catRoot.scale.y = this.danceRestScaleY;
      this.catShadow.position.y = 0.003;
      return null;
    }
    const b = this.danceBlend;
    this.danceStand = b * b * (3 - 2 * b);
    if (on) {
      const musicTime = catAudio.getDanceMusicTime();
      if (musicTime !== null) {
        this.danceHadMusic = true;
        this.danceTime =
          (musicTime * basketballDanceSpeedForBpm(catAudio.getDanceMusicBpm())) % BASKETBALL_DANCE_DURATION;
        this.danceElapsed = musicTime;
      } else if (this.danceHadMusic) {
        // The track reached its end: the dance stops by itself and the cat sits back down.
        this.setBasketballDance(false);
      } else if (this.danceMusicPending) {
        this.danceMusicPendingFor += dt;
        if (this.danceMusicPendingFor > 2) this.danceMusicPending = false;
      } else {
        // No music available: run the routine exactly once on the built-in clock.
        this.danceTime = (this.danceTime + dt) % BASKETBALL_DANCE_DURATION;
        this.danceElapsed += dt;
        if (this.danceElapsed >= BASKETBALL_DANCE_DURATION) this.setBasketballDance(false);
      }
    }
    const s = sampleBasketballDance(this.danceTime);
    this.danceSquash += (clamp(-s.rise * 0.16, -0.14, 0.3) - this.danceSquash) * approach(14, dt);
    this.sDanceYaw.step(s.face > 0 ? Math.PI : 0, dt);
    return s;
  }

  /** Map a track point (body heights, floor origin) to a world position on the keyboard. */
  private danceWorld(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    const k = KeyShibaEngine3D;
    return out.set(
      k.DANCE_ORIGIN_X + x * k.DANCE_SCALE,
      k.DANCE_FLOOR_Y + Math.max(0, y) * k.DANCE_SCALE,
      k.DANCE_ORIGIN_Z + z,
    );
  }

  /**
   * Standing pose: the body sits on the captured hip line (so it rises and shifts with the
   * dancer), is stretched a little taller, and keeps its contact shadow on the keyboard.
   */
  private applyDanceStance(p: BasketballDanceSample, stand: number): void {
    this.danceWorld((p.hipL.x + p.hipR.x) * 0.5, (p.hipL.y + p.hipR.y) * 0.5, 0, this.danceRootTarget);
    this.catRoot.position.lerp(this.danceRootTarget, stand);
    const rest = this.danceRestScaleY;
    this.catRoot.scale.set(rest, rest * mix(1, KeyShibaEngine3D.DANCE_STRETCH_Y, stand), rest);
    // The shadow is a child of the root: keep it glued to the key tops instead of floating at hip height.
    const shadowY = (KeyShibaEngine3D.DANCE_FLOOR_Y + 0.003 - this.catRoot.position.y) / this.catRoot.scale.y;
    this.catShadow.position.y = mix(0.003, shadowY, stand);
    this.catShadow.position.z = mix(0.02, 0.12, stand);
  }

  /** Drive the hind paws (feet) and leg tubes from the captured hip / knee / ankle positions. */
  private updateDanceLegs(p: BasketballDanceSample, stand: number): void {
    const show = stand > 0.02;
    // The capture puts both hips almost on one line. Keep the legs apart by
    // sliding each leg outward (same offset for hip, knee and ankle, so the captured
    // knee bend and foot work are preserved). Outward follows the way the cat faces.
    const k = KeyShibaEngine3D;
    const shoulderHalf =
      (Math.abs(this.arms[0].shoulderLocal.x) * this.catRoot.scale.x * k.DANCE_STANCE) / k.DANCE_SCALE;
    const gap = Math.abs(p.hipL.x - p.hipR.x) * 0.5;
    const spread = Math.max(0, shoulderHalf - gap) * Math.cos(this.catRoot.rotation.y);
    for (const leg of this.danceLegs) {
      const left = leg.side > 0;
      const shift = leg.side * spread;
      const hip = left ? p.hipL : p.hipR;
      const knee = left ? p.kneeL : p.kneeR;
      const ankle = left ? p.ankleL : p.ankleR;
      leg.limb.fill.mesh.visible = show;
      for (const c of leg.limb.caps) c.visible = show;
      if (!show) continue;
      this.danceWorld(hip.x + shift, hip.y, 0.02, this.danceHip);
      this.danceWorld(knee.x + shift, knee.y, 0.26, this.danceKnee);
      this.danceWorld(ankle.x + shift, ankle.y, 0.16, this.danceAnkle);
      this.catRoot.worldToLocal(this.danceHip);
      this.catRoot.worldToLocal(this.danceKnee);
      this.catRoot.worldToLocal(this.danceAnkle);
      leg.limb.update(
        (u, out) => limbThroughPoints(this.danceHip, this.danceKnee, this.danceAnkle, u, out),
        (u) => mix(0.2, 0.135, u),
      );
      const foot = leg.foot;
      this.danceTmp.copy(this.danceAnkle);
      this.danceTmp.y -= 0.02;
      this.danceTmp.z += 0.07;
      foot.position.lerp(this.danceTmp, stand);
      foot.rotation.x *= 1 - stand;
      foot.rotation.z *= 1 - stand;
      foot.scale.set(mix(0.185, 0.215, stand), mix(0.11, 0.125, stand), mix(0.165, 0.36, stand));
    }
  }

  private updateDanceBall(dt: number, blend: number, p: BasketballDanceSample): void {
    const ball = p.ball;
    this.danceBall.visible = this.danceOn && blend > 0.02;
    if (!this.danceBall.visible) {
      this.danceBallOnFloor = false;
      return;
    }
    const floor = KeyShibaEngine3D.DANCE_FLOOR_Y + KeyShibaEngine3D.DANCE_BALL_RADIUS;
    const prevX = this.danceBallWorld.x;
    this.danceWorld(ball.x, ball.y, 0.74, this.danceBallWorld);
    this.danceBallWorld.y = Math.max(floor, this.danceBallWorld.y);
    this.danceBall.position.lerp(this.danceBallWorld, blend);
    this.danceBall.rotation.set(dt * 2.2, 0, (this.danceBallWorld.x - prevX) * 5);
    const onFloor = this.danceBallWorld.y <= floor + 0.004;
    if (onFloor && !this.danceBallOnFloor) {
      this.sDeskHop.kick(0.05);
      this.sSquash.kick(0.2);
    }
    this.danceBallOnFloor = onFloor;
  }

  public setGamepadActive(active: boolean): void {
    const next = Boolean(active);
    if (next !== this.desk.isGamepadActive()) {
      this.desk.setGamepadActive(next);
      if (!next) {
        this.gpInputLive = false;
        this.gpLastButtons = 0;
        this.gpLastLtActive = false;
        this.gpLastRtActive = false;
        this.gpStickX = 0;
        this.gpStickY = 0;
        this.gpTailReach = 0;
        this.gpTailHasPos = false;
      } else {
        this.sDeskHop.kick(0.24);
        this.sSquash.kick(0.32);
      }
      this.lastCamKey = '';
      this.wakeRendering();
    }
  }

  public onGamepadState(state: GamepadInputState): void {
    this.desk.setGamepadState(state);
    const buttons = (Number(state.buttons) || 0) & 0xffff;
    const lx = clamp(Number(state.lx) || 0, -1, 1);
    const ly = clamp(Number(state.ly) || 0, -1, 1);
    const rx = clamp(Number(state.rx) || 0, -1, 1);
    const ry = clamp(Number(state.ry) || 0, -1, 1);
    const lt = clamp(Number(state.lt) || 0, 0, 1);
    const rt = clamp(Number(state.rt) || 0, 0, 1);
    const hasInput =
      buttons !== 0 ||
      Math.abs(lx) >= 0.04 ||
      Math.abs(ly) >= 0.04 ||
      Math.abs(rx) >= 0.04 ||
      Math.abs(ry) >= 0.04 ||
      lt >= 0.04 ||
      rt >= 0.04;
    this.gpInputLive = hasInput;
    this.gpStickX = Math.abs(lx) >= Math.abs(rx) ? lx : rx;
    this.gpStickY = Math.abs(ly) >= Math.abs(ry) ? ly : ry;
    const newlyPressed = buttons & ~this.gpLastButtons;
    const ltNow = lt > 0.18;
    const rtNow = rt > 0.18;
    const triggerNewlyPressed = (ltNow && !this.gpLastLtActive) || (rtNow && !this.gpLastRtActive);
    this.gpLastButtons = buttons;
    this.gpLastLtActive = ltNow;
    this.gpLastRtActive = rtNow;
    if (hasInput) {
      this.wake('gentle');
      this.lastGamepadInput = this.elapsed;
      if (newlyPressed !== 0 || triggerNewlyPressed) {
        this.strokes.push(this.elapsed);
        this.sSquash.kick(0.18);
      }
      this.wakeRendering();
    }
  }

  public setKeyboardConfig(layout: KeyboardLayoutId, orient: KeyboardOrientation, white = false): void {
    this.desk.rebuildBoard(layout, orient, white);
    this.syncDeskFloorShadows();
    this.paws.L.keyId = null;
    this.paws.R.keyId = null;
    this.tailTap.keyId = null;
  }

  /** 皮肤 Tab：设置键盘/鼠标皮肤（内部按需重建键盘并重刷鼠标材质）。 */
  public setDeskSkin(keyboardSkin: DeskSkinId, mouseSkin: DeskSkinId, force = false): void {
    this.desk.setDeskSkin(keyboardSkin, mouseSkin, force);
    this.wakeRendering();
  }

  /**
   * 从深度休眠 / 显示休眠 / WebGL 上下文恢复后重放当前皮肤。
   * 即使 id 没变也强制重建一次，避免驱动回收 GPU 资源后停在默认外观。
   */
  public reapplySkinState(): void {
    if (this.disposed) return;
    this.desk.setDeskSkin(this.desk.activeKeyboardSkin, this.desk.activeMouseSkin, true);
    this.setPetOutfit(this.petOutfitId, true);
    this.renderSnapshot();
  }

  public setTrackpad(enabled: boolean): void {
    this.desk.setTrackpad(enabled);
    this.lastCamKey = '';
    this.wakeRendering();
  }

  public onTrackpad(points: readonly PadPoint[]): void {
    if (this.externalRenderHook) return;
    if (!this.desk.pad.enabled) return;
    this.desk.setContacts(points);
    if (points.length) {
      this.wake('abrupt');
      this.lastMouse = this.elapsed;
      this.paws.L.lastActive = this.elapsed;
    }
    this.wakeRendering();
  }

  public setChromaKeyBg(hex: string | null): void {
    const normalized = typeof hex === 'string' && hex.trim() ? hex.trim() : null;
    this.chromaKeyBg = normalized;
    this.applyChromaKeyState();
    this.wakeRendering();
  }

  private applyChromaKeyState(): void {
    if (this.disposed) return;
    if (this.chromaKeyBg) {
      this.renderer.setClearColor(new THREE.Color(this.chromaKeyBg), 1);
      this.catShadow.visible = false;
    } else {
      this.renderer.setClearColor(0x000000, 0);
      this.catShadow.visible = clamp(this.peekAmt, 0, 1) < 0.35;
    }
    this.syncDeskFloorShadows();
  }

  private syncDeskFloorShadows(): void {
    const showFloorShadows = this.chromaKeyBg === null;
    this.desk.deskGroup.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (!(obj.geometry instanceof THREE.PlaneGeometry)) return;
      if (obj.renderOrder !== 0) return;
      if (Math.abs(obj.rotation.x + Math.PI / 2) > 0.01 || obj.position.y > 0.01) return;
      const mat = obj.material;
      if (
        mat instanceof THREE.MeshBasicMaterial &&
        mat.transparent &&
        !mat.depthWrite &&
        Boolean(mat.map)
      ) {
        obj.visible = showFloorShadows;
      }
    });
  }

  public setTailKeyConfig(mode: TailKeyMode, keyIds: readonly string[]): void {
    this.tailKeyMode =
      mode === 'custom' || mode === 'edge' || mode === 'off' ? mode : 'smart';
    this.tailKeyIdSet = new Set(
      (Array.isArray(keyIds) ? keyIds : []).map((id) => String(id).trim().toLowerCase()).filter(Boolean),
    );
    if (this.tailKeyMode === 'off') {
      this.tailTap.down = false;
      this.tailTap.keyId = null;
    }
  }

  public setRenderScale(scale: number): void {
    const next = clamp(scale, 0.2, 2.0);
    if (Math.abs(next - this.renderScale) > 1e-4) {
      this.renderScale = next;
      this.wakeRendering();
    }
  }

  public onPrivacyTyping(): void {
    if (this.privacyMode) {
      this.privacyTypingAt = this.elapsed;
      const peekCalm = 1 - clamp(this.peekAmt, 0, 1);
      if (peekCalm > 0.2) {
        this.sSquash.kick(0.22 * peekCalm);
      }
      this.wakeRendering();
    }
  }

  public getSleepStatus(): { asleep: boolean; sleepAmt: number; idleSec: number; sleepAfterSec: number } {
    return {
      asleep: this.asleep,
      sleepAmt: this.sleepAmt,
      idleSec: Math.max(0, this.elapsed - this.lastInput),
      sleepAfterSec: this.embedded ? 18 : 28,
    };
  }

  public syncPrivacyLabel(): void {
    const changed = this.desk.syncPrivacyLabel(this.currentSkin?.id === 'dafeiyu');
    if (changed && (this.privacyMode || this.privacyClose > 0.01)) {
      this.wakeRendering();
    }
  }

  public setPrivacyMode(active: boolean): void {
    this.privacyMode = active;
    if (active && this.danceOn) this.setBasketballDance(false);
    this.desk.syncPrivacyLabel(this.currentSkin?.id === 'dafeiyu');
    if (active) {
      if (this.isHandoverActive()) this.cancelHandover();
      this.desk.releaseAllKeys();
      this.paws.L.down = false;
      this.paws.R.down = false;
      this.tailTap.down = false;
      this.isCross = false;
      this.curiousUntil = -100;
      this.dizzyUntil = -100;
      this.dizzyAmt = 0;
      this.tailYowlStartAt = -100;
      this.tailYowlAmt = 0;
      this.tailYowlWidth = 1;
      this.resetScruffShakeDetector();
      for (const popup of this.popups) {
        this.scene.remove(popup.sprite);
        popup.sprite.material.dispose();
      }
      this.popups.length = 0;
    }
    this.wakeRendering();
  }

  public addOrbitDelta(dAzDeg: number, dElDeg: number): void {
    this.orbitAzimuthTarget = clamp(this.orbitAzimuthTarget + dAzDeg, -165, 165);
    this.orbitElevTarget = clamp(this.orbitElevTarget + dElDeg, 6, 58);
    this.wakeRendering();
  }

  public resetOrbit(): void {
    this.orbitAzimuthTarget = 0;
    this.orbitElevTarget = 24.5;
    this.wakeRendering();
  }

  public triggerCuriousDemo(durSec = 3.6): void {
    this.wake('gentle');
    this.wakeAt = -100;
    this.isCross = false;
    this.annoy = 0;
    this.curiousUntil = this.elapsed + durSec;
    this.sCurious.kick(2.4);
    this.sEars.kick(2.2);
  }

  public triggerCrossDemo(): void {
    this.wake('gentle');
    this.wakeAt = -100;
    this.curiousUntil = -100;
    this.idleAct = null;
    this.boopUntil = -100;
    this.boopAmt = 0;
    this.boopCrossEye = 0;
    this.dizzyUntil = -100;
    this.dizzyAmt = 0;
    this.petting = false;
    this.petUntil = -100;
    this.chinUntil = -100;
    this.chinAmt = 0;
    this.squintAmt = 0;
    this.dozeLidClose = 0;
    this.annoy = 1.0;
    this.lastPoke = this.elapsed;
    this.isCross = true;
    this.crossSince = this.elapsed;
    this.crossHuffDir = this.cursorNdc.x >= 0 ? -1 : 1;
    this.thumpPhase = 0;
    this.sCross.kick(2.6);
    this.sEars.kick(-1.8);
    this.wakeRendering();
  }

  public triggerSleepDemo(): void {
    this.isCross = false;
    this.annoy = 0;
    this.curiousUntil = -100;
    this.idleAct = null;
    this.asleep = true;
    this.lastInput = this.elapsed - 90;
    this.nextZ = this.elapsed + 0.45;
  }

  public triggerTailPatDemo(): void {
    if (this.privacyMode) return;
    this.wake('gentle');
    this.wakeAt = -100;
    this.isCross = false;
    const targetId = this.desk.getKeyById('enter') ? 'enter' : 'space';
    this.triggerTailKey(targetId, targetId === 'enter' ? 'Enter' : 'Space');
    window.setTimeout(() => {
      if (this.tailTap.keyId === targetId) this.tailTap.down = false;
    }, 180);
  }

  public triggerHappyDemo(durSec = 2.6): void {
    if (this.privacyMode) return;
    this.wake('gentle');
    this.wakeAt = -100;
    this.isCross = false;
    this.annoy = 0;
    this.curiousUntil = -100;
    this.petting = true;
    this.petUntil = Math.max(this.petUntil, this.elapsed + durSec);
    this.sSquash.kick(0.32);
    this.wakeRendering();
  }

  public triggerWakeDemo(): void {
    this.wake('gentle');
    this.wakeAt = -100;
    this.isCross = false;
    this.annoy = 0;
    this.curiousUntil = -100;
    this.idleAct = null;
    this.boopUntil = -100;
    this.boopAmt = 0;
    this.boopCrossEye = 0;
    this.dizzyUntil = -100;
    this.dizzyAmt = 0;
    this.petting = false;
    this.petUntil = -100;
    this.chinUntil = -100;
    this.chinAmt = 0;
    this.squintAmt = 0;
    this.dozeLidClose = 0;
    this.tailYowlStartAt = -100;
    this.tailYowlAmt = 0;
    this.tailYowlWidth = 1;
    this.wakeRendering();
  }

  private startIdleVignette(kind: IdleAct3D['kind'], durSec: number, side: -1 | 1 = Math.random() < 0.5 ? -1 : 1): void {
    this.wake('gentle');
    this.wakeAt = -100;
    this.isCross = false;
    this.annoy = 0;
    this.curiousUntil = -100;
    this.boopUntil = -100;
    this.chinUntil = -100;
    this.dozeJoltFired = false;
    this.groomSparkleFired = false;
    this.kneadPhase = 0;
    this.idleAct = { kind, t0: this.elapsed, dur: durSec, side };
    this.nextIdleAct = this.elapsed + durSec + 3.6 + Math.random() * 4.0;
    this.wakeRendering();
  }

  public triggerDozeDemo(): void {
    this.startIdleVignette('doze', 3.5);
  }

  public triggerYawnDemo(): void {
    this.startIdleVignette('yawn', 2.5);
  }

  public triggerStretchDemo(): void {
    this.startIdleVignette('stretch', 2.7);
  }

  public triggerGroomDemo(): void {
    this.startIdleVignette('groom', 3.4);
  }

  public triggerKneadDemo(): void {
    if (this.morphology === 'dog') {
      this.startIdleVignette('tail', 1.4);
      return;
    }
    this.startIdleVignette('knead', 4.0);
  }

  public setPeekEdge(edge: PeekEdge): void {
    const next: PeekEdge = edge === 'left' || edge === 'right' ? edge : 'none';
    const hadPreview = this.peekPreviewEdge !== 'none';
    this.peekPreviewEdge = 'none';
    if (next !== this.peekEdge) {
      this.peekEdge = next;
      if (next !== 'none') {
        this.peekVisualEdge = next;
        this.isCross = false;
        this.annoy = 0;
        this.idleAct = null;
        this.asleep = false;
        this.sPeek.kick(1.4);
      } else {
        this.sSquash.kick(0.95);
        catAudio.playSoftLand();
      }
      this.wakeRendering();
    } else if (hadPreview) {
      this.wakeRendering();
    }
  }

  /** Live drag preview: cat preemptively tucks desk & peeks its head while dragged into a screen edge (Option 2, no neon bar!). */
  public setPeekPreview(edge: PeekEdge): void {
    const next: PeekEdge = edge === 'left' || edge === 'right' ? edge : 'none';
    if (next !== this.peekPreviewEdge) {
      this.peekPreviewEdge = next;
      if (next !== 'none') {
        this.peekVisualEdge = next;
        this.sEars.kick(1.6);
      }
      this.wakeRendering();
    }
  }

  public getPeekEdge(): PeekEdge {
    return this.peekEdge;
  }

  public triggerScruffDemo(durSec = 2.6): void {
    this.wake('gentle');
    this.wakeAt = -100;
    this.isCross = false;
    this.annoy = 0;
    this.idleAct = null;
    this.curiousUntil = -100;
    this.scruffDemoUntil = this.elapsed + durSec;
    this.sScruff.kick(2.6);
    this.sScruffSwing.kick(4.2);
    this.wakeRendering();
  }

  public setDragging(dragging: boolean, velX = 0): void {
    const wasActive = this.isDragging || this.elapsed < this.scruffDemoUntil;
    this.isDragging = Boolean(dragging);
    if (dragging) {
      if (this.isHandoverActive()) this.cancelHandover();
      this.scruffDemoUntil = -100;
      this.wake('gentle');
      this.wakeAt = -100;
      this.isCross = false;
      this.annoy = 0;
      this.idleAct = null;
      this.curiousUntil = -100;
      this.tailYowlStartAt = -100;
      this.tailYowlAmt = 0;
      this.tailYowlWidth = 1;
      this.scruffDragVelX = clamp(velX, -2.8, 2.8);
      if (!wasActive) {
        this.resetScruffShakeDetector();
        this.sScruff.kick(2.4);
        this.sScruffSwing.kick((Math.random() < 0.5 ? -1 : 1) * 1.9);
      }
      this.wakeRendering();
    } else {
      this.scruffDemoUntil = -100;
      this.scruffDragVelX = 0;
      this.resetScruffShakeDetector();
      if (wasActive && this.scruffAmt > 0.22) {
        this.onScruffLand();
      }
      this.wakeRendering();
    }
  }

  public updateDragVelocity(velX: number, velY = 0): void {
    if (!this.isDragging) return;
    const clampedX = clamp(velX, -2.8, 2.8);
    const clampedY = clamp(velY, -2.8, 2.8);
    this.scruffDragVelX = this.scruffDragVelX * 0.40 + clampedX * 0.60;
    this.sScruffSwing.kick(-clampedX * 2.1);
    if (!this.privacyMode) {
      this.recordScruffShake(clampedX, clampedY, this.elapsed);
    }
    this.wakeRendering();
  }

  private resetScruffShakeDetector(): void {
    this.scruffShakeXDir = 0;
    this.scruffShakeXOpp = 0;
    this.scruffShakeXTimes = [];
    this.scruffShakeYDir = 0;
    this.scruffShakeYOpp = 0;
    this.scruffShakeYTimes = [];
    this.scruffShakeLastAt = -100;
  }

  private recordScruffShake(velX: number, velY: number, now: number): void {
    if (now - this.scruffShakeLastAt > 0.70) {
      this.scruffShakeXDir = 0;
      this.scruffShakeXOpp = 0;
      this.scruffShakeYDir = 0;
      this.scruffShakeYOpp = 0;
    }
    this.scruffShakeLastAt = now;

    const checkAxis = (
      vel: number,
      dir: -1 | 0 | 1,
      opp: number,
      times: number[],
    ): { dir: -1 | 0 | 1; opp: number; times: number[]; triggered: boolean } => {
      const mag = Math.abs(vel);
      if (mag < 0.08) return { dir, opp, times, triggered: false };
      const sign: -1 | 1 = vel > 0 ? 1 : -1;
      if (dir === 0) {
        const nextOpp = opp + mag;
        if (nextOpp >= 0.80) return { dir: sign, opp: 0, times, triggered: false };
        return { dir: 0, opp: nextOpp, times, triggered: false };
      }
      if (sign === dir) {
        return { dir, opp: Math.max(0, opp - mag * 0.5), times, triggered: false };
      }
      const nextOpp = opp + mag;
      if (nextOpp >= 1.15) {
        const lastTs = times.length > 0 ? times[times.length - 1] : -100;
        const recent = times.filter((ts) => now - ts <= 2.4);
        if (now - lastTs >= 0.09) {
          recent.push(now);
        }
        const triggered = recent.length >= 3;
        return {
          dir: sign,
          opp: 0,
          times: triggered ? recent.slice(-2) : recent,
          triggered,
        };
      }
      return { dir, opp: nextOpp, times, triggered: false };
    };

    const rx = checkAxis(velX, this.scruffShakeXDir, this.scruffShakeXOpp, this.scruffShakeXTimes);
    this.scruffShakeXDir = rx.dir;
    this.scruffShakeXOpp = rx.opp;
    this.scruffShakeXTimes = rx.times;

    const ry = checkAxis(velY, this.scruffShakeYDir, this.scruffShakeYOpp, this.scruffShakeYTimes);
    this.scruffShakeYDir = ry.dir;
    this.scruffShakeYOpp = ry.opp;
    this.scruffShakeYTimes = ry.times;

    if (rx.triggered || ry.triggered) {
      this.triggerDizzyDemo(3.8);
      this.onInteractionSync?.({ kind: 'emotion', emotion: 'dizzy', source: 'desktop' });
    }
  }

  public triggerDizzyDemo(durSec = 3.8): void {
    if (this.privacyMode) return;
    this.wake('gentle');
    this.wakeAt = -100;
    this.isCross = false;
    this.annoy = 0;
    this.idleAct = null;
    this.curiousUntil = -100;
    this.boopUntil = -100;
    this.boopAmt = 0;
    this.boopCrossEye = 0;
    this.petting = false;
    this.petUntil = -100;
    this.chinUntil = -100;
    this.chinAmt = 0;
    this.squintAmt = 0;
    this.dozeLidClose = 0;
    this.yawnAmt = 0;
    this.tailYowlStartAt = -100;
    this.tailYowlAmt = 0;
    this.tailYowlWidth = 1;
    this.stretchAmt = 0;
    this.groomAmt = 0;
    this.kneadAmt = 0;
    this.resetPetRub();
    this.dizzyUntil = Math.max(this.dizzyUntil, this.elapsed + durSec);
    this.sRoll.kick((Math.random() < 0.5 ? -1 : 1) * 1.45);
    this.sEars.kick(-1.5);
    if (this.elapsed - this.lastDizzySfxAt > 2.4) {
      this.lastDizzySfxAt = this.elapsed;
      catAudio.playDizzy();
    }
    this.wakeRendering();
  }

  private onScruffLand(): void {
    if (this.elapsed < this.dizzyUntil) {
      this.dizzyUntil = Math.max(this.dizzyUntil, this.elapsed + 2.8);
    }
    this.sSquash.kick(1.45);
    this.sDeskHop.kick(0.46);
    catAudio.playSoftLand();
    for (const side of [-1, 1] as const) {
      this.spawnFx(
        'dust',
        new THREE.Vector3(this.homePos.x + side * 0.52, 0.10, this.homePos.z + 0.22),
        new THREE.Vector3(side * 0.48, 0.26, 0.14),
        0.15,
        0.42,
      );
    }
  }

  public triggerBoopDemo(): void {
    if (this.privacyMode) return;
    this.wake('gentle');
    this.wakeAt = -100;
    this.isCross = false;
    this.annoy = 0;
    this.idleAct = null;
    this.curiousUntil = -100;
    // Immediately clear petting / chin-scratch / squint / dizzy so cross-eyed boop NEVER gets hidden!
    this.petting = false;
    this.petUntil = -100;
    this.chinUntil = -100;
    this.chinAmt = 0;
    this.squintAmt = 0;
    this.dozeLidClose = 0;
    this.dizzyUntil = -100;
    this.dizzyAmt = 0;
    this.yawnAmt = 0;
    this.tailYowlStartAt = -100;
    this.tailYowlAmt = 0;
    this.tailYowlWidth = 1;
    this.stretchAmt = 0;
    this.groomAmt = 0;
    this.kneadAmt = 0;
    this.resetPetRub();
    this.boopStartAt = this.elapsed;
    this.boopUntil = this.elapsed + 1.65;
    this.boopSneezeFired = false;
    this.sSquash.kick(-0.55);
    this.sPitch.kick(-1.1);
    this.sRoll.kick((Math.random() < 0.5 ? -1 : 1) * 1.2);
    this.sEars.kick(1.8);
    catAudio.playBoopSneeze();
    this.wakeRendering();
  }

  public triggerChinScratchDemo(durSec = 2.8): void {
    if (this.privacyMode) return;
    this.wake('gentle');
    this.wakeAt = -100;
    this.isCross = false;
    this.annoy = 0;
    this.idleAct = null;
    this.curiousUntil = -100;
    this.chinUntil = Math.max(this.chinUntil, this.elapsed + durSec);
    this.nextHeartAt = Math.min(this.nextHeartAt, this.elapsed + 0.08);
    this.wakeRendering();
  }

  public triggerTailPokeDemo(): void {
    if (this.privacyMode) return;
    this.wake('gentle');
    this.wakeAt = -100;
    this.idleAct = null;
    this.curiousUntil = -100;
    this.tailPokeTimes = this.tailPokeTimes.filter((s) => this.elapsed - s < 6.0);
    if (this.tailPokeTimes.length === 0 || this.tailRecoil < 0.25) {
      this.tailLastPokeCurve = new THREE.CatmullRomCurve3(this.tailCurve.points.map((p) => p.clone()));
    }
    this.tailLastPokeAt = this.elapsed;
    this.tailPokeTimes.push(this.elapsed);
    this.sTailRecoil.kick(5.0);
    this.tailGlanceUntil = this.elapsed + 1.55;
    this.sSquash.kick(-0.35);
    this.sYaw.kick(1.2);
    const tip = this.tailCurve.points[this.tailCurve.points.length - 1];
    this.spawnFx(
      'sparkle',
      new THREE.Vector3(tip.x, tip.y + 0.14, tip.z + 0.05),
      new THREE.Vector3(0.14, 0.34, 0.04),
      0.22,
      0.44,
    );
    if (this.tailPokeTimes.length >= 3) {
      this.tailPokeTimes = [];
      this.tailYowlStartAt = this.elapsed;
      this.sPitch.kick(-0.65);
      catAudio.playTailFlick(true, () => {
        this.tailYowlStartAt = this.elapsed;
        this.wakeRendering();
      });
      this.triggerCrossDemo();
    } else {
      catAudio.playTailFlick(false);
    }
    this.wakeRendering();
  }

  private hitTestTailCurveInClientSpace(
    curve: THREE.CatmullRomCurve3,
    clientX: number,
    clientY: number,
    rect: DOMRect,
    thresholdPx: number,
    tipThresholdPx = thresholdPx,
  ): boolean {
    if (this.peekAmt >= 0.50) return false;
    this.camera.updateMatrixWorld(false);
    const samples = 10;
    let prevX = 0;
    let prevY = 0;
    let minDist = Infinity;
    for (let i = 0; i <= samples; i++) {
      const u = i / samples;
      curve.getPoint(u, this.tmpV1);
      this.tmpV1.project(this.camera);
      const sx = rect.left + (this.tmpV1.x * 0.5 + 0.5) * rect.width;
      const sy = rect.top + (-this.tmpV1.y * 0.5 + 0.5) * rect.height;
      const ptDist = Math.hypot(clientX - sx, clientY - sy);
      if (i === samples && ptDist <= tipThresholdPx) return true;
      if (ptDist < minDist) minDist = ptDist;
      if (i > 0) {
        const dx = sx - prevX;
        const dy = sy - prevY;
        const lenSq = dx * dx + dy * dy;
        const projT = lenSq > 1e-4 ? clamp(((clientX - prevX) * dx + (clientY - prevY) * dy) / lenSq, 0, 1) : 0;
        const segDist = Math.hypot(clientX - (prevX + dx * projT), clientY - (prevY + dy * projT));
        if (segDist < minDist) minDist = segDist;
      }
      prevX = sx;
      prevY = sy;
    }
    return minDist <= thresholdPx;
  }

  public hitTestKeyAtClientPoint(clientX: number, clientY: number): KeySpec | null {
    if (
      this.disposed ||
      this.privacyMode ||
      this.desk.isGamepadActive() ||
      this.peekAmt > 0.35 ||
      this.isDragging ||
      this.film !== null
    ) {
      return null;
    }
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) return null;
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);
    this.raycaster.setFromCamera(this.tmpVec2.set(nx, ny), this.camera);
    return this.desk.hitTestKey(this.raycaster);
  }

  /** 点到了哪个桌面摆件（没点到 / 摆件没开时返回 null）。 */
  public hitTestDeskPropAtClientPoint(clientX: number, clientY: number): DeskPropId | null {
    if (this.disposed || this.privacyMode || this.peekAmt > 0.35 || this.isDragging) return null;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) return null;
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);
    this.raycaster.setFromCamera(this.tmpVec2.set(nx, ny), this.camera);
    return this.deskProps3d.hitTest(this.raycaster);
  }

  /** 设置面板：桌面摆件开关与款式。 */
  public setDeskProps(settings: DeskPropsSettings): void {
    this.deskPropsOn = { ...settings };
    this.deskProps3d.setSettings(settings);
    if (!settings.cup && this.drinkStart >= 0) this.drinkStart = -1;
  }

  /** 设置面板：环境氛围开关。 */
  public setAmbient(settings: AmbientSettings): void {
    this.ambientFx.setSettings(settings);
  }

  /** 用户点了盆栽：叶子上溅起水珠。 */
  public waterPlant(): void {
    this.deskProps3d.waterSplash();
  }

  /** 每帧推进摆件与氛围；全部关闭时只做一次隐藏，零开销。 */
  private updateDeskScene(dt: number): void {
    const p = this.deskPropsOn;
    const propsOn = p.cup || p.clock || p.lamp || p.plant || p.fishTank;
    const fxOn = this.ambientFx.sim.active;
    this.deskProps3d.root.visible = propsOn;
    this.ambientFx.root.visible = fxOn;
    const now = new Date();
    const nowMs = now.getTime();

    if (this.drinkStart >= 0) {
      const u = (this.elapsed - this.drinkStart) / 3.4;
      this.drinkAmt = u >= 1 ? 0 : smoothstep(0, 0.25, u) * (1 - smoothstep(0.72, 1, u));
      if (u >= 0.3 && !this.drinkSipFired) {
        this.drinkSipFired = true;
        this.cupSteam.onSip();
      }
      if (u >= 1) this.drinkStart = -1;
    } else {
      this.drinkAmt = 0;
    }

    if (propsOn) {
      const metrics = this.desk.getBoardMetrics();
      this.desk.setMatExtraRight(this.deskProps3d.extraMatRight);
      this.deskProps3d.relayout(metrics, this.desk.pad.enabled);
      this.deskProps3d.setAccent(this.desk.getSkinAccent());
      this.cupSteam.step(dt);
      this.deskProps3d.update(dt, nowMs, isNightHour(now.getHours()), this.cupSteam, this.drinkAmt > 0.3);
    }

    if (fxOn) {
      const buf = this.renderer.getDrawingBufferSize(this.tmpVec2);
      const pixelScale = (buf.y * 0.5) / Math.tan((this.camera.fov * Math.PI) / 360);
      const matRect = this.desk.getDeskMatRect();
      // 没有桌垫（默认）时也要有雪地和爪印：用键盘四周一圈边缘渐隐的替代区域
      const ground = matRect ?? snowGroundRect(this.desk.getBoardMetrics());
      const { snow } = this.ambientFx.update(dt, now, ground, pixelScale);
      this.desk.setKeycapSnow(snow);
      this.desk.setKeycapCool(this.ambientFx.sim.coolAmount);

      // 雪天猫盯雪：没有别的小动作时，视线跟着一片雪花
      const wantGaze = this.ambientFx.sim.getSettings().snow && !this.idleAct && this.drinkAmt < 0.02;
      this.snowGazeAmt += ((wantGaze ? 1 : 0) - this.snowGazeAmt) * approach(2.2, dt);
      if (wantGaze && this.elapsed >= this.snowGazePickAt) {
        this.snowGazePickAt = this.elapsed + 1.9;
        const flakes = this.ambientFx.sim.particlesList.filter((f) => f.kind === 'snow' && f.y < 0.6);
        const f = flakes[Math.floor(Math.random() * flakes.length)];
        if (f) {
          this.snowGazeX = clamp((f.x - 0.5) * 1.7, -0.9, 0.9);
          this.snowGazeY = clamp(-0.7 + f.y * 1.0, -0.8, 0.2);
        }
      }

      // 爪印：雪铺到能留印的厚度时，先补一串“走过来坐下”的脚印
      const cover = this.ambientFx.sim.snowCover;
      if (!this.ambientFx.sim.getSettings().snow && cover < 0.02) this.snowTrailLaid = false;
      if (cover >= 0.12 && !this.snowTrailLaid && ground) {
        this.snowTrailLaid = true;
        if (matRect) {
          for (let i = 0; i < 6; i++) {
            const x = this.homePos.x - 1.0 + i * 0.15;
            const z = this.homePos.z + 0.5 + (i % 2 === 0 ? -0.07 : 0.07);
            if (x > matRect.x - matRect.w / 2 && x < matRect.x + matRect.w / 2) this.ambientFx.stampPaw(x, z, 0.5, true);
          }
        } else {
          // 没有桌垫：脚印从窗口左缘走到键盘左前角（再往后会被键盘挡住）
          for (const p of snowTrail3d(this.desk.getBoardMetrics())) this.ambientFx.stampPaw(p.x, p.z, -2.2, true);
        }
      }
      // 伸懒腰 / 踩奶 / 打盹时猫会挪动身子，后爪在雪上再踩出两枚（只在铺了桌垫、后爪下方有雪时）
      const act = this.idleAct;
      if (matRect && act && act !== this.snowStampedAct && (act.kind === 'stretch' || act.kind === 'knead' || act.kind === 'doze') && cover >= 0.12) {
        this.snowStampedAct = act;
        for (let i = 0; i < this.hindPaws.length; i++) {
          const hp = this.hindPaws[i];
          hp.mesh.getWorldPosition(this.tmpV1);
          this.desk.deskGroup.worldToLocal(this.tmpV1);
          this.ambientFx.stampPaw(this.tmpV1.x + (i === 0 ? -0.1 : 0.1), this.tmpV1.z + 0.1, 0);
        }
      }
    } else {
      this.desk.setKeycapSnow(0);
      this.desk.setKeycapCool(0);
      this.snowGazeAmt = 0;
    }
  }

  public hitTestCatZoneAtClientPoint(clientX: number, clientY: number): CatHitZone {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) return null;
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);
    this.raycaster.setFromCamera(new THREE.Vector2(nx, ny), this.camera);

    const tailScale = clamp(rect.width / 420, 0.32, 1.35);
    if (
      this.hitTestTailCurveInClientSpace(this.tailCurve, clientX, clientY, rect, 36 * tailScale, 42 * tailScale) ||
      (this.tailLastPokeCurve &&
        this.elapsed - this.tailLastPokeAt < 3.0 &&
        this.hitTestTailCurveInClientSpace(this.tailLastPokeCurve, clientX, clientY, rect, 42 * tailScale, 46 * tailScale)) ||
      (this.peekAmt < 0.50 && this.raycaster.intersectObjects(this.tailHitMeshes, false).length > 0)
    ) {
      return 'tail';
    }

    const bodyHits = this.raycaster.intersectObjects(this.petMeshes, false);
    if (bodyHits.length === 0) return null;

    this.headMount.updateMatrixWorld(true);
    const localPt = bodyHits[0].point.clone();
    this.headMount.worldToLocal(localPt);
    if (Math.abs(localPt.x) < 0.36 && localPt.y > -0.26 && localPt.y < 0.26 && localPt.z > 0.02) {
      return 'nose';
    }
    if (Math.abs(localPt.x) < 0.38 && localPt.y <= -0.20 && localPt.y > -0.54 && localPt.z > 0.04) {
      return 'chin';
    }
    if (localPt.y >= -0.05) {
      return 'head';
    }
    return 'body';
  }

  public onCatTapAtClientPoint(clientX: number, clientY: number): CatHitZone {
    if (this.treatActive || this.externalRenderHook) return null;
    const zone = this.hitTestCatZoneAtClientPoint(clientX, clientY);
    if (!zone || this.privacyMode) return zone;
    this.applyRemoteTap(zone);
    return zone;
  }

  public applyRemoteTap(zone: PetTapZone): void {
    if (!zone || this.privacyMode || this.treatActive || this.externalRenderHook) return;
    if (zone === 'tail') {
      this.triggerTailPokeDemo();
    } else if (zone === 'nose' || zone === 'head' || zone === 'chin') {
      // Hover-rub handles petting/chin-scratch; direct click on face/head immediately triggers cross-eyed boop!
      this.triggerBoopDemo();
    } else if (zone === 'body') {
      this.wake('gentle');
      this.sSquash.kick(0.55);
      this.wakeRendering();
    }
  }

  public applyRemotePet(zone: 'head' | 'chin', petX = 0): void {
    if (this.privacyMode || this.treatActive || this.externalRenderHook) return;
    if (zone === 'chin') {
      this.chinUntil = Math.max(this.chinUntil, this.elapsed + 0.62);
      this.nextHeartAt = Math.min(this.nextHeartAt, this.elapsed + 0.14);
    } else {
      this.petting = true;
      this.petUntil = Math.max(this.petUntil, this.elapsed + 0.55);
      this.petX = clamp(petX, -1, 1);
      this.hadHeartyPet = true;
    }
    this.wake('gentle');
    this.wakeAt = -100;
    this.isCross = false;
    this.annoy = 0;
    this.wakeRendering();
  }

  public getHitZoneScreenMarkers(): Array<{ zone: CatHitZone; x: number; y: number }> {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) return [];
    const proj = (world: THREE.Vector3) => {
      const p = world.clone().project(this.camera);
      return {
        x: (p.x * 0.5 + 0.5) * rect.width,
        y: (-p.y * 0.5 + 0.5) * rect.height,
      };
    };
    this.headMount.updateMatrixWorld(true);
    const noseW = new THREE.Vector3(0, -0.03, 0.50).applyMatrix4(this.headMount.matrixWorld);
    const chinW = new THREE.Vector3(0, -0.34, 0.44).applyMatrix4(this.headMount.matrixWorld);
    const headW = new THREE.Vector3(0, 0.28, 0.36).applyMatrix4(this.headMount.matrixWorld);
    const tailW = this.tailCurve.points[Math.min(4, this.tailCurve.points.length - 1)].clone();
    return [
      { zone: 'head', ...proj(headW) },
      { zone: 'nose', ...proj(noseW) },
      { zone: 'chin', ...proj(chinW) },
      { zone: 'tail', ...proj(tailW) },
    ];
  }

  /**
   * 工坊 3D 编辑：把已佩戴饰品的世界坐标投到 canvas CSS 像素。
   * DOM 交互层据此把选中框 / 旋转缩放手柄盖在 WebGL 精灵上，二者位置严格对齐。
   */
  public getAccessoryScreenPoints(): AccessoryScreenPoint[] {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) return [];
    const groups = [this.stickerHeadGroup, this.stickerTailGroup];
    if (!groups.some(Boolean)) return [];
    this.camera.updateMatrixWorld();
    this.headMount.updateMatrixWorld(true);
    this.catRoot.updateMatrixWorld(true);
    const proj = (world: THREE.Vector3) => {
      const p = world.clone().project(this.camera);
      return { x: (p.x * 0.5 + 0.5) * rect.width, y: (-p.y * 0.5 + 0.5) * rect.height };
    };
    const out: AccessoryScreenPoint[] = [];
    for (const group of groups) {
      if (!group) continue;
      for (const child of group.children) {
        const id = child.userData.stickerId as string | undefined;
        if (!id) continue;
        const world = child.getWorldPosition(new THREE.Vector3());
        const point = proj(world);
        // offsetX 沿精灵父节点的局部 X 轴移动（头会转），投影比例必须量同一根轴。
        const axis = new THREE.Vector3().setFromMatrixColumn(
          (child.parent ?? this.headMount).matrixWorld,
          0,
        ).normalize();
        const shifted = proj(world.clone().addScaledVector(axis, STICKER_WORLD_PER_PX));
        out.push({
          id,
          ...point,
          pxPerLogical: Math.max(0.1, Math.hypot(shifted.x - point.x, shifted.y - point.y)),
        });
      }
    }
    return out;
  }

  /** 工坊 3D 编辑：射线拾取饰品，命中返回 id；点空画布时仍走摸头/boop 反馈。 */
  public hitTestStickerAtClientPoint(clientX: number, clientY: number): string | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) return null;
    const groups = [this.stickerHeadGroup, this.stickerTailGroup].filter(
      (group): group is THREE.Group => Boolean(group),
    );
    if (!groups.length) return null;
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);
    this.camera.updateMatrixWorld();
    this.headMount.updateMatrixWorld(true);
    this.catRoot.updateMatrixWorld(true);
    this.raycaster.setFromCamera(this.tmpVec2.set(nx, ny), this.camera);
    const hits = this.raycaster.intersectObjects(groups, true);
    for (const hit of hits) {
      let node: THREE.Object3D | null = hit.object;
      while (node) {
        const id = node.userData.stickerId as string | undefined;
        if (id) return id;
        node = node.parent;
      }
    }
    return null;
  }

  /** 工坊 3D 编辑：7 个骨架手柄的屏幕落点（相对 canvas CSS 像素）。 */
  public getRigAnchorsScreen(): Array<{ id: RigHandleId; x: number; y: number }> {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) return [];
    this.camera.updateMatrixWorld();
    this.headMount.updateMatrixWorld(true);
    this.catRoot.updateMatrixWorld(true);
    const proj = (world: THREE.Vector3) => {
      const p = world.clone().project(this.camera);
      return { x: (p.x * 0.5 + 0.5) * rect.width, y: (-p.y * 0.5 + 0.5) * rect.height };
    };
    const head = (x: number, y: number, z: number) =>
      new THREE.Vector3(x, y, z).applyMatrix4(this.headMount.matrixWorld);
    const root = (x: number, y: number, z: number) =>
      new THREE.Vector3(x, y, z).applyMatrix4(this.catRoot.matrixWorld);
    const tip = this.tailCurve.points[this.tailCurve.points.length - 1];
    const anchors: Array<[RigHandleId, THREE.Vector3]> = [
      ['earTip', head(0.3, 0.56, 0)],
      ['earSpread', head(0.3, 0.3, 0)],
      ['headWidth', head(0.42, 0.02, 0.1)],
      ['bodyWidth', root(0.56, 1.05, 0.12)],
      ['eyeSpacing', head(0.232, 0.105, this.surfaceZ(0.232, 0.105) + 0.03)],
      ['legLength', root(0.22, 0.34, 0.42)],
      ['tailTip', tip.clone()],
    ];
    return anchors.map(([id, world]) => ({ id, ...proj(world) }));
  }

  public onKeyDown(vk: number, repeat = false, fromDirectClick = false): void {
    if (this.externalRenderHook) return;
    if (this.privacyMode) {
      if (!repeat) {
        this.sSquash.kick(0.25);
        this.wakeRendering();
      }
      return;
    }
    const k = this.desk.resolveKey(vk);
    if (!k) return;
    if (fromDirectClick && !repeat) {
      // User clicked a key directly on KeyShiba's desktop keyboard: free the left paw from the mouse
      // so both paws and tail animate naturally just like real typing.
      this.lastMouse = -100;
      this.leftMouseDown = false;
    }
    this.wake(repeat ? 'gentle' : 'abrupt');
    if (repeat) return;

    this.lastKey = this.elapsed;
    this.strokes.push(this.elapsed);
    const burst = this.strokes.filter((s) => this.elapsed - s < 0.18).length;
    if (burst >= 4) {
      this.pokeAnnoy(0.32);
    }

    const useTail =
      this.tailKeyMode === 'custom'
        ? this.tailKeyIdSet.has(k.spec.id)
        : !this.isCross &&
          this.tailKeyMode !== 'off' &&
          (this.desk.isRightEdgeTailKey(k.spec.id) ||
            (this.tailKeyMode === 'smart' && (k.spec.id === 'space' || k.spec.id === 'enter')));
    const bubble = formatBubbleForVk(vk, k.spec, this.desk.getLayoutId()) || k.spec.label || k.spec.id;
    if (useTail) {
      this.triggerTailKey(k.spec.id, bubble);
      return;
    }

    const mousingNow = this.isMousing();
    const isLeftSideScreen = k.x < 0.05;
    const pawKey: 'L' | 'R' = mousingNow ? 'R' : isLeftSideScreen ? 'L' : 'R';
    const paw = this.paws[pawKey];
    paw.from.copy(paw.pos);
    paw.keyId = k.spec.id;
    paw.t0 = this.elapsed;
    paw.lastActive = this.elapsed;
    const keyWorld = this.desk.keyTopWorld(k.spec.id, this.tmpV1);
    paw.dur = clamp(paw.pos.distanceTo(keyWorld) * 0.085, 0.048, 0.095);
    paw.down = true;
    this.desk.setKeyDown(k.spec.id, true);
    this.cupSteam.onTyping();

    this.sSquash.kick(0.32);
    this.sPitch.kick(0.75);
    this.nameTag3d.onTypingImpulse(paw.side);
    if (this.showKeyBubbles) {
      this.spawnKeyPopup(k.spec.id, bubble, paw.side);
    }
  }

  public onKeyUp(vk: number): void {
    if (this.externalRenderHook) return;
    const k = this.desk.resolveKey(vk);
    if (!k) return;
    if (this.tailTap.keyId === k.spec.id) {
      this.tailTap.down = false;
    }
    this.desk.setKeyDown(k.spec.id, false);
    if (this.paws.L.keyId === k.spec.id) this.paws.L.down = false;
    if (this.paws.R.keyId === k.spec.id) this.paws.R.down = false;
    for (const p of this.popups) {
      if (p.keyId === k.spec.id && p.upAt === null) p.upAt = this.elapsed;
    }
    this.wakeRendering();
  }

  public onGlobalMouseMove(nx: number, ny: number): void {
    if (this.externalRenderHook) return;
    if (!this.embedded) {
      this.hasGlobalScreenCursor = true;
    }
    const moveDelta = Math.hypot(nx - this.lastMouseNX, ny - this.lastMouseNY);
    // Ignore 0px synthetic repeats & tiny optical-sensor desk vibration so sleep countdown never falsely resets!
    const jitterThreshold = this.asleep || this.sleepAmt > 0.35 ? 0.006 : 0.0028;
    if (moveDelta < jitterThreshold) {
      return;
    }

    this.lastMouseNX = nx;
    this.lastMouseNY = ny;
    this.cursorActiveAt = this.elapsed;

    const typingNow = this.elapsed - this.lastKey < 0.5 || this.paws.L.down || this.paws.R.down;
    if (typingNow && moveDelta < 0.015) {
      return;
    }

    this.wake('abrupt');
    const gap = this.elapsed - this.lastSampleT;
    if (this.lastSampleX !== null && this.lastSampleY !== null && gap > 0 && gap <= 0.14) {
      const dist = Math.hypot(nx - this.lastSampleX, ny - this.lastSampleY);
      if (dist > 0.0015 && dist < 0.45) {
        this.pointerSamples.push({ t: this.elapsed, dist });
      }
    }
    this.lastSampleX = nx;
    this.lastSampleY = ny;
    this.lastSampleT = this.elapsed;

    this.desk.setMouseNormalized(clamp(nx, 0, 1), clamp(ny, 0, 1));
    this.lastMouse = this.elapsed;
    this.paws.L.lastActive = this.elapsed;
  }

  private resetPetRub(): void {
    this.petStrokePrevX = null;
    this.petStrokePrevY = null;
    this.petStrokeDirX = 0;
    this.petStrokeDirY = 0;
    this.petStrokeTravel = 0;
    this.petStrokeCount = 0;
  }

  /**
   * Requires intentional back-and-forth rub (or sustained stroke) before squinting eyes for petting,
   * so moving the mouse onto the face to click the nose for cross-eyes NEVER conflicts with petting!
   */
  private advancePetRub(x: number, y: number, minStroke: number, maxStep: number): boolean {
    if (this.elapsed - this.petStrokeLastT > 0.45) {
      this.resetPetRub();
    }
    this.petStrokeLastT = this.elapsed;
    if (this.petStrokePrevX === null || this.petStrokePrevY === null) {
      this.petStrokePrevX = x;
      this.petStrokePrevY = y;
      return false;
    }
    const dx = x - this.petStrokePrevX;
    const dy = y - this.petStrokePrevY;
    const dist = Math.hypot(dx, dy);
    this.petStrokePrevX = x;
    this.petStrokePrevY = y;
    if (dist < minStroke * 0.08 || dist > maxStep) return this.petStrokeCount >= 1;

    const ux = dx / dist;
    const uy = dy / dist;
    if (this.petStrokeDirX === 0 && this.petStrokeDirY === 0) {
      this.petStrokeDirX = ux;
      this.petStrokeDirY = uy;
      this.petStrokeTravel = dist;
    } else {
      const dot = ux * this.petStrokeDirX + uy * this.petStrokeDirY;
      if (dot > 0.25) {
        this.petStrokeTravel += dist;
        if (this.petStrokeTravel >= minStroke * 5.2) {
          this.petStrokeCount += 1;
          this.petStrokeTravel = minStroke;
        }
      } else {
        if (this.petStrokeTravel >= minStroke) {
          this.petStrokeCount += 1;
          this.petStrokeDirX = ux;
          this.petStrokeDirY = uy;
          this.petStrokeTravel = dist;
        } else {
          this.petStrokeDirX = ux;
          this.petStrokeDirY = uy;
          this.petStrokeTravel = dist;
        }
      }
    }
    return this.petStrokeCount >= 1;
  }

  public onWindowCursor(relX: number, relY: number, overCat: boolean): void {
    const delta = Math.hypot(relX - this.lastCursorRelX, relY - this.lastCursorRelY);
    this.lastCursorRelX = relX;
    this.lastCursorRelY = relY;
    this.cursorOverCat = overCat;
    const nextPeekHover = this.peekEdge !== 'none' && overCat;
    if (nextPeekHover !== this.peekHoveredNow) {
      this.peekHoveredNow = nextPeekHover;
      this.wakeRendering();
    }
    if (delta > 0.0015) {
      this.cursorNdc.set(clamp(relX * 2 - 1, -1.6, 1.6), clamp(1 - relY * 2, -1.4, 1.4));
      this.cursorActiveAt = this.elapsed;
      this.wakeRendering();
    }
    if (
      overCat &&
      !this.privacyMode &&
      !this.treatActive &&
      !this.externalRenderHook &&
      !this.leftMouseDown &&
      !this.rightMouseDown &&
      this.elapsed >= this.boopUntil &&
      delta > 0.004
    ) {
      if (this.advancePetRub(relX, relY, 0.032, 0.28)) {
        // Lower face / upper chest rub triggers warm chin scratch; upper head rub triggers classic head petting!
        const isChinZone = relY >= 0.44 && relY <= 0.62 && relX >= 0.36 && relX <= 0.64;
        if (isChinZone) {
          this.chinUntil = Math.max(this.chinUntil, this.elapsed + 0.52);
          this.nextHeartAt = Math.min(this.nextHeartAt, this.elapsed + 0.14);
          this.onInteractionSync?.({ kind: 'pet', zone: 'chin' });
        } else {
          this.petting = true;
          this.petUntil = this.elapsed + 0.36;
          this.petX = clamp(this.cursorNdc.x * 2.0, -1, 1);
          this.hadHeartyPet = true;
          this.onInteractionSync?.({ kind: 'pet', zone: 'head', petX: this.petX });
        }
        this.wake('gentle');
        this.wakeAt = -100;
        this.isCross = false;
        this.annoy = 0;
      }
    } else if (!overCat) {
      this.resetPetRub();
    }
  }

  public onMouseDown(btn: string, point?: PadPoint): void {
    if (this.externalRenderHook) return;
    if (this.desk.pad.enabled) this.desk.pad.press(point);
    this.wake('abrupt');
    this.lastMouse = this.elapsed;
    this.paws.L.lastActive = this.elapsed;
    if (btn === 'left') this.leftMouseDown = true;
    if (btn === 'right') this.rightMouseDown = true;
    if (btn === 'middle') this.desk.pulseScrollWheel();
    this.sSquash.kick(0.24);
  }

  public onMouseUp(btn: string): void {
    if (this.externalRenderHook) return;
    if (btn === 'left') this.leftMouseDown = false;
    if (btn === 'right') this.rightMouseDown = false;
  }

  public onMouseWheel(delta = 0): void {
    if (this.externalRenderHook) return;
    this.wake('abrupt');
    this.lastMouse = this.elapsed;
    this.paws.L.lastActive = this.elapsed;
    this.desk.pulseScrollWheel(delta);
  }

  public onPointerMove(
    clientX: number,
    clientY: number,
    insideCanvas: boolean,
    allowPetting: boolean,
  ): boolean {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) return false;

    const nx = (clientX - rect.left) / rect.width;
    const ny = (clientY - rect.top) / rect.height;
    this.lastCursorRelX = nx;
    this.lastCursorRelY = ny;
    this.cursorNdc.set(nx * 2 - 1, -(ny * 2 - 1));
    this.cursorActiveAt = this.elapsed;
    this.wakeRendering();

    const sx = clientX / 1440;
    const sy = clientY / 1440;
    const gap = this.elapsed - this.lastSampleT;
    if (this.lastSampleX !== null && this.lastSampleY !== null && gap > 0 && gap <= 0.14) {
      const dist = Math.hypot(sx - this.lastSampleX, sy - this.lastSampleY);
      if (dist > 0.0015 && dist < 0.45) {
        this.pointerSamples.push({ t: this.elapsed, dist });
      }
    }
    this.lastSampleX = sx;
    this.lastSampleY = sy;
    this.lastSampleT = this.elapsed;

    if (insideCanvas) {
      this.desk.setMouseNormalized(clamp(nx, 0, 1), clamp(ny, 0, 1));
      if (this.elapsed - this.lastKey > 0.45) {
        this.lastMouse = this.elapsed;
        this.paws.L.lastActive = this.elapsed;
      }
    }

    let overInteractive = false;
    let hitPettableHead = false;
    this.peekHoveredNow = false;
    if (
      insideCanvas &&
      allowPetting &&
      !this.treatActive &&
      !this.externalRenderHook &&
      !this.leftMouseDown &&
      !this.rightMouseDown &&
      !this.isDragging
    ) {
      if (this.hitTestTailCurveInClientSpace(this.tailCurve, clientX, clientY, rect, 28, 32)) {
        overInteractive = true;
      }

      this.raycaster.setFromCamera(this.cursorNdc, this.camera);
      const hits = this.raycaster.intersectObjects(this.petMeshes, false);
      if (hits.length > 0 && (this.peekAmt > 0.35 || hits[0].point.y >= 0.92)) {
        this.headMount.updateMatrixWorld(true);
        const localPt = hits[0].point.clone();
        this.headMount.worldToLocal(localPt);
        if (this.peekAmt > 0.35) {
          this.peekHoveredNow = true;
        }
        const inChin = Math.abs(localPt.x) < 0.36 && localPt.y <= -0.16 && localPt.y > -0.52 && localPt.z > 0.04;
        if (inChin) {
          overInteractive = true;
          hitPettableHead = true;
          if (this.elapsed >= this.boopUntil && this.advancePetRub(clientX, clientY, 12, 90)) {
            this.chinUntil = Math.max(this.chinUntil, this.elapsed + 0.45);
            this.nextHeartAt = Math.min(this.nextHeartAt, this.elapsed + 0.14);
            this.wake('gentle');
            this.wakeAt = -100;
            this.isCross = false;
            this.annoy = 0;
            this.onInteractionSync?.({ kind: 'pet', zone: 'chin' });
          }
        } else if (this.peekAmt > 0.35 || hits[0].point.y >= 1.15) {
          overInteractive = true;
          hitPettableHead = true;
          if (this.elapsed >= this.boopUntil && this.advancePetRub(clientX, clientY, 12, 90)) {
            this.petting = true;
            this.petUntil = this.elapsed + 0.36;
            this.petX = clamp(this.cursorNdc.x * 2.5, -1, 1);
            this.hadHeartyPet = true;
            this.wake('gentle');
            this.wakeAt = -100;
            this.isCross = false;
            this.annoy = 0;
            this.onInteractionSync?.({ kind: 'pet', zone: 'head', petX: this.petX });
          }
        }
      }
    }
    if (!hitPettableHead) {
      this.resetPetRub();
    }
    return overInteractive;
  }

  public getStateSummary(): {
    mood: string;
    activeIdle: string | null;
    peekEdge: PeekEdge;
    orbitAz: number;
    orbitEl: number;
    collar: CollarColorId;
    style: RenderStyle3D;
  } {
    const previewActive = this.peekPreviewEdge !== 'none';
    const scruffActive = !previewActive && (this.isDragging || this.elapsed < this.scruffDemoUntil || this.scruffAmt > 0.35);
    const isDog = this.morphology === 'dog';
    const mood = this.privacyMode
      ? '隐私防偷窥 🙈'
      : previewActive
        ? this.peekVisualEdge === 'left'
          ? '松手贴左边偷看 👀'
          : '松手贴右边偷看 👀'
        : this.dizzyAmt > 0.15
          ? '被晃晕啦 😵‍💫'
          : scruffActive
            ? '被拎起后颈皮 🫳'
          : this.peekAmt > 0.45
          ? this.peekVisualEdge === 'left'
            ? '左侧贴边偷看 👀'
            : '右侧贴边偷看 👀'
          : this.boopAmt > 0.15
            ? '戳鼻头斗鸡眼 🤧'
            : this.isCross
              ? '生气飞机耳 💢'
              : this.tailGlanceAmt > 0.25
                ? '被戳尾巴警惕 ⚡'
                : this.chinAmt > 0.25
                  ? '挠下巴超享受 💛'
                  : this.sleepAmt > 0.5
                    ? '打瞌睡 Zzz'
                    : this.idleAct?.kind === 'doze'
                      ? '点头钓鱼犯困 😵‍💫'
                      : this.idleAct?.kind === 'yawn'
                        ? '打哈欠 🥱'
                        : this.idleAct?.kind === 'stretch'
                          ? isDog
                            ? '伸大懒腰 🐶'
                            : '伸大懒腰 🐱'
                          : this.idleAct?.kind === 'groom'
                            ? isDog
                              ? '蹭地挠痒 🐾'
                              : '舔爪洗脸 🐾'
                            : this.idleAct?.kind === 'knead'
                              ? '键盘踩奶 🍞'
                              : this.elapsed < this.curiousUntil
                                ? '好奇大圆瞳 ✨'
                                : this.petting
                                  ? isDog
                                    ? '被摸头开心中 🦴'
                                    : '被摸头呼噜中 💛'
                                  : this.desk.isGamepadActive() && (this.gpInputLive || this.elapsed - this.lastGamepadInput < 3.5)
                                    ? '手柄开黑中 🎮'
                                    : '平静待机 3D 🐾';
    return {
      mood,
      activeIdle: this.idleAct?.kind ?? null,
      peekEdge: this.peekEdge,
      orbitAz: Math.round(this.orbitAzimuthTarget),
      orbitEl: Math.round(this.orbitElevTarget),
      collar: this.collarId,
      style: this.renderStyle,
    };
  }

  // ---- External 3D Fishing Mode Hook & Permanent 1% Golden Crown ----

  public setExternalRenderHook(hook: ((dt: number) => void) | null): void {
    this.externalRenderHook = hook;
    if (hook) {
      this.petting = false;
      this.petUntil = -100;
      this.chinUntil = -100;
      this.boopUntil = -100;
      this.idleAct = null;
      this.paws.L.down = false;
      this.paws.L.keyId = null;
      this.paws.R.down = false;
      this.paws.R.keyId = null;
      this.tailTap.down = false;
      this.tailTap.reach = 0;
      this.tailTap.keyId = null;
      this.leftMouseDown = false;
      this.rightMouseDown = false;
      this.lastKey = -100;
      this.lastMouse = -100;
      this.sShift.x = 0;
      this.sShift.v = 0;
      this.sHunch.x = 0;
      this.sHunch.v = 0;
      for (const popup of this.popups) {
        this.scene.remove(popup.sprite);
        popup.sprite.material.dispose();
      }
      this.popups.length = 0;
      this.resetPetRub();
      this.wake('gentle');
      this.wakeRendering();
    } else {
      this.wakeRendering();
    }
  }

  public setCrownVisible(visible: boolean): void {
    this.crownVisible = visible;
    if (visible && !this.crownGroup) {
      const crown = buildRoyalCrown3D(WEARABLE_CROWN_CALIBRATION.scale);
      crown.position.set(...WEARABLE_CROWN_CALIBRATION.position);
      crown.rotation.set(...WEARABLE_CROWN_CALIBRATION.rotation);
      this.headMount.add(crown);
      this.crownGroup = crown;
    }
    if (this.crownGroup) {
      this.crownGroup.visible = visible && this.currentSkin?.id !== 'dafeiyu';
    }
    this.wakeRendering();
  }

  /**
   * Community stickers (`.kspet`): camera-facing sprites pinned to the head or live tail tip.
   * Like the 2D engine, only ids are stored in the skin — PNGs stream from the workshop CDN.
   */
  private applyStickerAccessories(skin: CatSkinConfig): void {
    this.clearStickerAccessories();
    const items = skin.id === 'dafeiyu' ? [] : (skin.accessories ?? []).slice(0, 8);
    ensureStickerPngs(items);
    if (!items.length) return;
    const head = new THREE.Group();
    const tail = new THREE.Group();
    let headCount = 0;
    let tailCount = 0;
    for (const item of items) {
      const visual = stickerVisual(item);
      if (!visual.entry) continue;
      const size = STICKER_BASE_SIZE[visual.anchor] * STICKER_WORLD_PER_PX * visual.scale;
      if (!(size > 0.02)) continue;
      const sprite = this.makeStickerSprite(item, size, visual.rotation);
      if (!sprite) continue;
      if (visual.anchor === 'tailTip') {
        sprite.userData.stickerOffset = {
          x: visual.offsetX * STICKER_WORLD_PER_PX,
          y: -visual.offsetY * STICKER_WORLD_PER_PX,
        };
        tail.add(sprite);
        tailCount += 1;
      } else {
        const anchorY = visual.anchor === 'headTop' ? 0.44 : visual.anchor === 'face' ? 0.02 : -0.30;
        const anchorZ =
          visual.anchor === 'face'
            ? this.surfaceZ(0, 0.02) + 0.03
            : visual.anchor === 'neck'
              ? 0.30
              : 0.08;
        sprite.position.set(
          visual.offsetX * STICKER_WORLD_PER_PX,
          anchorY - visual.offsetY * STICKER_WORLD_PER_PX,
          anchorZ,
        );
        head.add(sprite);
        headCount += 1;
      }
    }
    if (headCount) {
      this.headMount.add(head);
      this.stickerHeadGroup = head;
    }
    if (tailCount) {
      this.scene.add(tail);
      this.stickerTailGroup = tail;
      this.syncStickerTailSprites(this.tailLimb.fill.mesh.visible);
    }
  }

  private makeStickerSprite(item: CatSticker, size: number, rotationDeg: number): THREE.Sprite | null {
    const img = stickerImageElement(item.id);
    if (!img) return null;
    const texture = new THREE.Texture(img);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    const material = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    // CSS/canvas 的角度是顺时针，Sprite 的 rotation 是逆时针，取负让 2D/3D 转往同一边
    material.rotation = (-rotationDeg * Math.PI) / 180;
    const sprite = new THREE.Sprite(material);
    // 工坊 3D 编辑：射线拾取到 sprite 后靠它找回饰品 id，选中后 DOM 手柄浮到同一位置。
    sprite.userData.stickerId = item.id;
    const applyScale = () => {
      const aspect = img.naturalWidth > 0 ? img.naturalHeight / img.naturalWidth : 1;
      sprite.scale.set(size, size * aspect, 1);
      texture.needsUpdate = true;
      this.wakeRendering();
    };
    applyScale();
    stickerImageElement(item.id, applyScale);
    sprite.renderOrder = 72;
    return sprite;
  }

  private clearStickerAccessories(): void {
    for (const group of [this.stickerHeadGroup, this.stickerTailGroup]) {
      if (!group) continue;
      group.removeFromParent();
      group.traverse((obj) => {
        const sprite = obj as THREE.Sprite;
        if (sprite.isSprite) {
          sprite.material.map?.dispose();
          sprite.material.dispose();
        }
      });
    }
    this.stickerHeadGroup = null;
    this.stickerTailGroup = null;
  }

  private syncStickerTailSprites(visible: boolean): void {
    const group = this.stickerTailGroup;
    if (!group) return;
    group.visible = visible;
    if (!visible) return;
    const tip = this.tailCurve.points[this.tailCurve.points.length - 1];
    for (const child of group.children) {
      const offset = child.userData.stickerOffset as { x: number; y: number } | undefined;
      child.position.set(tip.x + (offset?.x ?? 0), tip.y + (offset?.y ?? 0), tip.z + 0.04);
    }
  }

  /** 毛绒挂饰系列 3D 配件：连帽 / TOY 礼帽 / 心形墨镜 + 常显挂绳登山扣，挂在 headMount 随头部姿态。 */
  private applyPlushAccessories(skin: CatSkinConfig): void {
    if (this.plushGroup) {
      this.headMount.remove(this.plushGroup);
      disposePlushGroupResources(this.plushGroup);
      this.plushGroup = null;
    }
    const wantsHeadwear =
      skin.headwear === 'hoodie' ||
      skin.headwear === 'toy-hat' ||
      skin.headwear === 'heart-glasses' ||
      skin.headwear === 'santa-set';
    // 圣诞三件套·毛衣：挂在 scarfGroup 上，随头饰显隐（大肥鱼不参与配饰）
    if (this.sweaterGroup.parent) {
      this.sweaterGroup.visible = skin.headwear === 'santa-set' && skin.id !== 'dafeiyu';
    }
    if (!wantsHeadwear && !skin.lanyard) {
      this.wakeRendering();
      return;
    }
    const group = new THREE.Group();
    const mainCol = skin.headwearColor || '#a7c7e7';
    const accentCol = skin.headwearAccentColor || '#f7d774';
    const accent2Col = skin.headwearAccent2Color || '#f59e42';
    // 场景无动态光：改用 Basic 材质，否则挂绳/头饰一律发黑（挂饰"没生效"的根因）
    const std = (color: string, _rough = 0.78, _metal = 0.02) =>
      new THREE.MeshBasicMaterial({ color });

    if (skin.headwear === 'santa-set') {
      // 圣诞三件套·帽子：白色羊羔绒帽檐（圆环）+ 红色垂坠帽尖（斜置圆锥）+ 白绒球 + 金铃铛。
      // 檐圈下缘 y≈0.24，高于眼线（0.105），不遮表情；随 headMount 缩放适配各头型。
      const brimMat = std(accentCol, 0.6);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.085, 12, 36), brimMat);
      rim.rotation.x = Math.PI / 2;
      rim.scale.set(1, Z_SCALE, 1);
      rim.position.set(0, 0.30, 0);
      group.add(rim);
      const hatMat = std(mainCol, 0.7);
      const hatRoot = new THREE.Group();
      hatRoot.position.set(0, 0.30, 0);
      hatRoot.rotation.z = 0.22;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.50, 0.62, 22), hatMat);
      cone.position.set(0.06, 0.30, 0.02);
      hatRoot.add(cone);
      const tipBend = new THREE.Mesh(new THREE.SphereGeometry(0.10, 12, 10), hatMat);
      tipBend.position.set(0.34, 0.58, 0.02);
      hatRoot.add(tipBend);
      const pompom = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 12), std(accentCol, 0.65));
      pompom.position.set(0.44, 0.52, 0.03);
      hatRoot.add(pompom);
      group.add(hatRoot);
      const bell = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 10), std(accent2Col, 0.4));
      bell.position.set(0, 0.26, 0.50);
      group.add(bell);
    } else if (skin.headwear === 'hoodie') {
      // 帽体：浅碗壳只罩头顶，下缘必须停在眼线（headMount-local y≈0.105）之上，
      // 否则缩放后帽檐会横穿各伙伴的眼睛（柯基、可可等角色尤其明显）。
      const shell = new THREE.Mesh(
        new THREE.SphereGeometry(0.64, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.45),
        std(mainCol),
      );
      shell.scale.set(1.0, 0.86, Z_SCALE);
      shell.position.set(0, 0.10, 0);
      group.add(shell);
      // 帽檐包边：与削浅后的壳下缘齐平，且高于眼线
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.60, 0.052, 10, 32), std(mainCol));
      rim.rotation.x = Math.PI / 2;
      rim.scale.set(1, Z_SCALE, 1);
      rim.position.set(0, 0.18, 0);
      group.add(rim);
      if (isLightColor(accentCol)) {
        // 青蛙凸眼：帽顶两只白色圆眼 + 黑瞳
        for (const sgn of [-1, 1]) {
          const eye = new THREE.Mesh(new THREE.SphereGeometry(0.115, 16, 12), std(accentCol, 0.55));
          eye.position.set(sgn * 0.22, 0.62, 0.06);
          group.add(eye);
          const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), std(accent2Col, 0.5));
          pupil.position.set(sgn * 0.22 + sgn * 0.015, 0.615, 0.16);
          group.add(pupil);
        }
      } else {
        // 独角兽角：金色小锥角
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.26, 14), std(accentCol, 0.5));
        horn.position.set(0, 0.72, 0.04);
        horn.rotation.x = -0.12;
        group.add(horn);
        // 侧贴布（次强调色小球贴）
        const patch = new THREE.Mesh(new THREE.SphereGeometry(0.062, 12, 10), std(accent2Col, 0.7));
        patch.position.set(0.36, 0.36, 0.38);
        group.add(patch);
      }
    } else if (skin.headwear === 'toy-hat') {
      const hatRoot = new THREE.Group();
      hatRoot.rotation.z = -0.05;
      const hatMat = std(mainCol, 0.7);
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.20, 0.30, 20), hatMat);
      cyl.position.set(0, 0.62, 0.02);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.05, 24), hatMat);
      brim.position.set(0, 0.46, 0.02);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.205, 0.07, 20), std(accentCol, 0.6));
      band.position.set(0, 0.505, 0.02);
      const labelTex = makeToyLabelTexture();
      const labelMat = new THREE.MeshBasicMaterial({ map: labelTex, side: THREE.DoubleSide });
      const label = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.072), labelMat);
      label.position.set(0, 0.505, 0.228);
      hatRoot.add(cyl, brim, band, label);
      group.add(hatRoot);
    } else if (skin.headwear === 'heart-glasses') {
      // 心形墨镜：两只心形挤出镜片盖住眼位（3D 眼心 ±0.232, y 0.105）
      const r = 0.155;
      const heartShape = new THREE.Shape();
      heartShape.moveTo(0, -r * 0.35);
      heartShape.bezierCurveTo(r * 0.35, -r * 0.95, r * 1.02, -r * 0.85, r, -r * 0.15);
      heartShape.bezierCurveTo(r * 0.96, r * 0.42, r * 0.36, r * 0.58, 0, r * 0.95);
      heartShape.bezierCurveTo(-r * 0.36, r * 0.58, -r * 0.96, r * 0.42, -r, -r * 0.15);
      heartShape.bezierCurveTo(-r * 1.02, -r * 0.85, -r * 0.35, -r * 0.95, 0, -r * 0.35);
      const lensGeo = new THREE.ExtrudeGeometry(heartShape, {
        depth: 0.03,
        bevelEnabled: true,
        bevelThickness: 0.012,
        bevelSize: 0.012,
        bevelSegments: 2,
      });
      const lensMat = std(mainCol, 0.35);
      const frameMat = std(accentCol, 0.45, 0.35);
      for (const sgn of [-1, 1]) {
        const lens = new THREE.Mesh(lensGeo, lensMat);
        lens.position.set(sgn * 0.24 - r * 0.15, 0.14, 0.46);
        lens.rotation.x = -0.08;
        lens.rotation.y = sgn * 0.10;
        group.add(lens);
        // 镜腿
        const temple = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.018, 0.34), frameMat);
        temple.position.set(sgn * 0.40, 0.20, 0.28);
        temple.rotation.y = sgn * 0.45;
        group.add(temple);
      }
      // 镜桥
      const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.12, 10), frameMat);
      bridge.rotation.z = Math.PI / 2;
      bridge.position.set(0, 0.24, 0.47);
      group.add(bridge);
    }

    if (skin.lanyard) {
      // 挂饰配件：双股挂绳 + 登山扣，画在头顶前景（任意伙伴均可见，不遮挡面部）
      const ropeMat = std(skin.lanyardColor || '#4a5568');
      const shadeMat = std(skin.lanyardColor || '#4a5568');
      for (const side of [-1, 1] as const) {
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.18, 0.44, 0.10),
          new THREE.Vector3(side * 0.155, 0.70, 0.14),
          new THREE.Vector3(side * 0.085, 0.96, 0.18),
          new THREE.Vector3(0.055, 1.16, 0.21),
        ]);
        group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.027, 8), ropeMat));
        const shadeCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.225, 0.44, 0.11),
          new THREE.Vector3(side * 0.185, 0.70, 0.15),
          new THREE.Vector3(side * 0.105, 0.96, 0.19),
        ]);
        group.add(new THREE.Mesh(new THREE.TubeGeometry(shadeCurve, 18, 0.011, 6), shadeMat));
      }
      const claspMat = new THREE.MeshBasicMaterial({ color: '#c9cdd6' });
      const clasp = new THREE.Group();
      clasp.position.set(0.055, 1.24, 0.215);
      clasp.rotation.y = 0.15;
      clasp.add(new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.024, 10, 22), claspMat));
      const gate = new THREE.Mesh(
        new THREE.BoxGeometry(0.024, 0.13, 0.024),
        new THREE.MeshBasicMaterial({ color: '#8f949e' }),
      );
      gate.position.set(0.062, 0.008, 0);
      gate.rotation.z = -0.12;
      clasp.add(gate);
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), ropeMat);
      knot.position.set(0, -0.1, 0);
      clasp.add(knot);
      group.add(clasp);
    }

    // 挂饰按伙伴头部建模尺寸「整组等比」适配：标准小黑（round / headWidth=1）
    // 的头半宽 0.64 为基准，帽子、挂绳、登山扣统一缩放，挂饰自身比例不被拉伸。
    // 宽脸 / 窄脸 / 犬类独立椭球头戴的都是同一款挂饰的不同尺寸，视觉一致。
    const contour = resolveCatContour(skin);
    const isDog = contour.morphology === 'dog';
    const headHalfW = isDog
      ? KeyShibaEngine3D.DOG_HEAD_RX * contour.headWidth
      : 0.64 * contour.headWidth;
    const fit = clamp(headHalfW / 0.64, 0.72, 1.45);
    group.scale.setScalar(fit);
    // 犬类头部整体前移（独立于连续猫身 Lathe），挂饰同步前移才能罩住头而不是后脑
    if (isDog) group.position.z = KeyShibaEngine3D.DOG_HEAD_CZ * Z_SCALE;

    this.headMount.add(group);
    this.plushGroup = group;
    this.wakeRendering();
  }

  // ---- Interactive "喂猫条" (Churu Cat Treat) Public API & 3D Prop ----

  public startTreatMode(flavor?: TreatFlavor): void {
    if (this.currentSkin?.id === 'dafeiyu') return;
    if (this.isHandoverActive()) this.cancelHandover();
    if (flavor) {
      this.treatFlavor = flavor;
    }
    if (!this.treatPropBuilt) {
      this.buildTreatProp();
      this.treatPropBuilt = true;
    } else if (flavor) {
      this.applyTreatFlavorMaterials();
    }
    this.wake('gentle');
    this.isCross = false;
    this.annoy = 0;
    this.idleAct = null;
    this.petting = false;
    this.petUntil = -100;
    this.chinUntil = -100;
    this.boopUntil = -100;
    this.resetPetRub();
    this.treatActive = true;
    this.treatAmount = 1.0;
    this.treatPhase = 'tracking';
    this.treatNearTime = 0;
    this.treatSwatUntil = -100;
    this.treatAfterglowUntil = -100;
    this.treatLastLickCycle = Math.floor(this.treatLickPhase / (Math.PI * 2));
    this.treatNextHeartAt = this.elapsed + 0.25;
    // Start tube gracefully off to upper-right of the cat's head
    this.computeTreatMouthWorld();
    this.treatGoalPos.set(
      this.treatMouthWorld.x + 0.72,
      this.treatMouthWorld.y + 0.14,
      this.treatMouthWorld.z + 0.28,
    );
    if (this.treatPopScale < 0.05) {
      this.treatPos.copy(this.treatGoalPos);
    }
    this.wakeRendering();
    this.emitTreatStatus(true);
  }

  public stopTreatMode(): void {
    const wasActive = this.treatActive || this.treatPhase !== 'idle' || this.treatAutoDemo;
    this.treatActive = false;
    this.treatAutoDemo = false;
    this.treatSqueezing = false;
    this.treatHasPointer = false;
    this.treatPhase = 'idle';
    this.treatNearTime = 0;
    this.treatSwatUntil = -100;
    this.treatAfterglowUntil = -100;
    if (wasActive) {
      this.wakeRendering();
      this.emitTreatStatus(true);
    }
  }

  public setTreatFlavor(flavor: TreatFlavor): void {
    this.treatFlavor = flavor;
    this.applyTreatFlavorMaterials();
    this.emitTreatStatus(true);
  }

  public setTreatPointer(clientX: number, clientY: number, squeezing: boolean): void {
    this.treatPointerClientX = clientX;
    this.treatPointerClientY = clientY;
    this.treatHasPointer = true;
    this.treatSqueezing = Boolean(squeezing);
    if (this.treatActive) {
      this.lastInput = this.elapsed;
      this.wakeRendering();
    }
  }

  public setTreatAutoDemo(enabled: boolean): void {
    const next = Boolean(enabled);
    this.treatAutoDemo = next;
    this.treatAutoStartMs = performance.now();
    if (next && (!this.treatActive || this.treatPhase === 'idle' || this.treatPhase === 'afterglow')) {
      this.startTreatMode(this.treatFlavor);
    }
    this.wakeRendering();
    this.emitTreatStatus(true);
  }

  public getTreatStatus(): TreatStatusSnapshot {
    return {
      active: this.treatActive,
      phase: this.treatPhase,
      amount: clamp(this.treatAmount, 0, 1),
      flavor: this.treatFlavor,
      fedCount: this.treatFedCount,
      autoDemo: this.treatAutoDemo,
    };
  }

  private emitTreatStatus(force = false): void {
    if (!this.onTreatUpdate) return;
    const nowMs = performance.now();
    if (!force && nowMs - this.treatLastEmitMs < 65) return;
    this.treatLastEmitMs = nowMs;
    this.onTreatUpdate(this.getTreatStatus());
  }

  private getTreatPouchTexture(flavor: TreatFlavor): THREE.CanvasTexture {
    let tex = this.treatPouchTexCache.get(flavor);
    if (!tex) {
      tex = buildTreatPouchTexture(flavor);
      this.treatPouchTexCache.set(flavor, tex);
    }
    return tex;
  }

  private getTreatPureeTexture(flavor: TreatFlavor): THREE.CanvasTexture {
    let tex = this.treatPureeTexCache.get(flavor);
    if (!tex) {
      tex = buildTreatPureeTexture(flavor);
      this.treatPureeTexCache.set(flavor, tex);
    }
    return tex;
  }

  private buildTreatProp(): void {
    const spec = TREAT_FLAVORS[this.treatFlavor];
    const pouchTex = this.getTreatPouchTexture(this.treatFlavor);
    const pureeTex = this.getTreatPureeTexture(this.treatFlavor);
    const crimpTex = buildTreatCrimpTexture();

    this.treatBodyMat = createTexturedTreatMaterial(pouchTex, 0.22, 0.16, spec.pouchBase, 34.0);
    this.treatPureeMat = createTexturedTreatMaterial(pureeTex, 0.30, 0.18, spec.pureeHighlight, 22.0);
    const foilMat = createHeadsetMaterial('#d5dce5', 0.44, 0.22, '#f5f8fc');
    const foilInnerMat = createHeadsetMaterial('#695446', 0.08, 0.05, '#8a705d');
    const crimpMat = createTexturedTreatMaterial(crimpTex, 0.48, 0.24, '#eef3f9', 26.0);
    const is3dVal = this.renderStyle === '3d' ? 1.0 : 0.0;
    for (const m of [this.treatBodyMat, this.treatPureeMat, foilMat, foilInnerMat, crimpMat]) {
      m.uniforms.uIs3D.value = is3dVal;
    }
    this.headsetShaderMats.push(this.treatBodyMat, this.treatPureeMat, foilMat, foilInnerMat, crimpMat);

    // Local space: (0,0,0) = organic creamy meat-puree dollop emerging from torn foil spout; pouch extends along +X!
    const pureePartA = new THREE.SphereGeometry(0.048, 18, 14);
    pureePartA.scale(1.26, 0.88, 0.88);
    const pureePartB = new THREE.SphereGeometry(0.036, 16, 12);
    pureePartB.scale(1.12, 0.96, 0.92);
    pureePartB.translate(0.024, 0.010, 0.008);
    const mergedPureeGeo = mergeStaticGeometries([{ geo: pureePartA }, { geo: pureePartB }]);
    pureePartA.dispose();
    pureePartB.dispose();
    this.treatPureeMesh = new THREE.Mesh(mergedPureeGeo, this.treatPureeMat);
    this.treatPureeMesh.position.set(-0.014, 0, 0);
    this.treatPureeMesh.renderOrder = 32;

    // Torn brushed-aluminum foil collar + tiny shaded mouth opening where puree squeezes out
    const nozzleGeo = new THREE.CylinderGeometry(0.068, 0.042, 0.072, 20);
    nozzleGeo.rotateZ(-Math.PI / 2);
    nozzleGeo.scale(1.0, 1.0, 0.46);
    this.treatNozzleMesh = new THREE.Mesh(nozzleGeo, foilMat);
    this.treatNozzleMesh.position.set(0.042, 0, 0);
    this.treatNozzleMesh.renderOrder = 31;

    const cavityGeo = new THREE.CircleGeometry(0.036, 14);
    cavityGeo.rotateY(-Math.PI / 2);
    cavityGeo.scale(1.0, 1.0, 0.48);
    const cavityMesh = new THREE.Mesh(cavityGeo, foilInnerMat);
    cavityMesh.position.set(0.005, 0, 0);
    cavityMesh.renderOrder = 31;

    // Authentic laminated satin Churu sachet body:
    // rotateY(PI) BEFORE rotateZ(-PI/2) centers u = 0.5 cleanly toward +Z (front camera, zero UV seam!).
    const bodyGeo = new THREE.CylinderGeometry(0.088, 0.070, 1.0, 24);
    bodyGeo.rotateY(Math.PI);
    bodyGeo.rotateZ(-Math.PI / 2);
    bodyGeo.translate(0.5, 0, 0);
    bodyGeo.scale(1.0, 1.0, 0.44);
    this.treatBodyMesh = new THREE.Mesh(bodyGeo, this.treatBodyMat);
    this.treatBodyMesh.position.set(0.076, 0, 0);
    this.treatBodyMesh.renderOrder = 30;

    // Ribbed metallic heat-seal / rolled foil tail that slides forward & thickens slightly as tube empties!
    const rolledGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.195, 16);
    this.treatRolledMesh = new THREE.Mesh(rolledGeo, crimpMat);
    this.treatRolledMesh.position.set(0.68, 0, 0);
    this.treatRolledMesh.renderOrder = 31;

    // 3D Sculpted Ingredient Silhouette Charms (Drumstick bone / Forked Salmon tail + dorsal fin / Crimson Lobster tail + twin claws!)
    const boneMat = createHeadsetMaterial('#faf5e8', 0.28, 0.22, '#ffffff');
    this.treatFishTailMat = createHeadsetMaterial('#f97316', 0.36, 0.26, '#fed7aa');
    const lobShellMat = createHeadsetMaterial('#e11d48', 0.42, 0.28, '#fda4af');
    const lobAccentMat = createHeadsetMaterial('#f97316', 0.36, 0.24, '#fed7aa');
    for (const m of [boneMat, this.treatFishTailMat, lobShellMat, lobAccentMat]) {
      m.uniforms.uIs3D.value = is3dVal;
      this.headsetShaderMats.push(m);
    }

    // (a) 🍗 Chicken Treat: Cute sculpted ivory drumstick bone handle peeking from rear foil!
    const boneShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.029, 0.125, 12), boneMat);
    boneShaft.rotation.z = -Math.PI / 2;
    boneShaft.position.set(0.055, 0, 0);
    boneShaft.renderOrder = 31;
    const boneKnobA = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 10), boneMat);
    boneKnobA.position.set(0.118, 0.024, 0);
    boneKnobA.renderOrder = 31;
    const boneKnobB = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 10), boneMat);
    boneKnobB.position.set(0.118, -0.024, 0);
    boneKnobB.renderOrder = 31;
    this.treatCharmChicken.add(boneShaft, boneKnobA, boneKnobB);

    // (b) 🍣 Salmon / Fish Treat: Sculpted forked fish tail fin + sleek dorsal fin so the tube reads as a cute 3D fish!
    const finGeo = new THREE.ConeGeometry(0.072, 0.165, 10);
    finGeo.scale(1.0, 1.0, 0.26);
    const finUp = new THREE.Mesh(finGeo, this.treatFishTailMat);
    finUp.position.set(0.068, 0.056, 0);
    finUp.rotation.z = -1.06;
    finUp.renderOrder = 31;
    const finDn = new THREE.Mesh(finGeo, this.treatFishTailMat);
    finDn.position.set(0.068, -0.056, 0);
    finDn.rotation.z = -2.08;
    finDn.renderOrder = 31;
    this.treatCharmFish.add(finUp, finDn);

    const dorsalGeo = new THREE.ConeGeometry(0.052, 0.115, 8);
    dorsalGeo.scale(1.55, 1.0, 0.24);
    this.treatFishDorsal = new THREE.Mesh(dorsalGeo, this.treatFishTailMat);
    this.treatFishDorsal.position.set(0.36, 0.105, 0);
    this.treatFishDorsal.rotation.z = -0.35;
    this.treatFishDorsal.renderOrder = 30;

    // (c) 🦞 Lobster Treat: 3-blade sculpted royal lobster tail fan + twin curved mini crimson lobster pincers!
    for (const [dy, rz, mat] of [
      [0.056, -1.16, lobShellMat],
      [0, -Math.PI / 2, lobAccentMat],
      [-0.056, -1.98, lobShellMat],
    ] as const) {
      const blade = new THREE.Mesh(new THREE.SphereGeometry(0.056, 12, 10), mat);
      blade.scale.set(1.55, 0.72, 0.28);
      blade.position.set(0.068, dy, 0);
      blade.rotation.z = rz + Math.PI / 2;
      blade.renderOrder = 31;
      this.treatCharmLobster.add(blade);
    }
    for (const sy of [-1, 1]) {
      const clawBody = new THREE.Mesh(new THREE.SphereGeometry(0.044, 12, 10), lobShellMat);
      clawBody.scale.set(1.45, 0.76, 0.52);
      clawBody.position.set(0.115, sy * 0.105, 0.014);
      clawBody.rotation.z = sy * 0.34;
      clawBody.renderOrder = 31;
      const clawThumb = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.055, 8), lobAccentMat);
      clawThumb.position.set(0.058, sy * 0.088, 0.016);
      clawThumb.rotation.z = sy * 1.15;
      clawThumb.renderOrder = 31;
      this.treatLobsterClaws.add(clawBody, clawThumb);
    }

    this.treatTailCharmGroup.add(this.treatCharmChicken, this.treatCharmFish, this.treatCharmLobster);
    this.treatTailCharmGroup.position.set(0.70, 0, 0);

    this.treatGroup.add(
      this.treatPureeMesh,
      cavityMesh,
      this.treatNozzleMesh,
      this.treatBodyMesh,
      this.treatRolledMesh,
      this.treatTailCharmGroup,
      this.treatFishDorsal,
      this.treatLobsterClaws,
    );
    this.applyTreatFlavorMaterials();
    this.treatGroup.visible = false;
    this.scene.add(this.treatGroup);
  }

  private applyTreatFlavorMaterials(): void {
    const spec = TREAT_FLAVORS[this.treatFlavor];
    if (!this.treatBodyMat) return;
    this.treatBodyMat.uniforms.uMap.value = this.getTreatPouchTexture(this.treatFlavor);
    (this.treatBodyMat.uniforms.uRim.value as THREE.Color).set(spec.pouchBase);
    this.treatPureeMat.uniforms.uMap.value = this.getTreatPureeTexture(this.treatFlavor);
    (this.treatPureeMat.uniforms.uRim.value as THREE.Color).set(spec.pureeHighlight);

    const isChicken = this.treatFlavor === 'chicken';
    const isLobster = this.treatFlavor === 'lobster';
    const isFish = !isChicken && !isLobster;
    this.treatCharmChicken.visible = isChicken;
    this.treatCharmLobster.visible = isLobster;
    this.treatLobsterClaws.visible = isLobster;
    this.treatCharmFish.visible = isFish;
    this.treatFishDorsal.visible = isFish;
    if (this.treatFishTailMat && isFish) {
      const tailHex = this.treatFlavor === 'salmon' ? '#f97316' : spec.tubePrimary;
      (this.treatFishTailMat.uniforms.uBase.value as THREE.Color).set(tailHex);
      (this.treatFishTailMat.uniforms.uRim.value as THREE.Color).set(spec.tubeLight);
    }
  }

  private computeTreatMouthWorld(): void {
    this.headMount.updateMatrixWorld(false);
    const mz = this.surfaceZ(0, -0.105) + 0.06;
    this.treatMouthWorld.set(0, -0.105, mz).applyMatrix4(this.headMount.matrixWorld);
  }

  private updateTreatState3D(dt: number, t: number): void {
    if (!this.treatActive) {
      this.treatPopScale += (0 - this.treatPopScale) * approach(14, dt);
      if (this.treatPopScale < 0.005) this.treatPopScale = 0;
      this.treatLickAmt += (0 - this.treatLickAmt) * approach(14, dt);
      this.treatHugAmt += (0 - this.treatHugAmt) * approach(12, dt);
      this.treatBlissAmt += (0 - this.treatBlissAmt) * approach(9, dt);
      this.treatImpatientAmt += (0 - this.treatImpatientAmt) * approach(12, dt);
      if (this.treatPopScale <= 0.005) {
        this.treatGroup.visible = false;
      }
      return;
    }

    // Auto-cancel cleanly on privacy mode or edge-peek
    if (this.privacyMode || this.peekEdge !== 'none') {
      this.stopTreatMode();
      return;
    }

    this.lastInput = t;
    this.computeTreatMouthWorld();
    const feedZ = this.treatMouthWorld.z + 0.16;
    // Compensate for the 24.5° studio camera pitch so the puree dollop aligns flush with the pink tongue tip!
    const mouthTargetY = this.treatMouthWorld.y + 0.052;

    // 1) Resolve desired 3D treat tip position (either Auto-Demo choreography or live user pointer!)
    let squeezingNow = this.treatSqueezing;
    if (this.treatAutoDemo) {
      const autoSec = (performance.now() - this.treatAutoStartMs) / 1000;
      if (this.treatPhase === 'afterglow') {
        squeezingNow = false;
      } else if (autoSec < 0.85) {
        // Wave playfully outside the approach radius so tracking eyes & eager paw hops show cleanly
        const u = autoSec / 0.85;
        this.treatGoalPos.set(
          this.treatMouthWorld.x + (0.68 + Math.sin(u * Math.PI * 2) * 0.16),
          mouthTargetY + 0.08 + Math.cos(u * Math.PI * 2) * 0.12,
          feedZ + 0.05,
        );
        squeezingNow = false;
      } else if (autoSec < 1.25) {
        // Glide smoothly straight to the cat's mouth (approach / sniff beat)
        const u = smoothstep(0.85, 1.25, autoSec);
        this.treatGoalPos.set(
          mix(this.treatMouthWorld.x + 0.68, this.treatMouthWorld.x + 0.01, u),
          mix(mouthTargetY + 0.20, mouthTargetY, u),
          mix(feedZ + 0.05, feedZ, u),
        );
        squeezingNow = false;
      } else {
        // Hold right on the pink tongue & squeeze smoothly until empty!
        const sway = Math.sin(this.treatLickPhase * 0.25) * 0.016;
        this.treatGoalPos.set(
          this.treatMouthWorld.x + 0.01 + sway,
          mouthTargetY,
          feedZ,
        );
        squeezingNow = true;
      }
    } else if (this.treatHasPointer) {
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width > 4 && rect.height > 4) {
        const nx = clamp(((this.treatPointerClientX - rect.left) / rect.width) * 2 - 1, -1.05, 1.05);
        const ny = clamp(1 - ((this.treatPointerClientY - rect.top) / rect.height) * 2, -1.05, 1.05);
        this.treatNdc.set(nx, ny);
        this.camera.updateMatrixWorld(false);
        this.raycaster.setFromCamera(this.treatNdc, this.camera);
        this.treatPlane.constant = -feedZ;
        if (this.raycaster.ray.intersectPlane(this.treatPlane, this.treatHit)) {
          this.treatGoalPos.set(
            clamp(this.treatHit.x, this.treatMouthWorld.x - 1.55, this.treatMouthWorld.x + 1.55),
            clamp(this.treatHit.y, 0.32, this.treatMouthWorld.y + 0.72),
            feedZ,
          );
        }
      }
    }

    // 2) Phase transitions (afterglow > licking > impatient swat > approach > tracking)
    const prevPhase = this.treatPhase;
    const distToMouth = Math.hypot(
      this.treatGoalPos.x - this.treatMouthWorld.x,
      this.treatGoalPos.y - mouthTargetY,
    );
    const nearMouth = distToMouth < 0.62;

    if (this.treatPhase === 'afterglow') {
      if (t >= this.treatAfterglowUntil) {
        if (this.treatAutoDemo) {
          // Loop smoothly into a fresh Churu treat in auto-demo mode
          this.treatAmount = 1.0;
          this.treatPhase = 'tracking';
          this.treatAutoStartMs = performance.now();
          this.treatNearTime = 0;
        } else {
          this.stopTreatMode();
          return;
        }
      }
    } else if (nearMouth && squeezingNow && this.treatAmount > 0.001) {
      this.treatPhase = 'licking';
      this.treatNearTime = 0;
      this.treatSwatUntil = -100;
      // Gently magnetize the puree tip right onto the pink licking tongue!
      this.treatGoalPos.x = mix(this.treatGoalPos.x, this.treatMouthWorld.x + 0.01, 0.72);
      this.treatGoalPos.y = mix(this.treatGoalPos.y, mouthTargetY, 0.76);
      this.treatGoalPos.z = feedZ;

      this.treatAmount = Math.max(0, this.treatAmount - dt * 0.235);
      this.treatLickPhase = (this.treatLickPhase + dt * 15.8) % (Math.PI * 200);
      const lickCycle = Math.floor(this.treatLickPhase / (Math.PI * 2));
      if (lickCycle !== this.treatLastLickCycle) {
        this.treatLastLickCycle = lickCycle;
        catAudio.playTreatLick();
        this.sSquash.kick(0.14);
      }

      if (t >= this.treatNextHeartAt) {
        this.treatNextHeartAt = t + 0.36 + Math.random() * 0.20;
        const side = Math.random() < 0.5 ? -1 : 1;
        const hPos = new THREE.Vector3(
          this.treatMouthWorld.x + side * (0.34 + Math.random() * 0.16),
          this.treatMouthWorld.y + 0.18 + Math.random() * 0.12,
          this.treatMouthWorld.z + 0.14,
        );
        this.spawnFx('heart', hPos, new THREE.Vector3(side * 0.10, 0.46, 0.02), 0.22, 1.35);
      }

      if (this.treatAmount <= 0.001) {
        this.treatAmount = 0;
        this.treatPhase = 'afterglow';
        this.treatAfterglowUntil = t + 2.55;
        this.treatFedCount += 1;
        catAudio.playTreatFinish();
        this.sSquash.kick(-0.36);
        for (const side of [-1, 0, 1] as const) {
          this.spawnFx(
            side === 0 ? 'sparkle' : 'heart',
            new THREE.Vector3(
              this.treatMouthWorld.x + side * 0.34,
              this.treatMouthWorld.y + 0.24 + (side === 0 ? 0.14 : 0),
              this.treatMouthWorld.z + 0.16,
            ),
            new THREE.Vector3(side * 0.24, 0.54, 0.05),
            side === 0 ? 0.26 : 0.24,
            1.45,
          );
        }
        this.emitTreatStatus(true);
      }
    } else if (nearMouth) {
      this.treatNearTime += dt;
      if (this.treatNearTime > 3.0 && t > this.treatSwatUntil + 1.4) {
        // Tease Easter Egg: hovering near mouth >3s without squeezing triggers a cute playful paw swat!
        this.treatSwatUntil = t + 0.95;
        this.treatSwatSide = this.treatGoalPos.x < this.treatMouthWorld.x ? -1 : 1;
        this.treatNearTime = 1.2;
        catAudio.playTreatSwat();
        this.sSquash.kick(0.28);
        this.spawnFx(
          'sparkle',
          new THREE.Vector3(this.treatPos.x, this.treatPos.y + 0.12, this.treatPos.z + 0.06),
          new THREE.Vector3(this.treatSwatSide * 0.2, 0.28, 0.04),
          0.19,
          0.55,
        );
      }
      this.treatPhase = t < this.treatSwatUntil ? 'impatient' : 'approach';
    } else {
      this.treatNearTime = Math.max(0, this.treatNearTime - dt * 1.4);
      this.treatPhase = t < this.treatSwatUntil ? 'impatient' : 'tracking';
    }

    // 3) Smooth phase-accumulated oscillators (AGENTS.md: strictly incremental phase accumulation!)
    if (this.treatPhase === 'afterglow') {
      this.treatLickPhase = (this.treatLickPhase + dt * 7.8) % (Math.PI * 200);
    } else if (this.treatPhase !== 'licking') {
      this.treatPawBouncePhase = (this.treatPawBouncePhase + dt * (this.treatPhase === 'approach' ? 9.5 : 6.4)) % (Math.PI * 2);
      this.treatSniffPhase = (this.treatSniffPhase + dt * 13.0) % (Math.PI * 2);
    }

    // 4) Smooth spring-like envelopes for visual continuity
    const isLicking = this.treatPhase === 'licking';
    const isAfterglow = this.treatPhase === 'afterglow';
    const isImpatient = this.treatPhase === 'impatient';
    this.treatLickAmt += ((isLicking ? 1 : 0) - this.treatLickAmt) * approach(isLicking ? 18 : 12, dt);
    this.treatHugAmt += ((isLicking ? 1 : 0) - this.treatHugAmt) * approach(isLicking ? 14 : 10, dt);
    this.treatBlissAmt += ((isLicking || isAfterglow ? 1 : 0) - this.treatBlissAmt) * approach(12, dt);
    this.treatImpatientAmt += ((isImpatient ? 1 : 0) - this.treatImpatientAmt) * approach(16, dt);
    const wantPop = isAfterglow ? 0 : 1;
    this.treatPopScale += (wantPop - this.treatPopScale) * approach(wantPop ? 18 : 14, dt);

    // Move live 3D treat tip smoothly toward goal (with a gentle nudge back during swat!)
    this.treatPos.lerp(this.treatGoalPos, approach(isLicking ? 24 : 20, dt));
    if (isImpatient) {
      const swatWave = Math.sin(clamp((this.treatSwatUntil - t) / 0.95, 0, 1) * Math.PI);
      this.treatPos.x += this.treatSwatSide * swatWave * 0.04;
    }

    // Update live 3D orientation & tube roll-up geometry
    const sideSign = this.treatPos.x < this.treatMouthWorld.x - 0.14 ? -1 : 1;
    this.treatDirVec.set(sideSign * 0.80, -0.50, 0.32).normalize();
    // Compute clean left/right plush paw hug anchors flanking opposite sides of the Churu tube (zero clipping!)
    const perpX = -this.treatDirVec.y * sideSign;
    const perpY = this.treatDirVec.x * sideSign;
    const lickPulse = Math.sin(this.treatLickPhase) * 0.014;
    const nearAlong = 0.24;
    const farAlong = 0.36;
    if (sideSign > 0) {
      // Tube angles down-right: left paw clasps snugly onto underside/left of upper shaft, right paw hugs upper-right flank!
      this.treatGripL.set(
        this.treatPos.x + this.treatDirVec.x * nearAlong - perpX * 0.105 - 0.015,
        this.treatPos.y + this.treatDirVec.y * nearAlong - perpY * 0.105 + 0.02 + lickPulse,
        this.treatPos.z + this.treatDirVec.z * nearAlong + 0.075,
      );
      this.treatGripR.set(
        this.treatPos.x + this.treatDirVec.x * farAlong + perpX * 0.135 + 0.02,
        this.treatPos.y + this.treatDirVec.y * farAlong + perpY * 0.135 - lickPulse,
        this.treatPos.z + this.treatDirVec.z * farAlong + 0.075,
      );
    } else {
      // Tube angles down-left: mirrored symmetry
      this.treatGripL.set(
        this.treatPos.x + this.treatDirVec.x * farAlong - perpX * 0.135 - 0.02,
        this.treatPos.y + this.treatDirVec.y * farAlong - perpY * 0.135 + lickPulse,
        this.treatPos.z + this.treatDirVec.z * farAlong + 0.075,
      );
      this.treatGripR.set(
        this.treatPos.x + this.treatDirVec.x * nearAlong + perpX * 0.105 + 0.015,
        this.treatPos.y + this.treatDirVec.y * nearAlong + perpY * 0.105 + 0.02 - lickPulse,
        this.treatPos.z + this.treatDirVec.z * nearAlong + 0.075,
      );
    }

    if (prevPhase !== this.treatPhase || isLicking) {
      this.emitTreatStatus(prevPhase !== this.treatPhase);
    }
  }

  private syncTreatPropTransform(): void {
    if (this.treatPopScale <= 0.008) {
      this.treatGroup.visible = false;
      return;
    }
    this.treatGroup.visible = true;
    this.treatGroup.position.copy(this.treatPos);
    this.treatQuat.setFromUnitVectors(this.treatXAxis, this.treatDirVec);
    this.treatGroup.quaternion.copy(this.treatQuat);
    this.treatGroup.scale.setScalar(this.treatPopScale);

    // Visually squeeze/roll the Churu packet shorter from the back as treatAmount goes 1 -> 0!
    const rem = clamp(this.treatAmount, 0.12, 1.0);
    const bodyLen = 0.24 + rem * 0.52;
    this.treatBodyMesh.scale.set(bodyLen, 1.0, 1.0);
    this.treatRolledMesh.position.x = 0.076 + bodyLen + 0.014;
    const rollThick = 1.0 + (1 - rem) * 0.62;
    this.treatRolledMesh.scale.set(rollThick, 1.0, rollThick);
    this.treatTailCharmGroup.position.x = 0.076 + bodyLen + 0.026;
    this.treatFishDorsal.position.x = 0.076 + bodyLen * 0.52;

    // Plump creamy puree blob swells while squeezing & compresses subtly with each tongue lick!
    const isLicking = this.treatPhase === 'licking';
    const lickBite = isLicking ? 0.5 + 0.5 * Math.sin(this.treatLickPhase) : 0;
    const pureeS = this.treatAmount > 0.01
      ? (isLicking ? 1.08 + 0.24 * (1 - lickBite) : this.treatSqueezing ? 1.18 : 0.82)
      : 0.01;
    this.treatPureeMesh.scale.setScalar(pureeS);
    this.treatPureeMesh.visible = this.treatAmount > 0.01;
  }

  // ---- Internal helpers ----

  private wakeRendering(): void {
    if (this.disposed || this.displaySleeping || !this.running) return;
    // Wake immediately from true 0-FPS deep-sleep hibernation on any keystroke, mouse move, or interaction
    if (this.deepSleepFrozen) {
      this.deepSleepFrozen = false;
      this.deepSleepSinceMs = 0;
      this.isIdlePacing = false;
      if (this.rafId === null && this.idleTimer === null) {
        this.lastFrameMs = performance.now();
        this.nextActiveFrameMs = 0;
        this.directRafMs = null;
        this.rafId = requestAnimationFrame(this.renderFrame);
      }
      return;
    }
    // Only interrupt idle/sleep timers so active 60 FPS / 30 FPS pacing is never defeated by high-Hz mouse storms!
    if (this.idleTimer === null || !this.isIdlePacing) return;
    // While handover assets/stage are still preparing, ignore unrelated mouse wake storms so
    // CPU/GPU stay focused on preparation; `onReady` wakes immediately once `player.isReady` is true.
    if (this.film !== null && !this.film.visible && !this.film.player.isReady) return;
    window.clearTimeout(this.idleTimer);
    this.idleTimer = null;
    this.isIdlePacing = false;
    this.rafId = requestAnimationFrame(this.renderFrame);
  }

  private wake(mode: 'gentle' | 'abrupt' = 'gentle'): void {
    const t = this.elapsed;
    const wasAsleep = this.asleep;
    const recentlyWoken = wasAsleep || this.sleepAmt >= 0.45 || t - this.wakeAt < 1.2;
    this.lastInput = t;
    this.scruffDemoUntil = -100;
    this.yawnDoneThisIdle = false;
    this.dozeDoneThisIdle = false;
    this.wakeRendering();
    if (wasAsleep) {
      this.asleep = false;
      this.wakeAt = t;
      this.sSquash.kick(-1.1);
    }
    if (mode === 'abrupt' && recentlyWoken && !this.privacyMode && !this.petting && !this.isCross) {
      // Grumpy wake-up ("起床气"): ~3.2s airplane ears + 3-beat tail desk-thump when rudely jolted from sleep!
      this.isCross = true;
      this.crossSince = t;
      this.crossHuffDir = this.cursorNdc.x >= 0 ? -1 : 1;
      this.thumpPhase = 0;
      this.curiousUntil = -100;
      this.idleAct = null;
      this.annoy = Math.max(this.annoy, 0.44);
      this.lastPoke = t - 1.2;
      this.wakeAt = -100;
    }
  }

  private isMousing(): boolean {
    return (
      !this.privacyMode &&
      !this.asleep &&
      (this.leftMouseDown ||
        this.rightMouseDown ||
        (this.desk.pad.enabled && this.desk.pad.points.length > 0) ||
        this.elapsed - this.lastMouse < 1.35)
    );
  }

  private pokeAnnoy(amount: number): void {
    this.annoy = Math.min(1, this.annoy + amount);
    this.lastPoke = this.elapsed;
  }

  private triggerTailKey(keyId: string, bubbleLabel: string): void {
    this.tailTap.keyId = keyId;
    this.tailTap.from = this.tailTap.reach;
    this.tailTap.t0 = this.elapsed;
    this.tailTap.dur = 0.135;
    this.tailTap.down = true;
    this.tailTap.landAt = this.elapsed;
    this.desk.setKeyDown(keyId, true);
    this.sSquash.kick(0.24);
    if (this.showKeyBubbles) {
      this.spawnKeyPopup(keyId, bubbleLabel, 1);
    }
    window.setTimeout(() => {
      if (!this.tailTap.down) this.desk.setKeyDown(keyId, false);
    }, 170);
  }

  private spawnKeyPopup(keyId: string, label: string, side: -1 | 1): void {
    if (this.peekAmt > 0.35 || this.desk.isGamepadActive()) return;
    const clean = label.length > 6 ? label.slice(0, 6) : label;
    const { tex, aspect } = getPopupTexture(clean);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    const baseH = 0.25;
    const baseW = baseH * aspect;
    sprite.scale.set(baseW, baseH, 1);
    sprite.renderOrder = 40;
    const kp = this.desk.keyTopWorld(keyId, this.tmpV2);
    sprite.position.set(kp.x, kp.y + 0.14, kp.z);
    this.scene.add(sprite);
    this.popups.push({
      keyId,
      sprite,
      baseW,
      baseH,
      t0: this.elapsed,
      upAt: null,
      side,
    });
    if (this.popups.length > 5) {
      const old = this.popups.shift()!;
      this.scene.remove(old.sprite);
      old.sprite.material.dispose();
    }
  }

  private spawnFx(
    kind: 'bang' | 'dust' | 'z' | 'heart' | 'sparkle' | 'sneeze' | 'clash' | 'sweat',
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    size: number,
    dur: number,
  ): void {
    const mat = new THREE.SpriteMaterial({
      map: getFxTexture(kind),
      transparent: true,
      depthTest: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.copy(pos);
    sprite.scale.set(size, size, 1);
    sprite.renderOrder = 44;
    this.scene.add(sprite);
    this.fxList.push({ sprite, kind, vel, t0: this.elapsed, dur, size, baseX: pos.x });
  }

  private spawnSlamFx(): void {
    this.lastSlam = this.elapsed;
    this.sDeskHop.kick(0.70);
    this.sSquash.kick(0.32);
    const impact = this.tailCurve.points[this.tailCurve.points.length - 1];
    this.spawnFx('bang', new THREE.Vector3(impact.x, impact.y + 0.08, impact.z + 0.04), new THREE.Vector3(0, 0.08, 0), 0.34, 0.22);
    for (const side of [-1, 1] as const) {
      this.spawnFx(
        'dust',
        new THREE.Vector3(impact.x + side * 0.07, impact.y + 0.05, impact.z + 0.06),
        new THREE.Vector3(side * 0.45, 0.36, 0.16),
        0.13,
        0.38,
      );
    }
  }

  /**
   * Solves the exact world-space X coordinate that projects to `targetNdcX` (-1 = left canvas
   * border, +1 = right canvas border) at any given `(worldY, worldZ)` under the live perspective
   * camera (accounts automatically for FOV, aspect, 24.5° elevation, renderScale, 65%/108% & orbit).
   */
  private frustumEdgeX(targetNdcX: number, worldY: number, worldZ: number): number {
    this.tmpMat4.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    const e = this.tmpMat4.elements;
    const denom = e[0] - targetNdcX * e[3];
    if (Math.abs(denom) < 1e-6) return this.camAnchor.x;
    const num =
      (targetNdcX * e[7] - e[4]) * worldY +
      (targetNdcX * e[11] - e[8]) * worldZ +
      (targetNdcX * e[15] - e[12]);
    return num / denom;
  }

  private update(dt: number): void {
    this.elapsed += dt;
    const t = this.elapsed;

    // 1) Camera smooth 360° turntable framing (gently faces straight front during Edge-Peek so paws stay flush!)
    const az = (this.sOrbitAz.step(this.orbitAzimuthTarget, dt) * Math.PI) / 180;
    const el = (this.sOrbitEl.step(this.orbitElevTarget, dt) * Math.PI) / 180;
    const effAz = az * (1 - clamp(this.peekAmt, 0, 1));
    const layoutId = this.desk.getLayoutId();
    const tabletPad = this.desk.isTabletActive() ? 1 : 0;
    const padVisible = this.desk.pad.enabled && !this.desk.isTabletActive() && !this.desk.isGamepadActive();
    const camKey = `${padVisible ? 1 : 0}|${effAz.toFixed(4)}|${el.toFixed(4)}|${layoutId}|${tabletPad}|${this.camera.aspect.toFixed(4)}|${this.renderScale.toFixed(3)}|${this.danceStand.toFixed(3)}`;
    if (camKey !== this.lastCamKey) {
      this.lastCamKey = camKey;
      const baseDist = layoutId === '108' ? 9.7 : layoutId === '98' ? 8.95 : 8.1;
      // 取景半宽要覆盖键盘本体之外的右侧偏置：boardGroup 右移 0.24、
      // 分体皮肤右半块外扩 0.14、桌垫左右外扩约 0.30。旧值只按键盘本体估算，
      // 窄窗口/放大时右侧键盘与桌垫会被裁出画面。
      const rightBias = 0.55;
      const reqHalfW =
        (layoutId === '108' ? 1.98 : layoutId === '98' ? 1.79 : 1.56) +
        rightBias +
        tabletPad * 0.12;
      const tanHalfFov = Math.tan((this.camera.fov * Math.PI) / 360);
      const aspectFitDist = reqHalfW / (tanHalfFov * Math.max(0.55, this.camera.aspect));
      // 放大（settings.scale / OBS scale）只能拉近基础机位，必须保留
      // aspectFitDist 作为下限，否则放大会把「保证键盘完整」的取景一起缩小。
      const dist = Math.max(
        baseDist / Math.max(0.25, this.renderScale),
        aspectFitDist,
      );
      // While the cat stands up to dance it is much taller: raise the framing with it.
      const stand = this.danceStand;
      const anchorX = this.camAnchor.x;
      const anchorY = this.camAnchor.y + 0.9 * stand;
      const anchorZ = this.camAnchor.z + 0.3 * stand;
      const danceDist = dist * (1 + 0.2 * stand);
      this.camera.position.set(
        anchorX + Math.sin(effAz) * Math.cos(el) * danceDist,
        anchorY + Math.sin(el) * danceDist,
        anchorZ + Math.cos(effAz) * Math.cos(el) * danceDist,
      );
      this.camera.lookAt(anchorX, anchorY, anchorZ);
      // Extend the image on the left for the Magic Trackpad without moving the viewpoint.
      // Preserve desktopStage's extended right-hand frustum whenever a handover stage is open.
      if (!this.desktopStage?.geometry) {
        if (padVisible) {
          const aspect = this.camera.aspect;
          const margin = 0.20 / reqHalfW;
          this.camera.setViewOffset(
            aspect,
            1,
            -aspect * margin,
            -margin / 2,
            aspect * (1 + margin),
            1 + margin,
          );
        } else if (this.camera.view?.enabled) {
          this.camera.clearViewOffset();
        }
      }
    }

    // 1.5) "老吴换班" right-to-left 3D cast handover film playback
    if (this.film) {
      const film = this.film;
      const previousFilmTime = film.player.currentTime;
      const state = film.player.poll((this.gameActive && this.fpsCap !== 60) || this.fpsCap === 30 ? 30 : 50);
      const filmTime = film.player.currentTime;
      if (this.handoverInterrupted()) {
        this.cancelHandover();
      } else if (state === 'failed' || !this.matchesCastView()) {
        this.finishCastHandover(false);
      } else if (state === 'ended') {
        // The recorded call has its own release envelope, which continues
        // briefly as the live cat resumes responding to the keyboard.
        this.finishCastHandover(true);
      } else if (state === 'playing') {
        if (!film.visible) {
          this.resetSeatedRestPose();
          film.visible = true;
          this.setSeatedCatVisible(false);
          film.player.mesh.visible = true;
        }
        this.desk.update(dt, this.leftMouseDown, this.rightMouseDown, this.sDeskHop.step(0, dt), 0, false);
        this.catShadow.visible = false;
        this.updateTransientFx(dt, t);
        catAudio.setPurrIntensity(0);
        catAudio.setDogPetIntensity(0);
        // A contact frame must already have reached the renderer before the call starts.
        if (!film.yowled && previousFilmTime >= castContact && filmTime >= siameseYowl.cueSeconds) {
          film.yowled = true;
          catAudio.playHandoverSquabble('cat', 'cat', 'short');
        }
        return;
      }
    }

    // 1.6) Dog-only 3D shift change (trot off / trot in + 汪汪). Unlike the
    //       pre-rendered cat film, the live 3D dog keeps rendering so it can
    //       walk, wag and sniff; the offset is applied to catRoot below.
    if (this.dogFilm) this.tickDogHandover(t, dt);

    // 2) Emotional state machine (including doze, yawn, stretch, groom, knead + scruff, boop, chin scratch, tail poke!)
    this.strokes = this.strokes.filter((s) => t - s < 1.0);
    const cps = this.strokes.length;
    this.excite += (Math.min(1, cps / 7.5) - this.excite) * approach(7.5, dt);

    // Keep Edge-Peek docked during password privacy mode so the cat simply closes its eyes in place instead of jumping out to cover them.
    const previewWanted = this.peekPreviewEdge !== 'none';
    const scruffWanted = !this.privacyMode && !previewWanted && (this.isDragging || t < this.scruffDemoUntil);
    const peekWanted = previewWanted || (this.peekEdge !== 'none' && !scruffWanted);
    const peekGoal = previewWanted ? 0.90 : peekWanted ? 1.0 : 0.0;
    this.peekAmt = clamp(this.sPeek.step(peekGoal, dt), 0, 1.06);
    const peek = clamp(this.peekAmt, 0, 1);
    const peekHoverWanted =
      (peekWanted && !this.privacyMode && (this.peekHoveredNow || this.petting || t < this.chinUntil)) || previewWanted
        ? 1
        : 0;
    this.peekHover = clamp(this.sPeekHover.step(peekHoverWanted, dt), 0, 1);
    if (!this.isDragging && this.scruffDemoUntil > 0 && t >= this.scruffDemoUntil) {
      this.scruffDemoUntil = -100;
      if (this.scruffAmt > 0.25) {
        this.onScruffLand();
      }
    }
    this.scruffAmt = clamp(this.sScruff.step(scruffWanted ? 1 : 0, dt), 0, 1.12);
    const scruff = clamp(this.scruffAmt, 0, 1);
    const targetScruffSwing = scruffWanted
      ? clamp(-this.scruffDragVelX * 1.05 + Math.sin(t * 3.9) * (t < this.scruffDemoUntil ? 1.05 : 0.44), -2.0, 2.0)
      : 0;
    this.scruffSwing = clamp(this.sScruffSwing.step(targetScruffSwing, dt), -2.2, 2.2);
    this.scruffDragVelX *= Math.exp(-5.5 * dt);

    // Scruff-shake dizzy state (spinning spiral eyes + drunken sway + orbiting golden stars + recovery head-shake!)
    const dizzyActive = !this.privacyMode && t < this.dizzyUntil;
    this.dizzyAmt += ((dizzyActive ? 1 : 0) - this.dizzyAmt) * approach(dizzyActive ? 14 : 5.5, dt);
    if (this.dizzyAmt < 0.004 && !dizzyActive) this.dizzyAmt = 0;
    const dizzy = clamp(this.dizzyAmt, 0, 1);
    if (dizzy > 0.004) {
      this.dizzyPhase = (this.dizzyPhase + dt * (7.2 + dizzy * 3.6 + Math.abs(this.scruffSwing) * 2.1)) % (Math.PI * 2);
      this.dizzyWobblePhase = (this.dizzyWobblePhase + dt * 4.4) % (Math.PI * 2);
      this.dizzyStarPhase = (this.dizzyStarPhase + dt * 3.4) % (Math.PI * 2);
    }

    // Nose Boop cross-eyed recoil + tiny sneeze burst
    const boopActive = !this.privacyMode && !scruffWanted && t < this.boopUntil;
    const boopElapsed = boopActive ? t - this.boopStartAt : -1;
    this.boopAmt += ((boopActive ? 1 : 0) - this.boopAmt) * approach(boopActive ? 18 : 8, dt);
    if (this.boopAmt < 0.004 && !boopActive) this.boopAmt = 0;
    this.boopCrossEye =
      boopActive && boopElapsed >= 0 && boopElapsed < 1.62
        ? Math.sin(Math.min(1, boopElapsed / 0.08) * (Math.PI * 0.5)) * (1 - Math.max(0, (boopElapsed - 1.18) / 0.44))
        : 0;
    if (boopActive && boopElapsed >= 0.42 && !this.boopSneezeFired) {
      this.boopSneezeFired = true;
      this.sSquash.kick(0.85);
      this.sPitch.kick(1.2);
      this.headMount.updateMatrixWorld(false);
      for (const s of [-1, 0, 1] as const) {
        const spPos = this.tmpFxPos.set(s * 0.08, -0.05, 0.56).applyMatrix4(this.headMount.matrixWorld).clone();
        this.spawnFx(
          'sneeze',
          spPos,
          new THREE.Vector3(s * 0.45, -0.10 + Math.random() * 0.12, 0.42),
          0.16 - Math.abs(s) * 0.03,
          0.38,
        );
      }
    }
    this.boopShake =
      boopActive && boopElapsed >= 0.42 && boopElapsed < 0.84
        ? Math.sin((boopElapsed - 0.42) * 44) * 0.20 * (1 - (boopElapsed - 0.42) / 0.42)
        : 0;

    // Chin scratch bliss + rising warm hearts
    const chinActive = !this.privacyMode && !this.isCross && !scruffWanted && !boopActive && t < this.chinUntil;
    this.chinAmt += ((chinActive ? 1 : 0) - this.chinAmt) * approach(10, dt);
    if (this.chinAmt < 0.004 && !chinActive) this.chinAmt = 0;
    if (chinActive && this.chinAmt > 0.42 && t >= this.nextHeartAt) {
      this.nextHeartAt = t + 0.44 + Math.random() * 0.24;
      this.headMount.updateMatrixWorld(false);
      const side = Math.random() < 0.5 ? -1 : 1;
      const hPos = this.tmpFxPos
        .set(side * (0.42 + Math.random() * 0.14), 0.06 + Math.random() * 0.12, 0.26)
        .applyMatrix4(this.headMount.matrixWorld)
        .clone();
      this.spawnFx('heart', hPos, new THREE.Vector3(side * 0.08, 0.44, 0.02), 0.22, 1.45);
    }

    // Tail poke recoil + suspicious side glance + synced "老吴~" angry yowl mouth envelope
    this.tailRecoil = clamp(this.sTailRecoil.step(0, dt), 0, 1.2);
    const tailGlanceNow = !this.privacyMode && !this.isCross && !scruffWanted && t < this.tailGlanceUntil;
    this.tailGlanceAmt += ((tailGlanceNow ? 1 : 0) - this.tailGlanceAmt) * approach(12, dt);
    if (this.tailGlanceAmt < 0.004 && !tailGlanceNow) this.tailGlanceAmt = 0;
    const tailYowlSample =
      !this.privacyMode && !scruffWanted && !boopActive && !dizzyActive
        ? sampleTailYowlMouth(t - this.tailYowlStartAt)
        : { open: 0, width: 1 };
    this.tailYowlAmt += (tailYowlSample.open - this.tailYowlAmt) * approach(38, dt);
    if (this.tailYowlAmt < 0.004 && tailYowlSample.open <= 0) this.tailYowlAmt = 0;
    this.tailYowlWidth += (tailYowlSample.width - this.tailYowlWidth) * approach(28, dt);

    // Interactive "喂猫条" (Churu squeeze-tube treat) state machine
    this.updateTreatState3D(dt, t);

    const sleepAfterSec = this.embedded ? 20 : 28;
    const idleSec = t - this.lastInput;
    const blockingSleep =
      scruffWanted ||
      dizzyActive ||
      peekWanted ||
      boopActive ||
      chinActive ||
      this.treatActive ||
      this.petting ||
      (this.desk.pad.enabled && this.desk.pad.points.length > 0) ||
      (this.idleAct !== null && ['doze', 'yawn', 'stretch', 'groom', 'knead'].includes(this.idleAct.kind));
    if (!this.asleep && !this.privacyMode && !this.stablePreview && !blockingSleep && idleSec > sleepAfterSec) {
      this.asleep = true;
      this.isCross = false;
      this.idleAct = null;
      this.nextZ = t + 0.9;
    }
    const wantSleep = this.asleep && !this.privacyMode && !scruffWanted && !dizzyActive ? 1 : 0;
    this.sleepAmt += (wantSleep - this.sleepAmt) * approach(wantSleep ? 1.5 : 6.5, dt);
    if (this.sleepAmt < 0.002 && !wantSleep) this.sleepAmt = 0;

    this.privacyClose += ((this.privacyMode ? 1 : 0) - this.privacyClose) * approach(14, dt);

    if (this.petting && t > this.petUntil) {
      this.petting = false;
      if (this.hadHeartyPet) {
        this.petEndedAt = t;
      }
    }
    const petActive = this.petting && !this.privacyMode && !this.isCross && !scruffWanted && !boopActive && !dizzyActive;

    // Curious trigger from swift cursor sweep
    this.pointerSamples = this.pointerSamples.filter((s) => t - s.t <= 0.22);
    const pointerSpeed = this.pointerSamples.reduce((a, s) => a + s.dist, 0) / 0.22;
    const canCurious =
      !this.asleep && !this.privacyMode && !this.isCross && !scruffWanted && !boopActive && !dizzyActive && !chinActive && t - this.lastKey > 0.9;
    if (canCurious && this.pointerSamples.length >= 4 && pointerSpeed > 0.92) {
      this.curiousUntil = Math.max(this.curiousUntil, t + 2.2);
    }
    const curiousNow =
      !this.asleep &&
      !this.privacyMode &&
      !this.isCross &&
      !scruffWanted &&
      !boopActive &&
      !dizzyActive &&
      (t < this.curiousUntil || (this.treatActive && (this.treatPhase === 'tracking' || this.treatPhase === 'approach')));
    const curious = clamp(this.sCurious.step(curiousNow ? 1 : 0, dt), 0, 1);

    // Grumpy annoyance state
    if (!this.privacyMode && !this.asleep && !scruffWanted) {
      if (cps > 8.5) {
        this.pokeAnnoy((cps - 8.5) * 0.055 * dt);
      } else if (this.isCross && t - this.lastKey < 0.9 && cps >= 4) {
        this.lastPoke = t;
      }
      if (t - this.lastPoke > 2.2) {
        this.annoy = Math.max(0, this.annoy - 0.15 * dt);
      }
      if (!this.isCross && this.annoy >= 0.62) {
        this.isCross = true;
        this.crossSince = t;
        this.crossHuffDir = this.cursorNdc.x >= 0 ? -1 : 1;
        this.thumpPhase = 0;
        this.curiousUntil = -100;
        this.idleAct = null;
      } else if (this.isCross && this.annoy < 0.26 && t - this.crossSince > 3.2) {
        this.isCross = false;
      }
    } else {
      this.isCross = false;
      this.annoy = Math.max(0, this.annoy - 0.35 * dt);
    }
    const cross = clamp(this.sCross.step(this.isCross ? 1 : 0, dt), 0, 1);

    // Calm idle fidgets & feline life vignettes (doze, yawn, stretch, groom, knead!)
    if (this.idleAct && t > this.idleAct.t0 + this.idleAct.dur) this.idleAct = null;
    if (
      !this.idleAct &&
      !this.asleep &&
      !this.privacyMode &&
      !scruffWanted &&
      !peekWanted &&
      !boopActive &&
      !dizzyActive &&
      !chinActive &&
      !petActive &&
      !this.treatActive &&
      !this.isCross &&
      !curiousNow &&
      !this.stablePreview
    ) {
      const hour = new Date().getHours();
      const isLateNight = hour >= 23 || hour < 5;
      const dozeStartSec = this.embedded ? 13.5 : isLateNight ? 16.0 : 20.5;
      const yawnStartSec = this.embedded ? 10.0 : isLateNight ? 11.5 : 14.5;

      if (this.hadHeartyPet && t - this.petEndedAt > 1.2 && t - this.petEndedAt < 6.0) {
        this.hadHeartyPet = false;
        this.kneadPhase = 0;
        // Dogs wag happily after a hearty pet instead of kneading biscuits.
        this.idleAct =
          this.morphology === 'dog'
            ? { kind: 'tail', t0: t, dur: 1.4, side: 1 }
            : { kind: 'knead', t0: t, dur: 3.8, side: 1 };
        this.nextIdleAct = t + 5.6;
      } else if (!this.dozeDoneThisIdle && idleSec > dozeStartSec && idleSec < sleepAfterSec - 1.5) {
        this.dozeDoneThisIdle = true;
        this.dozeJoltFired = false;
        this.idleAct = { kind: 'doze', t0: t, dur: 3.5, side: Math.random() < 0.5 ? -1 : 1 };
        this.nextIdleAct = t + 4.8;
      } else if (!this.yawnDoneThisIdle && idleSec > yawnStartSec && idleSec < dozeStartSec) {
        this.yawnDoneThisIdle = true;
        this.idleAct = { kind: 'yawn', t0: t, dur: 2.5, side: Math.random() < 0.5 ? -1 : 1 };
        this.nextIdleAct = t + 4.2;
      } else if (this.deskPropsOn.cup && this.drinkStart < 0 && t >= this.nextDrinkAt && idleSec > 2.6) {
        // 猫偶尔低头去喝一口杯子里的水
        this.drinkStart = t;
        this.drinkSide = this.deskProps3d.cupAnchor(this.tmpV1).x >= this.homePos.x ? 1 : -1;
        this.drinkSipFired = false;
        this.nextDrinkAt = t + 55 + Math.random() * 75;
        this.nextIdleAct = t + 5.2;
        this.idleAct = null;
      } else if (t >= this.nextIdleAct && idleSec > 2.6) {
        const pool: IdleAct3D['kind'][] =
          idleSec > 7.5
            ? this.morphology === 'dog'
              ? // Dogs don't knead biscuits or lick-paw wash their face.
                ['tilt', 'ear', 'slowBlink', 'look', 'tail', 'tail', 'stretch', 'yawn']
              : ['tilt', 'ear', 'slowBlink', 'look', 'tail', 'groom', 'groom', 'stretch', 'knead', 'yawn']
            : ['tilt', 'tilt', 'ear', 'slowBlink', 'look', 'tail'];
        const kind = pool[Math.floor(Math.random() * pool.length)];
        const durMap: Record<IdleAct3D['kind'], number> = {
          tilt: 1.9,
          ear: 0.46,
          slowBlink: 1.45,
          look: 2.1,
          tail: 1.1,
          doze: 3.5,
          yawn: 2.5,
          stretch: 2.7,
          groom: 3.4,
          knead: 3.8,
        };
        this.dozeJoltFired = false;
        this.groomSparkleFired = false;
        this.kneadPhase = 0;
        this.idleAct = { kind, t0: t, dur: durMap[kind], side: Math.random() < 0.5 ? -1 : 1 };
        this.nextIdleAct = t + durMap[kind] + 3.2 + Math.random() * 4.2;
      }
    }
    const act = this.idleAct;
    const actU = act ? clamp((t - act.t0) / act.dur, 0, 1) : 0;
    const actEnv = act ? smoothstep(0, 0.25, actU) * (1 - smoothstep(0.7, 1, actU)) : 0;

    // Vignette continuous envelopes
    let targetDozeLid = 0;
    let targetDozeNod = 0;
    let targetYawn = 0;
    let targetStretch = 0;
    let targetGroom = 0;
    let targetGroomLick = 0;
    let targetEarPressL = 0;
    let targetEarPressR = 0;
    let targetKnead = 0;
    let groomPitch = 0;
    let groomRoll = 0;
    let dozeRoll = 0;

    if (act && act.kind === 'doze') {
      if (actU < 0.54) {
        const p = actU / 0.54;
        const dipWave = p < 0.42 ? Math.sin((p / 0.42) * Math.PI) * 0.45 : smoothstep(0.38, 1.0, p);
        targetDozeLid = Math.min(0.86, 0.25 + dipWave * 0.65);
        targetDozeNod = dipWave;
        dozeRoll = act.side * 0.14 * dipWave;
      } else {
        if (!this.dozeJoltFired) {
          this.dozeJoltFired = true;
          this.sSquash.kick(-0.62);
          this.sPitch.kick(-1.55);
          this.sEars.kick(2.4);
        }
        const post = (actU - 0.54) / 0.46;
        targetDozeLid = post > 0.72 ? Math.sin(((post - 0.72) / 0.28) * Math.PI) * 0.75 : 0;
        targetDozeNod = -0.18 * (1 - smoothstep(0, 0.35, post));
        dozeRoll = -act.side * 0.12 * Math.sin(Math.min(1, post / 0.55) * Math.PI);
      }
    } else if (act && act.kind === 'yawn') {
      targetYawn = smoothstep(0.06, 0.34, actU) * (1 - smoothstep(0.68, 0.94, actU));
      if (actU > 0.82 && actU < 0.96) {
        dozeRoll = Math.sin((actU - 0.82) * 58) * 0.09 * (1 - (actU - 0.82) / 0.14);
      }
    } else if (act && act.kind === 'stretch') {
      targetStretch = smoothstep(0.06, 0.28, actU) * (1 - smoothstep(0.74, 0.96, actU));
    } else if (act && act.kind === 'groom') {
      targetGroom = smoothstep(0.0, 0.14, actU) * (1 - smoothstep(0.86, 1.0, actU));
      if (actU >= 0.12 && actU < 0.44) {
        const lp = ((actU - 0.12) / 0.32) * 2;
        const beat = Math.sin((lp % 1) * Math.PI);
        targetGroomLick = beat;
        groomPitch = 0.16 * beat;
        groomRoll = act.side * 0.14;
      } else if (actU >= 0.44 && actU < 0.84) {
        const wp = ((actU - 0.44) / 0.40) * 2;
        const frac = wp % 1;
        const earContact = Math.sin(smoothstep(0.18, 0.78, frac) * Math.PI);
        if (act.side < 0) targetEarPressL = earContact;
        else targetEarPressR = earContact;
        groomRoll = act.side * (-0.12 + Math.sin(frac * Math.PI) * 0.18);
      } else if (actU >= 0.84 && !this.groomSparkleFired) {
        this.groomSparkleFired = true;
        this.headMount.updateMatrixWorld(false);
        for (const k of [0, 1]) {
          const sPos = this.tmpFxPos
            .set(act.side * (0.44 + k * 0.14), 0.16 - k * 0.16, 0.32)
            .applyMatrix4(this.headMount.matrixWorld)
            .clone();
          this.spawnFx('sparkle', sPos, new THREE.Vector3(act.side * 0.12, 0.26, 0.04), 0.22 - k * 0.04, 0.65);
        }
      }
    } else if (act && act.kind === 'knead') {
      targetKnead = smoothstep(0.0, 0.14, actU) * (1 - smoothstep(0.84, 1.0, actU));
      this.kneadPhase += dt * 4.4;
    }

    this.dozeLidClose += (targetDozeLid - this.dozeLidClose) * approach(12, dt);
    this.dozeNod += (targetDozeNod - this.dozeNod) * approach(9, dt);
    this.yawnAmt += (targetYawn - this.yawnAmt) * approach(12, dt);
    this.stretchAmt += (targetStretch - this.stretchAmt) * approach(8, dt);
    this.groomAmt += (targetGroom - this.groomAmt) * approach(12, dt);
    this.groomLickAmt += (targetGroomLick - this.groomLickAmt) * approach(18, dt);
    this.groomEarPressL += (targetEarPressL - this.groomEarPressL) * approach(16, dt);
    this.groomEarPressR += (targetEarPressR - this.groomEarPressR) * approach(16, dt);
    this.kneadAmt += (targetKnead - this.kneadAmt) * approach(9, dt);

    const anyCozySquint =
      (petActive || this.chinAmt > 0.25 || this.kneadAmt > 0.30) &&
      !this.privacyMode &&
      !this.isCross &&
      !scruffWanted &&
      !boopActive;
    this.squintAmt += ((anyCozySquint ? 1 : 0) - this.squintAmt) * approach(boopActive ? 32 : 12, dt);

    // 3) Keyboard & cordless mouse / drawing tablet update (smoothly slides away & hides in Edge Peek Mode!)
    const mousing = this.isMousing();
    const deskHopY = this.sDeskHop.step(0, dt);
    if (this.privacyClose > 0.01 || this.privacyMode) {
      this.desk.syncPrivacyLabel(this.currentSkin?.id === 'dafeiyu');
    }
    this.desk.update(dt, this.leftMouseDown, this.rightMouseDown, deskHopY, this.privacyClose, mousing);
    this.updateDeskScene(dt);
    this.desk.deskGroup.position.y = -peek * 1.65;
    this.desk.deskGroup.visible = peek < 0.85;
    this.catShadow.visible = this.chromaKeyBg === null && peek < 0.35;

    // 4) Spine lean, hunch, squash & breathing on continuous one-piece body (+ scruff lift & pendulum!)
    const typingActive = t - this.lastKey < 0.65 || this.paws.L.down || this.paws.R.down;
    const striking =
      this.paws.L.down && (!this.paws.R.down || this.paws.L.t0 >= this.paws.R.t0)
        ? this.paws.L
        : this.paws.R.down
          ? this.paws.R
          : null;

    const peekCalm = 1 - peek;
    const gamepadHolding =
      this.desk.isGamepadActive() && !this.asleep && !this.privacyMode && scruff < 0.12 && peek < 0.25;
    let targetShift = 0;
    if (scruff > 0.08) targetShift = -this.scruffSwing * 0.19 * scruff;
    else if (peekWanted) targetShift = 0;
    else if (gamepadHolding) targetShift = clamp(this.gpStickX * 0.15, -0.18, 0.18);
    else if (mousing) targetShift = -0.24;
    else if (striking && striking.keyId) {
      const kt = this.desk.keyTopWorld(striking.keyId, this.tmpV1);
      targetShift = clamp((kt.x - 0.14) * 0.15, -0.22, 0.22);
    } else if (this.tailTap.reach > 0.1) {
      targetShift = 0.08 * this.tailTap.reach;
    } else if (this.kneadAmt > 0.05) {
      targetShift = Math.sin(this.kneadPhase) * 0.06 * this.kneadAmt;
    }

    const targetHunch = scruff > 0.1
      ? -0.04 * scruff
      : peekWanted
        ? 0
        : gamepadHolding
          ? 0.08 + 0.07 * this.excite
          : typingActive
            ? 0.09 + 0.08 * this.excite
            : curious * 0.07 + this.stretchAmt * 0.16 + this.kneadAmt * 0.06 + (petActive ? -0.05 : 0);
    const targetSquash =
      (this.sleepAmt * 0.20 +
        (petActive ? 0.06 : 0) +
        this.dozeNod * 0.07 -
        curious * 0.04 -
        this.yawnAmt * 0.06 -
        this.stretchAmt * 0.12 -
        scruff * 0.07) *
        peekCalm +
      (petActive ? 0.025 * peek : 0) +
      Math.sin(t * 2.0) * 0.014;

    // Suppress lateral spine-lean (e.g. mousing -0.24) during sideways ±1.28 rad Edge-Peek so it NEVER
    // rotates into an asymmetric ±29px vertical head shift that strands one paw and buries the other!
    this.bend.x = this.sShift.step(targetShift * peekCalm, dt) * peekCalm;
    this.bend.z = this.sHunch.step(targetHunch * peekCalm, dt) * peekCalm;
    this.bend.squash = this.sSquash.step(targetSquash, dt);
    this.bend.bellySwell =
      (this.sleepAmt * 0.095 - scruff * 0.16 - this.stretchAmt * 0.05) * peekCalm;

    // Basketball dance: the standing cat follows the captured dribbling routine (hips / lean / turn).
    const dance = this.updateBasketballDance(dt);
    const danceBlend = dance ? this.danceBlend * peekCalm : 0;
    if (dance && danceBlend > 0.001) {
      this.lastInput = t;
      this.bend.x += clamp(dance.lean * 1.6, -0.28, 0.28) * danceBlend;
      this.bend.squash += this.danceSquash * danceBlend;
      // Refresh the matrices: the stance below leans on world->root conversions for the legs and paws.
      this.catRoot.updateMatrixWorld();
    }

    // Lift gently within top frustum headroom & true scruff-pivoted pendulum-swing when scruffed, OR dock head-only flush against screen edge when peeking!
    const baseRotZ = clamp(scruff * this.scruffSwing * 0.21, -0.38, 0.38);
    const baseRootX = this.homePos.x + Math.sin(baseRotZ) * 1.32;
    const baseRootY = this.homePos.y + scruff * 0.08 + (1 - Math.cos(baseRotZ)) * 0.55;
    const baseRootZ = this.homePos.z;

    const peekEdgeSign = this.peekVisualEdge === 'left' ? -1 : 1;
    const peekInwardDir = -peekEdgeSign;
    const peekHeadY = this.camAnchor.y + 0.08;
    const peekZPlane = this.homePos.z + 0.35;

    if (peek > 0.004) {
      this.camera.updateMatrixWorld(false);
      // Use true scaled head height (`HEAD_CY * catRoot.scale.y`) and exact perspective frustum edge X at `(peekHeadY, peekZPlane)`!
      const hWorld = HEAD_CY * this.catRoot.scale.y;
      const extraPop = this.peekHover * 0.12;
      const headBorderX = this.frustumEdgeX(peekEdgeSign, peekHeadY, peekZPlane);
      const goalRotZ = peekEdgeSign * 1.28;
      const wantHeadX = headBorderX + peekInwardDir * (0.34 + extraPop);

      const goalRootX = wantHeadX + Math.sin(goalRotZ) * hWorld;
      const goalRootY = peekHeadY - Math.cos(goalRotZ) * hWorld;
      this.catRoot.position.set(
        mix(baseRootX, goalRootX, peek),
        mix(baseRootY, goalRootY, peek),
        mix(baseRootZ, peekZPlane, peek),
      );
      this.catRoot.rotation.z = mix(baseRotZ, goalRotZ, peek);
      this.catRoot.updateMatrixWorld(true);
    } else {
      this.catRoot.position.set(baseRootX, baseRootY, baseRootZ);
      this.catRoot.rotation.z = baseRotZ;
    }
    const danceYaw = this.sDanceYaw.x * (dance ? danceBlend : 1);
    if (dance && danceBlend > 0.001) this.applyDanceStance(dance, this.danceStand * danceBlend);
    if (Math.abs(danceYaw) > 0.0005) {
      this.catRoot.rotation.y = danceYaw;
    }
    if (dance || Math.abs(danceYaw) > 0.0005) this.catRoot.updateMatrixWorld();
    if (this.dogFilm) {
      // The frozen resident-dog ghost stays pinned to the seat pose (pre-offset
      // base transform), then follows its own fight / launch trajectory.
      const ghost = this.dogGhost;
      if (ghost) {
        ghost.position.copy(this.catRoot.position);
        ghost.quaternion.copy(this.catRoot.quaternion);
        ghost.scale.copy(this.catRoot.scale);
        ghost.position.x += this.dogGhostX;
        ghost.position.y += this.dogGhostY;
        ghost.rotateY(this.dogGhostYaw);
        ghost.rotateZ(this.dogGhostTilt);
        ghost.visible = this.dogGhostX > -3.5;
        ghost.updateMatrixWorld(true);
      }
      this.catRoot.position.x += this.dogFilmOffset.x;
      this.catRoot.position.y += this.dogFilmOffset.y;
      this.catRoot.rotation.y += this.dogFilmYaw;
      this.catRoot.rotation.z += this.dogFilmTilt;
      // Tail / arms / paws are attached in later sections via catRoot.matrixWorld.
      this.catRoot.updateMatrixWorld(true);
    }
    const scruffSwingClamped = clamp(this.scruffSwing, -1.6, 1.6);
    for (const hp of this.hindPaws) {
      hp.mesh.visible = peek < 0.30;
      hp.mesh.position.set(
        hp.baseX * (1 - scruff * 0.28) + scruff * scruffSwingClamped * 0.04,
        hp.baseY - scruff * 0.10 + Math.abs(scruffSwingClamped) * scruff * 0.015,
        hp.baseZ * (this.morphology === 'dog' ? 1 : this.legLengthScale) + scruff * 0.05,
      );
      hp.mesh.rotation.x = scruff * 0.45;
      hp.mesh.rotation.z = scruff * scruffSwingClamped * 0.14;
      const outfitOn = this.outfitFullBodyOn && hp.mesh.visible;
      if (hp.outfitCuff) {
        hp.outfitCuff.visible = outfitOn;
        hp.outfitCuff.scale.setScalar(1);
      }
      this.setOutfitLimbVisible(hp.outfitPants, outfitOn);
      if (hp.outfitPants && outfitOn) {
        const hipX = hp.baseX * (1 - scruff * 0.18);
        const hipY = 0.54 - scruff * 0.04;
        const hipZ = hp.baseZ * 0.78 + scruff * 0.03;
        const foot = hp.mesh.position;
        hp.outfitPants.update(
          (u, out) => {
            out.set(mix(hipX, foot.x, u), mix(hipY, foot.y + 0.03, u), mix(hipZ, foot.z, u));
          },
          (u) => mix(0.175, 0.125, u),
        );
      }
    }
    if (dance && danceBlend > 0.001) this.updateDanceLegs(dance, this.danceStand * danceBlend);

    // 5) Head pose & silky eye tracking (eye-centered radial vector in 'window' mode so tiny
    //    scaled cats point accurately toward faraway cursors without pinning to a 45° corner,
    //    and per-monitor screen-center basis in 'screen' mode with smooth local eye-contact blend!)
    const eyeDx = (this.lastCursorRelX - 0.49) * 2;
    const eyeDy = (0.37 - this.lastCursorRelY) * 2;
    const eyeDist = Math.hypot(eyeDx, eyeDy);
    const radialScale = eyeDist > 1e-4 ? Math.tanh(eyeDist * 1.15) / eyeDist : 0;
    const localGx = eyeDx * radialScale;
    const localGy = eyeDy * radialScale;
    let gx = localGx;
    let gy = localGy;
    if (this.eyeGazeMode === 'screen' && this.hasGlobalScreenCursor && !this.embedded) {
      if (this.screenGazeAnchor) {
        const anchored = computeAnchoredScreenGaze(
          this.lastMouseNX,
          this.lastMouseNY,
          this.screenGazeAnchor,
        );
        gx = anchored.gx;
        gy = anchored.gyUp;
      } else {
        const screenDx = clamp((this.lastMouseNX - 0.5) * 2, -1, 1);
        // 3D gaze +Y is UP, whereas lastMouseNY is Y-down (0 = top edge, 1 = bottom edge)
        const screenDyUp = clamp((0.5 - this.lastMouseNY) * 2, -1, 1);
        const screenGx = Math.tanh(screenDx * 1.15);
        // Keep upward gaze gentle so working near the top of the screen never looks like rolling eyes back
        const screenGy = Math.tanh(screenDyUp * (screenDyUp > 0 ? 0.82 : 1.05));
        const localDist = Math.hypot(this.lastCursorRelX - 0.49, this.lastCursorRelY - 0.37);
        const localBlend = this.cursorOverCat ? 1 : 1 - smoothstep(0.38, 0.82, localDist);
        gx = mix(screenGx, localGx, localBlend);
        gy = mix(screenGy, localGy, localBlend);
      }
    }
    const lookCursor = t - this.cursorActiveAt < 2.5;

    let targetYaw = 0;
    let targetPitch = -0.03;
    let targetRoll = 0;
    let targetGazeX = 0;
    let targetGazeY = 0;

    if (this.privacyMode) {
      // Gentle shy head tilt while covering eyes with paws, or calm symmetric closed-eye dip while Edge-Peeking!
      targetPitch = mix(0.09, 0.05, peek);
      targetRoll = 0.05 * peekCalm;
    } else if (this.treatActive && this.treatPhase !== 'idle') {
      const dx = this.treatPos.x - this.treatMouthWorld.x;
      const dy = this.treatPos.y - this.treatMouthWorld.y;
      const lookX = Math.tanh(dx * 1.35);
      const lookY = Math.tanh(dy * 1.45);
      if (this.treatPhase === 'licking') {
        const bob = Math.sin(this.treatLickPhase) * 0.068;
        targetYaw = clamp(lookX * 0.16, -0.22, 0.22);
        targetPitch = 0.06 + bob;
        targetRoll = Math.sin(this.treatLickPhase * 0.5) * 0.09;
        targetGazeX = clamp(lookX * 0.6, -0.6, 0.6);
        targetGazeY = -0.35;
      } else if (this.treatPhase === 'afterglow') {
        targetYaw = Math.sin(this.treatLickPhase * 0.5) * 0.11;
        targetPitch = -0.05;
        targetRoll = Math.sin(this.treatLickPhase * 0.45) * 0.12;
        targetGazeX = 0;
        targetGazeY = 0;
      } else {
        targetYaw = clamp(lookX * 0.34, -0.38, 0.38);
        targetPitch = clamp(-0.04 - lookY * 0.22, -0.28, 0.20);
        targetRoll = clamp(lookX * 0.16, -0.20, 0.20);
        targetGazeX = clamp(lookX * 1.02, -1, 1);
        targetGazeY = clamp(lookY * 0.95, -1, 1);
      }
    } else if (this.asleep) {
      targetPitch = 0.16;
      targetRoll = 0.08;
    } else if (scruff > 0.15) {
      targetPitch = -0.08;
      targetRoll = -this.scruffSwing * 0.10 * scruff;
      targetGazeX = clamp(this.scruffSwing * 0.45, -0.75, 0.75);
      targetGazeY = 0.15;
    } else if (this.chinAmt > 0.2) {
      this.rub += dt * 3.6;
      targetPitch = -0.22 * this.chinAmt;
      targetRoll = Math.sin(this.rub) * 0.11 * this.chinAmt;
    } else if (petActive) {
      this.rub += dt * 4.5;
      targetYaw = this.petX * 0.16;
      targetPitch = -0.10;
      targetRoll = Math.sin(this.rub) * 0.14;
    } else if (gamepadHolding && (this.gpInputLive || t - this.lastGamepadInput < 2.2)) {
      targetYaw = clamp(this.gpStickX * 0.16, -0.20, 0.20);
      targetPitch = 0.05 - this.gpStickY * 0.06;
      targetRoll = clamp(this.gpStickX * 0.11, -0.14, 0.14);
      targetGazeX = clamp(this.gpStickX * 0.62, -0.72, 0.72);
      targetGazeY = clamp(-0.34 + this.gpStickY * 0.22, -0.68, 0.25);
    } else if (lookCursor && (curiousNow || t - this.lastKey > 0.65)) {
      targetYaw = gx * (0.20 + curious * 0.14);
      targetPitch = -0.04 - gy * 0.14;
      targetRoll = gx * (0.05 + curious * 0.13);
      targetGazeX = gx;
      targetGazeY = gy;
    } else if (striking && striking.keyId) {
      const kt = this.desk.keyTopWorld(striking.keyId, this.tmpV1);
      const bias = clamp((kt.x - 0.12) * 0.42, -1, 1);
      targetYaw = bias * 0.18;
      targetPitch = 0.04;
      targetRoll = bias * 0.07;
      targetGazeX = bias * 0.68;
      targetGazeY = -0.52;
    }

    if (act) {
      if (act.kind === 'tilt') targetRoll += act.side * 0.19 * actEnv;
      if (act.kind === 'look') {
        targetYaw += act.side * 0.22 * actEnv;
        targetGazeX = mix(targetGazeX, act.side * 0.85, actEnv);
      }
      if (act.kind === 'doze') {
        targetPitch += this.dozeNod * 0.30;
        targetRoll += dozeRoll;
        if (actU >= 0.54) {
          const post = (actU - 0.54) / 0.46;
          targetGazeX = Math.sin(Math.min(1, post / 0.65) * Math.PI * 2) * 0.78;
          targetGazeY = 0.12;
        }
      }
      if (act.kind === 'yawn') {
        targetPitch -= this.yawnAmt * 0.22;
        targetRoll += dozeRoll;
      }
      if (act.kind === 'stretch') {
        targetPitch -= this.stretchAmt * 0.16;
      }
      if (act.kind === 'groom') {
        targetPitch += groomPitch;
        targetRoll += groomRoll;
      }
      if (act.kind === 'knead') {
        targetPitch += 0.06 * this.kneadAmt;
        targetRoll += Math.sin(this.kneadPhase) * 0.08 * this.kneadAmt;
      }
    }
    if (this.drinkAmt > 0.01) {
      // 朝杯子那边侧头、低头，中间带一点舔水的轻颤
      const side = this.drinkSide;
      const lap = Math.sin((t - this.drinkStart) * 13) * 0.035 * this.drinkAmt;
      targetYaw += side * 0.46 * this.drinkAmt;
      targetPitch += 0.40 * this.drinkAmt + lap;
      targetRoll += side * 0.22 * this.drinkAmt;
      targetGazeX = mix(targetGazeX, side * 0.9, this.drinkAmt);
      targetGazeY = mix(targetGazeY, -0.95, this.drinkAmt);
    } else if (this.snowGazeAmt > 0.02) {
      // 雪天：眼睛跟着一片雪花慢慢往下走
      targetGazeX = mix(targetGazeX, this.snowGazeX, this.snowGazeAmt * 0.85);
      targetGazeY = mix(targetGazeY, this.snowGazeY, this.snowGazeAmt * 0.85);
      targetYaw += this.snowGazeX * 0.14 * this.snowGazeAmt;
    }
    if (this.tailGlanceAmt > 0.05) {
      targetYaw = mix(targetYaw, 0.30, this.tailGlanceAmt * 0.82);
      targetGazeX = mix(targetGazeX, 0.90, this.tailGlanceAmt * 0.85);
      targetGazeY = mix(targetGazeY, -0.32, this.tailGlanceAmt * 0.6);
    }
    if (cross > 0.05) {
      targetYaw = mix(targetYaw, this.crossHuffDir * 0.20, cross * 0.65);
      targetGazeX = mix(targetGazeX, this.crossHuffDir * 0.72, cross * 0.65);
    }
    if (this.tailYowlAmt > 0.02) {
      targetPitch -= this.tailYowlAmt * 0.10;
    }

    const wakeEl = t - this.wakeAt;
    const wakeShake = wakeEl >= 0 && wakeEl < 0.55 ? Math.sin(wakeEl * 36) * 0.20 * (1 - wakeEl / 0.55) : 0;

    const dizzyPost = dizzy * (1 - scruff * 0.55);
    if (dizzyPost > 0.01) {
      targetRoll += Math.sin(this.dizzyWobblePhase) * 0.20 * dizzyPost;
      targetYaw += Math.cos(this.dizzyWobblePhase * 0.5) * 0.14 * dizzyPost;
      targetPitch += (-0.04 + Math.sin(this.dizzyWobblePhase * 2) * 0.05) * dizzyPost;
    }
    const dizzyRem = this.dizzyUntil - t;
    const dizzyRecoveryShake =
      !scruffWanted && dizzy > 0.12 && dizzyRem > 0 && dizzyRem < 0.42
        ? Math.sin((1 - dizzyRem / 0.42) * Math.PI * 6) * 0.24 * (dizzyRem / 0.42)
        : 0;

    this.headRot.pitch = this.sPitch.step(targetPitch, dt);
    this.headRot.yaw = this.sYaw.step(targetYaw, dt);
    this.headRot.roll = this.sRoll.step(targetRoll, dt) + wakeShake + this.boopShake + dizzyRecoveryShake;
    if (dance && danceBlend > 0.001) {
      this.headRot.yaw += clamp(dance.headYaw * 1.3, -0.5, 0.5) * danceBlend;
      this.headRot.pitch += clamp(dance.headPitch * 1.5, -0.3, 0.3) * danceBlend;
    }
    if (this.dogFilm) {
      this.headRot.pitch += this.dogFilmSniff;
      this.headRot.yaw += Math.sin(t * 5.5) * 0.07;
    }

    // Deform one-piece body+head smoothly & sync headMount + optional collar!
    this.deformCatBody();
    this.placeHeadAndCollar();
    if (!this.externalRenderHook || this.privacyMode || this.treatActive) {
      this.updateNameTag3D(dt);
    }

    // Sync 3D yawn & angry "老吴~" feline "ω"-lipped yowl mouth (wide open on "老", pursing into rounded "O" on "吴~").
    // Note: tailYowlAmt NEVER closes the eyes so angry V-eyes stay fierce & wide open.
    const mouthOpen = Math.max(this.yawnAmt, this.tailYowlAmt);
    if (mouthOpen > 0.04) {
      const y = Math.min(1, mouthOpen);
      const isYowl = this.tailYowlAmt > this.yawnAmt;
      if (isYowl) {
        this.yawnGroup.visible = false;
        this.yowlGroup.visible = true;
        const sx = (0.48 + 0.54 * y) * this.tailYowlWidth;
        const sy = 0.16 + 0.86 * y;
        this.yowlGroup.scale.set(sx, sy, 1);
      } else {
        this.yowlGroup.visible = false;
        this.yawnGroup.visible = true;
        this.yawnGroup.scale.set(0.45 + 0.55 * y, 0.14 + 0.86 * y, 1);
      }
      const showRestMouth = this.mouthEnabled && mouthOpen < 0.09;
      this.mouthTube.mesh.visible = showRestMouth;
      this.blepMesh.visible = showRestMouth && this.currentContour.mouthShape === 'blep';
    } else {
      this.yawnGroup.visible = false;
      this.yowlGroup.visible = false;
      this.mouthTube.mesh.visible = this.mouthEnabled;
      this.blepMesh.visible = this.mouthEnabled && this.currentContour.mouthShape === 'blep';
    }
    const treatTongueLick = this.treatPhase === 'licking' ? 0.52 + 0.48 * Math.sin(this.treatLickPhase) : 0;
    const treatAfterglowLip =
      this.treatPhase === 'afterglow' ? Math.max(0, Math.sin(this.treatLickPhase)) * 0.72 : 0;
    const treatTongueEff = Math.max(treatTongueLick * this.treatLickAmt, treatAfterglowLip);
    if (this.groomLickAmt > 0.08 || treatTongueEff > 0.08) {
      this.lickTongueMesh.visible = true;
      const baseZ = this.surfaceZ(0, -0.112) + 0.032;
      if (treatTongueEff >= this.groomLickAmt) {
        const ls = 0.58 + 0.62 * Math.min(1, treatTongueEff);
        const sweepX = this.treatPhase === 'afterglow' ? Math.sin(this.treatLickPhase * 0.5) * 0.036 : 0;
        const dropY = this.treatPhase === 'licking' ? -0.106 - treatTongueLick * 0.034 : -0.106;
        const pokeZ = this.treatPhase === 'licking' ? baseZ + 0.014 + treatTongueLick * 0.022 : baseZ + 0.012;
        this.lickTongueMesh.position.set(sweepX, dropY, pokeZ);
        this.lickTongueMesh.scale.set(0.95 * ls, 1.24 * ls, 1);
      } else {
        const ls = 0.4 + 0.65 * Math.min(1, this.groomLickAmt);
        this.lickTongueMesh.position.set(0, -0.112, baseZ);
        this.lickTongueMesh.scale.set(0.88 * ls, 1.08 * ls, 1);
      }
    } else {
      this.lickTongueMesh.visible = false;
    }
    if (this.noseMesh) {
      const treatSniff =
        this.treatPhase === 'approach'
          ? Math.sin(this.treatSniffPhase) * 0.011
          : this.treatPhase === 'licking'
            ? Math.sin(this.treatLickPhase) * 0.008
            : 0;
      this.noseMesh.position.y =
        this.noseBaseY +
        this.boopCrossEye * 0.018 +
        Math.max(this.yawnAmt, this.tailYowlAmt * 0.85) * 0.014 +
        treatSniff;
    }

    // 5b) Smooth drop-on gaming headset animation + reactive KeyShiba-lime/cyan RGB earcup glow!
    // 套装耳麦激活时让位给主题配色耳麦（不叠戴）
    const hsVal = clamp(this.sHeadset.step(this.headsetOn && !this.outfitMuffsActive ? 1 : 0, dt), 0, 1.18);
    if (hsVal > 0.015) {
      this.headsetGroup.visible = true;
      const settled = Math.min(1, hsVal);
      const dropOffset = (1 - settled) * 0.42;
      const sc = mix(0.84, 1.0, settled) + Math.max(0, hsVal - 1) * 0.14;
      this.headsetGroup.position.set(0, dropOffset, 0);
      this.headsetGroup.scale.setScalar(sc);
      const rgbMix = 0.5 + 0.5 * Math.sin(t * 2.3 + this.excite * 2.0);
      // Smoothly breathe between KeyShiba neon-lime (#d4f53d) and electric gaming cyan (#3df2e8)
      const pulse = 0.88 + 0.12 * Math.sin(t * 5.2) + this.excite * 0.16;
      const r = clamp(mix(0.83, 0.24, rgbMix * 0.58) * pulse, 0, 1);
      const g = clamp(mix(0.96, 0.95, rgbMix * 0.58) * pulse, 0, 1);
      const b = clamp(mix(0.24, 0.92, rgbMix * 0.58) * pulse, 0, 1);
      this.headsetLedMat.color.setRGB(r, g, b);
      const micPulse = 0.78 + 0.22 * Math.sin(t * 3.8);
      this.headsetMicLedMat.color.setRGB(0.22 * micPulse, 0.97 * micPulse, 0.82 * micPulse);
    } else {
      this.headsetGroup.visible = false;
    }

    const gazeX = this.sGazeX.step(targetGazeX, dt);
    const gazeY = this.sGazeY.step(targetGazeY, dt);

    // 6) Compact ears: perk when curious, fold flat sideways into airplane ears when cross, press down when grooming!
    const earTarget =
      0.12 * this.excite * (1 - cross) +
      0.16 * curious +
      0.14 * peek * (0.4 + 0.6 * this.peekHover) * (1 - this.privacyClose) +
      (this.treatActive && (this.treatPhase === 'tracking' || this.treatPhase === 'approach') ? 0.16 : 0) -
      0.20 * this.treatBlissAmt -
      0.34 * this.treatImpatientAmt -
      (petActive ? 0.15 : 0) -
      0.56 * cross -
      0.22 * scruff -
      0.28 * dizzy -
      0.24 * this.yawnAmt -
      0.20 * this.stretchAmt -
      0.10 * this.sleepAmt;
    const earState = this.sEars.step(earTarget, dt);
    const earFlick = act && act.kind === 'ear' ? Math.sin(actU * Math.PI * 2) * 0.22 : 0;
    const isFloppyEar = this.currentContour.earShape === 'floppy';
    for (const e of this.ears) {
      const flick = act && act.kind === 'ear' && act.side === e.s ? earFlick : 0;
      const groomPress = e.s < 0 ? this.groomEarPressL : this.groomEarPressR;
      const airplaneFold = cross * 0.56 + scruff * 0.16 + groomPress * 0.52;
      if (isFloppyEar) {
        // Hanging ears swing gently outward on excitement/wag/curiosity instead of clipping inward into cheeks!
        e.group.rotation.z = -e.s * (e.tilt - airplaneFold * 0.25 - earState * 0.24 + flick * 0.75);
        e.group.rotation.x = -0.02 + cross * 0.08 + curious * 0.06;
        e.group.position.set(
          e.s * (this.earMountX + cross * 0.03),
          this.earMountY - cross * 0.02 - groomPress * 0.02,
          this.earMountZ,
        );
      } else {
        e.group.rotation.z = -e.s * (e.tilt + airplaneFold - earState * 0.28 + flick);
        e.group.rotation.x = -0.06 - cross * 0.14 - this.yawnAmt * 0.16 + curious * 0.10;
        e.group.position.set(
          e.s * (this.earMountX + cross * 0.06 + scruff * 0.02),
          this.earMountY - cross * 0.045 - groomPress * 0.035,
          this.earMountZ,
        );
      }
    }

    // 7) Iconic KeyShiba Eyes: open / curious / scruff wide / boop cross-eye / dizzy spirals / grumpy / happy arcs / petting lazy slits / sleep arcs
    if ((curiousNow || scruffWanted || boopActive || dizzyActive) && t > this.nextBlink - 0.25) this.nextBlink = t + 0.65;
    let blinkClose = 0;
    if (t >= this.nextBlink) {
      const bt = t - this.nextBlink;
      if (bt < 0.14) blinkClose = Math.sin((bt / 0.14) * Math.PI);
      else this.nextBlink = t + 2.8 + Math.random() * 3.8;
    }
    if (act && act.kind === 'slowBlink') {
      blinkClose = Math.max(blinkClose, Math.sin(actU * Math.PI));
    }
    const dozeClose = this.dozeLidClose;
    const yawnClose = Math.min(1, this.yawnAmt * 1.45);
    const stretchClose = Math.min(1, this.stretchAmt * 1.25);
    const groomClose = Math.min(0.85, this.groomAmt * 0.95);

    const forceOpenEye = boopActive || dizzy > 0.05;
    const isSleepOrPrivacy = this.sleepAmt > 0.45 || this.privacyClose > 0.45;
    const isHappyArc =
      !isSleepOrPrivacy &&
      !forceOpenEye &&
      (yawnClose > 0.48 ||
        stretchClose > 0.52 ||
        this.treatBlissAmt > 0.36 ||
        (this.chinAmt > 0.36 && blinkClose < 0.3));
    const isPetSquint = !isSleepOrPrivacy && !forceOpenEye && !isHappyArc && (this.squintAmt > 0.38 || groomClose > 0.48) && blinkClose < 0.3;
    const isBlinkClosed = !isSleepOrPrivacy && !forceOpenEye && !isHappyArc && !isPetSquint && blinkClose > 0.58;
    const showOpenEye = !isSleepOrPrivacy && !isHappyArc && !isPetSquint && !isBlinkClosed;

    const blushFloor = this.currentContour.blushAlways ? 0.38 : 0;
    const blushGoal = Math.max(
      blushFloor,
      this.treatBlissAmt * 0.66,
      this.privacyClose > 0.25
        ? 0.46 * this.privacyClose
        : this.chinAmt > 0.22
          ? 0.58
          : petActive
            ? 0.46
            : dizzy > 0.15
              ? 0.42 * dizzy
              : this.kneadAmt > 0.25
                ? 0.36
                : 0,
    );
    this.blushMat.opacity += (blushGoal - this.blushMat.opacity) * approach(8, dt);
    if (this.blushMat.opacity < 0.004 && blushGoal === 0) this.blushMat.opacity = 0;
    const showBlush = this.blushMat.opacity > 0.004;

    if (!this.privacyMode && !scruffWanted && !dizzyActive) {
      if (this.morphology === 'dog') {
        // Dogs never purr or knead — petting them gets soft happy barks instead.
        if (this.treatPhase === 'licking') {
          catAudio.setDogPetIntensity(0.7);
        } else if (this.chinAmt > 0.25) {
          catAudio.setDogPetIntensity(this.chinAmt);
        } else if (petActive) {
          catAudio.setDogPetIntensity(0.9);
        } else {
          catAudio.setDogPetIntensity(0);
        }
        catAudio.setPurrIntensity(0);
      } else if (this.treatPhase === 'licking') {
        catAudio.setPurrIntensity(0.76, 'normal');
        catAudio.setDogPetIntensity(0);
      } else if (this.chinAmt > 0.25) {
        catAudio.setPurrIntensity(this.chinAmt, 'chin');
        catAudio.setDogPetIntensity(0);
      } else if (petActive) {
        catAudio.setPurrIntensity(0.85, 'normal');
        catAudio.setDogPetIntensity(0);
      } else if (this.kneadAmt > 0.25) {
        catAudio.setPurrIntensity(this.kneadAmt * 0.72, 'knead');
        catAudio.setDogPetIntensity(0);
      } else {
        catAudio.setPurrIntensity(0);
        catAudio.setDogPetIntensity(0);
      }
    } else {
      catAudio.setPurrIntensity(0);
      catAudio.setDogPetIntensity(0);
    }

    const pal = this.currentPalette;
    const sparkleBoost = Math.max(curious, scruff * 0.75, this.boopCrossEye * 0.65);
    // 关闭高光就是关闭：情绪 sparkle 不能再把已关闭的高光画回来。
    const shineAmt = pal?.eyeCatchlight === false ? 0 : 1.0 + sparkleBoost * 0.20;

    for (const e of this.eyes) {
      e.blush.visible = showBlush;
      e.mesh.visible = showOpenEye;
      e.closedArc.visible = isSleepOrPrivacy || isBlinkClosed;
      e.happyArc.visible = isHappyArc;
      e.squintSlit.visible = isPetSquint;

      if (showOpenEye) {
        const lidClose = dizzy > 0.05 ? 0 : Math.max(blinkClose * 0.8, dozeClose * 0.86, Math.min(0.88, this.privacyClose * 1.85));
        const eScale = this.currentContour.eyeScale;
        const eAspect = this.currentContour.eyeAspect;
        const irisRx = 0.156 * eScale * (1 + curious * 0.06 + scruff * 0.09 + dizzy * 0.05);
        const irisRy = Math.max(0.018, 0.136 * eScale * eAspect * (1 + curious * 0.09 + scruff * 0.13 + dizzy * 0.08) * (1 - lidClose));

        const boopShrink = 1 - this.boopCrossEye * 0.26;
        const pMul = this.currentContour.pupilScale * eScale;
        const pShape = this.currentContour.pupilShape;
        let pRx: number;
        let pRy: number;
        if (pShape === 'round') {
          const rP = (0.076 + curious * 0.036 + scruff * 0.030 + this.excite * 0.006) * pMul * (1 - cross * 0.24) * boopShrink;
          pRx = clamp(rP, 0.028, irisRx - 0.016);
          pRy = clamp(rP, 0.028, irisRy - 0.008);
        } else if (pShape === 'slit') {
          pRx = clamp(
            (0.030 + curious * 0.048 + scruff * 0.040 + this.excite * 0.004) * pMul * (1 - cross * 0.35) * boopShrink,
            0.016,
            irisRx - 0.018,
          );
          pRy = clamp(
            (0.104 + curious * 0.016 + scruff * 0.018) * pMul * eAspect * boopShrink,
            0.036,
            irisRy - 0.006,
          );
        } else if (pShape === 'dot') {
          const rDot = (0.040 + curious * 0.018 + scruff * 0.016) * pMul * boopShrink;
          pRx = clamp(rDot, 0.018, irisRx - 0.018);
          pRy = clamp(rDot, 0.018, irisRy - 0.008);
        } else {
          pRx = clamp(
            (0.064 + curious * 0.048 + scruff * 0.036 + this.excite * 0.008) * pMul * (1 - cross * 0.32) * boopShrink,
            0.026,
            irisRx - 0.018,
          );
          pRy = clamp(
            (0.094 + curious * 0.020 + scruff * 0.022) * pMul * eAspect * (1 - cross * 0.08) * boopShrink,
            0.034,
            irisRy - 0.008,
          );
        }

        const maxTx = Math.max(0.020, irisRx - pRx - 0.012);
        const maxTy = Math.max(0.014, irisRy - pRy - 0.008);
        // Cross-eyed convergence on nose boop: left eye (s=-1) pulls +X right, right eye (s=+1) pulls -X left!
        const gazeXEff = mix(gazeX, -e.s * 1.0, this.boopCrossEye);
        const gazeYEff = mix(gazeY, -0.50, this.boopCrossEye);
        const px = clamp(gazeXEff * maxTx, -maxTx, maxTx);
        const py = clamp(gazeYEff * maxTy, -maxTy, maxTy);

        (e.mat.uniforms.uScale.value as THREE.Vector2).set(irisRx / this.eyePatchRx, irisRy / this.eyePatchRy);
        e.mat.uniforms.uTilt.value =
          e.s * -((0.06 + 0.06 * (typingActive ? 1 : 0)) * (1 - scruff * 0.8) + this.currentContour.eyeTilt);
        (e.mat.uniforms.uPupilCenter.value as THREE.Vector2).set(px / irisRx, py / irisRy);
        (e.mat.uniforms.uPupilRad.value as THREE.Vector2).set(pRx / irisRx, pRy / irisRy);
        e.mat.uniforms.uCross.value = dizzy > 0.2 ? 0 : Math.max(cross, this.tailGlanceAmt * 0.42, this.treatImpatientAmt * 0.62);
        e.mat.uniforms.uCurious.value = Math.max(curious, scruff * 0.55);
        e.mat.uniforms.uDizzy.value = dizzy;
        e.mat.uniforms.uDizzyPhase.value = this.dizzyPhase;
        e.mat.uniforms.uShineAmt.value = shineAmt;
      }
    }

    // 8) Graceful 3D KeyShiba Tail (sway, sleep curl, stretch high curve, scruff dangle, tail poke recoil, tail key patting, 3-beat grumpy desk-thump)
    let targetThumpLift = 0;
    let targetThumpLash = 0;
    if (cross > 0.08 && this.tailTap.reach < 0.25) {
      const prev = this.thumpPhase;
      this.thumpPhase += dt * 2.55;
      const beat = Math.floor(this.thumpPhase);
      const u = this.thumpPhase - beat;
      const restBeat = beat % 4 === 3;
      if (!restBeat) {
        targetThumpLift = u < 0.58 ? smoothstep(0, 0.58, u) : u < 0.72 ? 1 - ((u - 0.58) / 0.14) ** 2 : 0;
      }
      targetThumpLash = Math.sin(this.thumpPhase * Math.PI * 0.5);
      const slamAt = beat + 0.72;
      if (!restBeat && this.isCross && prev < slamAt && this.thumpPhase >= slamAt) {
        this.spawnSlamFx();
      }
    }
    this.thumpLift += (targetThumpLift - this.thumpLift) * approach(38, dt);
    this.thumpLash += (targetThumpLash - this.thumpLash) * approach(18, dt);

    const treatTailBoost = this.treatActive ? (this.treatPhase === 'licking' ? 2.1 : 1.75) : 0;
    const swayRate = (mix(1.0, 2.5, this.excite) + treatTailBoost) * (1 - 0.75 * this.sleepAmt);
    this.tailPhase = (this.tailPhase + dt * swayRate) % (Math.PI * 200);
    const tailSway =
      (1 - 0.7 * this.sleepAmt) * (1 + 0.42 * curious + (this.treatActive ? 0.55 : 0)) +
      (act && act.kind === 'tail' ? 1.35 * actEnv : 0);

    const attached = this.tmpTailAttached;
    const loose = this.tmpTailLoose;
    const tmpTail = this.tmpTailScratch;
    const tailRoot = this.tailShapeRoot(this.tmpTailShapeRoot);
    this.catRoot.updateMatrixWorld(false);
    for (let i = 0; i < this.tailRestPts.length; i++) {
      const w = i / (this.tailRestPts.length - 1);
      const pt = this.tailCurve.points[i].lerpVectors(this.tailRestPts[i], this.tailSleepPts[i], this.sleepAmt);
      if (this.stretchAmt > 0.01) {
        tmpTail.copy(this.tailStretchPts[i]);
        tmpTail.x += Math.sin(t * 18) * 0.05 * w * this.stretchAmt;
        pt.lerp(tmpTail, this.stretchAmt);
      }
      if (scruff > 0.01) {
        tmpTail.copy(this.tailScruffPts[i]);
        tmpTail.x += this.scruffSwing * 0.48 * w * scruff;
        pt.lerp(tmpTail, scruff);
      }
      if (this.tailRecoil > 0.01) {
        pt.lerp(this.tailRecoilPts[i], Math.min(1, this.tailRecoil));
      }
      if (cross > 0.01) {
        tmpTail.copy(this.tailThumpPts[i]);
        tmpTail.y += this.thumpLift * 1.02 * w ** 1.4;
        tmpTail.x -= this.thumpLift * 0.18 * w ** 2;
        tmpTail.z += this.thumpLash * 0.34 * w ** 1.5;
        pt.lerp(tmpTail, cross);
      }
      pt.x += Math.sin(this.tailPhase * 1.5 + i * 0.68) * 0.045 * w * tailSway;
      pt.y += Math.sin(this.tailPhase * 1.25 + i * 0.85) * 0.05 * w * w * tailSway;
      // 犬类尾根偏移整条刚性平移：保持原设计弧形/长度，仅把根部挪进臀部。
      // 不可用衰减，否则卷尾绕新尾根的旋转半径被拉大，尾巴会甩到头顶。
      pt.add(this.tailRootOffset);
      this.applyTailShape(pt, w, tailRoot);
      this.attachLocal(pt, attached);
      loose.copy(pt).add(this.catRoot.position);
      pt.lerpVectors(attached, loose, smoothstep(0.1, 0.7, w));
    }

    // 9) Compute Plan A Gamepad 3-limb targets (Left Paw + Right Paw + Signature Cat Tail 3rd hand!)
    let gpTailActive = false;
    if (gamepadHolding) {
      const gpRes = this.desk.gamepadLimbTargets(this.tmpGpL, this.tmpGpR, this.tmpGpTail);
      gpTailActive = gpRes.tailActive;
      if (gpTailActive) {
        if (!this.gpTailHasPos) {
          this.gpTailTipSmooth.copy(this.tmpGpTail);
          this.gpTailHasPos = true;
        } else {
          this.gpTailTipSmooth.lerp(this.tmpGpTail, approach(26, dt));
        }
      }
    } else {
      this.gpTailHasPos = false;
    }
    this.gpTailReach += ((gpTailActive ? 1 : 0) - this.gpTailReach) * approach(gpTailActive ? 22 : 9, dt);
    if (this.gpTailReach < 0.004 && !gpTailActive) {
      this.gpTailReach = 0;
      this.gpTailHasPos = false;
    }

    if (this.gpTailReach > 0.01 && this.gpTailHasPos) {
      const tipWorld = this.gpTailTipSmooth;
      const root = this.tailCurve.points[0];
      const isFrontEdge = tipWorld.z > this.homePos.z + 1.24;
      const swingOutX = Math.max(root.x + 0.44, tipWorld.x + 0.44, 0.84);
      const midZ = isFrontEdge ? Math.max(tipWorld.z - 0.14, 1.05) : Math.max(tipWorld.z - 0.06, 0.78);
      const archY = isFrontEdge ? Math.max(0.30, tipWorld.y + 0.16) : Math.max(0.48, tipWorld.y + 0.28);
      this.tmpTailPath[0].set(root.x + 0.42, 0.26, mix(root.z, midZ, 0.42));
      this.tmpTailPath[1].set(swingOutX, isFrontEdge ? 0.28 : 0.38, mix(root.z, midZ, 0.85));
      this.tmpTailPath[2].set(
        mix(swingOutX, tipWorld.x, 0.42),
        archY,
        isFrontEdge ? tipWorld.z + 0.14 : tipWorld.z + 0.06,
      );
      this.tmpTailPath[3].set(
        mix(swingOutX, tipWorld.x, 0.78),
        isFrontEdge ? tipWorld.y + 0.10 : tipWorld.y + 0.18,
        tipWorld.z + 0.04,
      );
      for (let i = 1; i < this.tailCurve.points.length; i++) {
        const dst = i - 1 < 4 ? this.tmpTailPath[i - 1] : tipWorld;
        this.tailCurve.points[i].lerp(dst, this.gpTailReach);
      }
    } else if (this.tailTap.reach > 0.01 && this.tailTap.keyId) {
      const tipWorld = this.desk.keyTopWorld(this.tailTap.keyId, this.tailTap.tip);
      tipWorld.y += this.tailTap.hover + 0.045;
      const root = this.tailCurve.points[0];
      this.tmpTailPath[0].set(root.x + 0.36, 0.28, root.z + 0.22);
      this.tmpTailPath[1].set(tipWorld.x + 0.36, 0.30, mix(root.z, tipWorld.z, 0.52));
      this.tmpTailPath[2].set(tipWorld.x + 0.26, 0.32, tipWorld.z - 0.06);
      this.tmpTailPath[3].set(tipWorld.x + 0.12, mix(0.32, tipWorld.y + 0.02, 0.5), tipWorld.z + 0.02);
      for (let i = 1; i < this.tailCurve.points.length; i++) {
        const dst = i - 1 < 4 ? this.tmpTailPath[i - 1] : tipWorld;
        this.tailCurve.points[i].lerp(dst, this.tailTap.reach);
      }
    }

    const tailActive = this.tailTap.down || t - this.tailTap.landAt < 0.28;
    this.tailTap.reach += ((tailActive ? 1 : 0) - this.tailTap.reach) * approach(tailActive ? 24 : 9, dt);
    const tailHoverTarget = this.tailTap.down ? 0 : 0.095;
    this.tailTap.hover += (tailHoverTarget - this.tailTap.hover) * approach(34, dt);

    const showTail = peek < 0.50;
    this.tailLimb.fill.mesh.visible = showTail;
    for (const c of this.tailLimb.caps) c.visible = showTail;
    if (showTail) {
      this.tailLimb.update(
        (u, out) => this.tailCurve.getPoint(u, out),
        (u) => this.tailRadiusAt(u),
      );
    }
    // 套装·尾巴装饰灯：逐帧吸附 tailCurve 尾尖（随尾巴摆动）；尾巴收起时同步隐藏
    if (this.outfitTailLightOn) {
      this.outfitTailLight.visible = showTail;
      if (showTail) {
        const tip = this.tailCurve.points[this.tailCurve.points.length - 1];
        this.outfitTailLight.position.copy(tip);
        const haloMat = this.outfitTailLight.userData.haloMat as THREE.MeshBasicMaterial | undefined;
        if (haloMat) haloMat.opacity = 0.30;
      }
    }
    if (this.stickerTailGroup) this.syncStickerTailSprites(showTail);
    // 全身装扮·尾巴布套 + 主题环：沿同一条 tailCurve 分段吸附（装扮不做呼吸脉冲）
    if (this.outfitTailDecorOn) {
      this.setOutfitLimbVisible(this.outfitTailSleeve, showTail);
      if (showTail && this.outfitTailSleeve) {
        this.outfitTailSleeve.update(
          (u, out) => this.tailCurve.getPoint(0.18 + u * 0.66, out),
          (u) => this.tailRadiusAt(0.18 + u * 0.66) + 0.016,
        );
      }
      for (let i = 0; i < this.outfitTailRings.length; i++) {
        const ring = this.outfitTailRings[i];
        ring.visible = showTail;
        if (!showTail) continue;
        const u = 0.26 + i * 0.24;
        ring.position.copy(this.tailCurve.getPoint(u, this.tmpV1));
        const tangent = this.tailCurve.getTangent(u, this.tmpV2).normalize();
        this.tmpTailRingQuat.setFromUnitVectors(this.tmpV3.set(0, 0, 1), tangent);
        ring.quaternion.copy(this.tmpTailRingQuat);
        ring.scale.setScalar(this.tailRadiusAt(u) + 0.028);
      }
    } else {
      this.setOutfitLimbVisible(this.outfitTailSleeve, false);
    }

    // 9) Sleek Unified KeyShiba Arms + Cozy Tucked Idle Belly Paws + Privacy Eye-Cover / Gamepad / Scruff / Edge-Peek Grip / Groom / Stretch / Knead!
    this.headMount.updateMatrixWorld(false);
    const privacyCover = smoothstep(0.05, 0.92, this.privacyClose) * peekCalm;
    const updatePaw = (paw: PawTrack3D, isLeft: boolean) => {
      const activeForPrivacy = this.privacyClose > 0.05 && peek < 0.25;
      const activeForTreat =
        !activeForPrivacy &&
        scruff < 0.12 &&
        peek < 0.25 &&
        this.treatActive &&
        (this.treatPhase === 'licking' ||
          this.treatPhase === 'impatient' ||
          this.treatPhase === 'approach' ||
          this.treatPhase === 'tracking');
      const activeForMouse =
        !activeForPrivacy && !activeForTreat && !gamepadHolding && isLeft && mousing && scruff < 0.12 && peek < 0.25;
      const activeForKey =
        !activeForPrivacy &&
        !activeForTreat &&
        !gamepadHolding &&
        Boolean(paw.keyId && (paw.down || t - paw.t0 < 0.52)) &&
        !this.asleep &&
        !this.privacyMode &&
        scruff < 0.12 &&
        peek < 0.25;
      const activeForScruff = !activeForPrivacy && scruff > 0.14 && !this.privacyMode;
      const activeForPeek = !activeForPrivacy && !activeForScruff && peek > 0.22;
      const activeForGroom =
        !activeForPrivacy &&
        !activeForTreat &&
        !activeForScruff &&
        !activeForPeek &&
        !activeForKey &&
        act !== null &&
        act.kind === 'groom' &&
        ((act.side < 0 && isLeft) || (act.side > 0 && !isLeft)) &&
        this.groomAmt > 0.08;
      const activeForGamepad =
        !activeForPrivacy && !activeForTreat && !activeForScruff && !activeForPeek && !activeForGroom && gamepadHolding;
      const activeForStretch =
        !activeForPrivacy && !activeForTreat && !activeForScruff && !activeForPeek && !activeForKey && !activeForMouse && !activeForGamepad && this.stretchAmt > 0.10;
      const activeForKnead =
        !activeForPrivacy && !activeForTreat && !activeForScruff && !activeForPeek && !activeForKey && !activeForMouse && !activeForGamepad && this.kneadAmt > 0.10;

      const activeForDance =
        danceBlend > 0.02 && !activeForPrivacy && scruff < 0.12 && peek < 0.25 && !this.privacyMode;

      const wantTuck =
        !activeForPrivacy &&
        !activeForDance &&
        !activeForTreat &&
        !activeForMouse &&
        !activeForKey &&
        !activeForScruff &&
        !activeForPeek &&
        !activeForGroom &&
        !activeForGamepad &&
        !activeForStretch &&
        !activeForKnead
          ? 1
          : 0;
      paw.tuckWeight += (wantTuck - paw.tuckWeight) * approach(wantTuck ? 6.5 : 20, dt);

      this.tmpPawLocal.set(paw.side * 0.24, 0.16 - this.sleepAmt * 0.06, 0.54 * this.legLengthScale);
      const tuckHome = this.attachLocal(this.tmpPawLocal, this.tmpV3);

      if (activeForPrivacy) {
        // Lift both plush paws smoothly up over left & right eyes ("捂住眼睛不偷看"!)
        const eyeSpacing = this.currentContour.eyeSpacing;
        const eyeOffsetY = this.currentContour.eyeOffsetY;
        const ex = paw.side * 0.236 * eyeSpacing;
        const ey = 0.098 - eyeOffsetY * 0.085;
        const ez = this.surfaceZ(ex, ey) + 0.096;
        const shyPulse = clamp(1 - (t - this.privacyTypingAt) / 0.28, 0, 1);
        const shyBob = Math.sin(shyPulse * Math.PI) * 0.020;
        this.tmpV1.set(ex - paw.side * shyBob * 0.35, ey + shyBob, ez + shyBob * 0.25);
        this.tmpV1.applyMatrix4(this.headMount.matrixWorld);
        paw.pos.lerp(this.tmpV1, approach(20, dt));
        paw.spring.x.copy(paw.pos);
        paw.spring.v.set(0, 0, 0);
        paw.last.copy(paw.pos);
        return;
      }

      if (activeForDance && dance) {
        // Paw follows the captured wrist (world space, so turning around keeps it on the ball).
        const rel = isLeft ? dance.wriR : dance.wriL;
        // Facing away the hands are in front of the dancer, i.e. hidden behind the turned body.
        this.danceWorld(rel.x, rel.y, 0.6 * Math.cos(this.catRoot.rotation.y), this.tmpV1);
        this.tmpV2.lerpVectors(tuckHome, this.tmpV1, danceBlend);
        paw.pos.lerp(this.tmpV2, approach(28, dt));
        paw.spring.x.copy(paw.pos);
        paw.spring.v.set(0, 0, 0);
        paw.last.copy(paw.pos);
        return;
      }

      if (activeForTreat) {
        if (this.treatPhase === 'licking') {
          // Lift BOTH chubby plush paws smoothly up to hug/steady the Churu squeeze tube!
          const grip = isLeft ? this.treatGripL : this.treatGripR;
          paw.pos.lerp(grip, approach(18, dt));
          paw.spring.x.copy(paw.pos);
          paw.spring.v.set(0, 0, 0);
          paw.last.copy(paw.pos);
          return;
        }
        if (this.treatPhase === 'impatient' && ((this.treatSwatSide < 0 && isLeft) || (this.treatSwatSide > 0 && !isLeft))) {
          // Cute impatient paw bat toward the teasing Churu tip!
          const swatU = clamp(1 - (this.treatSwatUntil - t) / 0.95, 0, 1);
          const swatSwing = Math.sin(swatU * Math.PI * 2) * (1 - swatU * 0.35);
          this.tmpV1.set(
            mix(this.homePos.x + paw.side * 0.34, this.treatPos.x - paw.side * 0.04, Math.max(0, swatSwing)),
            mix(0.42, this.treatPos.y - 0.04, Math.abs(swatSwing)),
            mix(this.homePos.z + 0.62, this.treatPos.z + 0.05, Math.abs(swatSwing)),
          );
          paw.pos.lerp(this.tmpV1, approach(28, dt));
          paw.spring.x.copy(paw.pos);
          paw.spring.v.set(0, 0, 0);
          paw.last.copy(paw.pos);
          return;
        }
        // Excited alternating paw-hop anticipation while tracking/approaching the treat!
        const hopPhase = this.treatPawBouncePhase + (isLeft ? 0 : Math.PI);
        const hop = Math.max(0, Math.sin(hopPhase));
        const reachBias = this.treatPhase === 'approach' ? 0.14 : 0.07;
        this.tmpV1.set(
          this.homePos.x + paw.side * 0.30,
          0.24 + hop * reachBias,
          this.homePos.z + 0.68 + (this.treatPhase === 'approach' ? 0.08 : 0),
        );
        paw.pos.copy(paw.spring.step(this.tmpV1, dt));
        paw.last.copy(paw.pos);
        return;
      }

      if (activeForGamepad) {
        const gpTarget = isLeft ? this.tmpGpL : this.tmpGpR;
        // Snappy exponential tracking keeps paws physically glued to tilted thumbsticks & rapid ABXY combos
        paw.pos.lerp(gpTarget, approach(32, dt));
        paw.spring.x.copy(paw.pos);
        paw.spring.v.set(0, 0, 0);
        paw.last.copy(paw.pos);
        return;
      }

      if (activeForScruff) {
        // Keep front paws short, plush, and tucked naturally in front of the chest while scruffed
        // (body root already swings as a pendulum; clamped local sway prevents arms stretching like noodles!)
        const sway = scruffSwingClamped * 0.045 + Math.sin(t * 5.2 + paw.side * 0.7) * 0.020;
        const bobY = Math.abs(scruffSwingClamped) * 0.016 + Math.cos(t * 4.6 + paw.side) * 0.012;
        this.tmpPawLocal.set(paw.side * 0.31 + sway, 0.46 - scruff * 0.06 + bobY, 0.60);
        const dangleWorld = this.attachLocal(this.tmpPawLocal, this.tmpV1);
        paw.pos.copy(paw.spring.step(dangleWorld, dt));
        paw.last.copy(paw.pos);
        return;
      }

      if (activeForPeek) {
        // Two cute chubby paws gripping flush into EACH paw's exact perspective viewport border
        // (eliminating the 24.5° camera elevation Z-depth gap on both left & right edges across all scales/layouts!).
        const isUpper = this.peekVisualEdge === 'left' ? paw.side < 0 : paw.side > 0;
        const bob = Math.sin(t * 2.4 + (isUpper ? 0 : Math.PI)) * 0.008;
        const pawY = peekHeadY + (isUpper ? 0.64 : -0.55) + bob;
        const pawZ = peekZPlane + 0.34;
        const pawEdgeX = this.frustumEdgeX(peekEdgeSign, pawY, pawZ);
        // Paw back extends 0.142 * 0.48 = 0.068 outward (> 0.055 inset) AND horizontal wrist extends
        // 0.34 past the bezel so ZERO sliver of desktop wallpaper can ever show between paw and screen border.
        const pawInset = 0.055;
        this.tmpV1.set(pawEdgeX + peekInwardDir * pawInset, pawY, pawZ);
        paw.pos.copy(paw.spring.step(this.tmpV1, dt));
        paw.last.copy(paw.pos);
        return;
      }

      if (activeForGroom && act) {
        const s = paw.side;
        if (actU < 0.44) {
          const beat = actU > 0.12 ? Math.sin((((actU - 0.12) / 0.32) * 2 % 1) * Math.PI) : 0;
          this.tmpV1.set(s * 0.16, -0.11 + beat * 0.06, 0.56);
        } else {
          const wp = Math.min(1.999, ((actU - 0.44) / 0.40) * 2);
          const frac = wp % 1;
          if (frac < 0.35) {
            const u = frac / 0.35;
            this.tmpV1.set(s * mix(0.16, 0.44, u), mix(-0.10, 0.36, u), mix(0.56, 0.38, u));
          } else {
            const u = (frac - 0.35) / 0.65;
            this.tmpV1.set(s * mix(0.44, 0.24, u), mix(0.36, -0.06, u), mix(0.38, 0.56, u));
          }
        }
        this.tmpV1.applyMatrix4(this.headMount.matrixWorld);
        paw.pos.copy(paw.spring.step(this.tmpV1, dt));
        paw.last.copy(paw.pos);
        return;
      }

      if (activeForStretch) {
        const r = this.stretchAmt;
        this.tmpV1.set(
          this.homePos.x + paw.side * (0.28 + r * 0.26),
          0.18 + (1 - r) * 0.06,
          this.homePos.z + 0.54 + r * 0.62,
        );
        paw.pos.copy(paw.spring.step(this.tmpV1, dt));
        paw.last.copy(paw.pos);
        return;
      }

      if (activeForKnead) {
        const phase = this.kneadPhase + (isLeft ? 0 : Math.PI);
        const lift = Math.max(0, Math.sin(phase));
        const press = Math.max(0, -Math.sin(phase));
        this.tmpV1.set(
          this.homePos.x + paw.side * 0.30,
          0.19 + lift * 0.14 - press * 0.03,
          this.homePos.z + 0.86,
        );
        paw.pos.copy(paw.spring.step(this.tmpV1, dt));
        paw.last.copy(paw.pos);
        return;
      }

      if (activeForMouse) {
        const mt = this.desk.mouseTopWorld(this.tmpV1);
        paw.pos.copy(paw.spring.step(mt, dt));
        paw.last.copy(paw.pos);
        return;
      }
      if (activeForKey && paw.keyId) {
        const kt = this.desk.keyTopWorld(paw.keyId, this.tmpV1);
        if (paw.down) {
          const u = clamp((t - paw.t0) / paw.dur, 0, 1);
          paw.pos.lerpVectors(paw.from, kt, smoothstep(0, 1, u));
          paw.pos.y += Math.sin(u * Math.PI) * 0.22;
          paw.spring.x.copy(paw.pos);
          paw.spring.v.set(0, 0, 0);
        } else {
          const hover = this.tmpV2.set(kt.x, kt.y + 0.14, kt.z - 0.05);
          paw.pos.copy(paw.spring.step(hover, dt));
        }
        paw.last.copy(paw.pos);
        return;
      }

      // Smoothly tuck sleek paws onto front tummy above the keyboard when calm/idle!
      paw.pos.copy(paw.spring.step(tuckHome, dt));
      paw.last.copy(paw.pos);
    };
    updatePaw(this.paws.L, true);
    updatePaw(this.paws.R, false);

    const scruffBlend = scruff * peekCalm;
    for (const arm of this.arms) {
      const pawTrack = arm.s < 0 ? this.paws.L : this.paws.R;
      this.attachLocal(arm.shoulderLocal, arm.shoulder);
      arm.hand.copy(pawTrack.pos);

      const tuck = pawTrack.tuckWeight;
      const onMouse = arm.s < 0 && mousing;
      const reach = arm.shoulder.distanceTo(arm.hand);
      const flareScale = (1 - tuck * 0.85) * (1 - scruffBlend * 0.86);
      const lift =
        mix(0.24, 0.06, clamp((reach - 0.85) / 0.85, 0, 1)) *
        (1 - tuck * 0.65) *
        (1 - scruffBlend * 0.85) *
        peekCalm;

      this.tmpArmOff.set(
        arm.s * (onMouse ? 0.09 : mix(0.14 * flareScale, 0.20, privacyCover)) * peekCalm,
        ((-0.06 - 0.05 * scruffBlend) * (1 - privacyCover) - 0.04 * privacyCover) * peekCalm +
          lift * 0.32 * (1 - privacyCover),
        (mix(mix(0.18, 0.02, tuck) * (1 - scruffBlend * 0.65) + 0.05 * scruffBlend, 0.14, privacyCover)) *
          peekCalm,
      );
      arm.c1.copy(arm.shoulder).lerp(arm.hand, 0.36).add(this.tmpArmOff);

      this.tmpArmOff.set(
        arm.s * (onMouse ? 0.05 : mix(0.05 * (1 - tuck) * (1 - scruffBlend * 0.85), 0.10, privacyCover)) * peekCalm,
        (lift * 0.85 - 0.02 * scruffBlend) * (1 - privacyCover) * peekCalm - 0.07 * privacyCover * peekCalm,
        (mix(mix(0.12, 0.02, tuck) * (1 - scruffBlend * 0.65) + 0.03 * scruffBlend, 0.06, privacyCover)) *
          peekCalm,
      );
      arm.c2.copy(arm.shoulder).lerp(arm.hand, 0.72).add(this.tmpArmOff);

      if (peek > 0.004) {
        // Route the wrist horizontally straight from behind the monitor bezel into the paw so the bezel
        // cleanly slices the plump wrist at full thickness with zero diagonal notch or floating gap.
        const armEdgeX = this.frustumEdgeX(peekEdgeSign, arm.hand.y, arm.hand.z);
        this.tmpPeekC1.set(armEdgeX + peekEdgeSign * 0.34, arm.hand.y, arm.hand.z - 0.02);
        this.tmpPeekC2.set(armEdgeX + peekEdgeSign * 0.12, arm.hand.y, arm.hand.z);
        arm.c1.lerp(this.tmpPeekC1, peek);
        arm.c2.lerp(this.tmpPeekC2, peek);
      }

      // Terminate forearm seamlessly at the lower wrist edge of the cupping paw in privacy mode!
      const wristEndX = arm.hand.x + arm.s * 0.015 * privacyCover;
      const wristEndY = arm.hand.y - 0.055 * privacyCover;
      const wristEndZ = arm.hand.z - 0.025 * privacyCover;

      const armPoint = (u: number, out: THREE.Vector3): void => {
        const m = 1 - u;
        const m2 = m * m;
        const u2 = u * u;
        out.set(
          m2 * m * arm.shoulder.x + 3 * m2 * u * arm.c1.x + 3 * m * u2 * arm.c2.x + u2 * u * wristEndX,
          m2 * m * arm.shoulder.y + 3 * m2 * u * arm.c1.y + 3 * m * u2 * arm.c2.y + u2 * u * wristEndY,
          m2 * m * arm.shoulder.z + 3 * m2 * u * arm.c1.z + 3 * m * u2 * arm.c2.z + u2 * u * wristEndZ,
        );
      };
      // Cute chubby plush kitten arms (keep wrist plump & flush across bezel in Edge-Peek!)
      const armRadius = (u: number): number =>
        mix(0.118, mix(0.082, 0.094, peek), smoothstep(0.0, 0.88, u)) *
        this.armThicknessMul *
        mix(1.0, 0.76, tuck * (1 - u * 0.4)) *
        mix(1.0, 0.88, scruffBlend * (1 - u * 0.35)) *
        mix(1.0, 0.96, peek);
      arm.limb.update(armPoint, armRadius);
      this.syncArmOutfitSleeve(arm, armPoint, armRadius);

      // Soft sculpted plush paw resting cleanly right behind top edge of keyboard when calm,
      // lifted upright covering both eyes in privacy mode, drooping when scruffed, or gripping screen border!
      const pawScale = mix(1.0, 0.94, tuck);
      arm.paw.position.set(
        arm.hand.x,
        arm.hand.y - 0.010 * peekCalm * (1 - privacyCover) + 0.028 * privacyCover,
        arm.hand.z + 0.014 * peekCalm * (1 - privacyCover) + 0.024 * privacyCover,
      );
      arm.paw.scale.set(
        mix(mix(mix(0.126, 0.114, scruffBlend), 0.102, peek), 0.168, privacyCover) * pawScale,
        mix(mix(mix(0.080, 0.094, scruffBlend), 0.142, peek), 0.084, privacyCover) * pawScale,
        mix(mix(0.118, 0.112, scruffBlend), 0.158, privacyCover) * pawScale,
      );
      const baseRx = scruffBlend * 0.64;
      const baseRy =
        Math.atan2(arm.hand.x - arm.c2.x, Math.max(0.1, arm.hand.z - arm.c2.z)) *
        0.42 *
        peekCalm *
        (1 - scruffBlend * 0.65);
      const baseRz = peek > 0.01 ? peekEdgeSign * Math.PI * 0.5 * peek : baseRotZ * 0.72 * scruffBlend;
      if (privacyCover > 0.005) {
        this.tmpPawQuatBase.setFromEuler(this.tmpPawEuler.set(baseRx, baseRy, baseRz));
        // Flat palm presses backward against closed eyes (-Z), rounded furry back + toes face forward (+Z) & upward (+Y)!
        this.tmpPawQuatPriv.setFromEuler(
          this.tmpPawEuler.set(Math.PI * 0.48, -arm.s * 0.14, Math.PI + arm.s * 0.22),
        );
        arm.paw.quaternion.copy(this.tmpPawQuatBase).slerp(this.tmpPawQuatPriv, privacyCover);
      } else {
        arm.paw.rotation.set(baseRx, baseRy, baseRz);
      }
      // 全身装扮·前爪套：paw 的 scale/quaternion 在多状态间混合，兄弟节点直接复制最终变换。
      if (arm.outfitCuff) {
        arm.outfitCuff.visible = this.outfitFullBodyOn && arm.paw.visible;
        if (arm.outfitCuff.visible) {
          arm.outfitCuff.position.copy(arm.paw.position);
          arm.outfitCuff.position.z -= 0.02;
          arm.outfitCuff.quaternion.copy(arm.paw.quaternion);
          arm.outfitCuff.scale.copy(arm.paw.scale).multiplyScalar(1.12);
        }
      }
    }

    if (dance) this.updateDanceBall(dt, danceBlend, dance);
    this.syncTreatPropTransform();
    this.updateScreenEffects(dt, t, cross, dizzy);
  }

  private updateScreenEffects(dt: number, t: number, cross: number, dizzy: number): void {
    if (cross > 0.25) {
      this.angerSprite.visible = true;
      const pulse = 1 + 0.10 * Math.sin(t * 14) + (t - this.lastSlam < 0.22 ? 0.16 : 0);
      this.headMount.updateMatrixWorld(false);
      this.tmpFxPos.set(-0.52, 0.44, 0.18).applyMatrix4(this.headMount.matrixWorld);
      this.angerSprite.position.copy(this.tmpFxPos);
      this.angerSprite.scale.setScalar(0.30 * pulse * smoothstep(0.25, 0.65, cross));
    } else {
      this.angerSprite.visible = false;
    }

    if (dizzy > 0.08 && !this.privacyMode) {
      this.headMount.updateMatrixWorld(false);
      const fade = smoothstep(0.08, 0.35, dizzy);
      for (let i = 0; i < this.dizzyStars.length; i++) {
        const star = this.dizzyStars[i];
        const ang = this.dizzyStarPhase + (i * Math.PI * 2) / this.dizzyStars.length;
        const depth = 0.5 + 0.5 * Math.sin(ang);
        this.tmpFxPos
          .set(Math.cos(ang) * 0.42, 0.50 + Math.sin(ang) * 0.055, Math.sin(ang) * 0.22)
          .applyMatrix4(this.headMount.matrixWorld);
        star.visible = true;
        star.position.copy(this.tmpFxPos);
        const sc = (0.175 + depth * 0.065) * (0.65 + 0.35 * fade);
        star.scale.setScalar(sc);
        star.material.opacity = fade * (0.56 + 0.44 * depth);
        star.material.rotation = this.dizzyStarPhase * 1.4 + i;
      }
    } else {
      for (const star of this.dizzyStars) {
        star.visible = false;
      }
    }

    // Stop spawning new floating "Z" sprites 3s before the 10-min 0-FPS deep-sleep cutoff
    // so existing Z particles float away cleanly instead of freezing mid-air.
    const deepSleepElapsedMs =
      this.deepSleepSinceMs > 0 ? Math.max(0, performance.now() - this.deepSleepSinceMs) : 0;
    const approachingZeroFps = !this.embedded && deepSleepElapsedMs >= 597_000;
    if (this.sleepAmt > 0.65 && !approachingZeroFps && t >= this.nextZ) {
      this.nextZ = t + 1.35;
      this.headMount.updateMatrixWorld(false);
      const zPos = this.tmpFxPos.set(0.46, 0.42, 0.16).applyMatrix4(this.headMount.matrixWorld);
      this.spawnFx('z', zPos, new THREE.Vector3(0.08, 0.36, 0), 0.22, 2.3);
    }

    this.updateTransientFx(dt, t);
  }

  private updateTransientFx(dt: number, t: number): void {
    // Floating key labels and transient effects share the same lifetime for both actors.
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      const age = t - p.t0;
      const tailAge = p.upAt !== null ? t - p.upAt : 0;
      if (age > 1.2 || tailAge > 0.55) {
        this.scene.remove(p.sprite);
        p.sprite.material.dispose();
        this.popups.splice(i, 1);
        continue;
      }
      const pop = smoothstep(0, 0.12, age);
      const fade = p.upAt !== null ? 1 - smoothstep(0.18, 0.55, tailAge) : 1;
      p.sprite.position.y += dt * 0.20;
      const s = 0.72 + 0.28 * pop;
      p.sprite.scale.set(p.baseW * s, p.baseH * s, 1);
      p.sprite.material.opacity = fade;
    }

    for (let i = this.fxList.length - 1; i >= 0; i--) {
      const fx = this.fxList[i];
      const u = (t - fx.t0) / fx.dur;
      if (u >= 1) {
        this.scene.remove(fx.sprite);
        fx.sprite.material.dispose();
        this.fxList.splice(i, 1);
        continue;
      }
      fx.sprite.position.addScaledVector(fx.vel, dt);
      if (fx.kind === 'z') {
        fx.sprite.position.x = fx.baseX + Math.sin(u * Math.PI * 2.2) * 0.08 + u * 0.14;
        const sc = fx.size * (0.65 + 0.65 * u);
        fx.sprite.scale.set(sc, sc, 1);
        fx.sprite.material.opacity = smoothstep(0, 0.18, u) * (1 - smoothstep(0.62, 1, u));
      } else if (fx.kind === 'heart') {
        fx.sprite.position.x = fx.baseX + Math.sin(u * Math.PI * 2.8) * 0.09;
        const pop = smoothstep(0, 0.18, u);
        const sc = fx.size * (0.65 + 0.45 * pop) * (1 - u * 0.15);
        fx.sprite.scale.set(sc, sc, 1);
        fx.sprite.material.opacity = pop * (1 - smoothstep(0.66, 1, u));
      } else if (fx.kind === 'sparkle') {
        const pop = Math.sin(u * Math.PI);
        const sc = fx.size * (0.45 + 0.75 * pop);
        fx.sprite.scale.set(sc, sc, 1);
        fx.sprite.material.opacity = pop;
      } else if (fx.kind === 'sneeze') {
        fx.vel.multiplyScalar(1 - approach(3.5, dt));
        const sc = fx.size * (0.6 + 0.8 * u);
        fx.sprite.scale.set(sc, sc, 1);
        fx.sprite.material.opacity = (1 - u) * 0.9;
      } else if (fx.kind === 'bang') {
        const sc = fx.size * (0.55 + 0.65 * smoothstep(0, 0.4, u));
        fx.sprite.scale.set(sc, sc, 1);
        fx.sprite.material.opacity = 1 - smoothstep(0.35, 1, u);
      } else if (fx.kind === 'clash') {
        const pop = Math.sin(u * Math.PI);
        const sc = fx.size * (0.65 + 0.55 * pop);
        fx.sprite.scale.set(sc, sc, 1);
        fx.sprite.material.opacity = clamp(pop * 1.4, 0, 1);
      } else if (fx.kind === 'sweat') {
        fx.vel.y -= 1.6 * dt;
        const sc = fx.size * (0.7 + 0.35 * (1 - u));
        fx.sprite.scale.set(sc, sc, 1);
        fx.sprite.material.opacity = 1 - smoothstep(0.55, 1, u);
      } else {
        fx.vel.multiplyScalar(1 - approach(3.2, dt));
        const sc = fx.size * (0.8 + 0.9 * u);
        fx.sprite.scale.set(sc, sc, 1);
        fx.sprite.material.opacity = (1 - u) * 0.85;
      }
    }
  }
}
