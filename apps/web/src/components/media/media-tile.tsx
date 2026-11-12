"use client";

import { Check, Download, Heart, Play, Trash2 } from "lucide-react";
import { useState } from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import type { TripMedia } from "@/lib/api/media";
import type { TripMemberWithUser } from "@/lib/api/trips";
import { formatDuration } from "@/lib/format";
import { initialsFor } from "@/lib/initials";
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
  uploader,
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
  uploader?: TripMemberWithUser;
}) {
  const isVideo = item.mimeType.startsWith("video/");
  // Only "ready" means a real poster frame exists; otherwise thumbnailUrl is
  // still falling back to the original file.
  const hasPoster = item.processingStatus === "ready";
  // Comes from the database now. Previously this spun up a <video> element
  // per tile and pulled metadata out of the full original just to render a
  // duration badge — on a 128MB clip, over mobile data.
  const duration = item.durationMs !== null ? item.durationMs / 1000 : null;
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);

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
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          handleTileClick();
        }
      }}
      className={cn(
        "group/tile relative aspect-square shrink-0 cursor-pointer overflow-hidden rounded-xl bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring",
        selected && "ring-2 ring-primary",
        selectionMode && !canDelete && "cursor-default opacity-50",
        className,
      )}
    >
      {loadedUrl !== item.thumbnailUrl && (
        <div className="absolute inset-0 animate-pulse bg-muted" aria-hidden="true" />
      )}
      {isVideo && !hasPoster ? (
        // No poster generated yet, so thumbnailUrl is still the original .mp4
        // — and an <img> cannot render a video. Fall back to <video>, which
        // shows its first frame, until the worker produces a real poster.
        <video
          src={item.thumbnailUrl}
          muted
          playsInline
          preload="metadata"
          onLoadedMetadata={() => setLoadedUrl(item.thumbnailUrl)}
          className={cn("block size-full object-cover transition-opacity duration-150", loadedUrl === item.thumbnailUrl ? "opacity-100" : "opacity-0")}
        />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- remote R2 presigned URLs, not a static/known domain for next/image
        <img
          src={item.thumbnailUrl}
          alt={item.originalFilename}
          loading="lazy"
          decoding="async"
          onLoad={() => setLoadedUrl(item.thumbnailUrl)}
          className={cn("block size-full object-cover transition-opacity duration-150", loadedUrl === item.thumbnailUrl ? "opacity-100" : "opacity-0")}
        />
      )}

      {isVideo && (
        <div className="pointer-events-none absolute inset-0 flex items-end justify-between bg-gradient-to-t from-black/40 via-transparent to-transparent p-2">
          <span className="flex size-6 items-center justify-center rounded-full bg-black/60">
            <Play className="size-3 fill-white text-white" />
          </span>
          {duration !== null && (
            <span className="rounded bg-black/60 px-1.5 py-0.5 text-xs font-medium text-white">
              {formatDuration(duration)}
            </span>
          )}
        </div>
      )}

      {selected && (
        <div className="pointer-events-none absolute inset-0 bg-primary/20" aria-hidden="true" />
      )}

      {!selectionMode && (
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/20 opacity-0 transition-opacity duration-150 group-hover/tile:opacity-100 group-focus-within/tile:opacity-100">
          {uploader && (
            <div className="absolute bottom-2 left-2 flex max-w-[calc(100%-1rem)] items-center gap-2 text-xs font-medium text-white">
              <Avatar className="size-6 border border-white/40">
                <AvatarImage src={uploader.avatarUrl ?? undefined} alt="" />
                <AvatarFallback className="bg-white/20 text-[10px] text-white">{initialsFor(uploader.name, uploader.email)}</AvatarFallback>
              </Avatar>
              <span className="truncate">{uploader.name ?? uploader.email}</span>
            </div>
          )}
        </div>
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
            title={item.isFavorited ? "Remove from favorites" : "Add to favorites"}
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite?.(item.id);
            }}
            className={cn(
              "absolute top-1.5 left-1.5 flex size-7 items-center justify-center rounded-md bg-background/80 text-foreground backdrop-blur-sm transition-opacity hover:bg-background",
              item.isFavorited ? "opacity-100" : "opacity-0 group-hover/tile:opacity-100 group-focus-within/tile:opacity-100",
            )}
          >
            <Heart
              className={cn("size-3.5", item.isFavorited && "fill-[var(--favorite-foreground)] text-[var(--favorite-foreground)]")}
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
              title={`Download ${item.originalFilename}`}
              onClick={(e) => {
                e.stopPropagation();
                onDownload(item.id);
              }}
              className="flex size-7 items-center justify-center rounded-md bg-background/80 text-foreground opacity-0 backdrop-blur-sm transition-opacity duration-150 group-hover/tile:opacity-100 group-focus-within/tile:opacity-100 hover:bg-background focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Download className="size-3.5" />
            </button>
          )}
          {canDelete && (
            <button
              type="button"
              aria-label={`Delete ${item.originalFilename}`}
              title={`Delete ${item.originalFilename}`}
              onClick={(e) => {
                e.stopPropagation();
                setDeleteOpen(true);
              }}
              className="flex size-7 items-center justify-center rounded-md bg-background/80 text-foreground opacity-0 backdrop-blur-sm transition-opacity duration-150 group-hover/tile:opacity-100 group-focus-within/tile:opacity-100 hover:bg-destructive/90 hover:text-destructive-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Trash2 className="size-3.5" />
            </button>
          )}
        </div>
      )}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this file?</AlertDialogTitle>
            <AlertDialogDescription>{item.originalFilename} will be removed from the trip for everyone. This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => onDelete?.(item.id)}>Delete file</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
