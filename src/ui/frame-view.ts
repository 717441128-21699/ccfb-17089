import { Container, Graphics, ParticleContainer, Sprite, Texture } from 'pixijs';
import type { DecodedFrame } from '../engine/snapshot';
import { ST_CHECKING, ST_DOUBLE, ST_FLAT, ST_ROAM, ST_SETTLED } from '../engine/worm';
import type { Frame } from '../engine/frame';

const STATE_TINT: Record<number, number> = {
  [ST_ROAM]: 0xf3ead2,
  [ST_CHECKING]: 0xffd98a,
  [ST_SETTLED]: 0xffffff,
  [ST_DOUBLE]: 0xe8d9a8,
  [ST_FLAT]: 0xcbb9a0,
};

/** 一片蔟的 Pixi 视图：静态蔟片 + 光照层 + 动态蚕/茧层 */
export class FrameView {
  readonly container = new Container();
  private frame: Frame;
  private scale: number;
  private wormLayer: ParticleContainer;
  private cocoonLayer: Container;
  private lightLayer: Graphics;
  private gridGfx: Graphics;
  private wormTex: Texture;
  private cocoonTex: Texture;
  private doubleTex: Texture;
  private flatTex: Texture;
  private wormSprites: Sprite[] = [];
  private cocoonSprites = new Map<number, Sprite>();
  private prevState = new Map<number, number>();
  private width: number;
  private height: number;
  /** 点击拾取回调（快照内序号由外部换算成全局 worm id） */
  onWormClick: (wormIndex: number) => void = () => {};

  constructor(
    frame: Frame,
    maxWidth: number,
    maxHeight: number,
    textures: { worm: Texture; cocoon: Texture; double: Texture; flat: Texture },
  ) {
    this.frame = frame;
    this.wormTex = textures.worm;
    this.cocoonTex = textures.cocoon;
    this.doubleTex = textures.double;
    this.flatTex = textures.flat;
    this.width = frame.width;
    this.height = frame.height;
    this.scale = Math.min(maxWidth / frame.width, maxHeight / frame.height);
    this.container.scale.set(this.scale);

    // 蔟片底 + 网格（静态）
    this.gridGfx = new Graphics();
    this.drawGrid();
    this.container.addChild(this.gridGfx);

    // 光照热区（半透明，随开关刷新）
    this.lightLayer = new Graphics();
    this.container.addChild(this.lightLayer);
    this.drawLights();

    // 茧 / 平板丝（普通容器，数量 = 格子数）
    this.cocoonLayer = new Container();
    this.container.addChild(this.cocoonLayer);

    // 蚕（批量容器，上千条）
    this.wormLayer = new ParticleContainer(2048, { tint: true, rotation: true, position: true }, 2048);
    this.container.addChild(this.wormLayer);
  }

  private drawGrid(): void {
    const g = this.gridGfx;
    const k = this.frame.kind;
    g.clear();
    // 蔟片底板（竹黄）
    g.beginFill(0xd9b88a).lineStyle(1.2, 0x8a6a42).drawRect(0, 0, this.width, this.height).endFill();
    // 孔格
    for (const cell of this.frame.cells) {
      const x = cell.cx - k.cell / 2;
      const y = cell.cy - k.cell / 2;
      g.beginFill(cell.size === 'small' ? 0x3a3530 : 0x4a4238)
        .lineStyle(0.5, 0xb8945f)
        .drawRect(x, y, k.cell, k.cell)
        .endFill();
    }
  }

  drawLights(): void {
    const g = this.lightLayer;
    g.clear();
    this.frame.zones.forEach((z, i) => {
      if (!this.frame.lampsOn[i]) return;
      const cx = z.x * this.width;
      const cy = z.y * this.height;
      const r = z.r * Math.max(this.width, this.height);
      const alpha = 0.12 + z.intensity * 0.18;
      g.beginFill(0xfff2b0, alpha).drawCircle(cx, cy, r).endFill();
      g.beginFill(0xffe680, alpha * 0.8).drawCircle(cx, cy, r * 0.35).endFill();
    });
  }

  /** 每帧更新（30Hz 快照） */
  update(data: DecodedFrame): void {
    while (this.wormSprites.length < data.worms.length) {
      const s = new Sprite(this.wormTex);
      s.anchor.set(0.5);
      s.interactive = true;
      const idx = this.wormSprites.length;
      s.on('pointerdown', () => this.onWormClick(idx));
      this.wormLayer.addChild(s);
      this.wormSprites.push(s);
    }
    for (let i = 0; i < this.wormSprites.length; i++) {
      const s = this.wormSprites[i];
      if (i >= data.worms.length) {
        s.visible = false;
        continue;
      }
      const w = data.worms[i];
      s.visible = true;
      s.position.set(w.x, w.y);
      s.rotation = w.heading;
      const base = 9 + w.size * 5;
      s.width = base * 1.7;
      s.height = base;
      s.tint = STATE_TINT[w.state] ?? 0xffffff;

      // 进入终态时生成茧 / 平板丝
      const prev = this.prevState.get(i) ?? ST_ROAM;
      if (prev !== w.state && (w.state === ST_SETTLED || w.state === ST_DOUBLE || w.state === ST_FLAT)) {
        this.spawnCocoon(i, w.state, w.x, w.y, w.progress);
      }
      this.prevState.set(i, w.state);
    }
  }

  private spawnCocoon(index: number, state: number, x: number, y: number, progress: number): void {
    let tex: Texture;
    let scaleMul = 1;
    if (state === ST_DOUBLE) {
      tex = this.doubleTex;
      scaleMul = 1.25;
    } else if (state === ST_FLAT) {
      tex = this.flatTex;
      scaleMul = 1.1;
    } else {
      tex = this.cocoonTex;
    }
    const s = new Sprite(tex);
    s.anchor.set(0.5);
    s.position.set(x, y);
    const k = this.frame.kind;
    s.width = k.cell * 0.92 * scaleMul;
    s.height = k.cell * 0.92 * (state === ST_FLAT ? 0.7 : 1) * scaleMul;
    s.alpha = 0.35 + progress * 0.65;
    this.cocoonLayer.addChild(s);
    this.cocoonSprites.set(index, s);
  }

  /** 结茧进度推进（茧逐渐变实） */
  refreshCocoonProgress(data: DecodedFrame): void {
    data.worms.forEach((w, i) => {
      const s = this.cocoonSprites.get(i);
      if (s && (w.state === ST_SETTLED || w.state === ST_DOUBLE || w.state === ST_FLAT)) {
        s.alpha = 0.35 + w.progress * 0.65;
      }
    });
  }

  get localScale(): number {
    return this.scale;
  }
}
