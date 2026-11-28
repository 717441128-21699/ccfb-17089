/// <reference lib="webworker" />
import { Engine, TPS } from './engine';
import { encodeFrameSnapshot } from './snapshot';
import type {
  FlipResultPayload,
  MainToWorker,
  PickupResultPayload,
  StatsPayload,
  TrailPayload,
  WorkerToMain,
} from '../shared/types';

let engine: Engine | null = null;
let paused = false;
let speed = 1;
let accumulator = 0;
let lastTime = 0;
let snapshotCounter = 0;
const SNAPSHOT_EVERY = 2; // 30Hz 快照（推演仍 60TPS）
const STATS_EVERY = TPS / 4; // 4Hz 统计

function post(msg: WorkerToMain, transfer: Transferable[] = []): void {
  (self as unknown as Worker).postMessage(msg, transfer);
}

function loop(now: number): void {
  if (!engine) return;
  if (lastTime === 0) lastTime = now;
  let dt = (now - lastTime) / 1000;
  lastTime = now;
  if (dt > 0.25) dt = 0.25; // 切后台回来不追帧追到死

  if (!paused && !engine.finished) {
    accumulator += dt * speed;
    const stepDt = 1 / TPS;
    let guard = 0;
    while (accumulator >= stepDt && guard < TPS * 2) {
      engine.step();
      accumulator -= stepDt;
      guard++;
      if (engine.finished) break;
    }
    snapshotCounter++;
    if (snapshotCounter % SNAPSHOT_EVERY === 0 || engine.finished) {
      const buffers = engine.frames.map((f) => encodeFrameSnapshot(engine!, f));
      post(
        { type: 'snapshot', payload: { tick: engine.tick, buffers, frameCount: engine.frames.length } },
        buffers,
      );
    }
    if (engine.tick % STATS_EVERY === 0 || engine.finished) {
      post({ type: 'stats', payload: engine.getStats() as StatsPayload });
    }
  } else {
    accumulator = 0;
  }
  requestAnimationFrame(loop);
}

self.onmessage = (ev: MessageEvent<MainToWorker>) => {
  const cmd = ev.data;
  switch (cmd.type) {
    case 'start':
      engine = new Engine(cmd.level, cmd.seed);
      paused = false;
      speed = 1;
      accumulator = 0;
      lastTime = 0;
      post({ type: 'ready' });
      requestAnimationFrame(loop);
      break;
    case 'tilt':
      engine?.setTilt(cmd.frameId, cmd.value);
      break;
    case 'flip': {
      if (!engine) break;
      const r = engine.flip(cmd.frameId);
      post({ type: 'flip-result', payload: r as FlipResultPayload });
      break;
    }
    case 'lamp':
      engine?.setLamp(cmd.frameId, cmd.index, cmd.on);
      break;
    case 'fan':
      engine?.setFan(cmd.on);
      break;
    case 'pickup':
      engine?.pickup(cmd.wormId, cmd.frameId);
      break;
    case 'pickup-auto': {
      if (!engine) break;
      const dest = engine.pickupToEmptiest(cmd.wormId);
      const payload: PickupResultPayload =
        dest >= 0
          ? { wormId: cmd.wormId, ok: true, frameId: dest }
          : { wormId: cmd.wormId, ok: false, reason: '这条蚕已经安顿，捡不动了', frameId: -1 };
      post({ type: 'pickup-result', payload });
      break;
    }
    case 'pause':
      paused = true;
      break;
    case 'resume':
      paused = false;
      lastTime = 0;
      break;
    case 'speed':
      speed = cmd.value ?? 1;
      break;
    case 'trail-req': {
      if (!engine) break;
      const t = engine.getTrail(cmd.wormId);
      if (t) {
        post({
          type: 'trail',
          payload: {
            wormId: t.wormId,
            size: t.size,
            points: t.points.map((p) => ({ t: p.t, x: p.x, y: p.y, state: p.state as TrailPayload['points'][number]['state'] })),
            events: t.events,
          },
        });
      }
      break;
    }
  }
};
