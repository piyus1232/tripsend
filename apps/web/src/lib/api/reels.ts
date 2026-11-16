import { apiFetch } from "./client";

export type ReelJobStatus = "queued" | "processing" | "ready" | "failed" | "expired";

export interface ReelTemplate {
  id: string;
  name: string;
  description: string;
  minClips: number;
  maxClips: number;
  width: number;
  height: number;
  fps: number;
}

export interface ReelTrack {
  id: string;
  name: string;
  bpm: number;
  durationSec: number;
}

export interface ReelJob {
  id: string;
  tripId: string;
  templateId: string;
  trackId: string | null;
  title: string;
  status: ReelJobStatus;
  totalFrames: number;
  renderedFrames: number;
  /** Derived server-side so every client shows the same number. */
  progressPercent: number;
  durationMs: number | null;
  outputSizeBytes: number | null;
  errorCode: string | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string | null;
  completedAt: string | null;
}

export function listReelTemplates(): Promise<{ templates: ReelTemplate[]; tracks: ReelTrack[] }> {
  return apiFetch("/reel-templates");
}

export function createReelJob(
  tripId: string,
  body: { templateId: string; mediaIds: string[]; trackId?: string | null; title?: string },
): Promise<ReelJob> {
  return apiFetch<ReelJob>(`/trips/${tripId}/reels`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function getReelJob(reelJobId: string): Promise<ReelJob> {
  return apiFetch<ReelJob>(`/reels/${reelJobId}`);
}

export function listTripReels(tripId: string): Promise<{ items: ReelJob[] }> {
  return apiFetch(`/trips/${tripId}/reels`);
}

export function getReelDownloadUrl(
  reelJobId: string,
): Promise<{ url: string; expiresAt: string }> {
  return apiFetch(`/reels/${reelJobId}/download-url`);
}
