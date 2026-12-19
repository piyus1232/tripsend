import type { PhotoFrame } from "./templates";

function stampPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const step = 18;
  ctx.beginPath();
  ctx.moveTo(x, y);
  for (let px = x; px < x + w; px += step) {
    ctx.lineTo(Math.min(px + step / 2, x + w), y - 7);
    ctx.lineTo(Math.min(px + step, x + w), y);
  }
  for (let py = y; py < y + h; py += step) {
    ctx.lineTo(x + w + 7, Math.min(py + step / 2, y + h));
    ctx.lineTo(x + w, Math.min(py + step, y + h));
  }
  for (let px = x + w; px > x; px -= step) {
    ctx.lineTo(Math.max(px - step / 2, x), y + h + 7);
    ctx.lineTo(Math.max(px - step, x), y + h);
  }
  for (let py = y + h; py > y; py -= step) {
    ctx.lineTo(x - 7, Math.max(py - step / 2, y));
    ctx.lineTo(x, Math.max(py - step, y));
  }
  ctx.closePath();
}

export function archPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y + w / 2);
  ctx.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
}

export function drawFrameBacking(ctx: CanvasRenderingContext2D, frame: PhotoFrame, x: number, y: number, w: number, h: number) {
  const style = frame.treatment;
  if (!style || !["border", "stamp", "polaroid", "film"].includes(style)) return;
  ctx.save();
  ctx.shadowColor = "#16141255";
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 10;
  if (style === "film") {
    ctx.fillStyle = "#17191a";
    ctx.fillRect(x - 30, y - 33, w + 60, h + 66);
  } else if (style === "stamp") {
    ctx.fillStyle = "#fff9ec";
    stampPath(ctx, x - 16, y - 16, w + 32, h + 32);
    ctx.fill();
  } else {
    ctx.fillStyle = "#fffefa";
    ctx.fillRect(x - 17, y - 17, w + 34, h + (style === "polaroid" ? 78 : 34));
  }
  ctx.restore();
}

export function drawFrameOverlay(ctx: CanvasRenderingContext2D, frame: PhotoFrame, x: number, y: number, w: number, h: number) {
  if (frame.treatment !== "film") return;
  ctx.save();
  ctx.fillStyle = "#d2ba7e";
  const count = Math.max(2, Math.floor(w / 52));
  for (let i = 0; i < count; i++) {
    const px = x + i * (w / count) + 10;
    ctx.fillRect(px, y - 27, 23, 10);
    ctx.fillRect(px, y + h + 17, 23, 10);
  }
  ctx.restore();
}
