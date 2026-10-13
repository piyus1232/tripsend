import { db } from "@/db/client";
import { users, type UserRow } from "@/models";
import { SESSION_COOKIE } from "@/utils/cookies";
import { signSessionToken } from "@/utils/jwt";

export async function createTestUser(name = "Test User"): Promise<UserRow> {
  const suffix = crypto.randomUUID();

  const [user] = await db
    .insert(users)
    .values({
      email: `test-${suffix}@example.com`,
      name,
      avatarUrl: null,
      googleId: `test-google-${suffix}`,
    })
    .returning();

  if (!user) {
    throw new Error("Failed to create test user");
  }

  return user;
}

export async function sessionCookieFor(user: UserRow): Promise<string> {
  const token = await signSessionToken({
    sub: user.id,
    email: user.email,
    name: user.name,
    avatarUrl: user.avatarUrl,
  });

  return `${SESSION_COOKIE}=${token}`;
}
