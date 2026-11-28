import { Texture } from 'pixijs';

function makeCanvas(size: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return { canvas, ctx };
}

/** 熟蚕：分节的乳白色虫身 + 深色头壳，朝向沿 +x，渲染时按 heading 旋转 */
export function makeWormTexture(): Texture {
  const S = 48;
  const { canvas, ctx } = makeCanvas(S);
  ctx.translate(S / 2, S / 2);
  // 虫身（8 节）
  for (let i = 0; i < 8; i++) {
    const t = i / 7;
    const x = -16 + t * 26;
    const r = 3.4 - Math.abs(t - 0.4) * 1.2;
    ctx.beginPath();
    ctx.arc(x, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgb(${235 - i * 2}, ${228 - i * 2}, ${205 - i * 3})`;
    ctx.fill();
    ctx.strokeStyle = 'rgba(150,135,100,0.55)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }
  // 头壳（深红褐）
  ctx.beginPath();
  ctx.arc(14, 0, 4, 0, Math.PI * 2);
  ctx.fillStyle = '#7a4a35';
  ctx.fill();
  // 尾角
  ctx.beginPath();
  ctx.moveTo(-18, 0);
  ctx.lineTo(-23, -3);
  ctx.lineTo(-23, 3);
  ctx.closePath();
  ctx.fillStyle = '#b8a888';
  ctx.fill();
  return Texture.from(canvas);
}

/** 上茧：饱满白茧 */
export function makeCocoonTexture(): Texture {
  const S = 40;
  const { canvas, ctx } = makeCanvas(S);
  ctx.translate(S / 2, S / 2);
  const grad = ctx.createRadialGradient(-4, -5, 2, 0, 0, 16);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.7, '#f2ede2');
  grad.addColorStop(1, '#d8cfbc');
  ctx.beginPath();
  ctx.ellipse(0, 0, 14, 11, 0, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,150,130,0.6)';
  ctx.lineWidth = 1;
  // 丝网纹理
  for (let a = 0; a < Math.PI * 2; a += 0.5) {
    ctx.beginPath();
    ctx.ellipse(0, 0, 13, 10, a, 0, Math.PI * 1.4);
    ctx.strokeStyle = 'rgba(180,170,150,0.25)';
    ctx.stroke();
  }
  return Texture.from(canvas);
}

/** 双宫茧：两个粘连的茧，微黄 */
export function makeDoubleCocoonTexture(): Texture {
  const S = 48;
  const { canvas, ctx } = makeCanvas(S);
  ctx.translate(S / 2, S / 2);
  const drawLobe = (ox: number, tint: string) => {
    const grad = ctx.createRadialGradient(ox - 3, -4, 2, ox, 0, 12);
    grad.addColorStop(0, '#fffdf5');
    grad.addColorStop(0.75, tint);
    grad.addColorStop(1, '#c9b894');
    ctx.beginPath();
    ctx.ellipse(ox, 0, 11, 10, 0, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(150,135,95,0.7)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  };
  drawLobe(-7, '#efe6cf');
  drawLobe(7, '#f0e7d2');
  return Texture.from(canvas);
}

/** 平板丝：一摊不规则丝片 */
export function makeFlatSilkTexture(): Texture {
  const S = 48;
  const { canvas, ctx } = makeCanvas(S);
  ctx.translate(S / 2, S / 2);
  ctx.beginPath();
  const pts = 14;
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const r = 13 + ((i * 37) % 5) - 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r * 0.7;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = 'rgba(225,218,200,0.55)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(170,160,140,0.7)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.ellipse(0, 0, 12 - i, 8 - i * 0.6, i * 0.5, 0, Math.PI * 1.6);
    ctx.strokeStyle = 'rgba(180,170,150,0.4)';
    ctx.stroke();
  }
  return Texture.from(canvas);
}
