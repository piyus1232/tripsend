import { createTrip, getTripById, listTripsForUser } from "@/services/trip.service";
import type { AuthenticatedUser } from "@/types";
import { fail, ok } from "@/utils/response";

export async function createTripHandler({
  user,
  body,
}: {
  user: AuthenticatedUser | null;
  body: { name: string };
}) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const result = await createTrip(user.id, body.name);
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
