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
        className={cn(
          "inset-0 top-0 left-0 flex h-dvh w-screen max-w-none translate-x-0 translate-y-0",
          "items-center justify-center rounded-none border-0 bg-black/95 p-0 ring-0 sm:max-w-none",
          // Targeted at the close button only — the nav chevrons are also
          // direct children, and a [&>button] variant would outrank their
          // own top-1/2 and drag them to the corner.
          "[&>[data-slot=dialog-close]]:top-[max(0.75rem,env(safe-area-inset-top))]",
          "[&>[data-slot=dialog-close]]:right-[max(0.75rem,env(safe-area-inset-right))]",
          "[&>[data-slot=dialog-close]]:size-10 [&>[data-slot=dialog-close]]:bg-black/40",
          "[&>[data-slot=dialog-close]]:text-white [&>[data-slot=dialog-close]]:hover:bg-white/20",
        )}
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

        <div className="absolute top-[max(0.75rem,env(safe-area-inset-top))] left-[max(0.75rem,env(safe-area-inset-left))] flex gap-2">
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

        <div className="flex max-h-[82dvh] max-w-[92vw] items-center justify-center">
          {isVideo ? (
            // No autoPlay: mobile blocks it with audio anyway, and kicking off
            // a 200MB download the moment the dialog opens is a large part of
            // why this locked up on a phone.
            <video
              src={item.fullUrl}
              controls
              playsInline
              preload="metadata"
              className="max-h-[82dvh] max-w-[92vw]"
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- remote R2 presigned URL, not a static/known domain for next/image
            <img
              src={item.fullUrl}
              alt={item.originalFilename}
              // Decoding a full-size original on the main thread is what makes
              // the whole page freeze; async hands it to the compositor.
              decoding="async"
              className="max-h-[82dvh] max-w-[92vw] object-contain"
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
