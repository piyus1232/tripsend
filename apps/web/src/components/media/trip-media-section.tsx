"use client";

import { AlertCircle, ImagePlus, Images, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/shell/page-header";
import { ExportTripButton } from "@/components/media/export-trip-button";
import { MediaLightbox } from "@/components/media/media-lightbox";
import { RecentlyUploadedRow } from "@/components/media/recently-uploaded-row";
// import { CreateReelDialog } from "@/components/media/create-reel-dialog";
import { TripMediaGallery } from "@/components/media/trip-media-gallery";
import { useMediaUpload } from "@/components/media/use-media-upload";
import { useTripMedia } from "@/components/media/use-trip-media";
import { ApiError } from "@/lib/api/client";
import { useMediaProcessed } from "@/lib/notifications/notification-context";
import { getMediaDownloadUrl } from "@/lib/api/media";
import { triggerBrowserDownload } from "@/lib/download";
import { useReadyTrip } from "@/components/trips/trip-provider";

export function TripMediaSection({
  tripId,
  currentUserId,
  isTripOwner,
}: {
  tripId: string;
  currentUserId: string | undefined;
  isTripOwner: boolean;
}) {
  const trip = useReadyTrip();
  const router = useRouter();
  const [refreshKey, setRefreshKey] = useState(0);
  useMediaProcessed(tripId, () => setRefreshKey((key) => key + 1));
  const { state, removeMedia, removeMediaBulk, toggleFavorite } = useTripMedia(tripId, refreshKey);
  const { items, addFiles } = useMediaUpload(tripId, () =>
    setRefreshKey((key) => key + 1),
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  // Remotion reels are paused while the image-collage feature is developed.
  // const [reelMediaIds, setReelMediaIds] = useState<string[] | null>(null);

  const inProgress = items.filter((item) => item.status !== "complete");

  useEffect(() => {
    const openPicker = () => inputRef.current?.click();
    window.addEventListener("trip:upload-media", openPicker);
    return () => window.removeEventListener("trip:upload-media", openPicker);
  }, []);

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
      toast.success("File deleted");
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Couldn't delete that file";
      toast.error(message);
    }
  }

  async function handleBulkDelete(mediaIds: string[]) {
    try {
      const { skippedCount } = await removeMediaBulk(mediaIds);
      if (mediaIds.length > skippedCount) toast.success("Selected files deleted");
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
      toast.success("Favorite updated");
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

  const mediaCount = state.status === "ready" ? state.media.length : null;

  return (
    <div className="flex flex-col gap-6">
      <input
        ref={inputRef}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime"
        className="hidden"
        onChange={handleFilesSelected}
      />
      <PageHeader
        level="section"
        title="Trip media"
        description={
          mediaCount === null
            ? "Everything shared by the people on this trip"
            : `${mediaCount} ${mediaCount === 1 ? "file" : "files"} · shared by everyone on the trip`
        }
        actions={
          <>
            {mediaCount !== null && mediaCount > 0 && <ExportTripButton tripId={tripId} />}
            {state.status === "ready" && state.media.some((item) => item.mimeType.startsWith("image/")) && <Button type="button" variant="outline" onClick={() => router.push(`/trips/${tripId}/collages`)}><Images /> Create photo post</Button>}
            <Button type="button" variant="outline" onClick={() => inputRef.current?.click()}>
              <ImagePlus />
              Upload media
            </Button>
          </>
        }
      />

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
        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="aspect-square rounded-xl" />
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
          <RecentlyUploadedRow
            media={state.media}
            currentUserId={currentUserId}
            isTripOwner={isTripOwner}
            members={trip.members}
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
            members={trip.members}
            onDelete={handleDelete}
            onBulkDelete={handleBulkDelete}
            onToggleFavorite={handleToggleFavorite}
            onDownload={handleDownload}
            onOpen={handleOpen}
            onUpload={() => inputRef.current?.click()}
            // onCreateReel={setReelMediaIds}
          />
          {/* Remotion reel dialog retained for later re-enablement.
          {reelMediaIds !== null && (
            <CreateReelDialog
              tripId={tripId}
              mediaIds={reelMediaIds}
              open
              onOpenChange={(next) => {
                if (!next) setReelMediaIds(null);
              }}
            />
          )}
          */}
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
