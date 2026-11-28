// 共享类型：主线程 / Worker / 无头调参脚本三方共用

export type WormState = 'ROAM' | 'CHECKING' | 'SETTLED' | 'DOUBLE' | 'FLAT';

export type FrameKindId = 'fangge156' | 'fangge162' | 'fangge108' | 'fangge200';

/** 蔟片规格（方格蔟） */
export interface FrameKind {
  id: FrameKindId;
  name: string;
  /** 行数（沿蔟片长边，本地 y 方向） */
  rows: number;
  /** 列数（横向，本地 x 方向） */
  cols: number;
  /** 每格本地坐标边长（单位：蔟片本地 cm） */
  cell: number;
  /** 蔟片内边距 */
  margin: number;
  /** 小格占比（尺寸偏大的熟蚕进不去） */
  smallRatio: number;
}

export type LightLayout = 'left-window' | 'top-lamps' | 'side-lamps' | 'spotlight';

export interface LightZone {
  /** 蔟片本地归一化坐标 0..1 */
  x: number;
  y: number;
  /** 归一化半径 */
  r: number;
  /** 光照强度 0..1 */
  intensity: number;
  /** 是否可由玩家开关（窗户不可关） */
  toggleable: boolean;
  label: string;
}

export interface FrameConfig {
  kind: FrameKindId;
  light: LightLayout;
  /** 开局蔟架倾斜 -1..1（老蚕农没调平的架子会偏向一头） */
  initialTilt?: number;
}

export interface LevelConfig {
  id: number;
  name: string;
  brief: string;
  frames: FrameConfig[];
  wormCounts: number[];
  /** 关卡时长（秒） */
  durationSec: number;
  /** 风扇初始开关 */
  fanOn: boolean;
  /** 翻蔟冷却（秒） */
  flipCooldownSec: number;
  /** 双宫茧触发概率基准 */
  doubleChance: number;
  stars: { goodRate: number; doubleRate: number; flatRate: number };
  /** 教学提示 */
  tips: string[];
}

// ---------- Worker 通信协议 ----------

export interface StartCmd {
  type: 'start';
  level: LevelConfig;
  seed: number;
}

export interface TiltCmd {
  type: 'tilt';
  frameId: number;
  /** -1（左低右高）.. 1（左高右低） */
  value: number;
}

export interface FlipCmd {
  type: 'flip';
  frameId: number;
}

export interface LampCmd {
  type: 'lamp';
  frameId: number;
  index: number;
  on: boolean;
}

export interface FanCmd {
  type: 'fan';
  on: boolean;
}

export interface PickupCmd {
  type: 'pickup';
  wormId: number;
  frameId: number;
}

export interface PickupAutoCmd {
  type: 'pickup-auto';
  wormId: number;
}

export interface ControlCmd {
  type: 'pause' | 'resume' | 'speed';
  value?: number;
}

export interface TrailRequestCmd {
  type: 'trail-req';
  wormId: number;
}

export type MainToWorker =
  | StartCmd
  | TiltCmd
  | FlipCmd
  | LampCmd
  | FanCmd
  | PickupCmd
  | PickupAutoCmd
  | ControlCmd
  | TrailRequestCmd;

/** 每帧快照：Int16Array（位置/朝向）+ Uint8Array（状态/尺寸/体力） */
export interface SnapshotPayload {
  tick: number;
  /** 每片一个 ArrayBuffer，布局见 engine/snapshot.ts */
  buffers: ArrayBuffer[];
  frameCount: number;
}

export interface StatsPayload {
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

export interface TrailPoint {
  t: number;
  x: number;
  y: number;
  state: WormState;
}

export interface TrailPayload {
  wormId: number;
  size: number;
  points: TrailPoint[];
  events: string[];
}

export interface FlipResultPayload {
  frameId: number;
  ok: boolean;
  reason?: string;
  nextFlipAt: number;
}

export interface PickupResultPayload {
  wormId: number;
  ok: boolean;
  reason?: string;
  frameId: number;
}

export type WorkerToMain =
  | { type: 'snapshot'; payload: SnapshotPayload }
  | { type: 'stats'; payload: StatsPayload }
  | { type: 'trail'; payload: TrailPayload }
  | { type: 'flip-result'; payload: FlipResultPayload }
  | { type: 'pickup-result'; payload: PickupResultPayload }
  | { type: 'ready' };
