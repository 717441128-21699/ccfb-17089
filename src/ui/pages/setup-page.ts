import { LEVELS, FRAME_KINDS } from '../../game/levels';
import { store } from '../store';

export class SetupPage {
  private el: HTMLElement;
  private selected = 0;

  constructor(host: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'page';
    host.appendChild(this.el);
    this.render();
  }

  private render(): void {
    const totalWorms = (i: number) => LEVELS[i].wormCounts.reduce((a, b) => a + b, 0);
    this.el.innerHTML = `
      <div class="setup-grid">
        <div class="level-list">
          ${LEVELS.map(
            (lv, i) => `
            <div class="level-card ${i === this.selected ? 'selected' : ''}" data-i="${i}">
              <h3>${lv.name}</h3>
              <p>${lv.brief}</p>
              <div>
                ${lv.frames
                  .map(
                    (f) =>
                      `<span class="tag">${FRAME_KINDS[f.kind].name} · ${FRAME_KINDS[f.kind].rows}×${FRAME_KINDS[f.kind].cols}=${FRAME_KINDS[f.kind].rows * FRAME_KINDS[f.kind].cols} 孔</span>`,
                  )
                  .join('')}
                <span class="tag">熟蚕 ${totalWorms(i)} 条</span>
                <span class="tag">${lv.durationSec} 秒</span>
                <span class="tag">${lv.fanOn ? '风扇开' : '风扇关'}</span>
              </div>
            </div>`,
          ).join('')}
        </div>
        <div class="col">
          <div class="panel">
            <h2>本关要点</h2>
            <ul class="tips">
              ${LEVELS[this.selected].tips.map((t) => `<li>${t}</li>`).join('')}
            </ul>
          </div>
          <div class="panel">
            <h2>随机种子</h2>
            <div class="row">
              <input id="seed-input" type="number" value="${store.seed}" style="flex:1;background:#1d1812;border:1px solid var(--line);color:var(--text);border-radius:6px;padding:7px 10px" />
              <button class="btn" id="seed-random">换一批</button>
            </div>
            <p class="muted" style="font-size:12px;margin-top:8px">同种子蚕群行为完全一致，方便复盘同一局。</p>
          </div>
          <button class="btn primary" id="start-btn" style="padding:12px;font-size:15px">开始上蔟</button>
        </div>
      </div>`;

    this.el.querySelectorAll<HTMLElement>('.level-card').forEach((card) => {
      card.onclick = () => {
        this.selected = Number(card.dataset.i);
        store.selectLevel(LEVELS[this.selected]);
        this.render();
      };
    });
    this.el.querySelector<HTMLInputElement>('#seed-input')!.oninput = (e) => {
      store.setSeed(Number((e.target as HTMLInputElement).value) || 1);
    };
    this.el.querySelector<HTMLButtonElement>('#seed-random')!.onclick = () => {
      const s = Math.floor(Math.random() * 1_000_000);
      store.setSeed(s);
      this.render();
    };
    this.el.querySelector<HTMLButtonElement>('#start-btn')!.onclick = () => {
      store.selectLevel(LEVELS[this.selected]);
      store.goto('live');
    };
  }

  show(): void {
    this.el.style.display = '';
    this.render();
  }

  hide(): void {
    this.el.style.display = 'none';
  }
}
