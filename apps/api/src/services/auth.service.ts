import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { users } from "@/models";
import type { GoogleIdTokenClaims, UserRow } from "@/types";

export async function findOrCreateUserFromGoogle(
  claims: GoogleIdTokenClaims,
): Promise<UserRow> {
  const [existing] = await db
    .select()
    .from(users)
    .where(eq(users.googleId, claims.sub))
    .limit(1);

  if (existing) {
    return existing;
  }

  // Two tabs completing OAuth at once (or a double-clicked sign-in button)
  // can both reach here having read "no existing user" — onConflictDoNothing
  // means the loser's insert is a no-op instead of crashing, and it just
  // re-reads the winner's row below. Deliberately untargeted (not scoped to
  // googleId): the two racing inserts carry identical claims, so email's own
  // unique constraint can just as easily be the one that conflicts first —
  // either way, "do nothing" is the right move for this exact race.
  const [created] = await db
    .insert(users)
    .values({
      email: claims.email,
      name: claims.name,
      avatarUrl: claims.picture,
      googleId: claims.sub,
    })
    .onConflictDoNothing()
    .returning();

  if (created) {
    return created;
  }

  const [winner] = await db.select().from(users).where(eq(users.googleId, claims.sub)).limit(1);
  if (!winner) {
    throw new Error("Failed to create or find user");
  }
  return winner;
}

export async function getUserById(id: string): Promise<UserRow | null> {
  const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return user ?? null;
}
