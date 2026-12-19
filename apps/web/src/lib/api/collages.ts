import { apiFetch, ApiError } from "./client";

export interface CollageSlot {
  slotId: string;
  mediaId: string | null;
  zoom: number;
  offsetX: number;
  offsetY: number;
}
export interface SingleCollageDocument {
  version: 1;
  slots: CollageSlot[];
  caption: string;
  cutout?: boolean;
  cutoutX?: number;
  cutoutY?: number;
  cutoutScale?: number;
}
export interface CarouselCollageDocument {
  version: 2;
  slides: Array<{ slideId: string; slots: CollageSlot[]; caption: string; cutout?: boolean; cutoutX?: number; cutoutY?: number; cutoutScale?: number }>;
  sharedSlots?: CollageSlot[];
}
export type CollageDocument = SingleCollageDocument | CarouselCollageDocument;
export interface CollageProject {
  id: string;
  tripId: string;
  creatorUserId: string;
  templateId: string;
  title: string;
  document: CollageDocument;
  createdAt: string;
  updatedAt: string;
}
export interface CollageInput {
  templateId: string;
  title: string;
  document: CollageDocument;
}

export const listCollages = (tripId: string) =>
  apiFetch<{ projects: CollageProject[] }>(`/trips/${tripId}/collages`);
export const getCollage = (tripId: string, projectId: string) =>
  apiFetch<{ project: CollageProject }>(`/trips/${tripId}/collages/${projectId}`);
export const createCollage = (tripId: string, input: CollageInput) =>
  apiFetch<{ project: CollageProject }>(`/trips/${tripId}/collages`, {
    method: "POST", body: JSON.stringify(input),
  });
export const updateCollage = (tripId: string, projectId: string, input: CollageInput) =>
  apiFetch<{ project: CollageProject }>(`/trips/${tripId}/collages/${projectId}`, {
    method: "PUT", body: JSON.stringify(input),
  });
export const deleteCollage = (tripId: string, projectId: string) =>
  apiFetch<{ deleted: boolean }>(`/trips/${tripId}/collages/${projectId}`, { method: "DELETE" });

export async function authorizeCollagePhotos(tripId: string, mediaIds: string[], original: boolean): Promise<Map<string, string>> {
  const result = await apiFetch<{ photos: Array<{ mediaId: string; token: string }> }>(`/trips/${tripId}/collage-photos/access`, {
    method: "POST", body: JSON.stringify({ mediaIds, original }),
  });
  return new Map(result.photos.map((photo) => [photo.mediaId, photo.token]));
}

export async function fetchCollagePhoto(tripId: string, token: string): Promise<Blob> {
  const base = process.env.NEXT_PUBLIC_API_URL;
  const response = await fetch(`${base}/trips/${tripId}/collage-photos/source`, {
    method: "POST", credentials: "include",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }),
  });
  if (!response.ok) throw new ApiError("Couldn't load a collage photo", response.status);
  return response.blob();
}
