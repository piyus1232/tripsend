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
  url: string;
  isFavorited: boolean;
}
