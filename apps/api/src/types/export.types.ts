import type { MediaExportJobStatus } from "@/models";

export type {
  MediaExportJobItemRow,
  MediaExportJobRow,
  MediaExportJobStatus,
  NewMediaExportJobItemRow,
  NewMediaExportJobRow,
} from "@/models";

export const EXPORT_MAX_FILES = 500;
export const EXPORT_MAX_TOTAL_BYTES = 2 * 1024 * 1024 * 1024; // 2GB
export const EXPORT_RETENTION_MS = 24 * 60 * 60 * 1000; // 24h
export const EXPORT_MAX_ATTEMPTS = 3;
// 1, not 2: each concurrent export buffers ~32MB for the R2 multipart upload
// (queueSize 4 x partSize 8MB) on top of archiver's own buffering, and the
// production box has 512MB of RAM.
export const EXPORT_MAX_CONCURRENT = 1;
export const EXPORT_DOWNLOAD_URL_EXPIRY_SECONDS = 3600;
export const EXPORT_QUEUE_NAME = "media-export-process";

export interface ExportJobSummary {
  id: string;
  tripId: string;
  status: MediaExportJobStatus;
  totalFiles: number;
  processedFiles: number;
  missingFiles: number;
  archiveSizeBytes: number | null;
  errorCode: string | null;
  createdAt: Date;
  updatedAt: Date;
  expiresAt: Date | null;
  completedAt: Date | null;
}
