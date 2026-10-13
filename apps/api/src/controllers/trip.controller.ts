import { createTrip } from "@/services/trip.service";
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
