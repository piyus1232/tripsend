"use client";

import { ChevronLeft, ChevronRight, Download, Heart } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import type { TripMedia } from "@/lib/api/media";
import { cn } from "@/lib/utils";

export function MediaLightbox({
  media,
  index,
  onIndexChange,
  onClose,
  onToggleFavorite,
  onDownload,
}: {
  media: TripMedia[];
  index: number | null;
  onIndexChange: (index: number) => void;
  onClose: () => void;
  onToggleFavorite: (id: string) => void;
  onDownload: (id: string) => void;
}) {
  const open = index !== null;

  useEffect(() => {
    if (!open || index === null) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "ArrowLeft") onIndexChange(Math.max(0, (index ?? 0) - 1));
      if (event.key === "ArrowRight") {
        onIndexChange(Math.min(media.length - 1, (index ?? 0) + 1));
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, index, media.length, onIndexChange]);

  if (index === null) return null;
  const item = media[index];
  if (!item) return null;

  const isVideo = item.mimeType.startsWith("video/");

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent
        showCloseButton
        className="flex h-screen w-screen max-w-none items-center justify-center rounded-none border-0 bg-black/95 p-0 ring-0 sm:max-w-none [&>button]:text-white [&>button]:hover:bg-white/10"
      >
        {index > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Previous"
            onClick={() => onIndexChange(index - 1)}
            className="absolute top-1/2 left-4 -translate-y-1/2 text-white hover:bg-white/10 hover:text-white"
          >
            <ChevronLeft className="size-6" />
          </Button>
        )}

        {index < media.length - 1 && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Next"
            onClick={() => onIndexChange(index + 1)}
            className="absolute top-1/2 right-4 -translate-y-1/2 text-white hover:bg-white/10 hover:text-white"
          >
            <ChevronRight className="size-6" />
          </Button>
        )}

        <div className="absolute top-4 left-4 flex gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={item.isFavorited ? "Remove from favorites" : "Add to favorites"}
            onClick={() => onToggleFavorite(item.id)}
            className="text-white hover:bg-white/10 hover:text-white"
          >
            <Heart className={cn("size-5", item.isFavorited && "fill-[var(--favorite-foreground)] text-[var(--favorite-foreground)]")} />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Download ${item.originalFilename}`}
            onClick={() => onDownload(item.id)}
            className="text-white hover:bg-white/10 hover:text-white"
          >
            <Download className="size-5" />
          </Button>
        </div>

        <div className="flex max-h-[90vh] max-w-[90vw] items-center justify-center">
          {isVideo ? (
            <video src={item.url} controls autoPlay className="max-h-[90vh] max-w-[90vw]" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- remote R2 presigned URL, not a static/known domain for next/image
            <img
              src={item.url}
              alt={item.originalFilename}
              className="max-h-[90vh] max-w-[90vw] object-contain"
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
