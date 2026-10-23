import { apiFetch } from "./client";

export type ExportJobStatus =
  | "queued"
  | "processing"
  | "ready"
  | "failed"
  | "cancelled"
  | "expired";

export interface ExportJob {
  id: string;
  tripId: string;
  status: ExportJobStatus;
  totalFiles: number;
  processedFiles: number;
  missingFiles: number;
  archiveSizeBytes: number | null;
  errorCode: string | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string | null;
  completedAt: string | null;
}

export function createExportJob(tripId: string): Promise<ExportJob> {
  return apiFetch<ExportJob>(`/trips/${tripId}/exports`, { method: "POST" });
}

export function getExportJob(jobId: string): Promise<ExportJob> {
  return apiFetch<ExportJob>(`/exports/${jobId}`);
}

export function getExportDownloadUrl(jobId: string): Promise<{ url: string; expiresAt: string }> {
  return apiFetch(`/exports/${jobId}/download-url`);
}
