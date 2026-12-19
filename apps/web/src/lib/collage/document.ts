import type { CollageDocument, CollageSlot, SingleCollageDocument } from "@/lib/api/collages";
import type { CollageSlideTemplate, CollageTemplate } from "./templates";
import { getTemplateSlides } from "./templates";

export function emptySlots(slide: CollageSlideTemplate): CollageSlot[] {
  return slide.frames.map((frame) => ({ slotId: frame.id, mediaId: null, zoom: 1, offsetX: 0, offsetY: 0 }));
}

export function createCollageDocument(template: CollageTemplate): CollageDocument {
  if (!template.slides) return { version: 1, caption: "", slots: emptySlots(template) };
  return { version: 2, slides: template.slides.map((slide, index) => ({ slideId: slide.id, caption: "", slots: emptySlots(slide),
    ...((template.id === "scrapbook-journey-v1" && [3, 5, 7, 9].includes(index)) || slide.art?.cutoutDefault ? { cutout: true } : {}) })),
    sharedSlots: template.sharedFrames?.map((frame) => ({ slotId: frame.id, mediaId: null, zoom: 1, offsetX: 0, offsetY: 0 })) ?? [] };
}

/** Add continuous photo slots when opening a draft made before seam support. */
export function ensureSharedSlots(template: CollageTemplate, document: CollageDocument): CollageDocument {
  if (document.version !== 2 || !template.sharedFrames?.length) return document;
  const existing = new Map((document.sharedSlots ?? []).map((slot) => [slot.slotId, slot]));
  if (template.sharedFrames.every((frame) => existing.has(frame.id))) return document;
  return { ...document, sharedSlots: template.sharedFrames.map((frame) => existing.get(frame.id) ?? {
    slotId: frame.id,
    mediaId: document.slides.flatMap((slide) => slide.slots).find((slot) => slot.slotId === frame.sourceSlotId)?.mediaId ?? null,
    zoom: 1, offsetX: 0, offsetY: 0,
  }) };
}

export function documentSlides(document: CollageDocument): SingleCollageDocument[] {
  if (document.version === 1) return [document];
  return document.slides.map((slide) => ({ version: 1, caption: slide.caption, slots: slide.slots,
    cutout: slide.cutout, cutoutX: slide.cutoutX, cutoutY: slide.cutoutY, cutoutScale: slide.cutoutScale }));
}

export function selectedDocumentSlide(document: CollageDocument, index: number): SingleCollageDocument {
  return documentSlides(document)[index]!;
}

export function isComplete(template: CollageTemplate, document: CollageDocument, availableIds: ReadonlySet<string>): boolean {
  const slides = getTemplateSlides(template);
  const contents = documentSlides(document);
  const sharedComplete = !template.sharedFrames?.length || (document.version === 2 && template.sharedFrames.every((frame) =>
    document.sharedSlots?.some((slot) => slot.slotId === frame.id && slot.mediaId && availableIds.has(slot.mediaId))));
  return Boolean(sharedComplete) && slides.length === contents.length && slides.every((slide, index) =>
    slide.frames.every((frame) => contents[index]?.slots.some((slot) => slot.slotId === frame.id && slot.mediaId && availableIds.has(slot.mediaId))));
}
