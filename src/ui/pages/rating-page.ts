import { store } from '../store';
export class RatingPage {
  private el: HTMLElement;

  constructor(host: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'page';
    this.el.style.display = 'none';
    host.appendChild(this.el);
  }

  show(): void {
    this.el.style.display = '';
    this.render();
  }

  hide(): void {
    this.el.style.display = 'none';
  }

  private render(): void {
    const s = store.lastStats;
    const level = store.level;
    if (!s || !level) {
      this.el.innerHTML = '<div class="empty-hint">还没有结算数据，请先完成一关。</div>';
      return;
    }
    const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
    const verdict =
      s.stars >= 3
        ? '老蚕农手艺！上茧率过硬，双宫和平板丝都压住了。'
        : s.stars === 2
          ? '像样的一宵，但还有蚕没安顿好，翻翻蔟、早点捡蚕能更好。'
          : '这一宵手忙脚乱了：熟蚕等不到格子，记住爬高、避光、钻角落三条脾气再来。';

    this.el.innerHTML = `
      <div class="rating-wrap">
        <h2 style="color:var(--gold-bright);margin:0">${level.name} · 收工评星</h2>
        <div class="stars-big">
          ${[1, 2, 3]
            .map((i) => `<span class="${i <= s.stars ? 'on' : 'off'}">★</span>`)
            .join('')}
        </div>
        <p class="muted">${verdict}</p>
        <div class="metric-cards">
          <div class="metric-card good">
            <div class="lab">上茧率（目标 ≥ ${pct(level.stars.goodRate)}）</div>
            <div class="big">${pct(s.goodRate)}</div>
            <div class="muted">${s.settled} / ${s.total} 条</div>
          </div>
          <div class="metric-card double">
            <div class="lab">双宫茧率（要求 ≤ ${pct(level.stars.doubleRate)}）</div>
            <div class="big">${pct(s.doubleRate)}</div>
            <div class="muted">${s.double} 条 · 卖不上价</div>
          </div>
          <div class="metric-card flat">
            <div class="lab">平板丝率（要求 ≤ ${pct(level.stars.flatRate)}）</div>
            <div class="big">${pct(s.flatRate)}</div>
            <div class="muted">${s.flat} 条 · 整匾报废</div>
          </div>
        </div>
        <div class="panel" style="text-align:left">
          <h2>评星规则</h2>
          <ul class="tips">
            <li>★★★：上茧率、双宫率、平板丝率三项全部达标。</li>
            <li>★★：三项接近达标（上茧率可低 12 个百分点，另两项各宽限 6 个百分点）。</li>
            <li>★：完成本关即得，剩下的靠手艺。</li>
          </ul>
        </div>
        <div class="row" style="justify-content:center;margin-top:20px">
          <button class="btn primary" id="retry" style="padding:10px 24px">同一关再练（同种子）</button>
          <button class="btn" id="retry-new" style="padding:10px 24px">换批蚕再练</button>
          <button class="btn" id="back-setup" style="padding:10px 24px">回蔟架布置页</button>
        </div>
      </div>`;

    this.el.querySelector<HTMLButtonElement>('#retry')!.onclick = () => store.goto('live');
    this.el.querySelector<HTMLButtonElement>('#retry-new')!.onclick = () => {
      store.setSeed(Math.floor(Math.random() * 1_000_000));
      store.goto('live');
    };
    this.el.querySelector<HTMLButtonElement>('#back-setup')!.onclick = () => store.goto('setup');
  }
}
