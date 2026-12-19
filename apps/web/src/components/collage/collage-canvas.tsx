"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { SingleCollageDocument } from "@/lib/api/collages";
import { authorizeCollagePhotos, fetchCollagePhoto } from "@/lib/api/collages";
import { renderCollagePreview } from "@/lib/collage/render";
import { cutoutPerson } from "@/lib/collage/person-cutout";
import { findCollageFrameAt, type CollageSlideTemplate, type PhotoFrame } from "@/lib/collage/templates";
import type { CollageSlot } from "@/lib/api/collages";

export function CollageCanvas({ tripId, template, collage, shared, onSelectSlot, onCutoutError }: {
  tripId: string;
  template: CollageSlideTemplate;
  collage: SingleCollageDocument;
  shared?: { frames: readonly PhotoFrame[]; slots: readonly CollageSlot[]; slideIndex: number };
  onSelectSlot?: (slotId: string) => void;
  onCutoutError?: (message: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imagesRef = useRef(new Map<string, HTMLImageElement>());
  const [imageRevision, setImageRevision] = useState(0);
  const cutoutsRef = useRef(new Map<string, ImageBitmap>());
  const pendingCutouts = useRef(new Set<string>());
  const mounted = useRef(false);
  const currentCutoutId = useRef<string | null>(null);
  const [cutoutRevision, setCutoutRevision] = useState(0);
  const [processingCutout, setProcessingCutout] = useState(false);
  const mediaIds = useMemo(() => [...new Set([...collage.slots, ...(shared?.slots ?? [])].map((slot) => slot.mediaId).filter((id): id is string => Boolean(id)))], [collage.slots, shared?.slots]);
  const mediaKey = mediaIds.join(",");

  useEffect(() => {
    let active = true;
    const urls: string[] = [];
    const needed = mediaIds.filter((mediaId) => !imagesRef.current.has(mediaId));
    if (needed.length > 0) {
      authorizeCollagePhotos(tripId, needed, false).then((tokens) => {
        for (const mediaId of needed) {
          const token = tokens.get(mediaId);
          if (!token) continue;
          fetchCollagePhoto(tripId, token).then((blob) => {
            if (!active) return;
            const url = URL.createObjectURL(blob);
            urls.push(url);
            const image = new Image();
            image.onload = () => {
              if (active) {
                imagesRef.current.set(mediaId, image);
                setImageRevision((value) => value + 1);
              }
            };
            image.src = url;
          }).catch(() => { if (active) setImageRevision((value) => value + 1); });
        }
      }).catch(() => { if (active) setImageRevision((value) => value + 1); });
    }
    return () => {
      active = false;
      for (const url of urls) URL.revokeObjectURL(url);
    };
  // mediaKey changes only when the assigned photo set changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripId, mediaKey]);

  const cutoutId = collage.cutout ? collage.slots[0]?.mediaId : null;
  useEffect(() => { currentCutoutId.current = cutoutId ?? null; }, [cutoutId]);
  useEffect(() => {
    mounted.current = true;
    const cutouts = cutoutsRef.current;
    return () => { mounted.current = false; for (const cutout of cutouts.values()) cutout.close(); cutouts.clear(); };
  }, []);
  useEffect(() => {
    if (!cutoutId || (!template.art && !template.story && !template.id.startsWith("scrapbook-page-")) || cutoutsRef.current.has(cutoutId) || pendingCutouts.current.has(cutoutId)) return;
    const image = imagesRef.current.get(cutoutId);
    if (!image) return;
    setProcessingCutout(true);
    pendingCutouts.current.add(cutoutId);
    cutoutPerson(image).then((bitmap) => {
      if (!mounted.current) { bitmap.close(); return; }
      cutoutsRef.current.set(cutoutId, bitmap);
      setCutoutRevision((value) => value + 1);
    }).catch((error) => { if (mounted.current && currentCutoutId.current === cutoutId) onCutoutError?.(error instanceof Error ? error.message : "Person cutout unavailable"); })
      .finally(() => { pendingCutouts.current.delete(cutoutId); if (mounted.current && currentCutoutId.current === cutoutId) setProcessingCutout(false); });
  // Re-evaluate when the assigned source image finishes loading.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cutoutId, imageRevision, template.id]);

  useEffect(() => {
    if (canvasRef.current) renderCollagePreview(canvasRef.current, template, collage, imagesRef.current, shared, cutoutId ? cutoutsRef.current.get(cutoutId) : undefined);
  }, [template, collage, imageRevision, shared, cutoutId, cutoutRevision]);

  function handleClick(event: React.MouseEvent<HTMLCanvasElement>) {
    if (!onSelectSlot) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    const sharedFrame = shared && findCollageFrameAt({ ...template, frames: shared.frames.map((frame) => ({ ...frame, x: frame.x - shared.slideIndex })) }, x, y);
    const frame = sharedFrame ?? findCollageFrameAt(template, x, y);
    if (frame) onSelectSlot(frame.id);
  }

  return <>
    <canvas
      ref={canvasRef}
      className={`block h-auto w-full rounded-xl shadow-lg ${onSelectSlot ? "cursor-pointer" : ""}`}
      aria-label={`${template.id} collage preview`}
      onClick={handleClick}
    />
    {processingCutout && <span className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-black/75 px-3 py-1.5 text-xs text-white">Lifting person from photo…</span>}
  </>;
}
