"use client";

import { Heart, ImageOff, Trash2, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { MediaTile } from "@/components/media/media-tile";
import type { TripMedia } from "@/lib/api/media";

function groupByDay(media: TripMedia[]): Array<[string, TripMedia[]]> {
  const groups = new Map<string, TripMedia[]>();
  for (const item of media) {
    const key = new Date(item.createdAt).toLocaleDateString(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
    const existing = groups.get(key);
    if (existing) {
      existing.push(item);
    } else {
      groups.set(key, [item]);
    }
  }
  return Array.from(groups.entries());
}

export function TripMediaGallery({
  media,
  currentUserId,
  isTripOwner,
  onDelete,
  onBulkDelete,
  onToggleFavorite,
  onDownload,
  onOpen,
  id,
}: {
  media: TripMedia[];
  currentUserId: string | undefined;
  isTripOwner: boolean;
  onDelete: (id: string) => void;
  onBulkDelete: (ids: string[]) => void;
  onToggleFavorite: (id: string) => void;
  onDownload: (id: string) => void;
  onOpen: (id: string) => void;
  id?: string;
}) {
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const visible = favoritesOnly ? media.filter((item) => item.isFavorited) : media;
  const canDeleteAny = isTripOwner || media.some((item) => item.uploaderUserId === currentUserId);

  function toggleSelect(mediaId: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(mediaId)) {
        next.delete(mediaId);
      } else {
        next.add(mediaId);
      }
      return next;
    });
  }

  function exitSelectionMode() {
    setSelectionMode(false);
    setSelected(new Set());
  }

  function handleBulkDelete() {
    onBulkDelete(Array.from(selected));
    exitSelectionMode();
  }

  const groups = groupByDay(visible);

  return (
    <div id={id} className="flex scroll-mt-6 flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant={favoritesOnly ? "default" : "outline"}
            size="sm"
            onClick={() => setFavoritesOnly((prev) => !prev)}
          >
            <Heart className={favoritesOnly ? "fill-current" : ""} />
            Favorites
          </Button>
        </div>

        {selectionMode ? (
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">{selected.size} selected</span>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={selected.size === 0}
              onClick={handleBulkDelete}
            >
              <Trash2 />
              Delete
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={exitSelectionMode}>
              <X />
              Cancel
            </Button>
          </div>
        ) : (
          media.length > 0 &&
          canDeleteAny && (
            <Button type="button" variant="outline" size="sm" onClick={() => setSelectionMode(true)}>
              Select
            </Button>
          )
        )}
      </div>

      {visible.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border py-12 text-center">
          <ImageOff className="size-6 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            {favoritesOnly ? "No favorites yet." : "No photos or videos yet."}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {groups.map(([day, items]) => (
            <div key={day} className="flex flex-col gap-2">
              <div>
                <p className="text-lg font-semibold text-foreground">{day}</p>
                <p className="text-sm text-muted-foreground">
                  {items.length} {items.length === 1 ? "item" : "items"}
                </p>
              </div>
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
                {items.map((item) => (
                  <MediaTile
                    key={item.id}
                    item={item}
                    canDelete={isTripOwner || item.uploaderUserId === currentUserId}
                    onDelete={onDelete}
                    canFavorite
                    onToggleFavorite={onToggleFavorite}
                    onDownload={onDownload}
                    selectionMode={selectionMode}
                    selected={selected.has(item.id)}
                    onToggleSelect={toggleSelect}
                    onOpen={onOpen}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
