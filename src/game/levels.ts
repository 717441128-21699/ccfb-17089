import type { FrameKind, FrameKindId, LevelConfig, LightLayout, LightZone } from '../shared/types';

// ---------- 方格蔟规格（自编） ----------

export const FRAME_KINDS: Record<FrameKindId, FrameKind> = {
  // 教学常用：12×13 = 156 格，孔距 4.5cm 标准方格蔟
  fangge156: { id: 'fangge156', name: '标准方格蔟 156 孔', rows: 13, cols: 12, cell: 4.5, margin: 3, smallRatio: 0 },
  // 18×9 = 162 孔长条蔟，横向宽、最容易“挤一头”
  fangge162: { id: 'fangge162', name: '长条方格蔟 162 孔', rows: 9, cols: 18, cell: 4.2, margin: 3, smallRatio: 0.08 },
  // 9×12 = 108 孔小蔟，小房间用
  fangge108: { id: 'fangge108', name: '小型方格蔟 108 孔', rows: 12, cols: 9, cell: 4.0, margin: 2.5, smallRatio: 0.12 },
  // 10×20 = 200 孔大蔟，终局高密度
  fangge200: { id: 'fangge200', name: '密孔方格蔟 200 孔', rows: 10, cols: 20, cell: 3.8, margin: 2.5, smallRatio: 0.15 },
};

// ---------- 蚕室光照布局（自编） ----------

export function buildLightZones(layout: LightLayout): LightZone[] {
  switch (layout) {
    // 左侧窗户：西侧进光，左半边全亮，熟蚕本能往右躲
    case 'left-window':
      return [
        { x: -0.05, y: 0.5, r: 0.55, intensity: 0.95, toggleable: false, label: '西窗自然光' },
        { x: 0.55, y: 0.18, r: 0.22, intensity: 0.5, toggleable: true, label: '顶灯 A' },
        { x: 0.55, y: 0.82, r: 0.22, intensity: 0.5, toggleable: true, label: '顶灯 B' },
      ];
    // 顶部两排灯：上头亮，蚕拼命往下压，容易在底边堆积
    case 'top-lamps':
      return [
        { x: 0.3, y: 0.08, r: 0.28, intensity: 0.8, toggleable: true, label: '顶灯左' },
        { x: 0.72, y: 0.08, r: 0.28, intensity: 0.8, toggleable: true, label: '顶灯右' },
        { x: 0.5, y: 0.95, r: 0.2, intensity: 0.35, toggleable: true, label: '地脚灯' },
      ];
    // 两侧灯：左右都亮，只有中间暗，蚕全往中缝挤
    case 'side-lamps':
      return [
        { x: 0.05, y: 0.5, r: 0.3, intensity: 0.85, toggleable: true, label: '左侧灯' },
        { x: 0.95, y: 0.5, r: 0.3, intensity: 0.85, toggleable: true, label: '右侧灯' },
      ];
    // 聚光手电：一个强光斑随机味最重，光斑边缘形成避光梯度
    case 'spotlight':
      return [
        { x: 0.68, y: 0.35, r: 0.2, intensity: 1, toggleable: true, label: '检修聚光灯' },
        { x: 0.2, y: 0.85, r: 0.25, intensity: 0.4, toggleable: true, label: '弱壁灯' },
      ];
  }
}

// ---------- 5 个关卡 ----------

export const LEVELS: LevelConfig[] = [
  {
    id: 1,
    name: '第一宵 · 一匾试手',
    brief: '单匾 120 条熟蚕上标准蔟。西窗进光，先学会看光调架。',
    frames: [{ kind: 'fangge156', light: 'left-window' }],
    wormCounts: [120],
    durationSec: 150,
    fanOn: false,
    flipCooldownSec: 25,
    doubleChance: 0.35,
    stars: { goodRate: 0.85, doubleRate: 0.08, flatRate: 0.05 },
    tips: [
      '熟蚕怕强光：西窗一侧太亮，蚕会集体往右躲。',
      '把蔟架调成左高右低，用倾斜抵消避光造成的扎堆。',
      '体力条耗尽还没进格的蚕会吐平板丝，看到体力发黄就早点动手捡。',
    ],
  },
  {
    id: 2,
    name: '第二宵 · 长条蔟两头忙',
    brief: '162 孔长条蔟上 150 条蚕。架一放平就全挤一头，必须翻一次蔟。',
    frames: [{ kind: 'fangge162', light: 'top-lamps', initialTilt: 0.6 }],
    wormCounts: [150],
    durationSec: 170,
    fanOn: false,
    flipCooldownSec: 22,
    doubleChance: 0.28,
    stars: { goodRate: 0.9, doubleRate: 0.06, flatRate: 0.04 },
    tips: [
      '长条蔟横向 18 格，倾斜后高低差被放大，熟蚕一个劲往高头爬。',
      '顶灯光压着蚕往下走，和爬高本能顶在一起，底边最堵。',
      '等第一批蚕进格后翻一次面，挤在上头的蚕会重新往新高处找格。',
      '一次不翻，上茧率通常只有六成上下；翻在点子上能过九成。',
    ],
  },
  {
    id: 3,
    name: '第三宵 · 双匾齐上',
    brief: '两副小蔟同时进室，200 条蚕分匾安放，风扇能吹散扎堆。',
    frames: [
      { kind: 'fangge108', light: 'side-lamps' },
      { kind: 'fangge108', light: 'left-window' },
    ],
    wormCounts: [100, 100],
    durationSec: 180,
    fanOn: false,
    flipCooldownSec: 25,
    doubleChance: 0.35,
    stars: { goodRate: 0.88, doubleRate: 0.07, flatRate: 0.05 },
    tips: [
      '两侧灯把熟蚕逼向中缝，开风扇给它们一个横向推力。',
      '两匾可以分别调倾斜、分别翻，别让一匾的问题拖垮另一匾。',
      '手动捡蚕没有数量限制，但被捡的蚕要重新绕圈试壁。',
    ],
  },
  {
    id: 4,
    name: '第四宵 · 聚光检修夜',
    brief: '聚光灯下 240 条蚕上标准蔟，光强梯度陡，掉头最猛。',
    frames: [{ kind: 'fangge156', light: 'spotlight' }],
    wormCounts: [240],
    durationSec: 190,
    fanOn: true,
    flipCooldownSec: 24,
    doubleChance: 0.42,
    stars: { goodRate: 0.88, doubleRate: 0.07, flatRate: 0.05 },
    tips: [
      '聚光斑里的蚕一靠近就掉头，光斑边缘反而成为死角。',
      '关掉聚光灯，再用倾斜把蚕引向空余孔格。',
      '这一关格子紧（240 蚕 / 156 孔），双宫茧全靠时机控制。',
    ],
  },
  {
    id: 5,
    name: '第五宵 · 千蚕大上蔟',
    brief: '两副 200 孔密孔大蔟、900 条蚕同室，蚕农一年最紧的两夜。',
    frames: [
      { kind: 'fangge200', light: 'top-lamps' },
      { kind: 'fangge200', light: 'side-lamps' },
    ],
    wormCounts: [450, 450],
    durationSec: 220,
    fanOn: false,
    flipCooldownSec: 28,
    doubleChance: 0.4,
    stars: { goodRate: 0.9, doubleRate: 0.06, flatRate: 0.04 },
    tips: [
      '近千条蚕同屏，先盯统计面板：哪一匾 ROAM 降得慢就先处理哪匾。',
      '两匾光照不同，翻蔟时机要错开，一起翻容易一起堵。',
      '风扇和顶灯交替使用，给蚕群制造流动，比硬调倾斜更管用。',
    ],
  },
];
