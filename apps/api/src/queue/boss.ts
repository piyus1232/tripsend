import { PgBoss } from "pg-boss";
import { env } from "@/config/env";

export const boss = new PgBoss(env.DATABASE_URL);

let started: Promise<void> | null = null;

export function startBoss(): Promise<void> {
  if (!started) {
    started = boss.start().then(() => undefined);
  }
  return started;
}

/**
 * Lets in-flight work finish instead of being SIGKILLed mid-job, which would
 * leave its row stuck in "processing". Safe to call when never started.
 */
export async function stopBoss(): Promise<void> {
  if (!started) return;
  await boss.stop({ graceful: true });
  started = null;
}
