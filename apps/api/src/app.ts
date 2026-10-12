import { cors } from "@elysiajs/cors";
import { Elysia } from "elysia";
import { env } from "@/config/env";
import { errorHandler } from "@/middleware/error-handler.middleware";
import { routes } from "@/routes";

export const app = new Elysia()
  .use(cors({ origin: env.FRONTEND_URL, credentials: true }))
  .use(errorHandler)
  .use(routes);

export type App = typeof app;
