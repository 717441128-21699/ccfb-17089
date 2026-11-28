import { Application, Container, Graphics } from 'pixijs';
import { store } from '../store';
import { FRAME_KINDS } from '../../game/levels';
import type { TrailPayload, TrailPoint } from '../../shared/types';

const STATE_COLOR: Record<string, number> = {
  ROAM: 0xe8d9b0,
  CHECKING: 0xffc860,
  SETTLED: 0x9ec98a,
  DOUBLE: 0xe8c068,
  FLAT: 0xd98a7a,
};

/** 单蚕轨迹回看：向当前 worker 请求轨迹，2D 回放 + 时间轴 + 事件日志 */
export class TrailPage {
  private el: HTMLElement;
  private app: Application | null = null;
  private trail: TrailPayload | null = null;
  private frameId = 0;
  private cursor = 0;
  private playing = true;
  private gfx: Graphics | null = null;
  private wormDot: Graphics | null = null;

  constructor(host: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'page';
    this.el.style.display = 'none';
    host.appendChild(this.el);
  }

  async show(): Promise<void> {
    this.el.style.display = '';
    if (store.trailWormId == null || !store.level) {
      this.el.innerHTML = '<div class="empty-hint">没有可回看的蚕。<br>请先在上蔟实况页点击任意一条蚕。</div>';
      return;
    }
    this.renderShell();
    await this.loadTrail();
  }

  hide(): void {
    this.el.style.display = 'none';
    this.app?.destroy(true, { children: true });
    this.app = null;
  }

  private renderShell(): void {
    this.el.innerHTML = `
      <div class="trail-layout">
        <div class="trail-stage" id="trail-stage"></div>
        <div class="col">
          <div class="panel">
            <h2>蚕 #${store.trailWormId} 轨迹回看</h2>
            <div id="trail-meta" class="muted" style="font-size:13px;line-height:1.8">加载中…</div>
          </div>
          <div class="panel">
            <h2>时间轴</h2>
            <input type="range" class="scrubber" id="scrub" min="0" max="100" value="0" />
            <div class="row" style="margin-top:8px">
              <button class="btn" id="play-btn" style="flex:1">暂停</button>
              <button class="btn" id="back-btn">返回实况</button>
            </div>
          </div>
          <div class="panel">
            <h2>行为事件</h2>
            <div class="event-log" id="event-log"><div class="muted">等待数据…</div></div>
          </div>
        </div>
      </div>`;
    this.el.querySelector<HTMLButtonElement>('#back-btn')!.onclick = () => store.goto('live');
    this.el.querySelector<HTMLButtonElement>('#play-btn')!.onclick = (e) => {
      this.playing = !this.playing;
      (e.target as HTMLButtonElement).textContent = this.playing ? '暂停' : '播放';
    };
    this.el.querySelector<HTMLInputElement>('#scrub')!.oninput = (e) => {
      if (!this.trail) return;
      this.cursor = Math.round((Number((e.target as HTMLInputElement).value) / 100) * (this.trail.points.length - 1));
      this.draw();
    };
  }

  private async loadTrail(): Promise<void> {
    // 轨迹由 worker 持有；实况页暂停后 worker 仍在，新建一个 client 取不到。
    // 因此这里独立跑一个无头 engine 重放（确定性种子保证与实况一致）。
    const stageHost = this.el.querySelector<HTMLElement>('#trail-stage');
    if (stageHost) stageHost.innerHTML = '<div class="empty-hint">正在按同种子重放整局，请稍候…</div>';
    // 让加载文案先绘制，再跑同步推演（最大关约 1 秒）
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const { Engine } = await import('../../engine/engine');
    const engine = new Engine(store.level!, store.seed);
    const wormId = store.trailWormId!;
    // 找到该蚕所在蔟
    let acc = 0;
    this.frameId = 0;
    for (let i = 0; i < store.level!.wormCounts.length; i++) {
      if (wormId < acc + store.level!.wormCounts[i]) {
        this.frameId = i;
        break;
      }
      acc += store.level!.wormCounts[i];
    }
    while (!engine.finished) engine.step();
    this.trail = engine.getTrail(wormId) as TrailPayload;
    this.renderMeta();
    this.renderEvents();
    await this.initPixi();
    this.animate();
  }

  private renderMeta(): void {
    if (!this.trail) return;
    const last = this.trail.points[this.trail.points.length - 1];
    const stateText: Record<string, string> = {
      ROAM: '仍在漫游',
      CHECKING: '试壁中',
      SETTLED: '成功结茧（上茧）',
      DOUBLE: '双宫茧',
      FLAT: '吐了平板丝',
    };
    this.el.querySelector('#trail-meta')!.innerHTML = `
      体型：${this.trail.size.toFixed(2)}（>1.1 进不了小格）<br>
      终态：<b style="color:${this.stateCss(last.state)}">${stateText[last.state]}</b><br>
      轨迹点：${this.trail.points.length} 个 · 时长 ${last.t.toFixed(1)} 秒<br>
      所在蔟片：${this.frameId + 1}`;
  }

  private stateCss(s: string): string {
    const m: Record<string, string> = { ROAM: '#e8d9b0', CHECKING: '#ffc860', SETTLED: '#9ec98a', DOUBLE: '#e8c068', FLAT: '#d98a7a' };
    return m[s] ?? '#fff';
  }

  private renderEvents(): void {
    const box = this.el.querySelector('#event-log')!;
    if (!this.trail || this.trail.events.length === 0) {
      box.innerHTML = '<div class="muted">这条蚕没留下特别事件。</div>';
      return;
    }
    box.innerHTML = this.trail.events.map((e) => `<div>${e}</div>`).join('');
  }

  private async initPixi(): Promise<void> {
    const host = this.el.querySelector<HTMLElement>('#trail-stage')!;
    const level = store.level!;
    const kind = FRAME_KINDS[level.frames[this.frameId].kind];
    const frameW = kind.margin * 2 + kind.cols * kind.cell;
    const frameH = kind.margin * 2 + kind.rows * kind.cell;
    const scale = Math.min((host.clientWidth - 40) / frameW, (host.clientHeight - 40) / frameH);

    const app = new Application({ background: '#241d14', antialias: true, resizeTo: host, autoDensity: true });
    host.appendChild(app.view as HTMLCanvasElement);
    this.app = app;

    const root = new Container();
    root.scale.set(scale);
    root.x = (host.clientWidth - frameW * scale) / 2;
    root.y = (host.clientHeight - frameH * scale) / 2;
    app.stage.addChild(root);

    // 蔟片底
    const bg = new Graphics();
    bg.beginFill(0xd9b88a).drawRect(0, 0, frameW, frameH).endFill();
    for (let r = 0; r < kind.rows; r++) {
      for (let c = 0; c < kind.cols; c++) {
        bg
          .beginFill(0x4a4238)
          .lineStyle(0.4, 0xb8945f)
          .drawRect(kind.margin + c * kind.cell, kind.margin + r * kind.cell, kind.cell, kind.cell)
          .endFill();
      }
    }
    root.addChild(bg);

    this.gfx = new Graphics();
    root.addChild(this.gfx);
    this.wormDot = new Graphics();
    root.addChild(this.wormDot);
  }

  private draw(): void {
    if (!this.gfx || !this.wormDot || !this.trail) return;
    const g = this.gfx;
    g.clear();
    const pts = this.trail.points.slice(0, this.cursor + 1);
    if (pts.length > 1) {
      // 轨迹连线，按状态着色
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        g.moveTo(a.x, a.y)
          .lineStyle(0.5, STATE_COLOR[b.state] ?? 0xffffff, 0.85)
          .lineTo(b.x, b.y);
      }
      // 节点
      for (const p of pts) {
        g.beginFill(STATE_COLOR[p.state] ?? 0xffffff).drawCircle(p.x, p.y, 0.35).endFill();
      }
    }
    const cur = pts[pts.length - 1] as TrailPoint | undefined;
    const d = this.wormDot;
    d.clear();
    if (cur) {
      d.beginFill(0xff5a4a).drawCircle(cur.x, cur.y, 1.4).endFill();
      d.lineStyle(0.3, 0xff5a4a, 0.6).drawCircle(cur.x, cur.y, 2.2);
    }
  }

  private animate = (): void => {
    if (!this.app || !this.trail) return;
    if (this.playing && this.cursor < this.trail.points.length - 1) {
      this.cursor++;
      const scrub = this.el.querySelector<HTMLInputElement>('#scrub');
      if (scrub) scrub.value = String((this.cursor / (this.trail.points.length - 1)) * 100);
    }
    this.draw();
    requestAnimationFrame(this.animate);
  };
}
