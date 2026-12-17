"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CollageDocument } from "@/lib/api/collages";
import { authorizeCollagePhotos, fetchCollagePhoto } from "@/lib/api/collages";
import { renderCollagePreview } from "@/lib/collage/render";
import { findCollageFrameAt, type CollageTemplate } from "@/lib/collage/templates";

export function CollageCanvas({ tripId, template, collage, onSelectSlot }: {
  tripId: string;
  template: CollageTemplate;
  collage: CollageDocument;
  onSelectSlot?: (slotId: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imagesRef = useRef(new Map<string, HTMLImageElement>());
  const [imageRevision, setImageRevision] = useState(0);
  const mediaIds = useMemo(() => [...new Set(collage.slots.map((slot) => slot.mediaId).filter((id): id is string => Boolean(id)))], [collage.slots]);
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

  useEffect(() => {
    if (canvasRef.current) renderCollagePreview(canvasRef.current, template, collage, imagesRef.current);
  }, [template, collage, imageRevision]);

  function handleClick(event: React.MouseEvent<HTMLCanvasElement>) {
    if (!onSelectSlot) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    const frame = findCollageFrameAt(template, x, y);
    if (frame) onSelectSlot(frame.id);
  }

  return (
    <canvas
      ref={canvasRef}
      className={`block h-auto w-full rounded-xl shadow-lg ${onSelectSlot ? "cursor-pointer" : ""}`}
      aria-label={`${template.name} collage preview`}
      onClick={handleClick}
    />
  );
}
