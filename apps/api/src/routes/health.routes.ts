import { Elysia } from "elysia";
import { getHealthHandler } from "@/controllers/health.controller";

export const healthRoutes = new Elysia().get("/health", getHealthHandler);
