import type { Context } from "elysia";
import { env } from "@/config/env";
import { findOrCreateUserFromGoogle, getUserById } from "@/services/auth.service";
import {
  buildGoogleAuthUrl,
  exchangeCodeForIdToken,
  verifyGoogleIdToken,
} from "@/services/google-oauth.service";
import type { AuthenticatedUser } from "@/types";
import {
  OAUTH_STATE_COOKIE,
  oauthStateCookieOptions,
  SESSION_COOKIE,
  sessionCookieOptions,
} from "@/utils/cookies";
import { signSessionToken } from "@/utils/jwt";
import { fail, ok } from "@/utils/response";

export function redirectToGoogleHandler({ cookie, redirect }: Context) {
  const state = crypto.randomUUID();

  cookie[OAUTH_STATE_COOKIE]?.set({
    value: state,
    ...oauthStateCookieOptions,
  });

  return redirect(buildGoogleAuthUrl(state));
}

export async function googleCallbackHandler({ query, cookie, set, redirect }: Context) {
  const code = typeof query.code === "string" ? query.code : undefined;
  const state = typeof query.state === "string" ? query.state : undefined;
  const expectedState = cookie[OAUTH_STATE_COOKIE]?.value;

  cookie[OAUTH_STATE_COOKIE]?.remove();

  if (!code || !state || !expectedState || state !== expectedState) {
    set.status = 400;
    return fail("Invalid or missing OAuth state", "INVALID_STATE");
  }

  const idToken = await exchangeCodeForIdToken(code);
  const claims = await verifyGoogleIdToken(idToken);
  const user = await findOrCreateUserFromGoogle(claims);

  const sessionToken = await signSessionToken({
    sub: user.id,
    email: user.email,
    name: user.name,
    avatarUrl: user.avatarUrl,
  });

  cookie[SESSION_COOKIE]?.set({
    value: sessionToken,
    ...sessionCookieOptions,
  });

  return redirect(env.FRONTEND_URL);
}

export async function getMeHandler({ user }: { user: AuthenticatedUser | null }) {
  if (!user) {
    return fail("Unauthorized", "UNAUTHORIZED");
  }

  const profile = await getUserById(user.id);
  if (!profile) {
    return fail("User not found", "NOT_FOUND");
  }

  return ok({
    id: profile.id,
    email: profile.email,
    name: profile.name,
    avatarUrl: profile.avatarUrl,
    createdAt: profile.createdAt,
  });
}

export function logoutHandler({ cookie }: Context) {
  cookie[SESSION_COOKIE]?.remove();
  return ok({ loggedOut: true });
}
