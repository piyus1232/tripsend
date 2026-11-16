import { REEL_TEMPLATES } from "@tripsend/reel-templates";
import type { ReelJobStatus } from "@/models";

export type {
  NewReelJobItemRow,
  NewReelJobRow,
  ReelJobItemRow,
  ReelJobRow,
  ReelJobStatus,
} from "@/models";

/**
 * Route-level ceiling, derived rather than hardcoded.
 *
 * A constant 12 silently rejected the collage and panorama templates, which
 * advertise 16 and 15: the picker enabled the button and the route then failed
 * validation. Per-template limits are still enforced in createReelJob — this
 * only bounds the array before it reaches the service.
 */
export const REEL_MAX_CLIPS = Math.max(
  ...Object.values(REEL_TEMPLATES).map((template) => template.maxClips),
);
export const REEL_MAX_ATTEMPTS = 3;
export const REEL_RETENTION_MS = 7 * 24 * 60 * 60 * 1000; // 7d
export const REEL_DOWNLOAD_URL_EXPIRY_SECONDS = 3600;
export const REEL_QUEUE_NAME = "reel-render";

/**
 * 1, and not configurable upward without re-measuring. A single render peaks
 * around 1.4GB resident with Chrome at --concurrency 1; two at once will OOM
 * anything smaller than an 8GB box.
 */
export const REEL_MAX_CONCURRENT = 1;

/**
 * Source media is signed for the whole render, not the usual 5 minutes — a
 * reel takes minutes and Chrome re-requests clips as the timeline advances,
 * so a short-lived URL expires mid-render and fails the job.
 */
export const REEL_SOURCE_URL_EXPIRY_SECONDS = 3 * 60 * 60;

export interface ReelJobSummary {
  id: string;
  tripId: string;
  templateId: string;
  trackId: string | null;
  title: string;
  status: ReelJobStatus;
  totalFrames: number;
  renderedFrames: number;
  /** 0–100, derived server-side so every client agrees on the number. */
  progressPercent: number;
  durationMs: number | null;
  outputSizeBytes: number | null;
  errorCode: string | null;
  createdAt: Date;
  updatedAt: Date;
  expiresAt: Date | null;
  completedAt: Date | null;
}
