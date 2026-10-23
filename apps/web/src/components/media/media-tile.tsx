"use client";

import { Check, Download, Heart, Play, Trash2 } from "lucide-react";
import { useVideoDuration } from "@/components/media/use-video-duration";
import type { TripMedia } from "@/lib/api/media";
import { formatDuration } from "@/lib/format";
import { cn } from "@/lib/utils";

export function MediaTile({
  item,
  canDelete = false,
  onDelete,
  canFavorite = false,
  onToggleFavorite,
  onDownload,
  selectionMode = false,
  selected = false,
  onToggleSelect,
  onOpen,
  className,
}: {
  item: TripMedia;
  canDelete?: boolean;
  onDelete?: (id: string) => void;
  canFavorite?: boolean;
  onToggleFavorite?: (id: string) => void;
  onDownload?: (id: string) => void;
  selectionMode?: boolean;
  selected?: boolean;
  onToggleSelect?: (id: string) => void;
  onOpen?: (id: string) => void;
  className?: string;
}) {
  const isVideo = item.mimeType.startsWith("video/");
  const duration = useVideoDuration(isVideo ? item.url : "");

  function handleTileClick() {
    if (selectionMode) {
      if (canDelete) onToggleSelect?.(item.id);
    } else {
      onOpen?.(item.id);
    }
  }

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={handleTileClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          handleTileClick();
        }
      }}
      className={cn(
        "group/tile relative aspect-square shrink-0 cursor-pointer overflow-hidden rounded-lg bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring",
        selected && "ring-2 ring-primary",
        selectionMode && !canDelete && "cursor-default opacity-50",
        className,
      )}
    >
      {isVideo ? (
        <video src={item.url} muted playsInline preload="metadata" className="block size-full object-cover" />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- remote R2 presigned URLs, not a static/known domain for next/image
        <img
          src={item.url}
          alt={item.originalFilename}
          loading="lazy"
          className="block size-full object-cover"
        />
      )}

      {isVideo && (
        <div className="pointer-events-none absolute inset-0 flex items-end justify-between bg-gradient-to-t from-black/40 via-transparent to-transparent p-2">
          <span className="flex size-6 items-center justify-center rounded-full bg-black/60">
            <Play className="size-3 fill-white text-white" />
          </span>
          {duration !== null && (
            <span className="rounded bg-black/60 px-1.5 py-0.5 text-[11px] font-medium text-white">
              {formatDuration(duration)}
            </span>
          )}
        </div>
      )}

      {selected && (
        <div className="pointer-events-none absolute inset-0 bg-primary/20" aria-hidden="true" />
      )}

      {selectionMode ? (
        canDelete && (
          <span
            className={cn(
              "absolute top-1.5 left-1.5 flex size-6 items-center justify-center rounded-full border-2 border-white/80 bg-black/40 backdrop-blur-sm",
              selected && "border-primary bg-primary",
            )}
          >
            {selected && <Check className="size-3.5 text-primary-foreground" />}
          </span>
        )
      ) : (
        canFavorite && (
          <button
            type="button"
            aria-label={item.isFavorited ? "Remove from favorites" : "Add to favorites"}
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite?.(item.id);
            }}
            className={cn(
              "absolute top-1.5 left-1.5 flex size-7 items-center justify-center rounded-md bg-background/80 text-foreground backdrop-blur-sm transition-opacity hover:bg-background",
              item.isFavorited ? "opacity-100" : "opacity-0 group-hover/tile:opacity-100",
            )}
          >
            <Heart
              className={cn("size-3.5", item.isFavorited && "fill-rose-500 text-rose-500")}
            />
          </button>
        )
      )}

      {!selectionMode && (onDownload || canDelete) && (
        <div className="absolute top-1.5 right-1.5 flex gap-1">
          {onDownload && (
            <button
              type="button"
              aria-label={`Download ${item.originalFilename}`}
              onClick={(e) => {
                e.stopPropagation();
                onDownload(item.id);
              }}
              className="flex size-7 items-center justify-center rounded-md bg-background/80 text-foreground opacity-0 backdrop-blur-sm transition-opacity group-hover/tile:opacity-100 hover:bg-background"
            >
              <Download className="size-3.5" />
            </button>
          )}
          {canDelete && (
            <button
              type="button"
              aria-label={`Delete ${item.originalFilename}`}
              onClick={(e) => {
                e.stopPropagation();
                onDelete?.(item.id);
              }}
              className="flex size-7 items-center justify-center rounded-md bg-background/80 text-foreground opacity-0 backdrop-blur-sm transition-opacity group-hover/tile:opacity-100 hover:bg-destructive/90 hover:text-destructive-foreground"
            >
              <Trash2 className="size-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
