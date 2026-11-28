import type { LightZone } from '../shared/types';
import { Rng } from './rng';

export interface Vec {
  x: number;
  y: number;
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/** 角度插值：走最短弧，amount 为每 tick 转角（弧度） */
export function turnToward(heading: number, target: number, amount: number): number {
  let d = target - heading;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  if (Math.abs(d) <= amount) return target;
  return heading + Math.sign(d) * amount;
}

export function normAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// ---------- 光照场 ----------

/** 某蔟片本地坐标处的光照 0..1（zones 用归一化坐标，需乘蔟片宽高） */
export function lightAt(
  nx: number,
  ny: number,
  zones: LightZone[],
  active: boolean[],
): number {
  let l = 0.08; // 环境弱光
  for (let i = 0; i < zones.length; i++) {
    if (!active[i]) continue;
    const z = zones[i];
    const dx = nx - z.x;
    const dy = ny - z.y;
    const d2 = dx * dx + dy * dy;
    // 类高斯衰减：半径处约剩 1/4
    l += z.intensity * Math.exp(-(d2 / (z.r * z.r * 0.72)));
  }
  return Math.min(1, l);
}

/**
 * 光照梯度方向（归一化向量）：指向光变强的方向。
 * 蚕避光时取反方向。采样步长 1.2 本地单位。
 */
export function lightGradient(
  x: number,
  y: number,
  w: number,
  h: number,
  zones: LightZone[],
  active: boolean[],
): Vec {
  const e = 1.2;
  const lx = lightAt((x - e) / w, y / h, zones, active);
  const rx = lightAt((x + e) / w, y / h, zones, active);
  const uy = lightAt(x / w, (y - e) / h, zones, active);
  const dy = lightAt(x / w, (y + e) / h, zones, active);
  const gx = rx - lx;
  const gy = dy - uy;
  const m = Math.hypot(gx, gy);
  if (m < 1e-5) return { x: 0, y: 0 };
  return { x: gx / m, y: gy / m };
}

/** 漫游抖动方向：缓慢旋转的随机航向 */
export function wanderStep(rng: Rng, heading: number): number {
  return normAngle(heading + rng.range(-0.55, 0.55));
}
