export type {
  NewTripMediaRow,
  TripMediaRow,
} from "@/models";

export const SUPPORTED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const SUPPORTED_VIDEO_MIME_TYPES = [
  "video/mp4",
  "video/quicktime",
] as const;

export const SUPPORTED_MIME_TYPES = [
  ...SUPPORTED_IMAGE_MIME_TYPES,
  ...SUPPORTED_VIDEO_MIME_TYPES,
] as const;

export type SupportedMimeType = (typeof SUPPORTED_MIME_TYPES)[number];

export const MAX_IMAGE_SIZE_BYTES = 25 * 1024 * 1024;
export const MAX_VIDEO_SIZE_BYTES = 200 * 1024 * 1024;
export const MAX_BATCH_SIZE = 50;
export const PRESIGNED_URL_EXPIRY_SECONDS = 300;
export const PRESIGNED_VIEW_URL_EXPIRY_SECONDS = 3600;

export interface RequestedUploadFile {
  clientFileId: string;
  filename: string;
  mimeType: string;
  size: number;
}

export interface PresignedUpload {
  uploadId: string;
  clientFileId: string;
  objectKey: string;
  presignedUrl: string;
  expiresAt: string;
}

export interface TripMediaWithUrl {
  id: string;
  tripId: string;
  uploaderUserId: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: Date;
/**
   * Always renders. Points at the generated thumbnail once ready, and at the
   * original until then — a tile that draws nothing reads as broken, and the
   * unprocessed window is only the few seconds after an upload. The win is in
   * the steady state, which is nearly every page view.
   */
  thumbnailUrl: string;
  /**
   * Best full-size view: the downscaled preview for images, the original for
   * videos (which stream rather than download whole). One field so the client
   * never has to branch on media type.
   */
  fullUrl: string;
  /** Display dimensions, rotation applied. Null until processed. */
  width: number | null;
  height: number | null;
  /** Lets the tile show a duration badge without touching the video file. */
  durationMs: number | null;
  processingStatus: "pending" | "processing" | "ready" | "failed" | "skipped";
  isFavorited: boolean;
}

/** pg-boss queue for metadata + thumbnail generation. */
export const MEDIA_PROCESS_QUEUE_NAME = "media-derive-process";
/** Bounded retries, so a file ffmpeg cannot parse stops being re-queued. */
export const MEDIA_PROCESS_MAX_ATTEMPTS = 3;
/** A job still "processing" after this is assumed dead and is re-queued. */
export const MEDIA_PROCESS_STALE_MS = 30 * 60 * 1000;
