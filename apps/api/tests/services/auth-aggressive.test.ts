import { describe, expect, it } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { users } from "@/models";
import { findOrCreateUserFromGoogle, getUserById } from "@/services/auth.service";
import { signSessionToken, verifySessionToken } from "@/utils/jwt";
import type { GoogleIdTokenClaims } from "@/types";
import { createTestUser } from "../helpers/test-auth";

function claimsFor(googleId: string): GoogleIdTokenClaims {
  return {
    sub: googleId,
    email: `test-${googleId}@example.com`,
    emailVerified: true,
    name: "Race User",
    picture: null,
  };
}

describe("findOrCreateUserFromGoogle — concurrent first-time sign-in", () => {
  it("two simultaneous logins with the same Google identity never both insert, and neither crashes", async () => {
    const googleId = `race-google-${crypto.randomUUID()}`;
    const claims = claimsFor(googleId);

    const results = await Promise.allSettled([
      findOrCreateUserFromGoogle(claims),
      findOrCreateUserFromGoogle(claims),
    ]);

    // Two tabs completing OAuth at once, or a double-clicked "Continue with
    // Google", must both end in a usable signed-in user — never a raw
    // database error from the losing insert.
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    expect(fulfilled).toHaveLength(2);

    const rows = await db.select().from(users).where(eq(users.googleId, googleId));
    expect(rows).toHaveLength(1);

    const [a, b] = fulfilled as PromiseFulfilledResult<Awaited<ReturnType<typeof findOrCreateUserFromGoogle>>>[];
    expect(a!.value.id).toBe(b!.value.id);
  });

  it("a second login for an existing Google identity returns the same user, not a new one", async () => {
    const googleId = `existing-google-${crypto.randomUUID()}`;
    const claims = claimsFor(googleId);

    const first = await findOrCreateUserFromGoogle(claims);
    const second = await findOrCreateUserFromGoogle(claims);

    expect(second.id).toBe(first.id);
    const rows = await db.select().from(users).where(eq(users.googleId, googleId));
    expect(rows).toHaveLength(1);
  });
});

describe("Session token — edge cases", () => {
  it("rejects a tampered token (flipped payload byte breaks the signature)", async () => {
    const user = await createTestUser();
    const token = await signSessionToken({
      sub: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
    });

    const parts = token.split(".");
    // Corrupt one character in the payload segment — a real forgery attempt,
    // not just malformed input.
    const payload = parts[1]!;
    const corrupted = payload.slice(0, -1) + (payload.at(-1) === "A" ? "B" : "A");
    const tampered = [parts[0], corrupted, parts[2]].join(".");

    expect(await verifySessionToken(tampered)).toBeNull();
  });

  it("rejects garbage input without throwing", async () => {
    await expect(verifySessionToken("not.a.jwt")).resolves.toBeNull();
    await expect(verifySessionToken("")).resolves.toBeNull();
    await expect(verifySessionToken("a".repeat(5000))).resolves.toBeNull();
  });

  it("a token for a since-deleted user still verifies (JWT has no DB check), but getUserById correctly reports them gone", async () => {
    const user = await createTestUser();
    const token = await signSessionToken({
      sub: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
    });

    await db.delete(users).where(eq(users.id, user.id));

    // The JWT itself is still cryptographically valid — verifySessionToken
    // trusts the signed claims and does not hit the database.
    const verified = await verifySessionToken(token);
    expect(verified?.id).toBe(user.id);

    // Anything that actually needs the user to still exist must check
    // separately — getUserById is the source of truth, not the token.
    expect(await getUserById(user.id)).toBeNull();
  });
});
