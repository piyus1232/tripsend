import {
  createReelJob,
  getReelDownloadUrl,
  getReelJob,
  listReelTemplates,
  listReelTracks,
  listTripReelJobs,
  toReelJobSummary,
} from "@/services/reel.service";
import type { AuthenticatedUser } from "@/types";
import { fail, ok } from "@/utils/response";

export function listReelTemplatesHandler() {
  return ok({ templates: listReelTemplates(), tracks: listReelTracks() });
}

export async function createReelJobHandler({
  user,
  params,
  body,
}: {
  user: AuthenticatedUser | null;
  params: { tripId: string };
  body: { templateId: string; mediaIds: string[]; trackId?: string | null; title?: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const job = await createReelJob({
    tripId: params.tripId,
    requesterId: user.id,
    templateId: body.templateId,
    mediaIds: body.mediaIds,
    trackId: body.trackId,
    title: body.title,
  });
  return ok(toReelJobSummary(job));
}

export async function getReelJobHandler({
  user,
  params,
}: {
  user: AuthenticatedUser | null;
  params: { reelJobId: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const job = await getReelJob(params.reelJobId, user.id);
  return ok(toReelJobSummary(job));
}

export async function listTripReelJobsHandler({
  user,
  params,
}: {
  user: AuthenticatedUser | null;
  params: { tripId: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const jobs = await listTripReelJobs(params.tripId, user.id);
  return ok({ items: jobs.map(toReelJobSummary) });
}

export async function getReelDownloadUrlHandler({
  user,
  params,
}: {
  user: AuthenticatedUser | null;
  params: { reelJobId: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const result = await getReelDownloadUrl(params.reelJobId, user.id);
  return ok(result);
}
