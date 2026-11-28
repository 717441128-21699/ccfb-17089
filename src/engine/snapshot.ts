import { Engine } from './engine';
import { Frame } from './frame';
import { Worm } from './worm';

// 每片蔟一个 ArrayBuffer：3 个 Int16 头（条数、蔟宽、蔟高，×100 定点），
// 每条蚕 10 字节：Int16 x, Int16 y, Int16 heading*100 | Uint8 状态, 体型*100, 体力, 进度*100
const HEADER_SHORTS = 3;
const PER_WORM = 10;

export function encodeFrameSnapshot(engine: Engine, frame: Frame): ArrayBuffer {
  const list: Worm[] = [];
  for (const w of engine.worms) if (w.frameId === frame.id) list.push(w);
  const headerBytes = HEADER_SHORTS * 2;
  const buf = new ArrayBuffer(headerBytes + list.length * PER_WORM);
  const i16 = new Int16Array(buf, 0, HEADER_SHORTS);
  i16[0] = list.length;
  i16[1] = Math.round(frame.width * 100);
  i16[2] = Math.round(frame.height * 100);
  const u8 = new Uint8Array(buf);
  let off = headerBytes;
  for (const w of list) {
    const phys = frame.toPhysical(w.lx, w.ly);
    const view16 = new Int16Array(buf, off, 3);
    view16[0] = Math.round(phys.x * 100);
    view16[1] = Math.round(phys.y * 100);
    let hd = Math.round(w.heading * 100);
    if (hd < -32768) hd = -32768;
    if (hd > 32767) hd = 32767;
    view16[2] = hd;
    const p = off + 6;
    u8[p] = w.state;
    u8[p + 1] = Math.round(w.size * 100);
    u8[p + 2] = Math.round(w.stamina);
    u8[p + 3] = Math.round(Math.max(w.cocoonProgress, w.flatProgress) * 100);
    off += PER_WORM;
  }
  return buf;
}

export interface DecodedWorm {
  x: number;
  y: number;
  heading: number;
  state: number;
  size: number;
  stamina: number;
  progress: number;
}

export interface DecodedFrame {
  count: number;
  width: number;
  height: number;
  worms: DecodedWorm[];
}

export function decodeFrameSnapshot(buf: ArrayBuffer): DecodedFrame {
  const i16 = new Int16Array(buf, 0, HEADER_SHORTS);
  const count = i16[0];
  const width = i16[1] / 100;
  const height = i16[2] / 100;
  const u8 = new Uint8Array(buf);
  const worms: DecodedWorm[] = [];
  let off = HEADER_SHORTS * 2;
  for (let i = 0; i < count; i++) {
    const v = new Int16Array(buf, off, 3);
    worms.push({
      x: v[0] / 100,
      y: v[1] / 100,
      heading: v[2] / 100,
      state: u8[off + 6],
      size: u8[off + 7] / 100,
      stamina: u8[off + 8],
      progress: u8[off + 9] / 100,
    });
    off += PER_WORM;
  }
  return { count, width, height, worms };
}
