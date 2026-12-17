import type { CollageDocument, CollageSlot } from "@/lib/api/collages";
import type { CollageTemplate, PhotoFrame } from "./templates";

function roundPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
}

function frameGeometry(template: CollageTemplate, frame: PhotoFrame) {
  return {
    x: frame.x * template.width, y: frame.y * template.height,
    w: frame.width * template.width, h: frame.height * template.height,
    r: (frame.radius ?? 0.006) * template.width,
  };
}

export function drawCollageBase(ctx: CanvasRenderingContext2D, template: CollageTemplate) {
  ctx.fillStyle = template.background;
  ctx.fillRect(0, 0, template.width, template.height);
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
  }
}

export function drawCollageFrame(
  ctx: CanvasRenderingContext2D,
  template: CollageTemplate,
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
  roundPath(ctx, x, y, w, h, r);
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
  ctx.restore();
}

export function drawCollageFinish(ctx: CanvasRenderingContext2D, template: CollageTemplate, document: CollageDocument) {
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

export function renderCollagePreview(
  canvas: HTMLCanvasElement,
  template: CollageTemplate,
  document: CollageDocument,
  images: Map<string, HTMLImageElement>,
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
  drawCollageFinish(ctx, template, document);
}

export async function exportCollage(
  template: CollageTemplate,
  document: CollageDocument,
  loadImage: (mediaId: string) => Promise<ImageBitmap>,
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
  drawCollageFinish(ctx, template, document);
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(
    (blob) => blob ? resolve(blob) : reject(new Error("Image export failed")), "image/png",
  ));
}
