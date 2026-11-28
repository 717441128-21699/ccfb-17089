import type { LevelConfig } from '../shared/types';

export type PageId = 'setup' | 'live' | 'trail' | 'rating';

type Listener = () => void;

/** 极简全局状态（无框架，够用且类型安全） */
class AppStore {
  page: PageId = 'setup';
  level: LevelConfig | null = null;
  seed = 20261129;
  /** 最近一次结算统计（评星页用） */
  lastStats: import('../shared/types').StatsPayload | null = null;
  /** 轨迹页要回看的蚕 */
  trailWormId: number | null = null;
  private listeners = new Set<Listener>();

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    this.listeners.forEach((fn) => fn());
  }

  goto(page: PageId): void {
    this.page = page;
    this.emit();
  }

  selectLevel(level: LevelConfig): void {
    this.level = level;
    this.emit();
  }

  setSeed(seed: number): void {
    this.seed = seed;
    this.emit();
  }

  setStats(stats: import('../shared/types').StatsPayload): void {
    this.lastStats = stats;
    this.emit();
  }

  openTrail(wormId: number): void {
    this.trailWormId = wormId;
    this.page = 'trail';
    this.emit();
  }
}

export const store = new AppStore();
