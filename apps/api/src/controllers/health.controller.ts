import { sql } from "drizzle-orm";
import { db } from "@/db/client";

/**
 * Readiness, not just liveness — a process that can't reach Postgres is not
 * serving anything useful, so it should not report green to the proxy.
 */
export async function getHealthHandler({ set }: { set: { status?: number | string } }) {
  const timestamp = new Date().toISOString();

  try {
    await db.execute(sql`select 1`);
  } catch {
    set.status = 503;
    return { status: "degraded", database: "down", timestamp };
  }

  return { status: "ok", database: "up", timestamp };
}
