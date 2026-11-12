import { apiFetch } from "./client";

export interface RequestUploadFile {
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

export function requestPresignedUploads(
  tripId: string,
  files: RequestUploadFile[],
): Promise<{ uploads: PresignedUpload[] }> {
  return apiFetch<{ uploads: PresignedUpload[] }>(`/trips/${tripId}/media/uploads`, {
    method: "POST",
    body: JSON.stringify({ files }),
  });
}

export function completeMediaUpload(
  tripId: string,
  uploadId: string,
): Promise<{ id: string; status: string }> {
  return apiFetch<{ id: string; status: string }>(
    `/trips/${tripId}/media/uploads/${uploadId}/complete`,
    { method: "POST" },
  );
}

export interface TripMedia {
  id: string;
  tripId: string;
  uploaderUserId: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  /** Always set: the generated thumbnail, or the original until processed. */
  thumbnailUrl: string;
  /** Downscaled preview for images, the original for videos (which stream). */
  fullUrl: string;
  /** Display dimensions, rotation applied. Null until processed. */
  width: number | null;
  height: number | null;
  durationMs: number | null;
  processingStatus: "pending" | "processing" | "ready" | "failed" | "skipped";
  isFavorited: boolean;
}

export function listTripMedia(tripId: string): Promise<{ media: TripMedia[] }> {
  return apiFetch<{ media: TripMedia[] }>(`/trips/${tripId}/media`);
}

export function getMediaDownloadUrl(
  tripId: string,
  mediaId: string,
): Promise<{ url: string; expiresAt: string; filename: string }> {
  return apiFetch(`/trips/${tripId}/media/${mediaId}/download-url`);
}

export function deleteTripMedia(tripId: string, mediaId: string): Promise<{ deleted: boolean }> {
  return apiFetch<{ deleted: boolean }>(`/trips/${tripId}/media/${mediaId}`, {
    method: "DELETE",
  });
}

export function notifyMediaUploaded(
  tripId: string,
  mediaIds: string[],
): Promise<{ notified: boolean }> {
  return apiFetch<{ notified: boolean }>(`/trips/${tripId}/media/notify-upload`, {
    method: "POST",
    body: JSON.stringify({ mediaIds }),
  });
}

export function deleteTripMediaBulk(
  tripId: string,
  mediaIds: string[],
): Promise<{ deletedIds: string[] }> {
  return apiFetch<{ deletedIds: string[] }>(`/trips/${tripId}/media`, {
    method: "DELETE",
    body: JSON.stringify({ mediaIds }),
  });
}

export function favoriteMedia(tripId: string, mediaId: string): Promise<{ favorited: boolean }> {
  return apiFetch<{ favorited: boolean }>(`/trips/${tripId}/media/${mediaId}/favorite`, {
    method: "POST",
  });
}

export function unfavoriteMedia(tripId: string, mediaId: string): Promise<{ favorited: boolean }> {
  return apiFetch<{ favorited: boolean }>(`/trips/${tripId}/media/${mediaId}/favorite`, {
    method: "DELETE",
  });
}
