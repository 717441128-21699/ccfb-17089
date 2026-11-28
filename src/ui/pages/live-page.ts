import { Application } from 'pixijs';
import { SimClient } from '../sim-client';
import { FrameView } from '../frame-view';
import { makeCocoonTexture, makeDoubleCocoonTexture, makeFlatSilkTexture, makeWormTexture } from '../textures';
import { store } from '../store';
import { buildLightZones, FRAME_KINDS } from '../../game/levels';
import type { DecodedFrame } from '../../engine/snapshot';
import type { FrameKindId, LightLayout, StatsPayload } from '../../shared/types';

export class LivePage {
  private el: HTMLElement;
  private app: Application | null = null;
  private client: SimClient | null = null;
  private frameViews: FrameView[] = [];
  private raf = 0;
  private latestFrames: DecodedFrame[] = [];
  private paused = false;
  private speed = 1;
  private pickupMode = false;
  private toastTimer = 0;

  constructor(host: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'page';
    this.el.style.display = 'none';
    host.appendChild(this.el);
  }

  async show(): Promise<void> {
    this.el.style.display = '';
    if (!store.level) return;
    await this.boot();
  }

  hide(): void {
    this.el.style.display = 'none';
    cancelAnimationFrame(this.raf);
    this.client?.dispose();
    this.app?.destroy(true, { children: true, texture: false });
    this.app = null;
    this.client = null;
    this.frameViews = [];
  }

  private toast(msg: string): void {
    this.el.querySelectorAll('.toast').forEach((t) => t.remove());
    const d = document.createElement('div');
    d.className = 'toast';
    d.textContent = msg;
    this.el.appendChild(d);
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => d.remove(), 2200);
  }

  private async boot(): Promise<void> {
    const level = store.level!;
    this.el.innerHTML = `
      <div class="live-layout">
        <div class="stage" id="pixi-stage"></div>
        <div class="side" id="side-panel"></div>
      </div>`;

    const stage = this.el.querySelector<HTMLElement>('#pixi-stage')!;
    const app = new Application({
      background: '#241d14',
      antialias: true,
      resolution: window.devicePixelRatio || 1,
      autoDensity: true,
      resizeTo: stage,
    });
    stage.appendChild(app.view as HTMLCanvasElement);
    this.app = app;

    const textures = {
      worm: makeWormTexture(),
      cocoon: makeCocoonTexture(),
      double: makeDoubleCocoonTexture(),
      flat: makeFlatSilkTexture(),
    };

    // 估算每片蔟的可用尺寸
    const n = level.frames.length;
    const maxW = (stage.clientWidth - 40) / (n > 1 ? 2 : 1);
    const maxH = stage.clientHeight - 40;

    const client = new SimClient();
    this.client = client;
    const nPerRow = n > 1 ? 2 : 1;
    this.frameViews = level.frames.map((cfg, fi) => {
      // FrameView 需要 Frame 元数据；用轻量本地镜像，不把完整 engine 拖进主线程
      const frame = new FrameMirror(fi, cfg.kind, cfg.light, cfg.initialTilt ?? 0);
      const view = new FrameView(frame as never, maxW, maxH, textures);
      app.stage.addChild(view.container);
      const col = fi % nPerRow;
      const row = Math.floor(fi / nPerRow);
      view.container.x = 20 + col * (maxW + 24);
      view.container.y = 30 + row * (maxH + 24);
      view.onWormClick = (wormIdx) => this.handleWormClick(fi, wormIdx);
      return view;
    });

    client.onFrames = (frames) => {
      this.latestFrames = frames;
    };
    client.onStats = (s) => this.renderStats(s);
    client.onFlipResult = (r) => {
      if (!r.ok) this.toast(r.reason ?? '现在不能翻蔟');
      else this.toast(`蔟片 ${r.frameId + 1} 已翻面`);
    };
    client.onPickupResult = (r) => {
      if (!r.ok) this.toast(r.reason ?? '捡不动这条蚕');
      else this.toast(`已把蚕 #${r.wormId} 捡到蔟片 ${r.frameId + 1} 的空区`);
    };
    client.onReady = () => this.toast('熟蚕上蔟，开始找格');
    client.start(level, store.seed);

    this.renderControls();
    this.ticker();
  }

  /** 点击蚕：捡蚕模式 → 手动捡到空区；否则暂停并打开轨迹回看 */
  private handleWormClick(frameId: number, wormIndex: number): void {
    const data = this.latestFrames[frameId];
    if (!data) return;
    // worker 里 worm id 是全局顺序，需要换算：前面各片蚕数之和
    const level = store.level!;
    let base = 0;
    for (let i = 0; i < frameId; i++) base += level.wormCounts[i];
    const wormId = base + wormIndex;
    if (this.pickupMode) {
      this.client?.pickupAuto(wormId);
      return;
    }
    this.client?.pause();
    this.paused = true;
    store.openTrail(wormId);
  }

  private ticker = (): void => {
    if (!this.app) return;
    this.frameViews.forEach((view, i) => {
      const data = this.latestFrames[i];
      if (data) {
        view.update(data);
        view.refreshCocoonProgress(data);
        view.drawLights();
      }
    });
    this.raf = requestAnimationFrame(this.ticker);
  };

  private renderStats(s: StatsPayload): void {
    const el = this.el.querySelector('#stats-box');
    if (!el) return;
    const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
    el.innerHTML = `
      <div class="stats-grid">
        <span class="k">漫游找格</span><span class="v">${s.roam}</span>
        <span class="k">绕圈试壁</span><span class="v">${s.checking}</span>
        <span class="k" style="color:var(--green)">上茧</span><span class="v" style="color:var(--green)">${s.settled}</span>
        <span class="k" style="color:var(--warn)">双宫茧</span><span class="v" style="color:var(--warn)">${s.double}</span>
        <span class="k" style="color:var(--red)">平板丝</span><span class="v" style="color:var(--red)">${s.flat}</span>
      </div>
      <div style="margin-top:10px">
        <div class="muted" style="font-size:12px">上茧率 ${pct(s.goodRate)}</div>
        <div class="bar"><i style="width:${pct(s.goodRate)};background:var(--green)"></i></div>
        <div class="muted" style="font-size:12px;margin-top:6px">双宫率 ${pct(s.doubleRate)}</div>
        <div class="bar"><i style="width:${pct(s.doubleRate)};background:var(--warn)"></i></div>
        <div class="muted" style="font-size:12px;margin-top:6px">平板丝率 ${pct(s.flatRate)}</div>
        <div class="bar"><i style="width:${pct(s.flatRate)};background:var(--red)"></i></div>
      </div>
      <div class="muted" style="margin-top:10px;font-size:12px">已用 ${s.elapsedSec.toFixed(0)}s / 共 ${store.level!.durationSec}s${s.finished ? ' · 已收工' : ''}</div>`;
    if (s.finished) {
      store.setStats(s);
      setTimeout(() => store.goto('rating'), 800);
    }
  }

  private renderControls(): void {
    const level = store.level!;
    const side = this.el.querySelector<HTMLElement>('#side-panel')!;
    side.innerHTML = `
      <div class="panel">
        <h2>实时统计</h2>
        <div id="stats-box"><div class="muted">等待推演…</div></div>
      </div>
      <div class="panel">
        <h2>播放</h2>
        <div class="row">
          <button class="btn" id="btn-pause" style="flex:1">${this.paused ? '继续' : '暂停'}</button>
          <button class="btn" id="btn-speed">${this.speed}×</button>
        </div>
      </div>
      <div id="frame-controls"></div>
      <div class="panel">
        <h2>风扇</h2>
        <div class="lamp-row">
          <span class="muted">横向气流，吹散扎堆（耗体力）</span>
          <label class="switch"><input type="checkbox" id="fan-sw" ${level.fanOn ? 'checked' : ''}/><span class="track"></span></label>
        </div>
      </div>
      <div class="panel">
        <h2>手动捡蚕</h2>
        <p class="muted" style="font-size:12px;margin:0 0 8px">开启捡蚕模式后，点击蔟片上任意一条还在乱爬的蚕，会把它捡到空格最多的空区（救回一口体力，但要重新试壁）。</p>
        <button class="btn ${this.pickupMode ? 'primary' : ''}" id="btn-pickup-mode" style="width:100%">
          ${this.pickupMode ? '捡蚕模式：开（点蚕即捡）' : '开启捡蚕模式'}
        </button>
        <p class="muted" style="font-size:12px;margin:8px 0 0">关闭时点蚕可暂停并回看它的完整轨迹。</p>
      </div>`;

    const fc = side.querySelector<HTMLElement>('#frame-controls')!;
    level.frames.forEach((cfg, fi) => {
      const block = document.createElement('div');
      block.className = 'panel';
      const lamps = this.lampLabels(fi);
      block.innerHTML = `
        <h2>蔟片 ${fi + 1} 蔟架</h2>
        <div class="ctrl">
          <label>倾斜角度 <span id="tilt-val-${fi}">0</span></label>
          <input type="range" min="-100" max="100" value="${Math.round((cfg.initialTilt ?? 0) * 100)}" id="tilt-${fi}" />
          <div class="row">
            <button class="btn" id="flip-${fi}" style="flex:1">翻面（${level.flipCooldownSec}s 冷却）</button>
          </div>
          <div id="lamps-${fi}" style="margin-top:6px"></div>
        </div>`;
      fc.appendChild(block);

      block.querySelector<HTMLInputElement>(`#tilt-${fi}`)!.oninput = (e) => {
        const v = Number((e.target as HTMLInputElement).value) / 100;
        block.querySelector(`#tilt-val-${fi}`)!.textContent = v > 0 ? `右高 ${v.toFixed(2)}` : v < 0 ? `左高 ${Math.abs(v).toFixed(2)}` : '放平';
        this.client?.setTilt(fi, v);
      };
      block.querySelector<HTMLButtonElement>(`#flip-${fi}`)!.onclick = () => this.client?.flip(fi);

      const lampBox = block.querySelector<HTMLElement>(`#lamps-${fi}`)!;
      lamps.forEach((lab, li) => {
        const row = document.createElement('div');
        row.className = 'lamp-row';
        row.innerHTML = `<span class="muted">${lab}</span>
          <label class="switch"><input type="checkbox" data-lamp="${li}" checked ${lab.includes('窗') ? 'disabled' : ''}/><span class="track"></span></label>`;
        lampBox.appendChild(row);
        row.querySelector<HTMLInputElement>('input')!.onchange = (e) => {
          this.client?.setLamp(fi, li, (e.target as HTMLInputElement).checked);
          this.frameViews[fi]?.drawLights();
        };
      });
    });

    side.querySelector<HTMLInputElement>('#fan-sw')!.onchange = (e) => {
      this.client?.setFan((e.target as HTMLInputElement).checked);
    };
    side.querySelector<HTMLButtonElement>('#btn-pause')!.onclick = () => {
      this.paused = !this.paused;
      if (this.paused) this.client?.pause();
      else this.client?.resume();
      side.querySelector<HTMLButtonElement>('#btn-pause')!.textContent = this.paused ? '继续' : '暂停';
    };
    side.querySelector<HTMLButtonElement>('#btn-speed')!.onclick = () => {
      this.speed = this.speed >= 3 ? 1 : this.speed + 1;
      this.client?.setSpeed(this.speed);
      side.querySelector<HTMLButtonElement>('#btn-speed')!.textContent = `${this.speed}×`;
    };
    side.querySelector<HTMLButtonElement>('#btn-pickup-mode')!.onclick = () => {
      this.pickupMode = !this.pickupMode;
      const btn = side.querySelector<HTMLButtonElement>('#btn-pickup-mode')!;
      btn.textContent = this.pickupMode ? '捡蚕模式：开（点蚕即捡）' : '开启捡蚕模式';
      btn.classList.toggle('primary', this.pickupMode);
      this.toast(this.pickupMode ? '捡蚕模式已开启，点击乱爬的蚕即可捡到空区' : '捡蚕模式已关闭，点蚕可回看轨迹');
    };
  }

  private lampLabels(frameId: number): string[] {
    // 与 Frame 的 buildLightZones 同源
    const layout = store.level!.frames[frameId].light;
    const map: Record<string, string[]> = {
      'left-window': ['西窗自然光（不可关）', '顶灯 A', '顶灯 B'],
      'top-lamps': ['顶灯左', '顶灯右', '地脚灯'],
      'side-lamps': ['左侧灯', '右侧灯'],
      spotlight: ['检修聚光灯', '弱壁灯'],
    };
    return map[layout] ?? [];
  }
}

/** 仅用于渲染的 Frame 元数据镜像（避免把完整 engine 拖进主线程） */
class FrameMirror {
  id: number;
  kind: (typeof FRAME_KINDS)[FrameKindId];
  cfg: { kind: FrameKindId; light: LightLayout };
  width: number;
  height: number;
  cells: { row: number; col: number; cx: number; cy: number; size: string; occupant: number; reservedBy: number; rejectUntil: number }[] = [];
  zones: ReturnType<typeof buildLightZones>;
  lampsOn: boolean[];
  tilt = 0;
  flipCount = 0;
  lastFlipTick = -10000;

  constructor(id: number, kindId: FrameKindId, light: LightLayout, tilt: number) {
    this.id = id;
    this.kind = FRAME_KINDS[kindId];
    this.cfg = { kind: kindId, light };
    const k = this.kind;
    this.width = k.margin * 2 + k.cols * k.cell;
    this.height = k.margin * 2 + k.rows * k.cell;
    this.cells = [];
    for (let r = 0; r < k.rows; r++) {
      for (let c = 0; c < k.cols; c++) {
        this.cells.push({
          row: r,
          col: c,
          cx: k.margin + (c + 0.5) * k.cell,
          cy: k.margin + (r + 0.5) * k.cell,
          size: 'normal',
          occupant: -1,
          reservedBy: -1,
          rejectUntil: 0,
        });
      }
    }
    this.zones = buildLightZones(light);
    this.lampsOn = this.zones.map(() => true);
    this.tilt = tilt;
  }
}
