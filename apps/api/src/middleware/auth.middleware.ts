import { Elysia } from "elysia";
import { SESSION_COOKIE } from "@/utils/cookies";
import { verifySessionToken } from "@/utils/jwt";
import { fail } from "@/utils/response";

export const authContext = new Elysia({ name: "auth-context" }).derive(
  { as: "global" },
  async ({ cookie }) => {
    const rawToken = cookie[SESSION_COOKIE]?.value;
    const token = typeof rawToken === "string" ? rawToken : undefined;
    const user = token ? await verifySessionToken(token) : null;
    return { user };
  },
);

export const requireAuth = new Elysia({ name: "require-auth" })
  .use(authContext)
  .onBeforeHandle({ as: "global" }, ({ user, set }) => {
    if (!user) {
      set.status = 401;
      return fail("Unauthorized", "UNAUTHORIZED");
    }
  });
