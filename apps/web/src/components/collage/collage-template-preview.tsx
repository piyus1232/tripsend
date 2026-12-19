"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CollageDocument, CollageSlot } from "@/lib/api/collages";
import type { TripMedia } from "@/lib/api/media";
import { createCollageDocument, documentSlides } from "@/lib/collage/document";
import { renderCollagePreview } from "@/lib/collage/render";
import { getTemplateSlides, type CollageTemplate } from "@/lib/collage/templates";

const galleryImages: Record<string, string> = {
  editorial: "/collage-previews/city-light.webp",
  garden: "/collage-previews/rajasthan-album.webp",
  coast: "/collage-previews/sea-scrapbook.webp",
  film: "/collage-previews/sunset-reel.webp",
  postcard: "/collage-previews/postcard-route.webp",
};

/** Gallery and draft cards use the export layout and the available thumbnails. */
export function CollageTemplatePreview({ template, photos, document, slideIndex = 0, className = "" }: {
  template: CollageTemplate;
  photos: readonly TripMedia[];
  document?: CollageDocument;
  slideIndex?: number;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imagesRef = useRef(new Map<string, HTMLImageElement>());
  const [imageRevision, setImageRevision] = useState(0);
  const slide = getTemplateSlides(template)[slideIndex] ?? getTemplateSlides(template)[0]!;
  const previewPages = useMemo(() => {
    const pages = documentSlides(document ?? createCollageDocument(template));
    if (!document && photos.length) {
      const families = ["editorial", "garden", "coast", "film", "postcard"];
      const familyIndex = families.indexOf(template.story?.family ?? "");
      const seed = familyIndex >= 0 ? familyIndex : [...template.id].reduce((sum, char) => sum + char.charCodeAt(0), 0);
      const stride = Math.max(1, photos.length - 1);
      let position = 0;
      for (const page of pages) for (const slot of page.slots) {
        slot.mediaId = photos[(seed + position * stride) % photos.length]!.id;
        position++;
      }
    }
    const family = template.story?.family;
    if (!document && family && galleryImages[family] && pages[0]?.slots[0]) {
      pages[0].slots[0].mediaId = `gallery:${family}`;
    }
    return pages;
  }, [document, template, photos]);
  const content = previewPages[slideIndex]!;
  const shared = useMemo(() => {
    if (!template.sharedFrames) return undefined;
    const sourceMedia = new Map(previewPages.flatMap((page) => page.slots.map((slot) => [slot.slotId, slot.mediaId] as const)));
    const slots: CollageSlot[] = document?.version === 2 ? document.sharedSlots ?? [] : template.sharedFrames.map((frame) => ({
      slotId: frame.id, mediaId: sourceMedia.get(frame.sourceSlotId ?? "") ?? null,
      zoom: 1, offsetX: 0, offsetY: 0,
    }));
    return { frames: template.sharedFrames, slots, slideIndex };
  }, [document, template, previewPages, slideIndex]);
  const photoById = useMemo(() => new Map(photos.map((photo) => [photo.id, photo])), [photos]);
  const ids = [...new Set([...content.slots, ...(shared?.slots ?? [])].map((slot) => slot.mediaId).filter((id): id is string => Boolean(id)))];
  const idsKey = ids.join(",");

  useEffect(() => {
    let active = true;
    const needed = ids.filter((id) => !imagesRef.current.has(id));
    for (const id of needed) {
      const imageUrl = id.startsWith("gallery:") ? galleryImages[id.slice(8)] : photoById.get(id)?.thumbnailUrl;
      if (!imageUrl) continue;
      const image = new Image();
      image.onload = () => { if (active) { imagesRef.current.set(id, image); setImageRevision((value) => value + 1); } };
      image.src = imageUrl;
    }
    return () => { active = false; };
  // idsKey changes only when the selected photos change.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey, photoById]);

  useEffect(() => {
    if (canvasRef.current) renderCollagePreview(canvasRef.current, slide, content, imagesRef.current, shared);
  }, [slide, content, shared, imageRevision]);

  return <canvas ref={canvasRef} className={`block aspect-[4/5] w-full ${className}`} aria-label={`${template.name} ${document ? "draft" : "template"} preview, slide ${slideIndex + 1}`} />;
}
