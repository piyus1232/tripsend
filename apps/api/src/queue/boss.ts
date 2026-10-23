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
