import type { FrameConfig, FrameKind, LightZone } from '../shared/types';
import { buildLightZones, FRAME_KINDS } from '../game/levels';

export type CellSize = 'normal' | 'small';

export interface Cell {
  row: number;
  col: number;
  cx: number; // 本地坐标中心
  cy: number;
  size: CellSize;
  /** 占用蚕 id，-1 为空 */
  occupant: number;
  /** CHECKING 阶段的预约（先到先得），-1 为无 */
  reservedBy: number;
  /** 被某蚕拒绝后的冷却到期 tick，0 表示无 */
  rejectUntil: number;
}

export class Frame {
  readonly id: number;
  readonly kind: FrameKind;
  readonly cfg: FrameConfig;
  readonly width: number;
  readonly height: number;
  readonly cells: Cell[];
  readonly zones: LightZone[];
  readonly lampsOn: boolean[];
  /** 倾斜 -1..1：正值 = 本地 -y 一侧被抬高 */
  tilt = 0;
  /** 翻面次数（奇数次时蔟片在平面内旋转 180°） */
  flipCount = 0;
  lastFlipTick = -10_000;

  constructor(id: number, cfg: FrameConfig) {
    this.id = id;
    this.cfg = cfg;
    this.kind = FRAME_KINDS[cfg.kind];
    this.tilt = cfg.initialTilt ?? 0;
    const k = this.kind;
    this.width = k.margin * 2 + k.cols * k.cell;
    this.height = k.margin * 2 + k.rows * k.cell;
    this.cells = [];
    // 小格确定性地撒在蔟片上（固定行列模式，不依赖随机）
    const smallCols = new Set<number>();
    const smallTarget = Math.round(k.cols * k.rows * k.smallRatio);
    for (let i = 0; i < smallTarget; i++) smallCols.add((i * 7 + 3) % (k.cols * k.rows));
    let idx = 0;
    for (let r = 0; r < k.rows; r++) {
      for (let c = 0; c < k.cols; c++) {
        this.cells.push({
          row: r,
          col: c,
          cx: k.margin + (c + 0.5) * k.cell,
          cy: k.margin + (r + 0.5) * k.cell,
          size: smallCols.has(idx) ? 'small' : 'normal',
          occupant: -1,
          reservedBy: -1,
          rejectUntil: 0,
        });
        idx++;
      }
    }
    this.zones = buildLightZones(cfg.light);
    this.lampsOn = this.zones.map(() => true);
  }

  cellIndex(row: number, col: number): number {
    return row * this.kind.cols + col;
  }

  cellAtLocal(x: number, y: number): Cell | null {
    const k = this.kind;
    const c = Math.floor((x - k.margin) / k.cell);
    const r = Math.floor((y - k.margin) / k.cell);
    if (r < 0 || r >= k.rows || c < 0 || c >= k.cols) return null;
    return this.cells[this.cellIndex(r, c)];
  }

  /** 物理坐标（翻面后旋转 180°）→ 蔟片本体本地坐标 */
  toLocal(px: number, py: number): { x: number; y: number } {
    if (this.flipCount % 2 === 0) return { x: px, y: py };
    return { x: this.width - px, y: this.height - py };
  }

  /** 蔟片本体本地坐标 → 当前物理坐标 */
  toPhysical(lx: number, ly: number): { x: number; y: number } {
    if (this.flipCount % 2 === 0) return { x: lx, y: ly };
    return { x: this.width - lx, y: this.height - ly };
  }

  /** 光照只认房间方向：直接用物理归一化坐标查 */
  lightPhysical(px: number, py: number): number {
    let l = 0.08;
    for (let i = 0; i < this.zones.length; i++) {
      if (!this.lampsOn[i]) continue;
      const z = this.zones[i];
      const dx = px / this.width - z.x;
      const dy = py / this.height - z.y;
      const d2 = dx * dx + dy * dy;
      l += z.intensity * Math.exp(-(d2 / (z.r * z.r * 0.72)));
    }
    return Math.min(1, l);
  }

  lightGradientPhysical(px: number, py: number): { x: number; y: number } {
    const e = 1.2;
    const lx = this.lightPhysical(Math.max(0, px - e), py);
    const rx = this.lightPhysical(Math.min(this.width, px + e), py);
    const uy = this.lightPhysical(px, Math.max(0, py - e));
    const dy = this.lightPhysical(px, Math.min(this.height, py + e));
    const gx = rx - lx;
    const gy = dy - uy;
    const m = Math.hypot(gx, gy);
    if (m < 1e-5) return { x: 0, y: 0 };
    return { x: gx / m, y: gy / m };
  }
}
