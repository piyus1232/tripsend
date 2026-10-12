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

  const [created] = await db
    .insert(users)
    .values({
      email: claims.email,
      name: claims.name,
      avatarUrl: claims.picture,
      googleId: claims.sub,
    })
    .returning();

  if (!created) {
    throw new Error("Failed to create user");
  }

  return created;
}

export async function getUserById(id: string): Promise<UserRow | null> {
  const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return user ?? null;
}
