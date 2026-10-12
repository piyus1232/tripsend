import { env } from "@/config/env";

export const SESSION_COOKIE = "tripsend_session";
export const OAUTH_STATE_COOKIE = "tripsend_oauth_state";

const isProd = env.NODE_ENV === "production";

export const sessionCookieOptions = {
  httpOnly: true,
  secure: isProd,
  sameSite: "lax" as const,
  path: "/",
  maxAge: 60 * 60 * 24 * 14,
};

export const oauthStateCookieOptions = {
  httpOnly: true,
  secure: isProd,
  sameSite: "lax" as const,
  path: "/",
  maxAge: 60 * 5,
};
