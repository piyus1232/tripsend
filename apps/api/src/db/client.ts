import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "@/config/env";
import { schema } from "@/models";

// Explicit pool size: drizzle and pg-boss each open their own pool against the
// same DATABASE_URL, and Neon's connection ceiling is low.
const queryClient = postgres(env.DATABASE_URL, { max: 5 });

export const db = drizzle(queryClient, { schema });

export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type DbExecutor = typeof db | Transaction;
