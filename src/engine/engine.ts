import type { LevelConfig } from '../shared/types';
import { Rng } from './rng';
import { Frame } from './frame';
import {
  ST_CHECKING,
  ST_DOUBLE,
  ST_FLAT,
  ST_ROAM,
  ST_SETTLED,
  Worm,
  stateName,
} from './worm';
import { clamp, normAngle, turnToward, wanderStep } from './geometry';

// ---------- 调参常量 ----------

export const TPS = 60;
const BASE_SPEED = 0.95; // 本地单位 / tick（爬完整片蔟约 30~50 秒，留出翻蔟决策窗口）
const DRAIN_ROAM = 1.15 / TPS; // 体力 / tick（约 80 秒耗尽，迫使玩家动手）
const DRAIN_CHECK = 0.5 / TPS;
const WIND_DRAIN_MULT = 1.3;
const TURN_RATE = 0.22; // rad / tick
const W_CLIMB = 1.15;
const W_DARK = 1.0;
const W_CELL = 0.62;
const W_WANDER = 0.55;
const W_WIND = 0.7;
const WALL_MARGIN = 2.2;
const CHECK_TICKS = 180; // 绕圈试壁约 3 秒
const SETTLE_TICKS = 360; // 结茧 6 秒
const FLAT_TICKS = 240;
const TRAIL_EVERY = 10;
const MAX_EVENTS = 240;
const REJECT_COOLDOWN = 360; // 6 秒内不再选同一格
const TARGET_REDECIDE = 360; // 6 秒重新评估目标
const SENSE_RADIUS = 11;
/** 试壁期间允许后来者钻进同一格的窗口（之后格门锁死，杜绝双宫） */
const DOUBLE_ENTRY_WINDOW = 20;

export interface EngineStats {
  total: number;
  roam: number;
  checking: number;
  settled: number;
  double: number;
  flat: number;
  goodRate: number;
  doubleRate: number;
  flatRate: number;
  stars: number;
  finished: boolean;
  elapsedSec: number;
}

export class Engine {
  readonly level: LevelConfig;
  readonly rng: Rng;
  readonly frames: Frame[];
  readonly worms: Worm[] = [];
  tick = 0;
  fanOn: boolean;
  finished = false;
  private totalTicks: number;
  private statsListeners: ((s: EngineStats) => void)[] = [];

  constructor(level: LevelConfig, seed: number) {
    this.level = level;
    this.rng = new Rng(seed);
    this.frames = level.frames.map((cfg, i) => new Frame(i, cfg));
    this.fanOn = level.fanOn;
    this.totalTicks = level.durationSec * TPS;
    this.spawn();
  }

  onStats(fn: (s: EngineStats) => void): void {
    this.statsListeners.push(fn);
  }

  // ---------- 放蚕：熟蚕匾铺在蔟脚下（蔟片底部一条） ----------

  private spawn(): void {
    let id = 0;
    this.frames.forEach((frame, fi) => {
      const n = this.level.wormCounts[fi] ?? 0;
      for (let i = 0; i < n; i++) {
        const x = this.rng.range(WALL_MARGIN, frame.width - WALL_MARGIN);
        const y = frame.height - this.rng.range(1, frame.kind.margin + 2);
        const size = this.rng.range(0.8, 1.25);
        const stamina = this.rng.range(85, 96);
        const w = new Worm(id++, frame.id, x, y, -Math.PI / 2 + this.rng.range(-0.6, 0.6), size, stamina);
        w.trail.push(0, x, y, ST_ROAM);
        this.worms.push(w);
      }
    });
  }

  // ---------- 玩家操作 ----------

  setTilt(frameId: number, value: number): void {
    const f = this.frames[frameId];
    if (f) f.tilt = clamp(value, -1, 1);
  }

  flip(frameId: number): { ok: boolean; reason?: string; nextFlipAt: number } {
    const f = this.frames[frameId];
    if (!f) return { ok: false, reason: '没有这片蔟', nextFlipAt: 0 };
    const cd = this.level.flipCooldownSec * TPS;
    if (this.tick - f.lastFlipTick < cd) {
      return { ok: false, reason: `翻蔟冷却中（${Math.ceil((cd - (this.tick - f.lastFlipTick)) / TPS)} 秒）`, nextFlipAt: f.lastFlipTick + cd };
    }
    f.flipCount++;
    f.lastFlipTick = this.tick;
    for (const w of this.worms) {
      if (w.frameId !== frameId || !w.active) continue;
      // 本体坐标不变，物理朝向反转：掉头找新的高处。
      // 目标格保留——蚕记得自己要找什么格，只是换个方向过去（翻蔟不该白费已花的体力）
      w.heading = normAngle(w.heading + Math.PI);
      if (w.state === ST_CHECKING) {
        // 正在试壁的蚕被翻面打断，退回漫游但保留该格为目标
        const cell = f.cells[w.checkCell];
        if (cell && cell.reservedBy === w.id) cell.reservedBy = -1;
        w.state = ST_ROAM;
        w.targetCell = w.checkCell;
        w.checkCell = -1;
        w.retargetAt = this.tick + TARGET_REDECIDE;
      }
      w.rejectCells.clear();
      w.events.push(`t=${(this.tick / TPS).toFixed(1)}s 翻蔟，掉头重新找高处`);
    }
    return { ok: true, nextFlipAt: this.tick + cd };
  }

  setLamp(frameId: number, index: number, on: boolean): void {
    const f = this.frames[frameId];
    if (f && index >= 0 && index < f.lampsOn.length) f.lampsOn[index] = on;
  }

  setFan(on: boolean): void {
    this.fanOn = on;
  }

  /** 手动捡蚕：放到指定蔟片底部中央附近，重新开始找格 */
  pickup(wormId: number, destFrameId: number): boolean {
    const w = this.worms[wormId];
    const f = this.frames[destFrameId];
    if (!w || !f || !w.active) return false;
    if (w.state === ST_CHECKING) {
      const old = this.frames[w.frameId];
      const cell = old.cells[w.checkCell];
      if (cell && cell.reservedBy === w.id) cell.reservedBy = -1;
    }
    w.frameId = destFrameId;
    w.lx = f.width / 2 + this.rng.range(-6, 6);
    w.ly = f.height - this.rng.range(1.5, f.kind.margin + 2);
    w.heading = -Math.PI / 2 + this.rng.range(-0.5, 0.5);
    w.state = ST_ROAM;
    w.targetCell = -1;
    w.checkCell = -1;
    w.rejectCells.clear();
    w.stamina = Math.max(w.stamina, 35); // 救回一口体力，但不补满
    w.events.push(`t=${(this.tick / TPS).toFixed(1)}s 被手动捡到蔟片 ${destFrameId + 1}`);
    return true;
  }

  /** 自动捡到空格最多的蔟片（多匾关卡用），返回目标蔟片 id；无可捡则 -1 */
  pickupToEmptiest(wormId: number): number {
    const w = this.worms[wormId];
    if (!w || !w.active) return -1;
    let bestFrame = w.frameId;
    let bestFree = -1;
    for (const f of this.frames) {
      let free = 0;
      for (const cell of f.cells) if (cell.occupant < 0 && cell.reservedBy < 0) free++;
      if (free > bestFree) {
        bestFree = free;
        bestFrame = f.id;
      }
    }
    // 投放到该匾空格质心附近，而不是底部
    const ok = this.pickup(wormId, bestFrame);
    if (!ok) return -1;
    const f = this.frames[bestFrame];
    const open = f.cells.filter((c) => c.occupant < 0 && c.reservedBy < 0);
    if (open.length > 0) {
      const gx = open.reduce((a, c) => a + c.cx, 0) / open.length;
      const gy = open.reduce((a, c) => a + c.cy, 0) / open.length;
      w.lx = gx + this.rng.range(-3, 3);
      w.ly = gy + this.rng.range(-3, 3);
    }
    return bestFrame;
  }

  // ---------- 主循环 ----------

  step(): void {
    if (this.finished) return;
    this.tick++;
    for (const w of this.worms) {
      if (w.state === ST_ROAM) this.tickRoam(w);
      else if (w.state === ST_CHECKING) this.tickCheck(w);
      else if (w.state === ST_SETTLED || w.state === ST_DOUBLE) this.tickCocoon(w);
      else if (w.state === ST_FLAT) this.tickFlat(w);
      this.recordTrail(w);
    }
    if (this.worms.every((w) => !w.active)) this.finish();
    else if (this.tick >= this.totalTicks) this.finish();
  }

  private finish(): void {
    if (this.finished) return;
    this.finished = true;
    // 超时仍在乱爬的蚕，全部吐平板丝
    for (const w of this.worms) {
      if (w.active) {
        w.state = ST_FLAT;
        w.flatProgress = 0;
        w.events.push(`t=${(this.tick / TPS).toFixed(1)}s 超时未结茧，吐平板丝`);
      }
    }
    for (const fn of this.statsListeners) fn(this.getStats());
  }

  // ---------- ROAM：爬高 + 避光 + 找角落 ----------

  private tickRoam(w: Worm): void {
    const f = this.frames[w.frameId];
    this.drain(w, DRAIN_ROAM);
    if (w.stamina <= 0) {
      this.goFlat(w);
      return;
    }

    // 目标格到期重选
    if (w.targetCell >= 0 && (this.tick >= w.retargetAt || !this.cellStillOpen(f, w.targetCell))) {
      w.targetCell = -1;
    }
    if (w.targetCell < 0) this.chooseTarget(w, f);

    // 物理坐标（光照与风扇作用于房间方向）
    const phys = f.toPhysical(w.lx, w.ly);
    let fx = 0;
    let fy = 0;

    // 1) 爬高：倾斜抬高的一端；平放时保留微弱向上本能
    const climb = normAngle(this.climbHeading(f));
    const climbStrength = 0.35 + 0.65 * Math.abs(f.tilt);
    fx += Math.cos(climb) * W_CLIMB * climbStrength;
    fy += Math.sin(climb) * W_CLIMB * climbStrength;

    // 2) 避光：沿光照梯度反方向
    const g = f.lightGradientPhysical(phys.x, phys.y);
    fx += -g.x * W_DARK;
    fy += -g.y * W_DARK;

    // 3) 目标格吸引
    if (w.targetCell >= 0) {
      const cell = f.cells[w.targetCell];
      const tp = f.toPhysical(cell.cx, cell.cy);
      const dx = tp.x - phys.x;
      const dy = tp.y - phys.y;
      const m = Math.hypot(dx, dy) || 1;
      fx += (dx / m) * W_CELL;
      fy += (dy / m) * W_CELL;
    }

    // 4) 风扇（房间固定向右吹）+ 漫游抖动
    if (this.fanOn) fx += W_WIND;
    const wander = wanderStep(this.rng, w.heading);
    fx += Math.cos(wander) * W_WANDER;
    fy += Math.sin(wander) * W_WANDER;

    // 软撞墙：靠近边缘往回拨
    const wall = this.wallForce(f, phys);
    fx += wall.x;
    fy += wall.y;

    const targetHeading = Math.atan2(fy, fx);
    w.heading = turnToward(w.heading, targetHeading, TURN_RATE);
    const speed = BASE_SPEED * (0.85 + 0.3 * (1.25 - w.size) / 0.45);
    const nx = phys.x + Math.cos(w.heading) * speed;
    const ny = phys.y + Math.sin(w.heading) * speed;
    const local = f.toLocal(clamp(nx, 0.5, f.width - 0.5), clamp(ny, 0.5, f.height - 0.5));
    w.lx = local.x;
    w.ly = local.y;

    // 进入目标格 → 绕圈试壁
    if (w.targetCell >= 0) {
      const cell = f.cells[w.targetCell];
      if (cell && this.insideCell(f, w, cell)) this.enterChecking(w, f, cell);
    }
  }

  private climbHeading(f: Frame): number {
    // tilt>0：本地 -y 抬高 → 物理上朝向 -y；翻面后物理方向自动反过来
    const localAngle = -Math.PI / 2 + f.tilt * (Math.PI / 2 - 0.12);
    if (f.flipCount % 2 === 0) return localAngle;
    return normAngle(localAngle + Math.PI);
  }

  private wallForce(f: Frame, p: { x: number; y: number }): { x: number; y: number } {
    let x = 0;
    let y = 0;
    if (p.x < WALL_MARGIN) x += (WALL_MARGIN - p.x) * 0.8;
    if (p.x > f.width - WALL_MARGIN) x -= (p.x - (f.width - WALL_MARGIN)) * 0.8;
    if (p.y < WALL_MARGIN) y += (WALL_MARGIN - p.y) * 0.8;
    if (p.y > f.height - WALL_MARGIN) y -= (p.y - (f.height - WALL_MARGIN)) * 0.8;
    return { x, y };
  }

  // ---------- 选格：就近 + 遮挡角落 + 暗光 ----------

  private chooseTarget(w: Worm, f: Frame): void {
    const phys = f.toPhysical(w.lx, w.ly);
    const candidates: { idx: number; score: number }[] = [];
    for (let i = 0; i < f.cells.length; i++) {
      const cell = f.cells[i];
      // 已结茧（含双宫）的格不可再进；正在试壁的格仍可被后来者选中——双宫的来源
      if (cell.occupant >= 0) continue;
      if ((w.rejectCells.get(i) ?? 0) > this.tick) continue;
      const cp = f.toPhysical(cell.cx, cell.cy);
      const d = Math.hypot(cp.x - phys.x, cp.y - phys.y);
      if (d > SENSE_RADIUS * 2.2) continue;
      // 四壁遮挡：靠边的格子遮挡面更多，越角落越喜欢
      const enclosure = this.enclosureScore(cell, f);
      const dark = 1 - f.lightPhysical(cp.x, cp.y);
      // 别人正在试壁的格重罚：正常蚕会绕开，只有挤到眼前才撞格（双宫来源）
      const busyPenalty = cell.reservedBy >= 0 ? 2.4 : 0;
      const score = enclosure * 1.4 + dark * 1.1 - d / (SENSE_RADIUS * 2.2) - busyPenalty + this.rng.range(0, 0.6);
      candidates.push({ idx: i, score });
    }
    if (candidates.length === 0) {
      // 感知范围内没有可用格：保持无目标状态，沿爬高/避光本能乱爬，等别处空出来
      w.targetCell = -1;
      w.retargetAt = this.tick + 90;
      return;
    }
    candidates.sort((a, b) => b.score - a.score);
    // 前 8 名里抽一个，群体分流、减少撞格
    const top = candidates.slice(0, Math.min(8, candidates.length));
    const pick = top[this.rng.int(0, top.length)];
    w.targetCell = pick.idx;
    w.retargetAt = this.tick + TARGET_REDECIDE;
  }

  private enclosureScore(cell: { row: number; col: number }, f: Frame): number {
    let walls = 0;
    if (cell.row === 0 || cell.row === f.kind.rows - 1) walls++;
    if (cell.col === 0 || cell.col === f.kind.cols - 1) walls++;
    // 内部格四壁齐全也有基础分，角落格最高
    return 0.6 + walls * 0.35;
  }

  private cellStillOpen(f: Frame, idx: number): boolean {
    const cell = f.cells[idx];
    if (cell.occupant >= 0) return false;
    return true;
  }

  private insideCell(f: Frame, w: Worm, cell: { cx: number; cy: number; size: string }): boolean {
    const r = f.kind.cell * 0.62;
    return Math.abs(w.lx - cell.cx) < r && Math.abs(w.ly - cell.cy) < r;
  }

  // ---------- CHECKING：绕一圈试四壁 ----------

  private enterChecking(w: Worm, f: Frame, cell: (typeof f.cells)[number]): void {
    if (cell.occupant >= 0) {
      // 格已结茧：进不去，退出来
      this.reject(w, f, w.targetCell);
      return;
    }
    if (cell.reservedBy >= 0 && cell.reservedBy !== w.id) {
      // 已有蚕在试壁：若它还在双宫进入窗口内，就一起绕；否则格门已锁，退出
      const first = this.worms[cell.reservedBy];
      if (!first || first.state !== ST_CHECKING || this.tick - first.checkEnteredAt >= DOUBLE_ENTRY_WINDOW) {
        this.reject(w, f, w.targetCell);
        return;
      }
      w.events.push(`t=${(this.tick / TPS).toFixed(1)}s 钻进已有蚕的 ${cell.row + 1} 行 ${cell.col + 1} 列`);
    }
    if (cell.reservedBy < 0) cell.reservedBy = w.id;
    w.state = ST_CHECKING;
    w.checkCell = w.targetCell;
    w.checkEndAt = this.tick + CHECK_TICKS;
    w.checkEnteredAt = this.tick;
    w.orbitDir = this.rng.next() < 0.5 ? 1 : -1;
    w.orbitAngle = this.rng.range(0, Math.PI * 2);
    w.events.push(`t=${(this.tick / TPS).toFixed(1)}s 进入 ${cell.row + 1} 行 ${cell.col + 1} 列，绕圈试壁`);
  }

  private tickCheck(w: Worm): void {
    const f = this.frames[w.frameId];
    const cell = f.cells[w.checkCell];
    if (!cell) {
      w.state = ST_ROAM;
      return;
    }
    this.drain(w, DRAIN_CHECK);
    if (w.stamina <= 0) {
      if (cell.reservedBy === w.id) cell.reservedBy = -1;
      this.goFlat(w);
      return;
    }

    // 沿格内壁绕圈（试四壁）
    w.orbitAngle += w.orbitDir * 0.09;
    const orbitR = f.kind.cell * 0.26;
    w.lx = cell.cx + Math.cos(w.orbitAngle) * orbitR;
    w.ly = cell.cy + Math.sin(w.orbitAngle) * orbitR;
    w.heading = normAngle(w.orbitAngle + (w.orbitDir > 0 ? Math.PI / 2 : -Math.PI / 2));

    if (this.tick >= w.checkEndAt) this.resolveCheck(w, f, cell);
  }

  private resolveCheck(w: Worm, f: Frame, cell: (typeof f.cells)[number]): void {
    // 体型不合：大蚕进小格
    if (cell.size === 'small' && w.size > 1.1) {
      this.reject(w, f, w.checkCell, '格子太小，退出来继续找');
      return;
    }

    if (cell.occupant >= 0) {
      // 先到的蚕已结茧：同格裁决——按概率双宫，否则退出
      if (this.rng.next() < this.level.doubleChance) {
        if (cell.reservedBy === w.id) cell.reservedBy = -1;
        w.state = ST_DOUBLE;
        w.settledAt = this.tick;
        w.cocoonProgress = 0.05;
        w.events.push(`t=${(this.tick / TPS).toFixed(1)}s 与蚕 #${cell.occupant} 同格，结成双宫茧`);
        return;
      }
      this.reject(w, f, w.checkCell);
      return;
    }

    // 两条蚕都在试壁、都还没占格：后完成试壁的蚕触发同格裁决
    if (cell.reservedBy >= 0 && cell.reservedBy !== w.id) {
      const first = this.worms[cell.reservedBy];
      if (first && first.state === ST_CHECKING && first.checkCell === w.checkCell) {
        if (this.rng.next() < this.level.doubleChance) {
          // 双宫：先到者也立刻成双宫，格内两条一起结
          first.state = ST_DOUBLE;
          first.settledAt = this.tick;
          first.cocoonProgress = 0.05;
          cell.occupant = first.id;
          cell.reservedBy = -1;
          w.state = ST_DOUBLE;
          w.settledAt = this.tick;
          w.cocoonProgress = 0.05;
          first.events.push(`t=${(this.tick / TPS).toFixed(1)}s 与蚕 #${w.id} 同格，结成双宫茧`);
          w.events.push(`t=${(this.tick / TPS).toFixed(1)}s 与蚕 #${first.id} 同格，结成双宫茧`);
          return;
        }
        // 没成双宫：后来者退出，先到者正常结茧
        this.reject(w, f, w.checkCell, '同格太挤，退出继续找');
        return;
      }
    }

    // 接受：占格结茧
    cell.occupant = w.id;
    cell.reservedBy = -1;
    w.state = ST_SETTLED;
    w.settledAt = this.tick;
    w.cocoonProgress = 0;
    w.targetCell = -1;
    w.events.push(`t=${(this.tick / TPS).toFixed(1)}s 四壁合适，在 ${cell.row + 1} 行 ${cell.col + 1} 列结茧`);
  }

  private reject(w: Worm, f: Frame, cellIdx: number, reason = '格子已被占用，退出继续找'): void {
    const cell = f.cells[cellIdx];
    if (cell && cell.reservedBy === w.id) cell.reservedBy = -1;
    if (cell) cell.rejectUntil = this.tick + REJECT_COOLDOWN;
    w.rejectCells.set(cellIdx, this.tick + REJECT_COOLDOWN);
    w.state = ST_ROAM;
    w.checkCell = -1;
    w.targetCell = -1;
    w.heading = normAngle(w.heading + Math.PI * 0.8); // 掉头出来
    w.events.push(`t=${(this.tick / TPS).toFixed(1)}s ${reason}`);
    if (w.events.length > MAX_EVENTS) w.events.splice(0, w.events.length - MAX_EVENTS);
  }

  // ---------- 结茧 / 平板丝 ----------

  private tickCocoon(w: Worm): void {
    w.cocoonProgress = clamp(w.cocoonProgress + 1 / SETTLE_TICKS, 0, 1);
  }

  private goFlat(w: Worm): void {
    w.state = ST_FLAT;
    w.flatProgress = 0;
    w.targetCell = -1;
    w.checkCell = -1;
    w.events.push(`t=${(this.tick / TPS).toFixed(1)}s 体力耗尽，原地吐平板丝`);
    if (w.events.length > MAX_EVENTS) w.events.splice(0, w.events.length - MAX_EVENTS);
  }

  private tickFlat(w: Worm): void {
    w.flatProgress = clamp(w.flatProgress + 1 / FLAT_TICKS, 0, 1);
  }

  private drain(w: Worm, amount: number): void {
    const mult = this.fanOn ? WIND_DRAIN_MULT : 1;
    // 大体型耗得略快
    const sizeMult = 0.9 + (w.size - 0.8) * 0.4;
    w.stamina = Math.max(0, w.stamina - amount * mult * sizeMult);
  }

  // ---------- 轨迹 ----------

  private recordTrail(w: Worm): void {
    w.trailAcc++;
    if (w.trailAcc < TRAIL_EVERY) return;
    w.trailAcc = 0;
    w.trail.push(this.tick, w.lx, w.ly, w.state);
  }

  getTrail(wormId: number): { wormId: number; size: number; points: { t: number; x: number; y: number; state: string }[]; events: string[] } | null {
    const w = this.worms[wormId];
    if (!w) return null;
    const points = [];
    for (let i = 0; i < w.trail.length; i += 4) {
      points.push({ t: w.trail[i] / TPS, x: w.trail[i + 1], y: w.trail[i + 2], state: stateName(w.trail[i + 3]) });
    }
    return { wormId, size: w.size, points, events: [...w.events] };
  }

  // ---------- 统计评星 ----------

  getStats(): EngineStats {
    let roam = 0;
    let checking = 0;
    let settled = 0;
    let double = 0;
    let flat = 0;
    for (const w of this.worms) {
      if (w.state === ST_ROAM) roam++;
      else if (w.state === ST_CHECKING) checking++;
      else if (w.state === ST_SETTLED) settled++;
      else if (w.state === ST_DOUBLE) double++;
      else flat++;
    }
    const total = this.worms.length || 1;
    const goodRate = settled / total;
    const doubleRate = double / total;
    const flatRate = flat / total;
    const stars = this.rateStars(goodRate, doubleRate, flatRate);
    return {
      total: this.worms.length,
      roam,
      checking,
      settled,
      double,
      flat,
      goodRate,
      doubleRate,
      flatRate,
      stars,
      finished: this.finished,
      elapsedSec: this.tick / TPS,
    };
  }

  private rateStars(goodRate: number, doubleRate: number, flatRate: number): number {
    const t = this.level.stars;
    let stars = 1;
    if (goodRate >= t.goodRate && doubleRate <= t.doubleRate && flatRate <= t.flatRate) stars = 3;
    else if (goodRate >= t.goodRate - 0.12 && doubleRate <= t.doubleRate + 0.06 && flatRate <= t.flatRate + 0.06) stars = 2;
    return stars;
  }
}
