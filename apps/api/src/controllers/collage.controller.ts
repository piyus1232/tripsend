import {
  createCollageProject, deleteCollageProject, getCollageProject, listCollageProjects,
  updateCollageProject,
} from "@/services/collage.service";
import type { CollageInput } from "@/services/collage.service";
import type { AuthenticatedUser } from "@/types";
import { fail, ok } from "@/utils/response";

type Context = {
  user: AuthenticatedUser | null;
  params: { tripId: string; projectId?: string };
};
type MutationContext = Context & { body: CollageInput };

function userId(user: AuthenticatedUser | null): string | null { return user?.id ?? null; }

export async function listCollagesHandler({ user, params }: Context) {
  const id = userId(user);
  return id ? ok({ projects: await listCollageProjects(params.tripId, id) }) : fail("Unauthorized", "UNAUTHORIZED");
}
export async function getCollageHandler({ user, params }: Context) {
  const id = userId(user);
  return id && params.projectId
    ? ok({ project: await getCollageProject(params.tripId, params.projectId, id) })
    : fail("Unauthorized", "UNAUTHORIZED");
}
export async function createCollageHandler({ user, params, body }: MutationContext) {
  const id = userId(user);
  return id && body
    ? ok({ project: await createCollageProject(params.tripId, id, body) })
    : fail("Unauthorized", "UNAUTHORIZED");
}
export async function updateCollageHandler({ user, params, body }: MutationContext) {
  const id = userId(user);
  return id && params.projectId && body
    ? ok({ project: await updateCollageProject(params.tripId, params.projectId, id, body) })
    : fail("Unauthorized", "UNAUTHORIZED");
}
export async function deleteCollageHandler({ user, params }: Context) {
  const id = userId(user);
  if (!id || !params.projectId) return fail("Unauthorized", "UNAUTHORIZED");
  await deleteCollageProject(params.tripId, params.projectId, id);
  return ok({ deleted: true });
}
