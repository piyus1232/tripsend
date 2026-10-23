"use client";

import { AlertCircle, ImagePlus, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { ExportTripButton } from "@/components/media/export-trip-button";
import { MediaLightbox } from "@/components/media/media-lightbox";
import { RecentlyUploadedRow } from "@/components/media/recently-uploaded-row";
import { TripMediaGallery } from "@/components/media/trip-media-gallery";
import { TripMediaStats } from "@/components/media/trip-media-stats";
import { useMediaUpload } from "@/components/media/use-media-upload";
import { useTripMedia } from "@/components/media/use-trip-media";
import { ApiError } from "@/lib/api/client";
import { getMediaDownloadUrl, type TripMedia } from "@/lib/api/media";
import { triggerBrowserDownload } from "@/lib/download";

export function TripMediaSection({
  tripId,
  currentUserId,
  isTripOwner,
  onMediaLoaded,
}: {
  tripId: string;
  currentUserId: string | undefined;
  isTripOwner: boolean;
  onMediaLoaded?: (media: TripMedia[]) => void;
}) {
  const [refreshKey, setRefreshKey] = useState(0);
  const { state, removeMedia, removeMediaBulk, toggleFavorite } = useTripMedia(tripId, refreshKey);
  const { items, addFiles } = useMediaUpload(tripId, () =>
    setRefreshKey((key) => key + 1),
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  useEffect(() => {
    if (state.status === "ready") {
      onMediaLoaded?.(state.media);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only notify the parent when the media list itself changes, not on every onMediaLoaded identity change
  }, [state]);

  const inProgress = items.filter((item) => item.status !== "complete");

  async function handleFilesSelected(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;

    const { rejected } = await addFiles(files);
    for (const message of rejected) {
      toast.error(message);
    }
  }

  async function handleDelete(mediaId: string) {
    try {
      await removeMedia(mediaId);
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Couldn't delete that file";
      toast.error(message);
    }
  }

  async function handleBulkDelete(mediaIds: string[]) {
    try {
      const { skippedCount } = await removeMediaBulk(mediaIds);
      if (skippedCount > 0) {
        toast.error(
          `You can only delete your own uploads — skipped ${skippedCount} item${skippedCount === 1 ? "" : "s"}`,
        );
      }
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Couldn't delete selected items";
      toast.error(message);
    }
  }

  async function handleToggleFavorite(mediaId: string) {
    try {
      await toggleFavorite(mediaId);
    } catch {
      toast.error("Couldn't update favorite");
    }
  }

  async function handleDownload(mediaId: string) {
    try {
      const { url } = await getMediaDownloadUrl(tripId, mediaId);
      triggerBrowserDownload(url);
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Couldn't download that file";
      toast.error(message);
    }
  }

  function handleOpen(mediaId: string) {
    if (state.status !== "ready") return;
    const index = state.media.findIndex((item) => item.id === mediaId);
    if (index >= 0) setLightboxIndex(index);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-sm font-medium text-foreground">Photos &amp; videos</h2>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime"
          className="hidden"
          onChange={handleFilesSelected}
        />
        <div className="flex items-center gap-2">
          {state.status === "ready" && state.media.length > 0 && <ExportTripButton tripId={tripId} />}
          <Button type="button" onClick={() => inputRef.current?.click()}>
            <ImagePlus />
            Upload media
          </Button>
        </div>
      </div>

      {inProgress.length > 0 && (
        <div className="flex gap-3 overflow-x-auto pb-1">
          {inProgress.map((item) => (
            <div
              key={item.clientFileId}
              className="flex w-40 shrink-0 flex-col gap-1.5 rounded-lg border border-border p-2.5"
            >
              <p className="truncate text-xs text-foreground">{item.file.name}</p>
              {item.status === "failed" ? (
                <p className="flex items-center gap-1 text-xs text-destructive">
                  <AlertCircle className="size-3 shrink-0" />
                  {item.error ?? "Failed"}
                </p>
              ) : (
                <>
                  <Progress value={item.progress} className="h-1.5" />
                  <p className="flex items-center gap-1 text-xs text-muted-foreground">
                    {item.status === "uploading" && <Loader2 className="size-3 animate-spin" />}
                    {item.status === "waiting" ? "Waiting…" : `${item.progress}%`}
                  </p>
                </>
              )}
            </div>
          ))}
        </div>
      )}

      {state.status === "loading" && (
        <div className="grid grid-cols-3 gap-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-20 rounded-lg" />
          ))}
        </div>
      )}

      {state.status === "error" && (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      )}

      {state.status === "ready" && (
        <>
          <TripMediaStats media={state.media} />
          <RecentlyUploadedRow
            media={state.media}
            currentUserId={currentUserId}
            isTripOwner={isTripOwner}
            onDelete={handleDelete}
            onToggleFavorite={handleToggleFavorite}
            onDownload={handleDownload}
            onOpen={handleOpen}
          />
          <TripMediaGallery
            id="all-media"
            media={state.media}
            currentUserId={currentUserId}
            isTripOwner={isTripOwner}
            onDelete={handleDelete}
            onBulkDelete={handleBulkDelete}
            onToggleFavorite={handleToggleFavorite}
            onDownload={handleDownload}
            onOpen={handleOpen}
          />
          <MediaLightbox
            media={state.media}
            index={lightboxIndex}
            onIndexChange={setLightboxIndex}
            onClose={() => setLightboxIndex(null)}
            onToggleFavorite={handleToggleFavorite}
            onDownload={handleDownload}
          />
        </>
      )}
    </div>
  );
}
