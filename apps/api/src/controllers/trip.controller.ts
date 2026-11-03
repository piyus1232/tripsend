import {
  createTrip,
  deleteTrip,
  getTripById,
  leaveTrip,
  listTripsForUser,
  removeMember,
  renameTrip,
  updateTripDetails,
} from "@/services/trip.service";
import type { AuthenticatedUser } from "@/types";
import { fail, ok } from "@/utils/response";

export async function createTripHandler({
  user,
  body,
}: {
  user: AuthenticatedUser | null;
  body: { name: string; destination?: string; startDate?: string; endDate?: string; currency?: string; coverGradient?: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const result = await createTrip(user.id, body.name, body);
  return ok(result);
}

export async function listTripsHandler({ user }: { user: AuthenticatedUser | null }) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const trips = await listTripsForUser(user.id);
  return ok({ trips });
}

export async function getTripHandler({
  user,
  params,
}: {
  user: AuthenticatedUser | null;
  params: { tripId: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const trip = await getTripById(params.tripId, user.id);
  return ok(trip);
}

export async function renameTripHandler({
  user,
  params,
  body,
}: {
  user: AuthenticatedUser | null;
  params: { tripId: string };
  body: { name: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const trip = await renameTrip(params.tripId, user.id, body.name);
  return ok(trip);
}

export async function updateTripDetailsHandler({
  user,
  params,
  body,
}: {
  user: AuthenticatedUser | null;
  params: { tripId: string };
  body: Parameters<typeof updateTripDetails>[2];
}) {
  if (!user) return fail("Unauthorized", "UNAUTHORIZED");
  return ok(await updateTripDetails(params.tripId, user.id, body));
}

export async function deleteTripHandler({
  user,
  params,
}: {
  user: AuthenticatedUser | null;
  params: { tripId: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  await deleteTrip(params.tripId, user.id);
  return ok({ deleted: true });
}

export async function removeMemberHandler({
  user,
  params,
}: {
  user: AuthenticatedUser | null;
  params: { tripId: string; userId: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  await removeMember(params.tripId, user.id, params.userId);
  return ok({ removed: true });
}

export async function leaveTripHandler({
  user,
  params,
}: {
  user: AuthenticatedUser | null;
  params: { tripId: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  await leaveTrip(params.tripId, user.id);
  return ok({ left: true });
}
