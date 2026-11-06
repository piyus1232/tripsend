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

// Postgres aborts a SERIALIZABLE transaction with this SQLSTATE when it
// detects a conflict with a concurrent transaction. Used by any service that
// reads a value, makes a decision based on it, and writes under
// { isolationLevel: "serializable" } — e.g. "is this still true right now?"
// checks that race under concurrent requests (settlement amounts, group
// member counts). Callers should retry a few times on this, since a conflict
// just means "something else changed, re-read and decide again."
export const SERIALIZATION_FAILURE = "40001";

export function isSerializationFailure(err: unknown): boolean {
  return typeof err === "object" && err !== null && "code" in err && err.code === SERIALIZATION_FAILURE;
}
