/**
 * 3D 桌面摆件：猫爪杯 / 辉光管时钟 / 小台灯 / 小盆栽 / 小鱼缸。
 *
 * 全部是“简单 3D 实体”：基本几何体拼一拼，合并成一个顶点色网格后烘焙一遍
 * 顶点明暗（场景里没有灯光，材质都是 MeshBasicMaterial），所以看起来有体积感，
 * 同时每个摆件只占 1–3 个 draw call。会动的部件（热气、游鱼、气泡、灯光锥）单独放。
 *
 * 坐标系：root 挂在 desk.deskGroup 下，y=0 是桌面，单位与键盘一致（1 格键 ≈ 0.15）。
 */

import * as THREE from 'three';
import { makeRoundedSlabGeo, mergeStaticGeometries } from './keyboard3d';
import {
  DESK_PROP_COL_GAP,
  deskPropSlots3d,
  deskScenePalette,
  mixHex,
  plantGrowthStage,
  type DeskBoardBox,
  type DeskPropId,
  type DeskPropsSettings,
  type DeskScenePalette,
  type DeskSlot,
} from './deskScene';
import { CupSteamSim, fishPose, nixieTime } from './ambientFx';

export interface DeskBoardMetrics extends DeskBoardBox {
  frontZ: number;
}

type Part = { geo: THREE.BufferGeometry; matrix?: THREE.Matrix4; color?: string };

const CUP_H = 0.2;
const CUP_R = 0.075;
const LEAF_HEALTHY = '#63b45f';
const LEAF_THIRSTY = '#a3a55c';

/** 烘焙顶点明暗：光从左上方来，顶面最亮、背光面最暗，越靠下越沉一点。 */
export function bakeVertexShade(geo: THREE.BufferGeometry, strength = 0.34): void {
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const col = geo.attributes.color;
  if (!pos || !col) return;
  const n = new THREE.Vector3();
  geo.computeBoundingBox();
  const bb = geo.boundingBox as THREE.Box3;
  const spanY = Math.max(0.001, bb.max.y - bb.min.y);
  for (let i = 0; i < pos.count; i++) {
    let l = 1;
    if (nor) {
      n.fromBufferAttribute(nor, i);
      // 光源方向 (-0.45, 0.82, 0.35)
      const d = -0.45 * n.x + 0.82 * n.y + 0.35 * n.z;
      l = 1 - strength + strength * (0.5 + 0.5 * d) * 1.25;
    }
    const h = (pos.getY(i) - bb.min.y) / spanY;
    l *= 0.86 + 0.14 * h;
    col.setXYZ(i, col.getX(i) * l, col.getY(i) * l, col.getZ(i) * l);
  }
  col.needsUpdate = true;
}

function radialTexture(inner: string, mid: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  grad.addColorStop(0, inner);
  grad.addColorStop(0.55, mid);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function pawTexture(color: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 64, 64);
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(32, 40, 13, 10, 0, 0, Math.PI * 2);
  g.fill();
  for (const [x, y, r] of [
    [15, 23, 6],
    [32, 16, 6.4],
    [49, 23, 6],
  ]) {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function nixieTexture(): { tex: THREE.CanvasTexture; redraw: (digits: number[], colon: boolean) => void } {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 72;
  const g = c.getContext('2d')!;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const redraw = (digits: number[], colon: boolean): void => {
    g.fillStyle = '#1a120c';
    g.fillRect(0, 0, 256, 72);
    g.font = '700 50px "Consolas", "Courier New", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let i = 0; i < 4; i++) {
      const x = 38 + i * 60;
      // 熄灭的管子留一层暗影，看起来像真的辉光管
      g.shadowBlur = 0;
      g.fillStyle = 'rgba(255,140,70,0.10)';
      g.fillText('8', x, 38);
      g.shadowColor = '#ff7a2f';
      g.shadowBlur = 16;
      g.fillStyle = '#ffb066';
      g.fillText(String(digits[i]), x, 38);
    }
    g.shadowColor = '#ff7a2f';
    g.shadowBlur = 12;
    g.fillStyle = '#ffb066';
    if (colon) {
      g.beginPath();
      g.arc(128, 24, 3.2, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.arc(128, 50, 3.2, 0, Math.PI * 2);
      g.fill();
    }
    g.shadowBlur = 0;
    tex.needsUpdate = true;
  };
  redraw([0, 0, 0, 0], true);
  return { tex, redraw };
}

function tag<T extends THREE.Object3D>(obj: T, id: DeskPropId): T {
  obj.userData.deskProp = id;
  return obj;
}

/** 给开口锥体写顶点色：顶亮底暗，配合叠加混合就是一束逐渐消散的光。 */
function coneFade(geo: THREE.BufferGeometry, top: string): void {
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color(top);
  geo.computeBoundingBox();
  const bb = geo.boundingBox as THREE.Box3;
  const span = Math.max(0.001, bb.max.y - bb.min.y);
  for (let i = 0; i < pos.count; i++) {
    const u = (pos.getY(i) - bb.min.y) / span;
    const k = Math.pow(u, 1.6);
    colors[i * 3] = c.r * k;
    colors[i * 3 + 1] = c.g * k;
    colors[i * 3 + 2] = c.b * k;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

export class DeskProps3D {
  readonly root = new THREE.Group();
  private settings: DeskPropsSettings | null = null;
  private palette: DeskScenePalette = deskScenePalette(null, 'warm');
  private disposables: Array<{ dispose(): void }> = [];
  private readonly cupGroup = tag(new THREE.Group(), 'cup');
  private readonly clockGroup = tag(new THREE.Group(), 'clock');
  private readonly lampGroup = tag(new THREE.Group(), 'lamp');
  private readonly plantGroup = tag(new THREE.Group(), 'plant');
  private readonly tankGroup = tag(new THREE.Group(), 'fishTank');
  private shadowTex: THREE.CanvasTexture | null = null;
  private glowTex: THREE.CanvasTexture | null = null;
  private built = '';
  private lampOn = 0;
  private coneMat: THREE.MeshBasicMaterial | null = null;
  private poolMat: THREE.MeshBasicMaterial | null = null;
  private bulbMat: THREE.MeshBasicMaterial | null = null;
  private nixie: ReturnType<typeof nixieTexture> | null = null;
  private lastClockKey = '';
  private steamMeshes: THREE.Mesh[] = [];
  private ripple: THREE.Mesh | null = null;
  private rippleMat: THREE.MeshBasicMaterial | null = null;
  private rippleT = 0;
  private leafPivots: THREE.Group[] = [];
  private leafMat: THREE.MeshBasicMaterial | null = null;
  private droplets: THREE.Mesh[] = [];
  private splashT = 0;
  private droop = 0;
  private fishMeshes: THREE.Mesh[] = [];
  private bubbleMeshes: THREE.Mesh[] = [];
  private waterMat: THREE.MeshBasicMaterial | null = null;
  private surfMat: THREE.MeshBasicMaterial | null = null;
  private time = 0;

  constructor() {
    this.root.name = 'desk-props';
    this.root.add(this.cupGroup, this.clockGroup, this.lampGroup, this.plantGroup, this.tankGroup);
    // 窗口只有 420x440：按猫的身高（约 2）来定比例，摆件太小会认不出来
    this.cupGroup.scale.setScalar(1.35);
    this.plantGroup.scale.setScalar(1.3);
    this.lampGroup.scale.setScalar(1.25);
    this.clockGroup.scale.setScalar(1);
    this.tankGroup.scale.setScalar(1.1);
  }

  // ------------------------------------------------------------------ 设置与布局

  setSettings(settings: DeskPropsSettings): void {
    this.settings = { ...settings };
  }

  setAccent(hex: string): void {
    const next = deskScenePalette(hex, this.settings?.lampShade ?? 'warm');
    if (next.primary === this.palette.primary && next.lampGlow === this.palette.lampGlow) return;
    this.palette = next;
    this.built = '';
  }

  /** 右侧一列摆件需要桌垫向右让出的宽度（0 = 不需要）。 */
  get extraMatRight(): number {
    const s = this.settings;
    if (!s) return 0;
    return s.lamp || s.clock || s.fishTank ? DESK_PROP_COL_GAP : 0;
  }

  /** 落点计算在共享层 deskPropSlots3d：2D / 3D / 测试用的是同一份。 */
  relayout(metrics: DeskBoardMetrics, padEnabled: boolean): void {
    const slots: Record<DeskPropId, DeskSlot> = deskPropSlots3d(metrics, padEnabled);
    this.cupGroup.position.set(slots.cup.x, 0, slots.cup.z);
    this.plantGroup.position.set(slots.plant.x, 0, slots.plant.z);
    this.lampGroup.position.set(slots.lamp.x, 0, slots.lamp.z);
    this.clockGroup.position.set(slots.clock.x, 0, slots.clock.z);
    this.tankGroup.position.set(slots.fishTank.x, 0, slots.fishTank.z);
  }

  /** 杯口位置（deskGroup 局部坐标），猫喝水时朝这里低头。 */
  cupAnchor(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.cupGroup.position).setY(CUP_H * 1.35 + 0.02);
  }

  // ------------------------------------------------------------------ 构建工具

  private track<T extends { dispose(): void }>(d: T): T {
    this.disposables.push(d);
    return d;
  }

  private clear(): void {
    for (const g of [this.cupGroup, this.clockGroup, this.lampGroup, this.plantGroup, this.tankGroup]) {
      while (g.children.length > 0) g.remove(g.children[0]);
    }
    for (const d of this.disposables) d.dispose();
    this.disposables = [];
    this.shadowTex = null;
    this.glowTex = null;
    this.steamMeshes = [];
    this.fishMeshes = [];
    this.bubbleMeshes = [];
    this.leafPivots = [];
    this.droplets = [];
    this.coneMat = null;
    this.poolMat = null;
    this.bulbMat = null;
    this.nixie = null;
    this.ripple = null;
    this.rippleMat = null;
    this.leafMat = null;
    this.waterMat = null;
    this.surfMat = null;
    this.lastClockKey = '';
  }

  /** 把一组带颜色的几何体合并成一个烘焙过明暗的网格。 */
  private solid(parts: Part[], shade = 0.34): THREE.Mesh {
    const prepared = parts.map((p) => ({ geo: p.geo, matrix: p.matrix ?? new THREE.Matrix4(), color: p.color }));
    for (const p of prepared) if (!p.geo.attributes.normal) p.geo.computeVertexNormals();
    const geo = mergeStaticGeometries(prepared);
    for (const p of parts) p.geo.dispose();
    bakeVertexShade(geo, shade);
    const mat = this.track(new THREE.MeshBasicMaterial({ vertexColors: true }));
    return new THREE.Mesh(this.track(geo), mat);
  }

  private shadow(parent: THREE.Group, x: number, z: number, r: number, stretchZ = 1): void {
    this.shadowTex ??= this.track(radialTexture('rgba(18,20,28,0.46)', 'rgba(18,20,28,0.2)'));
    const mat = this.track(new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false }));
    const m = new THREE.Mesh(this.track(new THREE.PlaneGeometry(r * 2, r * 2 * stretchZ)), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.004, z);
    m.renderOrder = 2;
    parent.add(m);
  }

  private glow(parent: THREE.Group, x: number, y: number, z: number, r: number, color: string, flat: boolean): THREE.MeshBasicMaterial {
    this.glowTex ??= this.track(radialTexture('rgba(255,255,255,0.95)', 'rgba(255,255,255,0.35)'));
    const mat = this.track(
      new THREE.MeshBasicMaterial({
        map: this.glowTex,
        color,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0,
      }),
    );
    const m = new THREE.Mesh(this.track(new THREE.PlaneGeometry(r * 2, r * 2)), mat);
    if (flat) {
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.006, z);
    } else {
      m.position.set(x, y, z);
    }
    m.renderOrder = 7;
    parent.add(m);
    return mat;
  }

  // ------------------------------------------------------------------ 各摆件

  private buildCup(): void {
    const pal = this.palette;
    const style = this.settings?.cupStyle ?? 'cream';
    const glass = style === 'glass';
    const g = this.cupGroup;
    const r0 = CUP_R * 0.78;
    const r1 = CUP_R;
    const profile = [
      new THREE.Vector2(0.001, 0),
      new THREE.Vector2(r0, 0.004),
      new THREE.Vector2(r0 * 1.02, CUP_H * 0.55),
      new THREE.Vector2(r1, CUP_H * 0.92),
      new THREE.Vector2(r1 * 1.06, CUP_H),
    ];
    const body = new THREE.LatheGeometry(profile, 28);
    const saucer = new THREE.CylinderGeometry(CUP_R * 1.55, CUP_R * 1.35, 0.016, 28);
    saucer.translate(0, 0.008, 0);
    const handle = new THREE.TorusGeometry(CUP_R * 0.62, 0.013, 8, 16, Math.PI * 1.05);
    const handleM = new THREE.Matrix4().makeRotationZ(-Math.PI * 0.52).setPosition(CUP_R * 0.98, CUP_H * 0.5, 0);

    if (glass) {
      const drink = new THREE.LatheGeometry(
        [
          new THREE.Vector2(0.001, 0),
          new THREE.Vector2(r0 * 0.96, 0.004),
          new THREE.Vector2(r0 * 1.0, CUP_H * 0.62),
          new THREE.Vector2(0.001, CUP_H * 0.62),
        ],
        24,
      );
      const drinkMat = this.track(new THREE.MeshBasicMaterial({ color: mixHex(pal.primary, '#c97a2b', 0.55), transparent: true, opacity: 0.8, depthWrite: false }));
      const drinkMesh = new THREE.Mesh(this.track(drink), drinkMat);
      drinkMesh.renderOrder = 3;
      const shellMat = this.track(new THREE.MeshBasicMaterial({ color: '#d9eef8', transparent: true, opacity: 0.3, depthWrite: false }));
      const shell = new THREE.Mesh(this.track(body), shellMat);
      shell.renderOrder = 5;
      const handleMat = this.track(new THREE.MeshBasicMaterial({ color: '#e6f4fb', transparent: true, opacity: 0.55, depthWrite: false }));
      const handleMesh = new THREE.Mesh(this.track(handle), handleMat);
      handleMesh.matrixAutoUpdate = false;
      handleMesh.matrix.copy(handleM);
      handleMesh.renderOrder = 6;
      const base = this.solid([{ geo: saucer, color: pal.secondary }]);
      g.add(base, drinkMesh, shell, handleMesh);
    } else {
      const parts: Part[] = [
        { geo: body, color: style === 'enamel' ? pal.primary : pal.light },
        { geo: saucer, color: pal.secondary },
        { geo: handle, matrix: handleM, color: style === 'enamel' ? pal.deep : pal.secondary },
      ];
      if (style === 'enamel') {
        // 搪瓷杯：深色口沿 + 一圈细腰线
        const rim = new THREE.TorusGeometry(CUP_R * 1.06, 0.011, 8, 28);
        rim.rotateX(Math.PI / 2);
        rim.translate(0, CUP_H, 0);
        const band = new THREE.TorusGeometry(r0 * 1.04, 0.006, 6, 28);
        band.rotateX(Math.PI / 2);
        band.translate(0, CUP_H * 0.42, 0);
        parts.push({ geo: rim, color: pal.deep }, { geo: band, color: pal.deep });
      }
      g.add(this.solid(parts));
      // 杯口看到的饮料
      const coffee = new THREE.CircleGeometry(r1 * 0.98, 24);
      coffee.rotateX(-Math.PI / 2);
      coffee.translate(0, CUP_H * 0.9, 0);
      g.add(this.solid([{ geo: coffee, color: '#5a3a22' }], 0));
      // 猫爪印贴在杯身正面
      const pawMat = this.track(new THREE.MeshBasicMaterial({ map: this.track(pawTexture(style === 'enamel' ? pal.light : pal.deep)), transparent: true, depthWrite: false }));
      const paw = new THREE.Mesh(this.track(new THREE.PlaneGeometry(0.058, 0.058)), pawMat);
      paw.position.set(0, CUP_H * 0.52, CUP_R * 1.012);
      g.add(paw);
    }
    this.shadow(g, 0, 0, CUP_R * 1.9);

    // 热气：几颗柔边光球，上升 + 放大 + 淡出
    const steamMat = this.track(new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.26, depthWrite: false }));
    const puffGeo = this.track(new THREE.SphereGeometry(0.024, 10, 8));
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(puffGeo, steamMat);
      m.visible = false;
      m.renderOrder = 8;
      g.add(m);
      this.steamMeshes.push(m);
    }

    // 喝水时杯口荡开的涟漪
    this.rippleMat = this.track(new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }));
    this.ripple = new THREE.Mesh(this.track(new THREE.TorusGeometry(0.04, 0.004, 6, 24)), this.rippleMat);
    this.ripple.rotation.x = Math.PI / 2;
    this.ripple.position.y = CUP_H * 0.905;
    this.ripple.visible = false;
    g.add(this.ripple);
  }

  private buildClock(): void {
    const pal = this.palette;
    const g = this.clockGroup;
    const W = 0.4;
    const D = 0.12;
    const base = makeRoundedSlabGeo(W, D, 0.024, 0.02, 0);
    const body = makeRoundedSlabGeo(W - 0.02, D - 0.016, 0.1, 0.022, 0.024);
    // 顶面一条高光细条，做出木壳 / 塑料壳的厚度
    const top = makeRoundedSlabGeo(W - 0.05, D - 0.05, 0.004, 0.012, 0.124);
    g.add(
      this.solid([
        { geo: base, color: pal.deep },
        { geo: body, color: mixHex(pal.deep, '#3a2a20', 0.5) },
        { geo: top, color: pal.secondary },
      ]),
    );
    // 四根辉光管：半透明橙色玻璃筒
    const tubeMat = this.track(new THREE.MeshBasicMaterial({ color: '#ff9a4a', transparent: true, opacity: 0.34, depthWrite: false }));
    const tubeGeo = this.track(new THREE.CylinderGeometry(0.035, 0.035, 0.088, 14, 1, true));
    for (let i = 0; i < 4; i++) {
      const t = new THREE.Mesh(tubeGeo, tubeMat);
      t.position.set(-0.135 + i * 0.09, 0.076, 0);
      t.renderOrder = 4;
      g.add(t);
    }
    this.nixie = nixieTexture();
    this.track(this.nixie.tex);
    const faceMat = this.track(new THREE.MeshBasicMaterial({ map: this.nixie.tex, transparent: false }));
    const face = new THREE.Mesh(this.track(new THREE.PlaneGeometry(0.36, 0.11)), faceMat);
    face.position.set(0, 0.076, D / 2 - 0.006);
    face.renderOrder = 5;
    g.add(face);
    this.shadow(g, 0, 0.01, 0.26, 0.5);
  }

  private buildLamp(): void {
    const pal = this.palette;
    const g = this.lampGroup;
    const base = new THREE.CylinderGeometry(0.1, 0.125, 0.036, 28);
    base.translate(0, 0.018, 0);
    // 底座上的一圈细腰线，让底座有分量
    const baseBand = new THREE.TorusGeometry(0.104, 0.007, 6, 28);
    baseBand.rotateX(Math.PI / 2);
    baseBand.translate(0, 0.036, 0);
    const stem = new THREE.CylinderGeometry(0.011, 0.011, 0.39, 10);
    stem.translate(0, 0.036 + 0.195, 0);
    const joint = new THREE.SphereGeometry(0.022, 12, 10);
    joint.translate(0, 0.436, 0);
    // 灯罩：小口大底的钟形，比尖顶圆锥更像台灯
    const shade = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.045, 0.43),
        new THREE.Vector2(0.07, 0.448),
        new THREE.Vector2(0.125, 0.5),
        new THREE.Vector2(0.165, 0.565),
        new THREE.Vector2(0.175, 0.582),
        new THREE.Vector2(0.168, 0.586),
        new THREE.Vector2(0.118, 0.522),
        new THREE.Vector2(0.052, 0.47),
        new THREE.Vector2(0.04, 0.462),
      ],
      32,
    );
    g.add(
      this.solid([
        { geo: base, color: pal.deep },
        { geo: baseBand, color: pal.secondary },
        { geo: stem, color: pal.secondary },
        { geo: joint, color: pal.deep },
        { geo: shade, color: pal.primary },
      ]),
    );
    // 灯罩口沿的一圈亮边 + 灯泡：亮灯时才显现
    const rim = new THREE.TorusGeometry(0.171, 0.006, 6, 28);
    rim.rotateX(Math.PI / 2);
    rim.translate(0, 0.584, 0);
    const bulb = new THREE.SphereGeometry(0.032, 12, 10);
    bulb.translate(0, 0.47, 0);
    this.bulbMat = this.track(new THREE.MeshBasicMaterial({ color: pal.lampGlow, transparent: true, opacity: 0, depthWrite: false }));
    const bulbMesh = new THREE.Mesh(this.track(bulb), this.bulbMat);
    bulbMesh.renderOrder = 6;
    g.add(this.solid([{ geo: rim, color: pal.lampGlow }], 0.1), bulbMesh);

    // 光锥：顶亮底暗的开口锥体，叠加混合
    const coneGeo = new THREE.ConeGeometry(0.3, 0.46, 24, 6, true);
    coneGeo.translate(0, 0.23, 0);
    coneFade(coneGeo, pal.lampGlow);
    this.coneMat = this.track(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    const cone = new THREE.Mesh(this.track(coneGeo), this.coneMat);
    cone.position.y = 0.006;
    cone.renderOrder = 7;
    g.add(cone);
    this.poolMat = this.glow(g, 0, 0, 0, 0.4, pal.lampGlow, true);
    this.shadow(g, 0, 0, 0.19);
  }

  private buildPlant(stage: number): void {
    const pal = this.palette;
    const g = this.plantGroup;
    const pot = new THREE.CylinderGeometry(0.09, 0.064, 0.115, 20);
    pot.translate(0, 0.064, 0);
    const lip = new THREE.CylinderGeometry(0.097, 0.092, 0.02, 20);
    lip.translate(0, 0.12, 0);
    const saucer = new THREE.CylinderGeometry(0.107, 0.098, 0.013, 20);
    saucer.translate(0, 0.0065, 0);
    const soil = new THREE.CylinderGeometry(0.084, 0.084, 0.01, 20);
    soil.translate(0, 0.128, 0);
    g.add(
      this.solid([
        { geo: saucer, color: pal.secondary },
        { geo: pot, color: pal.primary },
        { geo: lip, color: pal.secondary },
        { geo: soil, color: '#3b2a1e' },
      ]),
    );
    this.shadow(g, 0, 0, 0.15);

    // 叶子：每个pivot = 一根细茎 + 一片压扁的球，阶段越高叶越多、越高
    const count = [3, 5, 7, 9][stage] ?? 3;
    const height = [0.1, 0.16, 0.22, 0.26][stage] ?? 0.1;
    this.leafMat = this.track(new THREE.MeshBasicMaterial({ color: LEAF_HEALTHY }));
    const leafGeo = this.track(new THREE.SphereGeometry(1, 10, 8));
    for (let i = 0; i < count; i++) {
      const pivot = new THREE.Group();
      pivot.position.y = 0.13;
      const ang = (i / count) * Math.PI * 2 + 0.4;
      const len = height * (0.7 + 0.3 * ((i * 37) % 5) / 4);
      const stemGeo = new THREE.CylinderGeometry(0.004, 0.006, len, 6);
      stemGeo.translate(0, len / 2, 0);
      const stem = new THREE.Mesh(this.track(stemGeo), this.track(new THREE.MeshBasicMaterial({ color: '#4c8f48' })));
      const leaf = new THREE.Mesh(leafGeo, this.leafMat);
      leaf.scale.set(0.05, 0.012, 0.075);
      leaf.position.y = len;
      leaf.rotation.y = -ang;
      pivot.add(stem, leaf);
      // 记录朝向：下垂时按各自方向向外倒
      pivot.userData.dir = Math.cos(ang);
      pivot.userData.dirZ = Math.sin(ang);
      pivot.userData.base = 0.18 + 0.1 * ((i * 53) % 3);
      g.add(pivot);
      this.leafPivots.push(pivot);
    }
    if (stage >= 3) {
      // 成熟后开一朵小花
      const flower = new THREE.SphereGeometry(0.018, 8, 6);
      flower.translate(0, 0.13 + height + 0.012, 0);
      g.add(this.solid([{ geo: flower, color: pal.secondary }], 0.2));
    }
    // 浇水时溅起的小水珠
    const dropGeo = this.track(new THREE.SphereGeometry(0.007, 6, 5));
    const dropMat = this.track(new THREE.MeshBasicMaterial({ color: '#bfe6f5', transparent: true, opacity: 0.85 }));
    for (let i = 0; i < 5; i++) {
      const d = new THREE.Mesh(dropGeo, dropMat);
      d.visible = false;
      d.userData.dx = (i - 2) * 0.5;
      g.add(d);
      this.droplets.push(d);
    }
  }

  private buildTank(): void {
    const pal = this.palette;
    const g = this.tankGroup;
    const W = 0.34;
    const H = 0.25;
    const D = 0.18;
    const T = 0.016;
    // 缸体比水高出一截，留出水面以上的空气层，一眼能看出“一缸水”
    const waterH = 0.175;
    const y0 = 0.028;
    const bottom = makeRoundedSlabGeo(W + 0.022, D + 0.022, 0.028, 0.02, 0);
    const frame: Part[] = [];
    const bar = (sx: number, sy: number, sz: number, x: number, y: number, z: number): void => {
      const geo = new THREE.BoxGeometry(sx, sy, sz);
      geo.translate(x, y, z);
      frame.push({ geo, color: pal.deep });
    };
    // 顶部一圈边框 + 四根立柱：深色框把透明缸体“框”出来
    bar(W + T, T, T, 0, y0 + H, D / 2);
    bar(W + T, T, T, 0, y0 + H, -D / 2);
    bar(T, T, D + T, W / 2, y0 + H, 0);
    bar(T, T, D + T, -W / 2, y0 + H, 0);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) bar(T, H, T, (sx * W) / 2, y0 + H / 2, (sz * D) / 2);
    }
    // 缸口一条偏亮的高光，做出玻璃的厚度
    bar(W + T, 0.004, 0.006, 0, y0 + H + T / 2 + 0.002, D / 2);
    const gravel = new THREE.BoxGeometry(W - T, 0.03, D - T);
    gravel.translate(0, y0 + 0.015, 0);
    const pebbles: Part[] = [];
    const pebbleColors = ['#d9c6a3', '#b9a48a', '#e6d7bd', '#c7a98c'];
    for (let i = 0; i < 7; i++) {
      const geo = new THREE.SphereGeometry(0.012 + (i % 3) * 0.003, 7, 5);
      geo.scale(1, 0.6, 0.85);
      geo.translate(-0.12 + i * 0.04, y0 + 0.031, ((i * 7) % 5 - 2) * 0.016);
      pebbles.push({ geo, color: pebbleColors[i % pebbleColors.length] });
    }
    const weed = (h: number, tilt: number, x: number, z: number, color: string): Part => {
      const geo = new THREE.CylinderGeometry(0.004, 0.007, h, 6);
      geo.rotateZ(tilt);
      geo.translate(x, y0 + 0.03 + h / 2, z);
      return { geo, color };
    };
    g.add(
      this.solid([
        { geo: bottom, color: pal.deep },
        ...frame,
        { geo: gravel, color: '#cdb896' },
        ...pebbles,
        weed(0.13, 0.16, -0.11, -0.03, '#3f8f4c'),
        weed(0.1, -0.2, -0.085, 0.02, '#63ae5f'),
        weed(0.085, 0.26, -0.125, 0.03, '#57a257'),
        weed(0.07, -0.12, 0.12, -0.03, '#63ae5f'),
      ]),
    );
    this.shadow(g, 0, 0, 0.24, 0.62);

    // 水体：偏实的蓝，和透明的缸壁区分开
    const water = new THREE.BoxGeometry(W - T, waterH, D - T);
    water.translate(0, y0 + waterH / 2, 0);
    this.waterMat = this.track(new THREE.MeshBasicMaterial({ color: '#55b4e0', transparent: true, opacity: 0.5, depthWrite: false }));
    const waterMesh = new THREE.Mesh(this.track(water), this.waterMat);
    waterMesh.renderOrder = 3;
    const glassMat = this.track(new THREE.MeshBasicMaterial({ color: '#d6eef8', transparent: true, opacity: 0.17, depthWrite: false }));
    const glass = new THREE.Mesh(this.track(new THREE.BoxGeometry(W, H, D)), glassMat);
    glass.position.y = y0 + H / 2;
    glass.renderOrder = 6;
    g.add(waterMesh, glass);

    // 水面：一条亮边 + 随两条错开正弦起伏的波光
    const surface = new THREE.PlaneGeometry(W - T, D - T);
    surface.rotateX(-Math.PI / 2);
    surface.translate(0, y0 + waterH, 0);
    this.surfMat = this.track(new THREE.MeshBasicMaterial({ color: '#eafaff', transparent: true, opacity: 0.5, depthWrite: false }));
    const surfMesh = new THREE.Mesh(this.track(surface), this.surfMat);
    surfMesh.renderOrder = 4;
    g.add(surfMesh);
    const line = new THREE.BoxGeometry(W - T, 0.004, 0.004);
    line.translate(0, y0 + waterH, D / 2 - T / 2);
    const lineMesh = new THREE.Mesh(
      this.track(line),
      this.track(new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.6, depthWrite: false })),
    );
    lineMesh.renderOrder = 4;
    g.add(lineMesh);

    // 两条小鱼：橙色 + 白底橙斑
    const fishColors: Array<[string, string]> = [
      ['#ff8a3d', '#ffb066'],
      ['#f6f1e7', '#ff8a3d'],
    ];
    for (let i = 0; i < 2; i++) {
      const bodyGeo = new THREE.SphereGeometry(1, 10, 8);
      bodyGeo.scale(0.03, 0.014, 0.008);
      const finGeo = new THREE.ConeGeometry(0.008, 0.014, 4);
      finGeo.rotateX(Math.PI);
      finGeo.translate(0.004, 0.016, 0);
      const tailGeo = new THREE.ConeGeometry(0.011, 0.02, 4);
      tailGeo.rotateZ(Math.PI / 2);
      tailGeo.translate(-0.036, 0, 0);
      const fish = this.solid(
        [
          { geo: bodyGeo, color: fishColors[i][0] },
          { geo: finGeo, color: fishColors[i][1] },
          { geo: tailGeo, color: fishColors[i][1] },
        ],
        0.2,
      );
      fish.renderOrder = 5;
      g.add(fish);
      this.fishMeshes.push(fish);
    }
    const bubbleGeo = this.track(new THREE.SphereGeometry(0.004, 6, 5));
    const bubbleMat = this.track(new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.6, depthWrite: false }));
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(bubbleGeo, bubbleMat);
      b.renderOrder = 5;
      b.position.set(0.1 - i * 0.03, 0.04, 0.01 * i);
      g.add(b);
      this.bubbleMeshes.push(b);
    }
  }

  // ------------------------------------------------------------------ 更新

  update(dt: number, nowMs: number, night: boolean, steam: CupSteamSim, drinking: boolean): void {
    const s = this.settings;
    if (!s) return;
    this.time += Math.min(0.1, Math.max(0, dt));
    const stage = plantGrowthStage(s.plantPlantedAt, nowMs);
    const key = `${s.cupStyle}|${s.lampShade}|${this.palette.primary}|${stage}|${s.cup}|${s.clock}|${s.lamp}|${s.plant}|${s.fishTank}`;
    if (key !== this.built) {
      this.clear();
      this.built = key;
      if (s.cup) this.buildCup();
      if (s.clock) this.buildClock();
      if (s.lamp) this.buildLamp();
      if (s.plant) this.buildPlant(stage);
      if (s.fishTank) this.buildTank();
    }
    this.cupGroup.visible = s.cup;
    this.clockGroup.visible = s.clock;
    this.lampGroup.visible = s.lamp;
    this.plantGroup.visible = s.plant;
    this.tankGroup.visible = s.fishTank;

    if (s.cup) {
      const puffs = steam.list;
      for (let i = 0; i < this.steamMeshes.length; i++) {
        const m = this.steamMeshes[i];
        const p = puffs[i];
        m.visible = Boolean(p);
        if (!p) continue;
        const u = p.age / p.life;
        m.position.set(p.x * 0.3 + p.drift * u * 0.1 + Math.sin(this.time * 1.7 + p.seed * 5) * 0.01, CUP_H + 0.025 + u * 0.17, 0.015);
        m.scale.setScalar(0.6 + u * 1.25);
      }
      this.rippleT = drinking ? 1 : Math.max(0, this.rippleT - dt * 1.5);
      if (this.ripple && this.rippleMat) {
        this.ripple.visible = this.rippleT > 0.01;
        const u = 1 - this.rippleT;
        this.ripple.scale.setScalar(0.5 + u * 1.6);
        this.rippleMat.opacity = 0.6 * this.rippleT;
      }
    }

    if (s.clock && this.nixie) {
      const d = new Date(nowMs);
      const info = nixieTime(d);
      const clockKey = `${info.digits.join('')}${info.colon ? 1 : 0}`;
      if (clockKey !== this.lastClockKey) {
        this.lastClockKey = clockKey;
        this.nixie.redraw(info.digits, info.colon);
      }
    }

    if (s.lamp) {
      const target = night ? 1 : 0;
      this.lampOn += (target - this.lampOn) * (1 - Math.exp(-3 * dt));
      if (this.coneMat) this.coneMat.opacity = 0.5 * this.lampOn;
      if (this.poolMat) this.poolMat.opacity = 0.6 * this.lampOn;
      if (this.bulbMat) this.bulbMat.opacity = this.lampOn;
    }

    if (s.plant) {
      // 缺水时叶子慢慢垂下来、发黄；浇过水再慢慢支棱起来
      const anchor = s.plantWateredAt ?? s.plantPlantedAt;
      const thirsty = anchor !== null && nowMs - anchor > 3 * 86_400_000;
      this.droop += ((thirsty ? 1 : 0) - this.droop) * (1 - Math.exp(-0.8 * dt));
      for (const pivot of this.leafPivots) {
        const k = pivot.userData.base as number;
        const amount = k + this.droop * 0.75;
        pivot.rotation.z = -(pivot.userData.dir as number) * amount;
        pivot.rotation.x = (pivot.userData.dirZ as number) * amount;
      }
      if (this.leafMat) this.leafMat.color.set(mixHex(LEAF_HEALTHY, LEAF_THIRSTY, this.droop));
      this.splashT = Math.max(0, this.splashT - dt * 1.3);
      for (const d of this.droplets) {
        d.visible = this.splashT > 0.01;
        if (!d.visible) continue;
        const u = 1 - this.splashT;
        d.position.set((d.userData.dx as number) * u * 0.14, 0.13 + Math.sin(u * Math.PI) * 0.07, 0.03 + u * 0.02);
      }
    }

    if (s.fishTank) {
      for (let i = 0; i < this.fishMeshes.length; i++) {
        const f = this.fishMeshes[i];
        const p = fishPose(this.time, i);
        f.position.set((p.x - 0.5) * 0.24, 0.068 + (0.5 - p.y) * 0.1, i === 0 ? 0.03 : -0.028);
        f.rotation.y = p.flip ? Math.PI : 0;
      }
      for (let i = 0; i < this.bubbleMeshes.length; i++) {
        const b = this.bubbleMeshes[i];
        const u = (this.time * 0.26 + i * 0.37) % 1;
        b.position.y = 0.07 + u * 0.12;
        b.visible = u > 0.05;
      }
      if (this.surfMat) {
        const s1 = Math.sin(this.time * 1.6) * 0.5 + 0.5;
        const s2 = Math.sin(this.time * 2.3 + 1.7) * 0.5 + 0.5;
        this.surfMat.opacity = 0.3 + 0.3 * s1 * s2;
      }
    }
  }

  /** 用户点了盆栽浇水：叶子上溅起几滴水珠。 */
  waterSplash(): void {
    this.splashT = 1;
  }

  /** 点击命中测试：返回摆件 id，没点到返回 null。 */
  hitTest(raycaster: THREE.Raycaster): DeskPropId | null {
    const hits = raycaster.intersectObjects(this.root.children, true);
    for (const h of hits) {
      let o: THREE.Object3D | null = h.object;
      while (o && o !== this.root) {
        if (o.userData.deskProp) return o.userData.deskProp as DeskPropId;
        o = o.parent;
      }
    }
    return null;
  }

  dispose(): void {
    this.clear();
    this.root.removeFromParent();
  }
}
