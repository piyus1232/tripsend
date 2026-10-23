import {
  createExportJob,
  getExportDownloadUrl,
  getExportJob,
  toExportJobSummary,
} from "@/services/export.service";
import type { AuthenticatedUser } from "@/types";
import { fail, ok } from "@/utils/response";

export async function createExportJobHandler({
  user,
  params,
}: {
  user: AuthenticatedUser | null;
  params: { tripId: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const job = await createExportJob(params.tripId, user.id);
  return ok(toExportJobSummary(job));
}

export async function getExportJobHandler({
  user,
  params,
}: {
  user: AuthenticatedUser | null;
  params: { exportJobId: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const job = await getExportJob(params.exportJobId, user.id);
  return ok(toExportJobSummary(job));
}

export async function getExportDownloadUrlHandler({
  user,
  params,
}: {
  user: AuthenticatedUser | null;
  params: { exportJobId: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const result = await getExportDownloadUrl(params.exportJobId, user.id);
  return ok(result);
}
