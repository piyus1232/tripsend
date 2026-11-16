"use client";

import { Clapperboard, Download, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { useReelJob } from "@/components/media/use-reel-job";
import { ApiError } from "@/lib/api/client";
import {
  getReelDownloadUrl,
  listReelTemplates,
  type ReelTemplate,
  type ReelTrack,
} from "@/lib/api/reels";
import { triggerBrowserDownload } from "@/lib/download";
import { formatBytes } from "@/lib/format";
import { cn } from "cn";

export function CreateReelDialog({
  tripId,
  mediaIds,
  open,
  onOpenChange,
}: {
  tripId: string;
  mediaIds: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { job, starting, loading, stalled, start, reset } = useReelJob(tripId, { resume: open });
  const [templates, setTemplates] = useState<ReelTemplate[]>([]);
  const [tracks, setTracks] = useState<ReelTrack[]>([]);
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [trackId, setTrackId] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!open || templates.length > 0) return;
    listReelTemplates()
      .then((result) => {
        setTemplates(result.templates);
        setTracks(result.tracks);
        setTemplateId((current) => current ?? result.templates[0]?.id ?? null);
        setTrackId((current) => current ?? result.tracks[0]?.id ?? null);
      })
      .catch(() => toast.error("Couldn't load reel templates"));
  }, [open, templates.length]);

  const template = templates.find((item) => item.id === templateId) ?? null;
  const clipCount = mediaIds.length;
  const tooFew = template !== null && clipCount < template.minClips;
  const tooMany = template !== null && clipCount > template.maxClips;

  async function handleStart() {
    if (!templateId) return;
    try {
      await start({ templateId, mediaIds, trackId });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Couldn't start the reel");
    }
  }

  async function handleDownload() {
    if (!job) return;
    setDownloading(true);
    try {
      const { url } = await getReelDownloadUrl(job.id);
      triggerBrowserDownload(url);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Couldn't get the download link");
    } finally {
      setDownloading(false);
    }
  }

  function handleOpenChange(next: boolean) {
    // Closing mid-render only hides the dialog; the job keeps going and is
    // still listed under the trip's reels.
    if (!next && job && (job.status === "ready" || job.status === "failed")) {
      reset();
    }
    onOpenChange(next);
  }

  const rendering = job?.status === "queued" || job?.status === "processing";

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Make a reel</DialogTitle>
          <DialogDescription>
            {clipCount} item{clipCount === 1 ? "" : "s"} selected, in the order you picked them.
          </DialogDescription>
        </DialogHeader>

        {loading && <p className="text-sm text-muted-foreground">Checking for an existing reel…</p>}

        {!job && !loading && (
          <div className="flex flex-col gap-2">
            {templates.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTemplateId(item.id)}
                className={cn(
                  "rounded-lg border px-4 py-3 text-left transition-colors",
                  item.id === templateId
                    ? "border-primary bg-muted"
                    : "border-border hover:bg-muted/50",
                )}
              >
                <div className="text-sm font-semibold">{item.name}</div>
                <div className="text-xs text-muted-foreground">{item.description}</div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {item.minClips}–{item.maxClips} items · {item.width}×{item.height}
                </div>
              </button>
            ))}
            {templates.length === 0 && (
              <div className="text-sm text-muted-foreground">Loading templates…</div>
            )}

            {tracks.length > 0 && (
              <div className="mt-2 flex flex-col gap-2">
                <span className="text-xs font-semibold text-muted-foreground">Music</span>
                <div className="flex flex-wrap gap-2">
                  {tracks.map((track) => (
                    <button
                      key={track.id}
                      type="button"
                      onClick={() => setTrackId(track.id)}
                      className={cn(
                        "rounded-lg border px-3 py-1.5 text-xs transition-colors",
                        track.id === trackId
                          ? "border-primary bg-muted"
                          : "border-border hover:bg-muted/50",
                      )}
                    >
                      {track.name} · {track.bpm} BPM
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setTrackId(null)}
                    className={cn(
                      "rounded-lg border px-3 py-1.5 text-xs transition-colors",
                      trackId === null
                        ? "border-primary bg-muted"
                        : "border-border hover:bg-muted/50",
                    )}
                  >
                    No music
                  </button>
                </div>
                {/* Clip length follows the beat, so the track changes the reel's
                    length as well as its sound. */}
                <span className="text-xs text-muted-foreground">
                  Cuts land on the beat, so the track sets the pace.
                </span>
              </div>
            )}
          </div>
        )}

        {rendering && job && (
          <div className="flex flex-col gap-2">
            <Progress value={job.progressPercent} />
            <p className="text-sm text-muted-foreground">
              {job.status === "queued"
                ? stalled
                  ? "Still waiting — the render service may be offline."
                  : "Waiting for a render slot…"
                : `Rendering ${job.renderedFrames}/${job.totalFrames} frames…`}
            </p>
            <p className="text-xs text-muted-foreground">
              This takes a few minutes. You can close this and come back.
            </p>
          </div>
        )}

        {job?.status === "ready" && (
          <p className="text-sm text-muted-foreground">
            Your most recent reel for this trip is ready. Choose &ldquo;Make another&rdquo; to
            render the {clipCount} item{clipCount === 1 ? "" : "s"} you just selected instead.
          </p>
        )}

        {job?.status === "failed" && (
          <p className="text-sm text-destructive">
            The render failed. You can try again with a different selection.
          </p>
        )}

        <DialogFooter>
          {job?.status === "ready" ? (
            <>
              <Button type="button" variant="outline" onClick={reset}>
                <Clapperboard />
                Make another
              </Button>
              <Button type="button" onClick={() => void handleDownload()} disabled={downloading}>
                {downloading ? <Loader2 className="animate-spin" /> : <Download />}
                Download reel
                {job.outputSizeBytes ? ` (${formatBytes(job.outputSizeBytes)})` : ""}
              </Button>
            </>
          ) : (
            <Button
              type="button"
              onClick={() => void handleStart()}
              disabled={starting || rendering || !templateId || tooFew || tooMany}
            >
              {starting ? <Loader2 className="animate-spin" /> : <Clapperboard />}
              {tooFew
                ? `Pick at least ${template?.minClips}`
                : tooMany
                  ? `Pick at most ${template?.maxClips}`
                  : "Create reel"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
