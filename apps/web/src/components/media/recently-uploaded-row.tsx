"use client";

import { ChevronRight } from "lucide-react";
import { MediaTile } from "@/components/media/media-tile";
import type { TripMedia } from "@/lib/api/media";

const RECENT_COUNT = 8;

export function RecentlyUploadedRow({
  media,
  currentUserId,
  isTripOwner,
  onDelete,
  onToggleFavorite,
  onDownload,
  onOpen,
}: {
  media: TripMedia[];
  currentUserId: string | undefined;
  isTripOwner: boolean;
  onDelete: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onDownload: (id: string) => void;
  onOpen: (id: string) => void;
}) {
  if (media.length === 0) return null;

  const recent = media.slice(0, RECENT_COUNT);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-lg font-semibold text-foreground">Recently uploaded</p>
          <p className="text-sm text-muted-foreground">New photos and videos from your trip</p>
        </div>
        <a
          href="#all-media"
          className="flex shrink-0 items-center gap-0.5 text-sm text-muted-foreground hover:text-foreground"
        >
          View all
          <ChevronRight className="size-4" />
        </a>
      </div>
      <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 md:grid-cols-8">
        {recent.map((item) => (
          <MediaTile
            key={item.id}
            item={item}
            canDelete={isTripOwner || item.uploaderUserId === currentUserId}
            onDelete={onDelete}
            canFavorite
            onToggleFavorite={onToggleFavorite}
            onDownload={onDownload}
            onOpen={onOpen}
          />
        ))}
      </div>
    </div>
  );
}
