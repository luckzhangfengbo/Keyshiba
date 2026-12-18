/**
 * 3D 环境氛围：下雪 / 雨天 / 浮尘 / 萤火虫 / 樱花落叶，以及雪天桌垫与键帽的积雪。
 *
 * 粒子由共享的 AmbientSim 在归一化盒子里模拟，这里只负责把它们画出来：
 * 每种粒子一个 THREE.Points（自定义着色器支持逐粒子尺寸与透明度），
 * 全部挂在 desk.deskGroup 下，随桌面一起.peek / 抖动。
 *
 * 积雪分两处：键帽走 KeyboardAndMouse3D 的 aSnow 顶点属性；桌垫上盖一层
 * 画布贴图，猫爪踩过的地方用 destination-out 从雪里抠出来，就是爪印。
 */

import * as THREE from 'three';
import { AmbientSim, type AmbientParticleKind, type AmbientParticle } from './ambientFx';
import type { AmbientSettings, DeskGroundRect } from './deskScene';

/** 粒子盒子的世界尺寸（deskGroup 局部坐标）。 */
const BOX_W = 3.9;
const BOX_H = 2.35;
const BOX_CX = 0.15;

interface LayerSpec {
  /** 基础世界尺寸 */
  size: number;
  /** 粒子所在深度：z = zNear + seed * zSpan */
  zNear: number;
  zSpan: number;
  additive: boolean;
  /** y 方向的活动范围（归一化） */
  yMin: number;
  yMax: number;
  color: string;
}

const LAYERS: Readonly<Record<AmbientParticleKind, LayerSpec>> = {
  snow: { size: 0.058, zNear: 0.55, zSpan: 1.0, additive: false, yMin: 0.02, yMax: 0.98, color: '#ffffff' },
  rain: { size: 0.36, zNear: 0.7, zSpan: 0.8, additive: false, yMin: 0, yMax: 1, color: '#7f97b8' },
  dust: { size: 0.052, zNear: 0.2, zSpan: 0.7, additive: true, yMin: 0.2, yMax: 0.86, color: '#fff3d6' },
  firefly: { size: 0.13, zNear: 0.25, zSpan: 0.55, additive: true, yMin: 0.1, yMax: 0.9, color: '#d8ff8a' },
  petal: { size: 0.17, zNear: 0.6, zSpan: 0.9, additive: false, yMin: 0.02, yMax: 0.98, color: '#ffffff' },
};

function makeSprite(kind: AmbientParticleKind, season: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 64, 64);
  const soft = (x: number, y: number, r: number, inner: string, outer: string): void => {
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, inner);
    grad.addColorStop(1, outer);
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  };
  switch (kind) {
    case 'snow': {
      soft(32, 32, 30, 'rgba(255,255,255,1)', 'rgba(255,255,255,0)');
      // 六根细小的冰晶，近看才注意到
      g.strokeStyle = 'rgba(255,255,255,0.55)';
      g.lineWidth = 1.6;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        g.beginPath();
        g.moveTo(32, 32);
        g.lineTo(32 + Math.cos(a) * 15, 32 + Math.sin(a) * 15);
        g.stroke();
      }
      break;
    }
    case 'rain': {
      // 竖直的雨丝：中间亮、两端透明。在 420 宽的窗口里一根只有两三个像素宽，
      // 所以画得比看起来需要的更宽更实，浅色壁纸上才看得见
      const grad = g.createLinearGradient(0, 2, 0, 62);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(0.5, 'rgba(255,255,255,0.95)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.fillRect(29.5, 2, 5, 60);
      break;
    }
    case 'dust':
      soft(32, 32, 28, 'rgba(255,255,255,0.9)', 'rgba(255,255,255,0)');
      break;
    case 'firefly':
      soft(32, 32, 30, 'rgba(255,255,255,1)', 'rgba(255,255,255,0)');
      soft(32, 32, 10, 'rgba(255,255,255,1)', 'rgba(255,255,255,0)');
      break;
    case 'petal': {
      g.translate(32, 32);
      if (season === 'sakura') {
        g.fillStyle = '#ff9ec3';
        g.beginPath();
        // 花瓣形：一端有个小缺口
        g.moveTo(0, -18);
        g.bezierCurveTo(17, -14, 17, 12, 0, 18);
        g.bezierCurveTo(-17, 12, -17, -14, 0, -18);
        g.fill();
        g.globalCompositeOperation = 'destination-out';
        g.beginPath();
        g.ellipse(0, -20, 4.5, 4, 0, 0, Math.PI * 2);
        g.fill();
        g.globalCompositeOperation = 'source-over';
        g.fillStyle = 'rgba(255,255,255,0.55)';
        g.beginPath();
        g.ellipse(-4, 1, 6, 8, 0.2, 0, Math.PI * 2);
        g.fill();
      } else if (season === 'leaf') {
        g.fillStyle = '#e08a3c';
        g.beginPath();
        g.moveTo(0, -17);
        g.quadraticCurveTo(16, -4, 0, 17);
        g.quadraticCurveTo(-16, -4, 0, -17);
        g.fill();
        g.strokeStyle = 'rgba(120,60,20,0.55)';
        g.lineWidth = 1.4;
        g.beginPath();
        g.moveTo(0, -14);
        g.lineTo(0, 14);
        g.stroke();
      } else {
        g.fillStyle = '#a9dd8f';
        g.beginPath();
        g.moveTo(0, -17);
        g.quadraticCurveTo(14, -2, 0, 16);
        g.quadraticCurveTo(-14, -2, 0, -17);
        g.fill();
      }
      break;
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 四边渐隐的透明度贴图：中间不透明，向四条边线性淡出到完全透明。 */
function featherAlphaTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d')!;
  const band = (x0: number, y0: number, x1: number, y1: number): void => {
    const grad = g.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, '#000000');
    grad.addColorStop(0.17, '#ffffff');
    grad.addColorStop(0.83, '#ffffff');
    grad.addColorStop(1, '#000000');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  };
  band(0, 0, 128, 0);
  g.globalCompositeOperation = 'multiply';
  band(0, 0, 0, 128);
  g.globalCompositeOperation = 'source-over';
  return new THREE.CanvasTexture(c);
}

const POINT_VERT = `
  attribute float aSize;
  attribute float aAlpha;
  attribute float aRot;
  uniform float uScale;
  varying float vAlpha;
  varying float vRot;
  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale / max(0.1, -mvPosition.z);
    gl_Position = projectionMatrix * mvPosition;
    vAlpha = aAlpha;
    vRot = aRot;
  }
`;

const POINT_FRAG = `
  uniform sampler2D uSprite;
  uniform vec3 uColor;
  varying float vAlpha;
  varying float vRot;
  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float c = cos(vRot);
    float s = sin(vRot);
    uv = vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c) + vec2(0.5);
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;
    vec4 texel = texture2D(uSprite, uv);
    gl_FragColor = vec4(texel.rgb * uColor, texel.a * vAlpha);
    #include <colorspace_fragment>
  }
`;

class ParticleLayer {
  readonly points: THREE.Points;
  private readonly geo: THREE.BufferGeometry;
  private readonly mat: THREE.ShaderMaterial;
  private pos: Float32Array;
  private size: Float32Array;
  private alpha: Float32Array;
  private rot: Float32Array;
  private cap = 0;
  private tex: THREE.CanvasTexture;

  constructor(readonly kind: AmbientParticleKind, season: string) {
    this.tex = makeSprite(kind, season);
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(0);
    this.size = new Float32Array(0);
    this.alpha = new Float32Array(0);
    this.rot = new Float32Array(0);
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uSprite: { value: this.tex },
        uColor: { value: new THREE.Color(LAYERS[kind].color) },
        uScale: { value: 300 },
      },
      vertexShader: POINT_VERT,
      fragmentShader: POINT_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: LAYERS[kind].additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = kind === 'firefly' || kind === 'dust' ? 9 : 8;
    this.points.visible = false;
  }

  setSeason(season: string): void {
    if (this.kind !== 'petal') return;
    this.tex.dispose();
    const next = makeSprite('petal', season);
    (this.mat.uniforms.uSprite.value as THREE.Texture) = next;
    this.tex = next;
  }

  ensure(cap: number): void {
    if (cap <= this.cap) return;
    this.cap = cap;
    const n = cap;
    const pos = new Float32Array(n * 3);
    const size = new Float32Array(n);
    const alpha = new Float32Array(n);
    const rot = new Float32Array(n);
    pos.set(this.pos);
    size.set(this.size);
    alpha.set(this.alpha);
    rot.set(this.rot);
    this.geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aRot', new THREE.BufferAttribute(rot, 1).setUsage(THREE.DynamicDrawUsage));
    this.pos = pos;
    this.size = size;
    this.alpha = alpha;
    this.rot = rot;
  }

  write(list: readonly AmbientParticle[], time: number, scale: number): void {
    const spec = LAYERS[this.kind];
    let n = 0;
    for (const p of list) {
      if (p.kind !== this.kind || n >= this.cap) continue;
      const y = spec.yMin + (spec.yMax - spec.yMin) * p.y;
      this.pos[n * 3] = BOX_CX + (p.x - 0.5) * BOX_W;
      this.pos[n * 3 + 1] = (1 - y) * BOX_H;
      this.pos[n * 3 + 2] = spec.zNear + p.seed * spec.zSpan;
      let a = 1;
      switch (this.kind) {
        case 'snow':
          a = 0.55 + 0.4 * p.size;
          break;
        case 'rain':
          a = 0.38 + 0.22 * p.seed;
          break;
        case 'dust':
          a = 0.1 + 0.3 * (0.5 + 0.5 * Math.sin(time * 1.4 + p.phase));
          break;
        case 'firefly': {
          const blink = 0.5 + 0.5 * Math.sin(time * 1.7 + p.phase);
          a = 0.08 + 0.92 * blink * blink * blink;
          break;
        }
        case 'petal':
          a = 0.92;
          break;
      }
      // 近大远小：z 越靠前（越靠近观众）的粒子略大
      this.size[n] = spec.size * p.size * (0.85 + 0.3 * p.seed);
      this.alpha[n] = a;
      this.rot[n] = this.kind === 'petal' ? p.rot : 0;
      n++;
    }
    this.geo.setDrawRange(0, n);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
    this.geo.attributes.aAlpha.needsUpdate = true;
    this.geo.attributes.aRot.needsUpdate = true;
    this.mat.uniforms.uScale.value = scale;
    this.points.visible = n > 0;
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
    this.tex.dispose();
  }
}

export class AmbientFx3D {
  readonly root = new THREE.Group();
  readonly sim = new AmbientSim();
  private readonly layers = new Map<AmbientParticleKind, ParticleLayer>();
  private season = '';
  private snowMesh: THREE.Mesh | null = null;
  private snowMat: THREE.MeshBasicMaterial | null = null;
  private snowCanvas: HTMLCanvasElement | null = null;
  private snowTex: THREE.CanvasTexture | null = null;
  private coolMesh: THREE.Mesh | null = null;
  private coolMat: THREE.MeshBasicMaterial | null = null;
  private coolAlpha: THREE.CanvasTexture | null = null;
  private coolFeathered = false;
  private lastPainted = -1;
  private lastPrintCount = -1;
  private lastPrintAge = -1;
  private time = 0;

  constructor() {
    this.root.name = 'ambient-fx';
    for (const kind of ['snow', 'rain', 'dust', 'firefly', 'petal'] as AmbientParticleKind[]) {
      const layer = new ParticleLayer(kind, 'fresh');
      this.layers.set(kind, layer);
      this.root.add(layer.points);
    }
  }

  setSettings(settings: AmbientSettings): void {
    this.sim.setSettings(settings);
  }

  /** 爪印：传入 deskGroup 局部坐标。keep = 留到雪停。 */
  stampPaw(x: number, z: number, angle = 0, keep = false): void {
    this.sim.stampPaw(x, z, angle, keep);
    this.lastPainted = -1;
  }

  /**
   * @param groundRect 积雪所在的桌面区域：有桌垫就是桌垫本身；没有桌垫时用
   *                   deskScene.snowGroundRect 给出的一圈边缘渐隐的替代区域
   * @param pixelScale 把世界尺寸换算成像素的点大小系数
   */
  update(
    dt: number,
    now: Date,
    groundRect: DeskGroundRect | null,
    pixelScale: number,
  ): { snow: number; cool: number } {
    this.time += dt;
    this.sim.step(dt, { hour: now.getHours(), month: now.getMonth() + 1 });
    if (this.season !== this.sim.season) {
      this.season = this.sim.season;
      this.layers.get('petal')?.setSeason(this.season);
    }
    for (const layer of this.layers.values()) {
      const cap = this.particlesOf(layer.kind).length;
      layer.ensure(Math.max(cap, 1));
      layer.write(this.sim.particlesList, this.time, pixelScale);
    }
    const snow = this.sim.snowCover;
    const cool = this.sim.coolAmount;
    this.paintSnow(snow, groundRect);
    this.syncCool(cool, groundRect);
    return { snow, cool };
  }

  private particlesOf(kind: AmbientParticleKind): AmbientParticle[] {
    return this.sim.particlesList.filter((p) => p.kind === kind);
  }

  private ensureSnowPlane(rect: DeskGroundRect): void {
    const geo = this.snowMesh?.geometry as THREE.PlaneGeometry | undefined;
    if (geo && Math.abs(geo.parameters.width - rect.w) < 0.001 && Math.abs(geo.parameters.height - rect.d) < 0.001) {
      this.snowMesh!.position.set(rect.x, 0.0024, rect.z);
      return;
    }
    if (this.snowMesh) {
      this.root.remove(this.snowMesh);
      (this.snowMesh.geometry as THREE.BufferGeometry).dispose();
    }
    const nextGeo = new THREE.PlaneGeometry(rect.w, rect.d);
    this.snowCanvas = document.createElement('canvas');
    this.snowCanvas.width = 512;
    this.snowCanvas.height = Math.max(48, Math.round((512 * rect.d) / rect.w));
    this.snowTex?.dispose();
    this.snowTex = new THREE.CanvasTexture(this.snowCanvas);
    this.snowTex.colorSpace = THREE.SRGBColorSpace;
    this.snowMat?.dispose();
    this.snowMat = new THREE.MeshBasicMaterial({ map: this.snowTex, transparent: true, depthWrite: false, opacity: 1 });
    const m = new THREE.Mesh(nextGeo, this.snowMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(rect.x, 0.0024, rect.z);
    m.renderOrder = 3;
    this.root.add(m);
    this.snowMesh = m;
    this.lastPainted = -1;
  }

  /** 画积雪：确定性撒点，雪越多点越密；爪印用 destination-out 抠掉。 */
  private paintSnow(cover: number, rect: DeskGroundRect | null): void {
    const wantVisible = cover > 0.004 && rect !== null;
    if (!wantVisible) {
      if (this.snowMesh) this.snowMesh.visible = false;
      return;
    }
    this.ensureSnowPlane(rect);
    const mesh = this.snowMesh as THREE.Mesh;
    const cv = this.snowCanvas as HTMLCanvasElement;
    const prints = this.sim.pawPrints;
    const printAge = prints.length ? prints[prints.length - 1].age : 0;
    // 积雪量变化超过 2%、或有新爪印 / 爪印在变淡时才重画
    const dirty =
      Math.abs(cover - this.lastPainted) > 0.02 ||
      prints.length !== this.lastPrintCount ||
      Math.abs(printAge - this.lastPrintAge) > 2;
    if (!dirty && mesh.visible) return;
    this.lastPainted = cover;
    this.lastPrintCount = prints.length;
    this.lastPrintAge = printAge;
    mesh.visible = true;

    const g = cv.getContext('2d')!;
    const W = cv.width;
    const H = cv.height;
    g.clearRect(0, 0, W, H);
    g.globalCompositeOperation = 'source-over';
    // 整体一层很淡的雪底，让底下的颜色“退”下去一点
    const base = rect.feather ? 0.62 : 0.16;
    g.fillStyle = `rgba(240,246,252,${(base * cover).toFixed(3)})`;
    g.fillRect(0, 0, W, H);
    // 确定性伪随机：同一颗雪点每次都落在同一处，雪只是越积越多，不会闪
    let seed = 20241218;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const total = rect.feather ? 6200 : 2600;
    const count = Math.floor(total * Math.pow(cover, 0.8));
    for (let i = 0; i < total; i++) {
      const x = rand() * W;
      const y = rand() * H;
      const r = 0.8 + rand() * 1.8;
      const a = 0.4 + rand() * 0.5;
      if (i >= count) continue;
      g.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    // 爪印：从雪里抠出脚掌 + 三根脚趾
    g.globalCompositeOperation = 'destination-out';
    for (const pr of prints) {
      // 留到雪停的那串脚印按“现在的雪量”算深度：踩下时雪还薄，之后雪越厚印越清楚
      const u = Math.min(1, (pr.keep ? cover : pr.cover) / 0.35);
      const fade = pr.keep ? 1 : Math.max(0, 1 - pr.age / 90);
      const k = u * fade;
      if (k <= 0.01) continue;
      const cx = ((pr.x - (rect.x - rect.w / 2)) / rect.w) * W;
      const cy = ((pr.y - (rect.z - rect.d / 2)) / rect.d) * H;
      const s = (W / rect.w) * (rect.feather ? 0.15 : 0.105);
      g.save();
      g.translate(cx, cy);
      g.rotate(-pr.angle);
      g.fillStyle = `rgba(0,0,0,${(0.96 * k).toFixed(3)})`;
      g.beginPath();
      g.ellipse(0, s * 0.18, s * 0.42, s * 0.34, 0, 0, Math.PI * 2);
      g.fill();
      for (const [tx, ty, tr] of [
        [-0.34, -0.26, 0.17],
        [0, -0.4, 0.18],
        [0.34, -0.26, 0.17],
      ]) {
        g.beginPath();
        g.arc(tx * s, ty * s, tr * s, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
    }
    g.globalCompositeOperation = 'source-over';
    if (rect.feather) {
      // 没有桌垫：整块雪地向四边渐隐（横向、纵向各乘一次线性渐变 = 四角也跟着淡出），
      // 窗口边缘看不到生硬的边界
      const band = (x0: number, y0: number, x1: number, y1: number, m: number): void => {
        const len = Math.hypot(x1 - x0, y1 - y0);
        const u = m / len;
        const grad = g.createLinearGradient(x0, y0, x1, y1);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(u, 'rgba(0,0,0,1)');
        grad.addColorStop(1 - u, 'rgba(0,0,0,1)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grad;
        g.fillRect(0, 0, W, H);
      };
      g.globalCompositeOperation = 'destination-in';
      band(0, 0, W, 0, W * 0.17);
      band(0, 0, 0, H, H * 0.14);
      g.globalCompositeOperation = 'source-over';
    }
    if (this.snowTex) this.snowTex.needsUpdate = true;
  }

  /** 雨天冷色调：桌面上盖一层很淡的蓝灰，键帽的冷色由键盘自己的 uCool 处理。 */
  private syncCool(cool: number, rect: DeskGroundRect | null): void {
    if (cool <= 0.004 || !rect) {
      if (this.coolMesh) this.coolMesh.visible = false;
      return;
    }
    if (!this.coolMesh) {
      const geo = new THREE.PlaneGeometry(1, 1);
      this.coolMat = new THREE.MeshBasicMaterial({ color: '#4f74a0', transparent: true, depthWrite: false, opacity: 0 });
      const m = new THREE.Mesh(geo, this.coolMat);
      m.rotation.x = -Math.PI / 2;
      m.renderOrder = 3;
      this.root.add(m);
      this.coolMesh = m;
    }
    const m = this.coolMesh;
    m.visible = true;
    m.scale.set(rect.w, rect.d, 1);
    m.position.set(rect.x, 0.0028, rect.z);
    if (rect.feather !== this.coolFeathered) {
      // 没有桌垫时用径向渐变做透明度贴图，和积雪地面一样向四周渐隐
      this.coolFeathered = Boolean(rect.feather);
      this.coolAlpha?.dispose();
      this.coolAlpha = this.coolFeathered ? featherAlphaTexture() : null;
      this.coolMat!.alphaMap = this.coolAlpha;
      this.coolMat!.needsUpdate = true;
    }
    if (this.coolMat) this.coolMat.opacity = 0.2 * cool;
  }

  dispose(): void {
    for (const layer of this.layers.values()) layer.dispose();
    this.layers.clear();
    if (this.snowMesh) (this.snowMesh.geometry as THREE.BufferGeometry).dispose();
    this.snowMat?.dispose();
    this.snowTex?.dispose();
    if (this.coolMesh) (this.coolMesh.geometry as THREE.BufferGeometry).dispose();
    this.coolMat?.dispose();
    this.coolAlpha?.dispose();
    this.root.removeFromParent();
  }
}
