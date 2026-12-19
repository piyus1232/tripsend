import type { CollageSlideTemplate } from "./templates";

function label(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, size: number, color: string, font = "Arial, sans-serif", maxWidth?: number) {
  ctx.fillStyle = color;
  ctx.font = `${size}px ${font}`;
  ctx.fillText(value, x, y, maxWidth);
}

function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
}

export function drawEditorialBase(ctx: CanvasRenderingContext2D, template: CollageSlideTemplate) {
  const { width: w, height: h } = template;
  switch (template.style) {
    case "diary":
      label(ctx, "A COLLECTION OF MOMENTS", w * 0.046, h * 0.58, 22, "#55544e");
      break;
    case "film-grid":
      label(ctx, "◦  35 MM    /    THE TRIP EDIT", w * 0.035, h * 0.052, 29, "#f3f1eb", "monospace");
      break;
    case "type-grid":
      label(ctx, "THE LITTLE THINGS", w * 0.04, h * 0.035, 20, "#5b5d58");
      break;
    case "message":
      label(ctx, "‹", w * 0.06, h * 0.08, 64, "#272727");
      rounded(ctx, w * 0.16, h * 0.035, w * 0.68, h * 0.075, 42, "#eeece8");
      label(ctx, "a note from the trip", w * 0.23, h * 0.083, 30, "#292929");
      break;
    case "panorama":
      label(ctx, "FIELD NOTES     /     THE TRIP EDIT", w * 0.07, h * 0.055, 23, "#283230", "monospace");
      ctx.fillStyle = "#c4c8bc";
      ctx.fillRect(w * 0.07, h * 0.075, w * 0.86, 2);
      break;
  }
}

export function drawEditorialFinish(ctx: CanvasRenderingContext2D, template: CollageSlideTemplate, caption: string) {
  const { width: w, height: h } = template;
  const title = caption.trim();
  switch (template.style) {
    case "diary": {
      ctx.fillStyle = "#121b18";
      ctx.fillRect(0, h * 0.53, w, h * 0.02);
      ctx.fillStyle = "#fffdf8";
      ctx.fillRect(w * 0.042, h * 0.445, w * 0.62, h * 0.084);
      label(ctx, title || "Trip diary", w * 0.07, h * 0.504, 70, "#252725", "Georgia, serif", w * 0.57);
      label(ctx, "01   /   PLACES & PEOPLE", w * 0.045, h * 0.915, 25, "#55544e", "monospace");
      break;
    }
    case "film-grid": {
      for (let i = 0; i < 9; i++) {
        const x = (0.035 + (i % 3) * 0.312) * w;
        const y = (0.085 + Math.floor(i / 3) * 0.292) * h;
        label(ctx, `(${String(i + 1).padStart(2, "0")})`, x + 5, y + h * 0.274, 17, "#ddd8d0", "monospace");
      }
      label(ctx, title || "a day in frames", w * 0.04, h * 0.97, 39, "#f3f1eb", "Georgia, serif", w * 0.9);
      break;
    }
    case "type-grid": {
      const cells: [string, number, number][] = [
        [title || "little things", 0.36, 0.205], ["in between", 0.10, 0.485], ["the memories", 0.70, 0.485],
        ["from here", 0.36, 0.765], ["always.", 0.04, 0.945],
      ];
      for (const [value, x, y] of cells) label(ctx, value, w * x, h * y, 36, "#353934", "Georgia, serif", w * 0.28);
      break;
    }
    case "message": {
      rounded(ctx, w * 0.08, h * 0.425, w * 0.36, h * 0.065, 35, "#e6e6e2");
      label(ctx, "wish you were here ♡", w * 0.105, h * 0.468, 25, "#333333");
      rounded(ctx, w * 0.58, h * 0.825, w * 0.34, h * 0.052, 32, "#dce8db");
      label(ctx, "best days  ♥", w * 0.63, h * 0.861, 24, "#254c35");
      rounded(ctx, w * 0.08, h * 0.9, w * 0.84, h * 0.065, 36, "#eeeeeb");
      label(ctx, title || "send a little memory...", w * 0.14, h * 0.944, 28, "#777a76", "Arial, sans-serif", w * 0.7);
      break;
    }
    case "panorama": {
      const page = template.id === "panorama-intro" ? 1 : template.id === "panorama-middle" ? 2 : 3;
      label(ctx, title || ["Wide open", "On the way", "Until next time"][page - 1]!, w * 0.07, h * 0.15, 63, "#202c2b", "Georgia, serif", w * 0.86);
      label(ctx, `0${page} / 03`, w * 0.79, h * 0.94, 28, "#202c2b", "monospace");
      break;
    }
  }
}
