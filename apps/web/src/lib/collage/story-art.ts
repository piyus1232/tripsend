import type { CollageSlideTemplate } from "./templates";
import { drawBougainvillea, drawCamera, drawTape } from "./story-stickers";

type Context = CanvasRenderingContext2D;

function text(ctx: Context, value: string, x: number, y: number, size: number, color: string, font = "Georgia, serif", maxWidth?: number) {
  ctx.fillStyle = color;
  ctx.font = `${size}px ${font}`;
  ctx.fillText(value, x, y, maxWidth);
}

function grain(ctx: Context, w: number, h: number, color: string, opacity: number) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha = opacity;
  for (let i = 0; i < 1000; i++) ctx.fillRect((i * 619.31) % w, (i * 1013.73) % h, 1, 1);
  ctx.restore();
}

function flower(ctx: Context, x: number, y: number, radius: number, petal: string, center: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = petal;
  for (let i = 0; i < 9; i++) {
    ctx.save();
    ctx.rotate(i * Math.PI * 2 / 9);
    ctx.beginPath();
    ctx.ellipse(0, -radius * 0.76, radius * 0.25, radius * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = center;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.29, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function sparkle(ctx: Context, x: number, y: number, radius: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x, y - radius); ctx.quadraticCurveTo(x + 3, y - 3, x + radius, y);
  ctx.quadraticCurveTo(x + 3, y + 3, x, y + radius);
  ctx.quadraticCurveTo(x - 3, y + 3, x - radius, y);
  ctx.quadraticCurveTo(x - 3, y - 3, x, y - radius);
  ctx.stroke();
  ctx.restore();
}

function heart(ctx: Context, x: number, y: number, size: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x, y + size * 0.4);
  ctx.bezierCurveTo(x - size, y - size * 0.3, x - size * 0.7, y - size, x, y - size * 0.35);
  ctx.bezierCurveTo(x + size * 0.7, y - size, x + size, y - size * 0.3, x, y + size * 0.4);
  ctx.stroke();
  ctx.restore();
}

function seamLines(ctx: Context, template: CollageSlideTemplate, color: string) {
  const story = template.story!;
  const w = template.width, h = template.height;
  ctx.save();
  ctx.translate(-story.pageIndex * w, 0);
  ctx.strokeStyle = color;
  ctx.lineWidth = 11;
  for (let seam = 1; seam < story.pageCount; seam++) {
    ctx.beginPath();
    for (let step = 0; step <= 100; step++) {
      const y = h * step / 100;
      const x = seam * w + Math.sin(y * 0.041 + seam) * 11 + Math.sin(y * 0.11) * 5;
      if (step === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function postage(ctx: Context, x: number, y: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.globalAlpha = 0.55;
  ctx.beginPath(); ctx.arc(x, y, 43, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, 53, 0, Math.PI * 2); ctx.stroke();
  for (let i = 0; i < 3; i++) {
    const yy = y + i * 20 - 20;
    ctx.beginPath(); ctx.moveTo(x + 52, yy);
    ctx.bezierCurveTo(x + 96, yy - 18, x + 126, yy + 18, x + 171, yy); ctx.stroke();
  }
  ctx.restore();
}

export function drawStoryBase(ctx: Context, template: CollageSlideTemplate) {
  const story = template.story!;
  const { width: w, height: h } = template;
  switch (story.family) {
    case "editorial":
      ctx.fillStyle = "#d9d9d5";
      ctx.fillRect(w * 0.035, h * 0.955, w * 0.93, 2);
      text(ctx, "THE TRIP EDIT", w * 0.043, h * 0.982, 20, "#52514d", "Arial, sans-serif");
      break;
    case "garden":
      grain(ctx, w, h, "#fff6e7", 0.17);
      seamLines(ctx, template, "#fff7ea");
      break;
    case "coast":
      grain(ctx, w, h, "#fff7e7", 0.13);
      seamLines(ctx, template, "#fff9eb");
      break;
    case "film":
      grain(ctx, w, h, "#f4e4bf", 0.24);
      ctx.fillStyle = "#d9a356";
      ctx.fillRect(w * 0.04, h * 0.04, w * 0.92, 2);
      break;
    case "postcard":
      grain(ctx, w, h, "#4f625a", 0.09);
      ctx.save(); ctx.strokeStyle = "#6c817455"; ctx.lineWidth = 2;
      for (let i = 0; i < 5; i++) {
        ctx.beginPath(); ctx.moveTo(0, h * (0.13 + i * 0.2));
        ctx.bezierCurveTo(w * 0.28, h * (0.06 + i * 0.2), w * 0.63, h * (0.22 + i * 0.2), w, h * (0.1 + i * 0.2)); ctx.stroke();
      }
      ctx.restore();
      break;
  }
}

export function drawStoryFinish(ctx: Context, template: CollageSlideTemplate, caption: string) {
  const story = template.story!;
  const { width: w, height: h } = template;
  const page = story.pageIndex;
  ctx.save();
  ctx.textBaseline = "alphabetic";
  switch (story.family) {
    case "editorial": {
      const defaults = ["A city in frames", "Snapshots from here", "By the water", "Golden hour", "Until next time"];
      const title = caption.trim() || defaults[page]!;
      if (page === 0) {
        text(ctx, title, w * 0.06, h * 0.765, 64, "#20201e", "Georgia, serif", w * 0.42);
        ctx.fillStyle = "#20201e";
        ctx.fillRect(w * 0.06, h * 0.79, w * 0.34, 2);
      } else {
        ctx.fillStyle = "#fffefa";
        ctx.fillRect(w * 0.055, h * 0.848, Math.min(w * 0.72, w * (title.length * 0.027 + 0.1)), h * 0.08);
        text(ctx, title, w * 0.073, h * 0.904, 53, "#20201e", "Georgia, serif", w * 0.66);
      }
      text(ctx, `${String(page + 1).padStart(2, "0")} / 05`, w * 0.83, h * 0.979, 21, "#52514d", "Arial, sans-serif");
      if (page === 1) {
        ctx.save(); ctx.translate(w * 0.515, h * 0.885); ctx.rotate(-Math.PI / 2);
        text(ctx, "SNAPSHOTS FROM THE JOURNEY", 0, 0, 20, "#20201e", "Arial, sans-serif"); ctx.restore();
      }
      break;
    }
    case "garden": {
      if (page < 2) drawBougainvillea(ctx, w, h);
      if (page === 0) drawCamera(ctx, w, h);
      const defaults = ["Travel diary", "A little wonder", "Somewhere beautiful", "Golden memories", "The story continues"];
      flower(ctx, w * 0.9, h * 0.09, 42, "#f8dce7", "#d59b35");
      flower(ctx, w * 0.13, h * 0.73, 31, "#fff8ed", "#d59b35");
      sparkle(ctx, w * 0.81, h * 0.29, 20, "#fff8ed");
      postage(ctx, w * 0.68, h * 0.14, "#fff8ed");
      ctx.shadowColor = "#1c171677"; ctx.shadowBlur = 12;
      text(ctx, caption.trim() || defaults[page]!, w * 0.07, h * 0.91, 66, "#fff8ed", "Georgia, serif", w * 0.85);
      ctx.shadowBlur = 0;
      text(ctx, `MEMORIES   /   0${page + 1}`, w * 0.07, h * 0.955, 22, "#fff8ed", "Arial, sans-serif");
      break;
    }
    case "coast": {
      const defaults = ["Salt air", "Vacation mode", "Under the palms", "After sunset", "The good days"];
      flower(ctx, w * 0.88, h * 0.63, 55, "#fffaf0", "#e9b137");
      heart(ctx, w * 0.18, h * 0.35, 26, "#fff9ec");
      sparkle(ctx, w * 0.7, h * 0.16, 20, "#fff9ec");
      ctx.save(); ctx.strokeStyle = "#fff9ec"; ctx.lineWidth = 8; ctx.lineCap = "round";
      ctx.beginPath(); ctx.arc(w * 0.42, h * 0.77, 57, 0.25, Math.PI * 1.75); ctx.stroke(); ctx.restore();
      if (page === 1) {
        ctx.fillStyle = "#fff8e8"; ctx.fillRect(w * 0.63, h * 0.06, w * 0.32, h * 0.1);
        text(ctx, "VACATION", w * 0.65, h * 0.128, 42, "#313734", "Georgia, serif");
      }
      text(ctx, caption.trim() || defaults[page]!, w * 0.06, h * 0.92, 62, "#fff9ec", "Georgia, serif", w * 0.84);
      break;
    }
    case "film": {
      const defaults = ["Golden hour", "The long way home", "In motion", "Night falls", "One more frame"];
      ctx.fillStyle = "#15191b"; ctx.fillRect(0, h * 0.91, w, h * 0.09);
      text(ctx, "ROLL 01       •       TRIP MEMORIES", w * 0.045, h * 0.945, 23, "#f2d49a", "monospace");
      text(ctx, caption.trim() || defaults[page]!, w * 0.045, h * 0.983, 38, "#fff7e8", "Georgia, serif", w * 0.72);
      text(ctx, `${page + 1} / 5`, w * 0.82, h * 0.982, 25, "#f2d49a", "monospace");
      break;
    }
    case "postcard": {
      drawTape(ctx, w * 0.24, h * 0.11, w * 0.22, h * 0.045, -0.13);
      drawTape(ctx, w * 0.76, h * 0.85, w * 0.18, h * 0.043, 0.15);
      const defaults = ["Wish you were here", "Next stop", "Letters from the road", "A place to remember", "See you soon"];
      postage(ctx, w * 0.78, h * 0.12, "#456057");
      text(ctx, "POSTCARD   /   FROM THE JOURNEY", w * 0.06, h * 0.055, 24, "#456057", "monospace");
      text(ctx, caption.trim() || defaults[page]!, w * 0.07, h * 0.94, 52, "#31433d", "Georgia, serif", w * 0.82);
      text(ctx, `0${page + 1}   •   05`, w * 0.74, h * 0.981, 22, "#456057", "monospace");
      break;
    }
  }
  ctx.restore();
}
