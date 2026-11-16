"use client";

import { Clapperboard, Heart, ImageOff, Trash2, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { MediaTile } from "@/components/media/media-tile";
import type { TripMedia } from "@/lib/api/media";
import type { TripMemberWithUser } from "@/lib/api/trips";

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
  members,
  onDelete,
  onBulkDelete,
  onCreateReel,
  onToggleFavorite,
  onDownload,
  onOpen,
  onUpload,
  id,
}: {
  media: TripMedia[];
  currentUserId: string | undefined;
  isTripOwner: boolean;
  members: TripMemberWithUser[];
  onDelete: (id: string) => void;
  onBulkDelete: (ids: string[]) => void;
  onCreateReel?: (ids: string[]) => void;
  onToggleFavorite: (id: string) => void;
  onDownload: (id: string) => void;
  onOpen: (id: string) => void;
  onUpload: () => void;
  id?: string;
}) {
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [deleteOpen, setDeleteOpen] = useState(false);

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
    setDeleteOpen(false);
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
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 />
              Delete
            </Button>
            {onCreateReel && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={selected.size === 0}
                onClick={() => {
                  onCreateReel(Array.from(selected));
                  exitSelectionMode();
                }}
              >
                <Clapperboard />
                Make reel
              </Button>
            )}
            <Button type="button" variant="ghost" size="sm" onClick={exitSelectionMode}>
              <X />
              Cancel
            </Button>
          </div>
        ) : (
          media.length > 0 &&
          (canDeleteAny || onCreateReel !== undefined) && (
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
          {favoritesOnly ? (
            <Button type="button" variant="outline" size="sm" onClick={() => setFavoritesOnly(false)}>Show all media</Button>
          ) : (
            <Button type="button" variant="outline" size="sm" onClick={onUpload}>Upload media</Button>
          )}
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
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                {items.map((item) => (
                  <MediaTile
                    key={item.id}
                    item={item}
                    uploader={members.find((member) => member.userId === item.uploaderUserId)}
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
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {selected.size} selected files?</AlertDialogTitle>
            <AlertDialogDescription>These files will be removed from the trip for everyone. This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={handleBulkDelete}>Delete files</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
