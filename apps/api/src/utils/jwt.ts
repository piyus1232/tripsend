import { jwtVerify, SignJWT } from "jose";
import { env } from "@/config/env";
import type { AuthenticatedUser, SessionTokenPayload } from "@/types";

const secret = new TextEncoder().encode(env.JWT_SECRET);
const SESSION_DURATION = "14d";

export async function signSessionToken(payload: SessionTokenPayload): Promise<string> {
  return new SignJWT({
    email: payload.email,
    name: payload.name,
    avatarUrl: payload.avatarUrl,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(SESSION_DURATION)
    .sign(secret);
}

export async function verifySessionToken(
  token: string,
): Promise<AuthenticatedUser | null> {
  try {
    const { payload } = await jwtVerify(token, secret);
    if (!payload.sub) {
      return null;
    }

    return {
      id: payload.sub,
      email: typeof payload.email === "string" ? payload.email : "",
      name: typeof payload.name === "string" ? payload.name : null,
      avatarUrl: typeof payload.avatarUrl === "string" ? payload.avatarUrl : null,
    };
  } catch {
    return null;
  }
}
