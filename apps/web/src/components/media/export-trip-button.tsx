"use client";

import { AlertCircle, Download, FileArchive, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useExportJob } from "@/components/media/use-export-job";
import { ApiError } from "@/lib/api/client";
import { getExportDownloadUrl } from "@/lib/api/export";
import { triggerBrowserDownload } from "@/lib/download";
import { formatBytes } from "@/lib/format";

export function ExportTripButton({ tripId }: { tripId: string }) {
  const { job, starting, start } = useExportJob(tripId);
  const [downloading, setDownloading] = useState(false);

  async function handleStart() {
    try {
      await start();
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Couldn't start export";
      toast.error(message);
    }
  }

  async function handleDownloadArchive() {
    if (!job) return;
    setDownloading(true);
    try {
      const { url } = await getExportDownloadUrl(job.id);
      triggerBrowserDownload(url);
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Couldn't get the download link";
      toast.error(message);
    } finally {
      setDownloading(false);
    }
  }

  if (!job || job.status === "failed" || job.status === "cancelled" || job.status === "expired") {
    return (
      <Button type="button" variant="outline" onClick={() => void handleStart()} disabled={starting}>
        {starting ? <Loader2 className="animate-spin" /> : <FileArchive />}
        {job ? "Retry export" : "Export all"}
      </Button>
    );
  }

  if (job.status === "queued" || job.status === "processing") {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        {job.status === "queued" ? (
          "Preparing export…"
        ) : (
          <span>
            Zipping {job.processedFiles}/{job.totalFiles} files…
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3">
      <Button type="button" onClick={() => void handleDownloadArchive()} disabled={downloading}>
        {downloading ? <Loader2 className="animate-spin" /> : <Download />}
        Download ZIP{job.archiveSizeBytes ? ` (${formatBytes(job.archiveSizeBytes)})` : ""}
      </Button>
      {job.missingFiles > 0 && (
        <span className="flex items-center gap-1 text-xs text-muted-foreground">
          <AlertCircle className="size-3.5 shrink-0" />
          {job.missingFiles} file{job.missingFiles === 1 ? "" : "s"} couldn&apos;t be included
        </span>
      )}
    </div>
  );
}
