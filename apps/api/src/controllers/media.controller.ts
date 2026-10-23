import {
  completeMediaUpload,
  createPresignedUploads,
  deleteTripMedia,
  deleteTripMediaBulk,
  favoriteMedia,
  getMediaDownloadUrl,
  listTripMedia,
  notifyMediaUploaded,
  unfavoriteMedia,
} from "@/services/media.service";
import type { AuthenticatedUser, RequestedUploadFile } from "@/types";
import { fail, ok } from "@/utils/response";

export async function createMediaUploadsHandler({
  user,
  params,
  body,
}: {
  user: AuthenticatedUser | null;
  params: { tripId: string };
  body: { files: RequestedUploadFile[] };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const uploads = await createPresignedUploads(params.tripId, user.id, body.files);
  return ok({ uploads });
}

export async function completeMediaUploadHandler({
  user,
  params,
}: {
  user: AuthenticatedUser | null;
  params: { tripId: string; uploadId: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const media = await completeMediaUpload(params.tripId, params.uploadId, user.id);
  return ok(media);
}

export async function listTripMediaHandler({
  user,
  params,
}: {
  user: AuthenticatedUser | null;
  params: { tripId: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const media = await listTripMedia(params.tripId, user.id);
  return ok({ media });
}

export async function getMediaDownloadUrlHandler({
  user,
  params,
}: {
  user: AuthenticatedUser | null;
  params: { tripId: string; mediaId: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const result = await getMediaDownloadUrl(params.tripId, params.mediaId, user.id);
  return ok(result);
}

export async function deleteTripMediaHandler({
  user,
  params,
}: {
  user: AuthenticatedUser | null;
  params: { tripId: string; mediaId: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  await deleteTripMedia(params.tripId, params.mediaId, user.id);
  return ok({ deleted: true });
}

export async function notifyMediaUploadedHandler({
  user,
  params,
  body,
}: {
  user: AuthenticatedUser | null;
  params: { tripId: string };
  body: { mediaIds: string[] };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  await notifyMediaUploaded(params.tripId, user.id, body.mediaIds);
  return ok({ notified: true });
}

export async function deleteTripMediaBulkHandler({
  user,
  params,
  body,
}: {
  user: AuthenticatedUser | null;
  params: { tripId: string };
  body: { mediaIds: string[] };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const result = await deleteTripMediaBulk(params.tripId, body.mediaIds, user.id);
  return ok(result);
}

export async function favoriteMediaHandler({
  user,
  params,
}: {
  user: AuthenticatedUser | null;
  params: { tripId: string; mediaId: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  await favoriteMedia(params.tripId, params.mediaId, user.id);
  return ok({ favorited: true });
}

export async function unfavoriteMediaHandler({
  user,
  params,
}: {
  user: AuthenticatedUser | null;
  params: { tripId: string; mediaId: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  await unfavoriteMedia(params.tripId, params.mediaId, user.id);
  return ok({ favorited: false });
}
