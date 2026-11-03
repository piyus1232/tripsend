"use client";

import { ChevronRight } from "lucide-react";
import { MediaTile } from "@/components/media/media-tile";
import { PageHeader } from "@/components/shell/page-header";
import type { TripMedia } from "@/lib/api/media";
import type { TripMemberWithUser } from "@/lib/api/trips";

const RECENT_COUNT = 9;

export function RecentlyUploadedRow({
  media,
  currentUserId,
  isTripOwner,
  members,
  onDelete,
  onToggleFavorite,
  onDownload,
  onOpen,
}: {
  media: TripMedia[];
  currentUserId: string | undefined;
  isTripOwner: boolean;
  members: TripMemberWithUser[];
  onDelete: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onDownload: (id: string) => void;
  onOpen: (id: string) => void;
}) {
  if (media.length === 0) return null;

  const recent = media.slice(0, RECENT_COUNT);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        level="section"
        title="Recently uploaded"
        description="New photos and videos from your trip"
        actions={
          <a
            href="#all-media"
            className="flex shrink-0 items-center gap-0.5 text-sm font-semibold text-primary hover:underline"
          >
            View all {media.length}
            <ChevronRight className="size-4" />
          </a>
        }
      />
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
        {recent.map((item) => (
          <MediaTile
            key={item.id}
            item={item}
            uploader={members.find((member) => member.userId === item.uploaderUserId)}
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
