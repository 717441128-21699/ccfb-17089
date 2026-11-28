import './styles.css';
import { store, type PageId } from './store';
import { SetupPage } from './pages/setup-page';
import { LivePage } from './pages/live-page';
import { TrailPage } from './pages/trail-page';
import { RatingPage } from './pages/rating-page';

const TABS: { id: PageId; label: string }[] = [
  { id: 'setup', label: '蔟架布置' },
  { id: 'live', label: '上蔟实况' },
  { id: 'trail', label: '单蚕轨迹' },
  { id: 'rating', label: '关卡评星' },
];

class App {
  private pages: Record<PageId, { show: () => void | Promise<void>; hide: () => void }>;

  constructor() {
    const host = document.querySelector<HTMLElement>('#app')!;
    this.renderTopbar(host);
    const main = document.createElement('main');
    host.appendChild(main);

    const setup = new SetupPage(main);
    const live = new LivePage(main);
    const trail = new TrailPage(main);
    const rating = new RatingPage(main);
    this.pages = { setup, live, trail, rating };

    store.subscribe(() => this.route());
    this.route();
  }

  private renderTopbar(host: HTMLElement): void {
    const header = document.createElement('header');
    header.className = 'topbar';
    header.innerHTML = `
      <h1>上蔟 · 熟蚕结茧</h1>
      <nav class="tabs">
        ${TABS.map((t) => `<button data-tab="${t.id}">${t.label}</button>`).join('')}
      </nav>
      <div class="spacer"></div>
      <span class="muted" style="font-size:12px">爬高 · 避光 · 钻角落</span>`;
    host.appendChild(header);
    header.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      btn.onclick = () => store.goto(btn.dataset.tab as PageId);
    });
  }

  private route(): void {
    document.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === store.page);
    });
    for (const [id, page] of Object.entries(this.pages)) {
      if (id === store.page) void page.show();
      else page.hide();
    }
  }
}

new App();
