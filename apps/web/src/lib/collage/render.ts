import type { CollageSlot, SingleCollageDocument } from "@/lib/api/collages";
import type { CollageSlideTemplate, PhotoFrame } from "./templates";
import { drawEditorialBase, drawEditorialFinish } from "./editorial-art";
import { archPath, drawFrameBacking, drawFrameOverlay } from "./frame-decorations";
import { drawStoryBase, drawStoryFinish } from "./story-art";

function roundPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
}

function tornPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.beginPath();
  for (let step = 0; step <= 32; step++) {
    const t = step / 32;
    const jitter = Math.sin(t * 45) * 7 + Math.sin(t * 105) * 4;
    if (step === 0) ctx.moveTo(x, y + jitter);
    else ctx.lineTo(x + w * t, y + jitter);
  }
  for (let step = 1; step <= 32; step++) {
    const t = step / 32;
    ctx.lineTo(x + w + Math.sin(t * 51) * 9 + Math.sin(t * 99) * 4, y + h * t);
  }
  for (let step = 31; step >= 0; step--) {
    const t = step / 32;
    ctx.lineTo(x + w * t, y + h + Math.sin(t * 45 + 2) * 8 + Math.sin(t * 103) * 4);
  }
  for (let step = 31; step >= 0; step--) {
    const t = step / 32;
    ctx.lineTo(x + Math.sin(t * 51 + 2) * 8 + Math.sin(t * 99) * 4, y + h * t);
  }
  ctx.closePath();
}

function drawScrapbookArtwork(ctx: CanvasRenderingContext2D, template: CollageSlideTemplate) {
  const page = Number(template.id.split("-").at(-1)) - 1;
  const w = template.width;
  const h = template.height;
  ctx.save();
  ctx.strokeStyle = "#fff9ee";
  ctx.lineWidth = 11;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.globalAlpha = 0.94;

  // Every mark is placed on the full strip, then translated into a slide.
  // A curve crossing a seam is therefore cut at the same coordinate on both exports.
  ctx.translate(-page * w, 0);
  for (let seam = 1; seam < 10; seam++) {
    const x = seam * w;
    ctx.beginPath();
    for (let step = 0; step <= 80; step++) {
      const y = h * step / 80;
      const px = x + Math.sin(y * 0.035 + seam) * 14 + Math.sin(y * 0.089) * 7;
      if (step === 0) ctx.moveTo(px, y); else ctx.lineTo(px, y);
    }
    ctx.stroke();
  }
  for (let index = 0; index < 10; index++) {
    const x = (index + 0.17 + (index % 2) * 0.48) * w;
    const y = (0.16 + (index % 4) * 0.17) * h;
    ctx.beginPath();
    ctx.moveTo(x, y - 28); ctx.quadraticCurveTo(x + 5, y - 3, x + 33, y);
    ctx.quadraticCurveTo(x + 5, y + 3, x, y + 28);
    ctx.quadraticCurveTo(x - 5, y + 3, x - 33, y);
    ctx.quadraticCurveTo(x - 5, y - 3, x, y - 28);
    ctx.stroke();
    const hx = x + (index % 2 ? -120 : 115);
    const hy = y + 90;
    ctx.beginPath();
    ctx.moveTo(hx, hy + 12);
    ctx.bezierCurveTo(hx - 65, hy - 38, hx - 35, hy - 65, hx, hy - 28);
    ctx.bezierCurveTo(hx + 35, hy - 65, hx + 65, hy - 38, hx, hy + 12);
    ctx.stroke();
  }
  // A paper flower sits over the first seam and is clipped identically by both pages.
  const flowerX = w * 0.98, flowerY = h * 0.63;
  ctx.save();
  ctx.translate(flowerX, flowerY);
  ctx.fillStyle = "#fffaf1";
  ctx.strokeStyle = "#fffaf1";
  for (let petal = 0; petal < 11; petal++) {
    ctx.save();
    ctx.rotate(petal * Math.PI * 2 / 11);
    ctx.beginPath();
    ctx.ellipse(0, -45, 18, 42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(0, 0, 29, 0, Math.PI * 2);
  ctx.fillStyle = "#eab53e";
  ctx.fill();
  ctx.restore();
  for (const [pageIndex, xFraction, yFraction] of [[1, 0.2, 0.76], [3, 0.72, 0.3], [5, 0.18, 0.47], [7, 0.78, 0.75], [9, 0.26, 0.2]] as const) {
    const x = (pageIndex + xFraction) * w;
    const y = yFraction * h;
    ctx.beginPath();
    ctx.arc(x, y, 46, 0.25, Math.PI * 1.75);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + 8, y + 4, 64, 0.75, Math.PI * 1.52);
    ctx.stroke();
  }
  ctx.restore();
}

function drawVariationArtwork(ctx: CanvasRenderingContext2D, template: CollageSlideTemplate) {
  const art = template.art;
  if (!art) return;
  const { width: w, height: h } = template;
  ctx.save();
  ctx.translate(-art.pageIndex * w, 0);
  ctx.strokeStyle = "#fff9ee";
  ctx.fillStyle = "#fff9ee";
  ctx.lineWidth = art.motif === "postcard" ? 7 : 10;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (let seam = 1; seam < art.pageCount; seam++) {
    const x = seam * w;
    ctx.beginPath();
    for (let step = 0; step <= 70; step++) {
      const y = step * h / 70;
      const px = x + Math.sin(y * 0.038 + seam * 1.7) * 12 + Math.sin(y * 0.092 + seam) * 5;
      if (step === 0) ctx.moveTo(px, y); else ctx.lineTo(px, y);
    }
    ctx.stroke();
  }
  for (let page = 0; page < art.pageCount; page++) {
    const x = (page + (page % 2 ? 0.76 : 0.2)) * w;
    const y = (0.17 + (page % 3) * 0.21) * h;
    if (art.motif === "coast") {
      for (let wave = 0; wave < 3; wave++) {
        ctx.beginPath();
        ctx.moveTo(x - 73, y + wave * 20);
        ctx.quadraticCurveTo(x - 38, y - 18 + wave * 20, x, y + wave * 20);
        ctx.quadraticCurveTo(x + 38, y + 18 + wave * 20, x + 75, y + wave * 20);
        ctx.stroke();
      }
    } else if (art.motif === "postcard") {
      ctx.save(); ctx.translate(x, y); ctx.rotate(-0.12);
      ctx.setLineDash([13, 15]); ctx.strokeRect(-79, -51, 158, 102); ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(0, 0, 29, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    } else if (art.motif === "sunset") {
      ctx.beginPath(); ctx.arc(x, y, 31, Math.PI, 0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x - 76, y + 2); ctx.lineTo(x + 76, y + 2); ctx.stroke();
      for (let ray = 0; ray < 5; ray++) {
        const angle = Math.PI * (1.1 + ray * 0.2);
        ctx.beginPath(); ctx.moveTo(x + Math.cos(angle) * 49, y + Math.sin(angle) * 49);
        ctx.lineTo(x + Math.cos(angle) * 72, y + Math.sin(angle) * 72); ctx.stroke();
      }
    } else if (art.motif === "wildflower") {
      for (let petal = 0; petal < 7; petal++) {
        ctx.save(); ctx.translate(x, y); ctx.rotate(petal * Math.PI * 2 / 7);
        ctx.beginPath(); ctx.ellipse(0, -34, 12, 28, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      }
      ctx.beginPath(); ctx.arc(x, y, 13, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.beginPath(); ctx.arc(x, y, 40, 0.35, Math.PI * 1.7); ctx.stroke();
      ctx.beginPath(); ctx.arc(x + 17, y - 13, 39, 0.35, Math.PI * 1.7); ctx.stroke();
      for (let star = 0; star < 3; star++) {
        const sx = x - 84 + star * 77, sy = y + 78 + (star % 2) * 25;
        ctx.beginPath(); ctx.moveTo(sx, sy - 16); ctx.lineTo(sx + 5, sy - 5);
        ctx.lineTo(sx + 16, sy); ctx.lineTo(sx + 5, sy + 5);
        ctx.lineTo(sx, sy + 16); ctx.lineTo(sx - 5, sy + 5);
        ctx.lineTo(sx - 16, sy); ctx.lineTo(sx - 5, sy - 5); ctx.closePath(); ctx.stroke();
      }
    }
  }
  ctx.restore();
}

function frameGeometry(template: CollageSlideTemplate, frame: PhotoFrame) {
  return {
    x: frame.x * template.width, y: frame.y * template.height,
    w: frame.width * template.width, h: frame.height * template.height,
    r: (frame.radius ?? 0.006) * template.width,
  };
}

export function drawCollageBase(ctx: CanvasRenderingContext2D, template: CollageSlideTemplate) {
  ctx.fillStyle = template.background;
  ctx.fillRect(0, 0, template.width, template.height);
  if (template.story) { drawStoryBase(ctx, template); return; }
  if (template.style) { drawEditorialBase(ctx, template); return; }
  if (template.art) {
    if (template.art.texture) {
      ctx.save();
      ctx.fillStyle = "#fff9ee";
      ctx.globalAlpha = 0.075;
      for (let point = 0; point < 1200; point++) {
        const x = (point * 619.31) % template.width;
        const y = (point * 1013.73) % template.height;
        ctx.fillRect(x, y, point % 7 === 0 ? 2 : 1, point % 9 === 0 ? 2 : 1);
      }
      ctx.restore();
    }
    return;
  }
  if (template.id.startsWith("scrapbook-page-")) {
    if (["scrapbook-page-5", "scrapbook-page-7", "scrapbook-page-9"].includes(template.id)) {
      ctx.save();
      ctx.fillStyle = "#fffaf0";
      ctx.globalAlpha = 0.075;
      for (let point = 0; point < 1500; point++) {
        const x = (point * 619.31) % template.width;
        const y = (point * 1013.73) % template.height;
        ctx.fillRect(x, y, point % 7 === 0 ? 2 : 1, point % 9 === 0 ? 2 : 1);
      }
      ctx.restore();
    }
    return;
  }
  if (template.id === "postcard-grid-v1") {
    ctx.fillStyle = template.accent;
    ctx.font = "600 31px sans-serif";
    ctx.fillText("THE TRIP EDIT", template.width * 0.07, template.height * 0.072);
    ctx.fillRect(template.width * 0.07, template.height * 0.09, template.width * 0.86, 2);
  } else if (template.id === "polaroid-pair-v1") {
    ctx.fillStyle = template.accent;
    ctx.font = "600 31px sans-serif";
    ctx.fillText("POSTCARDS FROM HERE", template.width * 0.1, template.height * 0.09);
    ctx.fillRect(template.width * 0.1, template.height * 0.105, template.width * 0.8, 2);
  } else if (template.id === "film-roll-v1") {
    ctx.fillStyle = template.accent;
    ctx.font = "600 28px monospace";
    ctx.fillText("A DAY IN FRAMES", template.width * 0.09, template.height * 0.085);
    for (let i = 0; i < 16; i++) {
      const y = template.height * (0.145 + i * 0.044);
      ctx.fillRect(template.width * 0.025, y, 16, 22);
      ctx.fillRect(template.width * 0.96, y, 16, 22);
    }
  } else if (template.id === "contact-sheet-v1") {
    ctx.fillStyle = template.accent;
    ctx.font = "600 31px sans-serif";
    ctx.fillText("THE LITTLE MOMENTS", template.width * 0.06, template.height * 0.085);
    ctx.fillRect(template.width * 0.06, template.height * 0.107, template.width * 0.88, 2);
  } else if (template.id.startsWith("travel-") || template.id.startsWith("weekend-")) {
    const isTravel = template.id.startsWith("travel-");
    const ids = isTravel ? ["travel-cover", "travel-moments", "travel-detail", "travel-closing"] : ["weekend-opening", "weekend-middle", "weekend-ending"];
    ctx.fillStyle = template.accent;
    ctx.font = "600 30px sans-serif";
    ctx.fillText(isTravel ? "THE TRAVEL STORY" : "THE WEEKEND EDIT", template.width * 0.06, template.height * 0.07);
    ctx.textAlign = "right";
    ctx.fillText(`${String(ids.indexOf(template.id) + 1).padStart(2, "0")} / ${String(ids.length).padStart(2, "0")}`, template.width * 0.94, template.height * 0.07);
    ctx.textAlign = "start";
  }
}

export function drawCollageFrame(
  ctx: CanvasRenderingContext2D,
  template: CollageSlideTemplate,
  frame: PhotoFrame,
  slot: CollageSlot,
  image?: CanvasImageSource & { width: number; height: number },
) {
  const { x, y, w, h, r } = frameGeometry(template, frame);
  ctx.save();
  if (frame.rotation) {
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate(frame.rotation);
    ctx.translate(-(x + w / 2), -(y + h / 2));
  }
  if (template.id === "polaroid-pair-v1") {
    ctx.shadowColor = "#163c3c45";
    ctx.shadowBlur = 26;
    ctx.shadowOffsetY = 13;
    ctx.fillStyle = "#fffdf9";
    ctx.fillRect(x - 15, y - 15, w + 30, h + 82);
    ctx.shadowColor = "transparent";
  } else if (frame.id === "popup") {
    ctx.shadowColor = "#33292355";
    ctx.shadowBlur = 35;
    ctx.shadowOffsetY = 18;
    ctx.fillStyle = "#fffaf5";
    roundPath(ctx, x - 22, y - 66, w + 44, h + 102, 30);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.fillStyle = template.accent;
    ctx.font = "600 28px sans-serif";
    ctx.fillText("a moment to keep", x, y - 24);
  }
  drawFrameBacking(ctx, frame, x, y, w, h);
  if (frame.treatment === "torn") tornPath(ctx, x, y, w, h);
  else if (frame.treatment === "arch") archPath(ctx, x, y, w, h);
  else if (frame.treatment === "full") { ctx.beginPath(); ctx.rect(x, y, w, h); }
  else roundPath(ctx, x, y, w, h, r);
  ctx.fillStyle = "#d5d8d6";
  ctx.fill();
  ctx.save();
  ctx.clip();
  if (image && image.width > 0 && image.height > 0) {
    const cover = Math.max(w / image.width, h / image.height) * slot.zoom;
    const drawW = image.width * cover;
    const drawH = image.height * cover;
    const left = x + (w - drawW) * (1 + slot.offsetX) / 2;
    const top = y + (h - drawH) * (1 + slot.offsetY) / 2;
    ctx.drawImage(image, left, top, drawW, drawH);
  } else {
    ctx.fillStyle = "#657b77";
    ctx.font = "500 22px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Add photo", x + w / 2, y + h / 2);
    ctx.textAlign = "start";
  }
  ctx.restore();
  if (frame.treatment === "torn") {
    ctx.strokeStyle = "#fff9ee";
    ctx.lineWidth = 13;
    ctx.stroke();
  }
  drawFrameOverlay(ctx, frame, x, y, w, h);
  ctx.restore();
}

export function drawCollageFinish(ctx: CanvasRenderingContext2D, template: CollageSlideTemplate, document: SingleCollageDocument) {
  if (template.story) { drawStoryFinish(ctx, template, document.caption); return; }
  if (template.style) { drawEditorialFinish(ctx, template, document.caption); return; }
  if (template.art) {
    drawVariationArtwork(ctx, template);
    if (!document.caption.trim()) return;
  }
  if (template.id.startsWith("scrapbook-page-")) {
    drawScrapbookArtwork(ctx, template);
    if (!document.caption.trim()) return;
  }
  const caption = template.caption;
  ctx.fillStyle = caption.color;
  ctx.font = `${Math.round(caption.size * template.width)}px Georgia, serif`;
  ctx.textAlign = caption.align ?? "start";
  ctx.textBaseline = "middle";
  const maxWidth = caption.width * template.width;
  const text = document.caption.trim() || "Your trip, your story";
  const x = (caption.x + (caption.align === "center" ? caption.width / 2 : 0)) * template.width;
  ctx.fillText(text, x, caption.y * template.height, maxWidth);
  ctx.textAlign = "start";
  ctx.textBaseline = "alphabetic";
}

function drawPersonCutout(ctx: CanvasRenderingContext2D, template: CollageSlideTemplate, document: SingleCollageDocument, cutout?: ImageBitmap) {
  if (!cutout || (!template.art && !template.story && !template.id.startsWith("scrapbook-page-"))) return;
  const height = template.height * (document.cutoutScale ?? 0.78);
  const width = height * cutout.width / cutout.height;
  const left = template.width * (document.cutoutX ?? 0.52) - width / 2;
  const top = template.height * (document.cutoutY ?? 0.21);
  ctx.save();
  ctx.filter = "drop-shadow(0 0 11px #fff9ee) drop-shadow(0 0 5px #fff9ee) drop-shadow(0 14px 13px #1a181866)";
  ctx.drawImage(cutout, left, top, width, height);
  ctx.restore();
}

export function renderCollagePreview(
  canvas: HTMLCanvasElement,
  template: CollageSlideTemplate,
  document: SingleCollageDocument,
  images: Map<string, HTMLImageElement>,
  shared?: { frames: readonly PhotoFrame[]; slots: readonly CollageSlot[]; slideIndex: number },
  cutout?: ImageBitmap,
) {
  const scale = 0.5;
  canvas.width = Math.round(template.width * scale);
  canvas.height = Math.round(template.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.scale(scale, scale);
  drawCollageBase(ctx, template);
  const slots = new Map(document.slots.map((slot) => [slot.slotId, slot]));
  for (const frame of template.frames) {
    const slot = slots.get(frame.id);
    if (slot) drawCollageFrame(ctx, template, frame, slot, slot.mediaId ? images.get(slot.mediaId) : undefined);
  }
  if (shared) {
    const sharedSlots = new Map(shared.slots.map((slot) => [slot.slotId, slot]));
    for (const frame of shared.frames) {
      const slot = sharedSlots.get(frame.id);
      if (slot && frame.x < shared.slideIndex + 1 && frame.x + frame.width > shared.slideIndex) {
        drawCollageFrame(ctx, template, { ...frame, x: frame.x - shared.slideIndex }, slot, slot.mediaId ? images.get(slot.mediaId) : undefined);
      }
    }
  }
  if (document.cutout) drawPersonCutout(ctx, template, document, cutout);
  drawCollageFinish(ctx, template, document);
}

export async function exportCollage(
  template: CollageSlideTemplate,
  document: SingleCollageDocument,
  loadImage: (mediaId: string) => Promise<ImageBitmap>,
  shared?: { frames: readonly PhotoFrame[]; slots: readonly CollageSlot[]; slideIndex: number },
  loadCutout?: (mediaId: string) => Promise<ImageBitmap>,
): Promise<Blob> {
  const canvas = globalThis.document.createElement("canvas");
  canvas.width = template.width;
  canvas.height = template.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is unavailable");
  drawCollageBase(ctx, template);
  const slots = new Map(document.slots.map((slot) => [slot.slotId, slot]));
  for (const frame of template.frames) {
    const slot = slots.get(frame.id);
    if (!slot) continue;
    if (!slot.mediaId) throw new Error("Fill every photo slot before exporting");
    const image = await loadImage(slot.mediaId);
    try {
      drawCollageFrame(ctx, template, frame, slot, image);
    } finally {
      image.close();
    }
  }
  if (shared) {
    const sharedSlots = new Map(shared.slots.map((slot) => [slot.slotId, slot]));
    for (const frame of shared.frames) {
      if (frame.x >= shared.slideIndex + 1 || frame.x + frame.width <= shared.slideIndex) continue;
      const slot = sharedSlots.get(frame.id);
      if (!slot?.mediaId) throw new Error("Fill every continuous photo before exporting");
      const image = await loadImage(slot.mediaId);
      try {
        drawCollageFrame(ctx, template, { ...frame, x: frame.x - shared.slideIndex }, slot, image);
      } finally {
        image.close();
      }
    }
  }
  if (document.cutout && loadCutout) {
    const mediaId = document.slots[0]?.mediaId;
    if (!mediaId) throw new Error("Choose a photo before making a person cutout");
    const cutout = await loadCutout(mediaId);
    try { drawPersonCutout(ctx, template, document, cutout); } finally { cutout.close(); }
  }
  drawCollageFinish(ctx, template, document);
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(
    (blob) => blob ? resolve(blob) : reject(new Error("Image export failed")), "image/png",
  ));
}
