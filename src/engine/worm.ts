import type { WormState } from '../shared/types';

export const ST_ROAM = 0;
export const ST_CHECKING = 1;
export const ST_SETTLED = 2;
export const ST_DOUBLE = 3;
export const ST_FLAT = 4;

export function stateId(s: WormState): number {
  return s === 'ROAM' ? ST_ROAM : s === 'CHECKING' ? ST_CHECKING : s === 'SETTLED' ? ST_SETTLED : s === 'DOUBLE' ? ST_DOUBLE : ST_FLAT;
}

export function stateName(id: number): WormState {
  return (['ROAM', 'CHECKING', 'SETTLED', 'DOUBLE', 'FLAT'] as const)[id] ?? 'ROAM';
}

export class Worm {
  id: number;
  frameId: number;
  /** 蔟片本体本地坐标（翻面时本体坐标不变） */
  lx: number;
  ly: number;
  heading: number;
  /** 体型 0.8..1.25，> 1.1 进不了小格 */
  size: number;
  /** 体力 0..100 */
  stamina: number;
  state: number = ST_ROAM;

  // ROAM 目标格
  targetCell = -1;
  retargetAt = 0;
  rejectCells = new Map<number, number>();

  // CHECKING 绕圈试壁
  checkCell = -1;
  checkEndAt = 0;
  checkEnteredAt = 0;
  orbitDir = 1;
  orbitAngle = 0;

  // SETTLED / DOUBLE 结茧进度 0..1
  cocoonProgress = 0;
  settledAt = 0;

  // FLAT 平板丝展开进度
  flatProgress = 0;

  // 轨迹与事件
  trail: number[] = [];
  events: string[] = [];
  trailAcc = 0;

  constructor(id: number, frameId: number, lx: number, ly: number, heading: number, size: number, stamina: number) {
    this.id = id;
    this.frameId = frameId;
    this.lx = lx;
    this.ly = ly;
    this.heading = heading;
    this.size = size;
    this.stamina = stamina;
  }

  get active(): boolean {
    return this.state === ST_ROAM || this.state === ST_CHECKING;
  }
}
