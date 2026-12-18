/**
 * 环境氛围 + 摆件小动画的共享模拟层（纯 TS，不依赖 Canvas / THREE）。
 *
 * 粒子一律在归一化盒子 [0,1]×[0,1] 里模拟（y 向下），2D 引擎按逻辑尺寸、
 * 3D 引擎按世界尺寸各自换算后绘制，这样两套画面里的雨雪节奏完全一致，
 * 也方便单测直接断言粒子数量与积雪进度。
 */

import type { AmbientSettings, PetalSeason } from './deskScene';
import { petalSeasonForMonth } from './deskScene';

export type AmbientParticleKind = 'snow' | 'rain' | 'dust' | 'firefly' | 'petal';

export interface AmbientParticle {
  kind: AmbientParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 归一化尺寸系数（0.5–1.4），渲染层再乘以各自的基础尺寸 */
  size: number;
  /** 呼吸 / 闪烁相位 */
  phase: number;
  /** 翻滚角与角速度（花瓣用） */
  rot: number;
  vr: number;
  /** 0–1 的随机种子，用于同尺寸下的细节差异 */
  seed: number;
}

export interface PawPrint {
  x: number;
  y: number;
  /** 弧度 */
  angle: number;
  /** 印下时的积雪量（0–1）；雪太薄时留不下印 */
  cover: number;
  /** 已存在的秒数，越久越容易被新雪盖住 */
  age: number;
  /** true = 这串脚印一直留到雪停（“猫走过来坐下”的那串），不会被新雪盖住 */
  keep?: boolean;
}

/** 各类粒子的上限数量（countScale = 1 时）。 */
export const AMBIENT_PARTICLE_CAP: Readonly<Record<AmbientParticleKind, number>> = Object.freeze({
  snow: 90,
  rain: 110,
  dust: 26,
  firefly: 14,
  petal: 34,
});

/** 雪从开始下到铺满大约需要的秒数。 */
export const SNOW_COVER_FULL_SEC = 75;
/** 关掉下雪后雪化完大约需要的秒数。 */
export const SNOW_MELT_SEC = 24;
/** 雨天冷色调淡入淡出的秒数。 */
export const RAIN_TINT_SEC = 2.2;

export interface AmbientSimContext {
  /** 当前小时（0–23），决定萤火虫是否出现 */
  hour: number;
  /** 当前月份（1–12），决定花瓣 / 落叶 */
  month: number;
}

function rnd(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function spawn(kind: AmbientParticleKind, anywhere: boolean): AmbientParticle {
  const p: AmbientParticle = {
    kind,
    x: rnd(0, 1),
    y: anywhere ? rnd(0, 1) : rnd(-0.12, -0.01),
    vx: 0,
    vy: 0,
    size: rnd(0.55, 1.35),
    phase: rnd(0, Math.PI * 2),
    rot: rnd(0, Math.PI * 2),
    vr: 0,
    seed: Math.random(),
  };
  switch (kind) {
    case 'snow':
      p.vy = rnd(0.045, 0.095);
      break;
    case 'rain':
      p.vy = rnd(0.95, 1.35);
      p.vx = -0.07;
      break;
    case 'dust':
      p.vy = rnd(-0.006, 0.012);
      break;
    case 'firefly':
      p.vx = rnd(-0.02, 0.02);
      p.vy = rnd(-0.012, 0.012);
      p.y = rnd(0.15, 0.92);
      break;
    case 'petal':
      p.vy = rnd(0.028, 0.055);
      p.vr = rnd(-2.4, 2.4);
      break;
  }
  return p;
}

export class AmbientSim {
  private particles: AmbientParticle[] = [];
  private settings: AmbientSettings | null = null;
  private prints: PawPrint[] = [];
  /** 0–1 的积雪量 */
  private cover = 0;
  /** 0–1 的雨天冷色调权重 */
  private cool = 0;
  private time = 0;
  /** 画质缩放（省电时 0.5） */
  countScale = 1;
  season: PetalSeason = 'fresh';

  setSettings(settings: AmbientSettings): void {
    this.settings = { ...settings };
  }

  getSettings(): AmbientSettings {
    return this.settings ? { ...this.settings } : { snow: false, rain: false, dust: false, fireflies: false, petals: false };
  }

  /** 是否有任何一种氛围在运行（决定引擎是否要保持动画帧）。 */
  get active(): boolean {
    if (!this.settings) return false;
    return (
      this.settings.snow ||
      this.settings.rain ||
      this.settings.dust ||
      this.settings.fireflies ||
      this.settings.petals ||
      this.cover > 0.001 ||
      this.cool > 0.001
    );
  }

  get particlesList(): readonly AmbientParticle[] {
    return this.particles;
  }

  get snowCover(): number {
    return this.cover;
  }

  get coolAmount(): number {
    return this.cool;
  }

  get pawPrints(): readonly PawPrint[] {
    return this.prints;
  }

  private capFor(kind: AmbientParticleKind): number {
    return Math.max(4, Math.round(AMBIENT_PARTICLE_CAP[kind] * this.countScale));
  }

  /** 猫爪踩到积雪上：留一枚印。雪太薄（< 0.12）时留不住。 */
  stampPaw(x: number, y: number, angle = 0, keep = false): void {
    if (this.cover < 0.12) return;
    this.prints.push({ x, y, angle, cover: this.cover, age: 0, keep });
    // 只保留最近 28 枚，避免长时间运行后越积越多。
    if (this.prints.length > 28) this.prints.splice(0, this.prints.length - 28);
  }

  step(dt: number, ctx: AmbientSimContext): void {
    const s = this.settings;
    if (!s) return;
    dt = Math.min(0.1, Math.max(0, dt));
    this.time += dt;
    this.season = petalSeasonForMonth(ctx.month);
    const want = (kind: AmbientParticleKind, on: boolean): number => (on ? this.capFor(kind) : 0);

    const targets: Record<AmbientParticleKind, number> = {
      snow: want('snow', s.snow),
      rain: want('rain', s.rain),
      dust: want('dust', s.dust),
      firefly: want('firefly', s.fireflies && (ctx.hour >= 18 || ctx.hour < 7)),
      petal: want('petal', s.petals),
    };

    // 按类别补齐 / 裁剪粒子数量
    for (const kind of Object.keys(targets) as AmbientParticleKind[]) {
      let n = 0;
      for (const p of this.particles) if (p.kind === kind) n++;
      const target = targets[kind];
      if (n < target) {
        // 刚开启时一次补足，让画面立刻有内容而不是慢慢冒出来
        for (let i = n; i < target; i++) this.particles.push(spawn(kind, true));
      }
    }
    if (
      this.particles.length >
      targets.snow + targets.rain + targets.dust + targets.firefly + targets.petal
    ) {
      const keep = new Map<AmbientParticleKind, number>();
      this.particles = this.particles.filter((p) => {
        const k = keep.get(p.kind) ?? 0;
        if (k < targets[p.kind]) {
          keep.set(p.kind, k + 1);
          return true;
        }
        return false;
      });
    }

    // ---- 积雪进度 ----
    if (s.snow) {
      this.cover = Math.min(1, this.cover + dt / SNOW_COVER_FULL_SEC);
    } else {
      this.cover = Math.max(0, this.cover - dt / SNOW_MELT_SEC);
    }
    if (s.rain) this.cool = Math.min(1, this.cool + dt / RAIN_TINT_SEC);
    else this.cool = Math.max(0, this.cool - dt / RAIN_TINT_SEC);

    for (const pr of this.prints) pr.age += dt;
    // 猫挪动身子踩出的印超过 90 秒会被新雪盖住；走进来的那串留到雪停。雪化光时所有印一起消失
    this.prints = this.prints.filter((pr) => (pr.keep || pr.age < 90) && this.cover > 0.001);

    // ---- 逐类运动 ----
    for (const p of this.particles) {
      switch (p.kind) {
        case 'snow': {
          p.x += Math.sin(this.time * 0.9 + p.phase) * 0.03 * dt + (p.seed - 0.5) * 0.006 * dt;
          p.y += p.vy * dt;
          if (p.y > 1.04) {
            p.y = rnd(-0.12, -0.01);
            p.x = rnd(0, 1);
          }
          break;
        }
        case 'rain': {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.y > 1.04) {
            p.y = rnd(-0.15, -0.01);
            p.x = rnd(0, 1.08);
          }
          break;
        }
        case 'dust': {
          p.x += Math.sin(this.time * 0.35 + p.phase) * 0.012 * dt + 0.004 * dt;
          p.y += p.vy * dt;
          if (p.y > 1.05) p.y = -0.05;
          if (p.y < -0.06) p.y = 1.05;
          if (p.x > 1.02) p.x = -0.02;
          break;
        }
        case 'firefly': {
          // 平滑随机游走：速度缓慢转向，保持在盒子中下部活动
          p.vx += Math.sin(this.time * 0.7 + p.phase) * 0.012 * dt;
          p.vy += Math.cos(this.time * 0.53 + p.phase * 1.7) * 0.01 * dt;
          p.vx = Math.max(-0.045, Math.min(0.045, p.vx));
          p.vy = Math.max(-0.025, Math.min(0.025, p.vy));
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.x < 0.02 || p.x > 0.98) {
            p.vx *= -1;
            p.x = Math.max(0.02, Math.min(0.98, p.x));
          }
          if (p.y < 0.12 || p.y > 0.94) {
            p.vy *= -1;
            p.y = Math.max(0.12, Math.min(0.94, p.y));
          }
          break;
        }
        case 'petal': {
          // 花瓣左右飘荡着下落，同时翻滚
          p.x += Math.sin(this.time * 1.1 + p.phase) * 0.075 * dt + 0.012 * dt;
          p.y += p.vy * dt;
          p.rot += p.vr * dt;
          if (p.y > 1.05) {
            p.y = rnd(-0.12, -0.01);
            p.x = rnd(0, 1);
          }
          if (p.x > 1.03) p.x = -0.03;
          break;
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 摆件小动画：杯口热气 / 鱼缸游鱼 / 辉光管时间
// ---------------------------------------------------------------------------

export interface SteamPuff {
  x: number;
  y: number;
  age: number;
  life: number;
  drift: number;
  seed: number;
}

/** 打字后杯子冒热气：打字让“水温”升高，停手后慢慢凉下去。 */
export class CupSteamSim {
  private puffs: SteamPuff[] = [];
  private heat = 0;
  private emitIn = 0;
  private time = 0;

  /** 引擎在每次敲键时调用。 */
  onTyping(strength = 1): void {
    this.heat = Math.min(1, this.heat + 0.16 * strength);
  }

  /** 猫来喝水时杯子被“用”了一下，也会冒一点热气。 */
  onSip(): void {
    this.heat = Math.min(1, this.heat + 0.5);
  }

  get warm(): boolean {
    return this.heat > 0.08;
  }

  get list(): readonly SteamPuff[] {
    return this.puffs;
  }

  step(dt: number): void {
    dt = Math.min(0.1, Math.max(0, dt));
    this.time += dt;
    this.heat = Math.max(0, this.heat - dt / 14);
    if (this.heat > 0.08) {
      this.emitIn -= dt;
      if (this.emitIn <= 0) {
        this.emitIn = 0.42 - this.heat * 0.2;
        if (this.puffs.length < 10) {
          this.puffs.push({
            x: (Math.random() - 0.5) * 0.3,
            y: 0,
            age: 0,
            life: 1.5 + Math.random() * 0.7,
            drift: (Math.random() - 0.5) * 0.5,
            seed: Math.random(),
          });
        }
      }
    }
    for (const p of this.puffs) p.age += dt;
    this.puffs = this.puffs.filter((p) => p.age < p.life);
  }

  /** 0–1 的不透明度与上升进度，渲染层按它画。 */
  static alpha(p: SteamPuff, time: number): number {
    const u = p.age / p.life;
    return Math.sin(Math.min(1, u) * Math.PI) * 0.55 * (0.8 + 0.2 * Math.sin(time * 2 + p.seed * 6));
  }
}

/** 第 i 条小鱼在时刻 t 的归一化位置与朝向（水缸内 0–1 坐标，y 向下）。 */
export function fishPose(t: number, index: number): { x: number; y: number; angle: number; flip: boolean } {
  const speed = 0.11 + index * 0.027;
  const lane = 0.34 + index * 0.2;
  const x = 0.5 + Math.sin(t * speed * 6.28 + index * 2.1) * 0.33;
  const y = lane + Math.sin(t * 0.9 + index * 1.3) * 0.05;
  const dx = Math.cos(t * speed * 6.28 + index * 2.1);
  const flip = dx < 0;
  return { x, y, angle: 0, flip };
}

/** 辉光管时钟：返回 HH 与 MM 四位数字，以及冒号是否点亮（每秒闪一次）。 */
export function nixieTime(now: Date = new Date()): { digits: [number, number, number, number]; colon: boolean } {
  const h = now.getHours();
  const m = now.getMinutes();
  const colon = now.getMilliseconds() < 500;
  return {
    digits: [Math.floor(h / 10) % 10, h % 10, Math.floor(m / 10) % 10, m % 10],
    colon,
  };
}
