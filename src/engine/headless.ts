/* 无头平衡测试：node 里直接跑 Engine，对比“躺平不操作”和“老手策略” */
import { Engine, TPS } from './engine';
import { LEVELS } from '../game/levels';
import { ST_CHECKING, ST_ROAM } from './worm';

interface ScenarioResult {
  level: string;
  scenario: string;
  goodRate: number;
  doubleRate: number;
  flatRate: number;
  stars: number;
  flips: number;
}

function runScenario(
  levelIndex: number,
  scenario: 'idle' | 'tilt-only' | 'good-policy',
  seed = 20261129,
): ScenarioResult {
  const level = LEVELS[levelIndex];
  const engine = new Engine(level, seed);
  let flips = 0;

  const nextCheck = engine.frames.map(() => 0);
  const checkEvery = Math.round(level.flipCooldownSec * TPS * 0.35);
  // 只有长条蔟 / 高密度关才值得翻蔟；小蔟翻了反而打断结茧
  const totalWorms = level.wormCounts.reduce((a, b) => a + b, 0);
  const totalCells = engine.frames.reduce((a, f) => a + f.cells.length, 0);
  const flipWorthy = totalWorms / totalCells > 0.82;
  let nextPickupTick = 8 * TPS;

  while (!engine.finished) {
    engine.step();
    if (scenario === 'idle') continue;

    for (const f of engine.frames) {
      if (engine.tick < nextCheck[f.id]) continue;
      nextCheck[f.id] = engine.tick + checkEvery;

      let top = 0;
      let bottom = 0;
      let left = 0;
      let right = 0;
      let active = 0;
      // 同时统计空闲格分布：倾斜要把蚕引向空格多的一端
      let freeLeft = 0;
      let freeRight = 0;
      let freeTop = 0;
      let freeBottom = 0;
      for (const w of engine.worms) {
        if (w.frameId !== f.id || !(w.state === ST_ROAM || w.state === ST_CHECKING)) continue;
        active++;
        if (w.ly < f.height / 2) top++;
        else bottom++;
        if (w.lx < f.width / 2) left++;
        else right++;
      }
      for (const cell of f.cells) {
        if (cell.occupant >= 0 || cell.reservedBy >= 0) continue;
        if (cell.cy < f.height / 2) freeTop++;
        else freeBottom++;
        if (cell.cx < f.width / 2) freeLeft++;
        else freeRight++;
      }
      if (active < level.wormCounts[f.id] * 0.1) continue;

      // 温和倾斜：往空格多、蚕少的一端轻推（±0.6 以内，不硬掰）
      const hImbalance = (freeLeft - freeRight) / Math.max(1, freeLeft + freeRight) + (right - left) / Math.max(1, active) * 0.5;
      const vImbalance = (freeTop - freeBottom) / Math.max(1, freeTop + freeBottom) + (bottom - top) / Math.max(1, active) * 0.5;
      if (Math.abs(hImbalance) >= Math.abs(vImbalance)) {
        engine.setTilt(f.id, clamp01(0.5 + hImbalance * 0.6) * 1.2 - 0.6);
      } else {
        engine.setTilt(f.id, clamp01(0.5 + vImbalance * 0.6) * 1.2 - 0.6);
      }

      if (scenario !== 'good-policy') continue;

      // 老手才会：只在侧灯/顶灯这种人为强光布局关灯，窗户和弱壁灯不动
      if (f.cfg.light !== 'left-window') {
        f.zones.forEach((z, i) => {
          if (z.toggleable && z.intensity >= 0.8 && f.lampsOn[i]) engine.setLamp(f.id, i, false);
        });
      }

      // 老手才会：任一轴一头沉 > 70% 且冷却好 → 翻蔟（只在值得翻的关）
      const ratio = Math.max(
        Math.max(top, bottom) / active,
        Math.max(left, right) / active,
      );
      const cdReady = engine.tick - f.lastFlipTick >= level.flipCooldownSec * TPS;
      if (flipWorthy && ratio > 0.66 && cdReady && engine.tick > 8 * TPS) {
        const r = engine.flip(f.id);
        if (r.ok) flips++;
      }
    }

    // 老手才会：风扇只在前 60 秒间歇吹，帮助初期分流，之后关掉省体力
    if (scenario === 'good-policy' && engine.tick < 60 * TPS && engine.tick % (15 * TPS) === 0) {
      engine.setFan(!engine.fanOn);
    } else if (scenario === 'good-policy' && engine.tick === 60 * TPS && engine.fanOn) {
      engine.setFan(false);
    }

    // 老手才会：手动捡蚕——每轮把体力危急的乱爬蚕捡到各匾空格密集区
    if (scenario === 'good-policy' && engine.tick >= nextPickupTick) {
      nextPickupTick = engine.tick + 2 * TPS;
      let rescued = 0;
      for (const f0 of engine.frames) {
        const freeCells = f0.cells.filter((c) => c.occupant < 0 && c.reservedBy < 0);
        if (freeCells.length < 3) continue;
        // 该匾空格的质心，作为投放点
        const gx = freeCells.reduce((a, c) => a + c.cx, 0) / freeCells.length;
        const gy = freeCells.reduce((a, c) => a + c.cy, 0) / freeCells.length;
        const victims = engine.worms
          .filter((w) => w.active && w.state === ST_ROAM && w.stamina < 35 && w.frameId === f0.id)
          .slice(0, 3);
        for (const victim of victims) {
          if (engine.pickup(victim.id, f0.id)) {
            victim.lx = gx + ((victim.id * 13) % 8) - 4;
            victim.ly = gy + ((victim.id * 29) % 8) - 4;
            rescued++;
          }
        }
      }
      void rescued;
    }
  }

  const s = engine.getStats();
  return {
    level: level.name,
    scenario,
    goodRate: s.goodRate,
    doubleRate: s.doubleRate,
    flatRate: s.flatRate,
    stars: s.stars,
    flips,
  };
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function pct(v: number): string {
  return `${(v * 100).toFixed(1)}%`;
}

// 多种子取平均，避免单种子偶然
const SEEDS = [20261129, 777, 424242, 90210, 31337];
const agg = new Map<string, ScenarioResult[]>();
for (const seed of SEEDS) {
  for (let i = 0; i < LEVELS.length; i++) {
    for (const scenario of ['idle', 'tilt-only', 'good-policy'] as const) {
      const r = runScenario(i, scenario, seed);
      const key = `${i}-${scenario}`;
      if (!agg.has(key)) agg.set(key, []);
      agg.get(key)!.push(r);
    }
  }
}

console.log('关卡 / 场景（5 种子平均） / 上茧率 / 双宫率 / 平板丝 / 平均翻蔟');
for (let i = 0; i < LEVELS.length; i++) {
  for (const scenario of ['idle', 'tilt-only', 'good-policy'] as const) {
    const list = agg.get(`${i}-${scenario}`)!;
    const avg = (k: keyof ScenarioResult) => list.reduce((a, r) => a + (r[k] as number), 0) / list.length;
    console.log(
      `${LEVELS[i].name} | ${scenario.padEnd(11)} | 上茧 ${pct(avg('goodRate')).padStart(6)} | 双宫 ${pct(avg('doubleRate')).padStart(6)} | 平板 ${pct(avg('flatRate')).padStart(6)} | 翻 ${avg('flips').toFixed(1)}`,
    );
  }
}

const l2idle = agg.get('1-idle')!;
const l2good = agg.get('1-good-policy')!;
const idleGood = l2idle.reduce((a, r) => a + r.goodRate, 0) / l2idle.length;
const goodGood = l2good.reduce((a, r) => a + r.goodRate, 0) / l2good.length;
console.log('\n验收目标：第二宵 idle 上茧率 50%~68%，good-policy ≥ 90%');
console.log(
  `实际（5 种子均值）：idle ${pct(idleGood)}，good-policy ${pct(goodGood)}，`,
  idleGood <= 0.68 && idleGood >= 0.5 && goodGood >= 0.9 ? '通过 ✔' : '未达标，继续调参 ✘',
);
