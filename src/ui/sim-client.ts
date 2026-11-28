import type {
  LevelConfig,
  MainToWorker,
  StatsPayload,
  TrailPayload,
  WorkerToMain,
} from '../shared/types';
import { decodeFrameSnapshot, type DecodedFrame } from '../engine/snapshot';

/** 主线程侧的 Worker 封装：命令下发 + 快照/统计/轨迹回调 */
export class SimClient {
  private worker: Worker;
  private frameData: DecodedFrame[] = [];
  stats: StatsPayload | null = null;
  onFrames: (frames: DecodedFrame[]) => void = () => {};
  onStats: (s: StatsPayload) => void = () => {};
  onTrail: (t: TrailPayload) => void = () => {};
  onFlipResult: (p: { frameId: number; ok: boolean; reason?: string; nextFlipAt: number }) => void = () => {};
  onPickupResult: (p: { wormId: number; ok: boolean; reason?: string; frameId: number }) => void = () => {};
  onReady: () => void = () => {};

  constructor() {
    this.worker = new Worker(new URL('../engine/sim.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (ev: MessageEvent<WorkerToMain>) => {
      const msg = ev.data;
      switch (msg.type) {
        case 'ready':
          this.onReady();
          break;
        case 'snapshot':
          this.frameData = msg.payload.buffers.map((b) => decodeFrameSnapshot(b));
          this.onFrames(this.frameData);
          break;
        case 'stats':
          this.stats = msg.payload;
          this.onStats(msg.payload);
          break;
        case 'trail':
          this.onTrail(msg.payload);
          break;
        case 'flip-result':
          this.onFlipResult(msg.payload);
          break;
        case 'pickup-result':
          this.onPickupResult(msg.payload);
          break;
      }
    };
  }

  private send(cmd: MainToWorker): void {
    this.worker.postMessage(cmd);
  }

  start(level: LevelConfig, seed: number): void {
    this.send({ type: 'start', level, seed });
  }

  setTilt(frameId: number, value: number): void {
    this.send({ type: 'tilt', frameId, value });
  }

  flip(frameId: number): void {
    this.send({ type: 'flip', frameId });
  }

  setLamp(frameId: number, index: number, on: boolean): void {
    this.send({ type: 'lamp', frameId, index, on });
  }

  setFan(on: boolean): void {
    this.send({ type: 'fan', on });
  }

  pickup(wormId: number, frameId: number): void {
    this.send({ type: 'pickup', wormId, frameId });
  }

  pickupAuto(wormId: number): void {
    this.send({ type: 'pickup-auto', wormId });
  }

  pause(): void {
    this.send({ type: 'pause' });
  }

  resume(): void {
    this.send({ type: 'resume' });
  }

  setSpeed(value: number): void {
    this.send({ type: 'speed', value });
  }

  requestTrail(wormId: number): void {
    this.send({ type: 'trail-req', wormId });
  }

  dispose(): void {
    this.worker.terminate();
  }
}
