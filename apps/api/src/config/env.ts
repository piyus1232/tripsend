import { t } from "elysia";
import { Value } from "@sinclair/typebox/value";

const envSchema = t.Object({
  PORT: t.Number({ default: 4000 }),
  // ffmpeg is CPU-bound; 1 keeps a small box responsive. Raise after a resize.
  MEDIA_WORKER_CONCURRENCY: t.Number({ default: 1, minimum: 1, maximum: 8 }),
  // Optional: point at a system Chrome when Remotion cannot download its own
  // headless shell. Empty means "let Remotion manage it", which is preferred.
  REEL_BROWSER_EXECUTABLE: t.Optional(t.String({ minLength: 1 })),
  NODE_ENV: t.Union(
    [t.Literal("development"), t.Literal("production"), t.Literal("test")],
    { default: "development" },
  ),
  DATABASE_URL: t.String({ minLength: 1 }),
  GOOGLE_CLIENT_ID: t.String({ minLength: 1 }),
  GOOGLE_CLIENT_SECRET: t.String({ minLength: 1 }),
  GOOGLE_REDIRECT_URI: t.String({ minLength: 1 }),
  JWT_SECRET: t.String({ minLength: 32 }),
  FRONTEND_URL: t.String({ minLength: 1 }),
  R2_ACCOUNT_ID: t.String({ minLength: 1 }),
  R2_ACCESS_KEY_ID: t.String({ minLength: 1 }),
  R2_SECRET_ACCESS_KEY: t.String({ minLength: 1 }),
  R2_BUCKET_NAME: t.String({ minLength: 1 }),
});

function loadEnv() {
  const raw = {
    PORT: process.env.PORT ? Number(process.env.PORT) : undefined,
    MEDIA_WORKER_CONCURRENCY: process.env.MEDIA_WORKER_CONCURRENCY
      ? Number(process.env.MEDIA_WORKER_CONCURRENCY)
      : undefined,
    REEL_BROWSER_EXECUTABLE: process.env.REEL_BROWSER_EXECUTABLE || undefined,
    NODE_ENV: process.env.NODE_ENV,
    DATABASE_URL: process.env.DATABASE_URL,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    GOOGLE_REDIRECT_URI: process.env.GOOGLE_REDIRECT_URI,
    JWT_SECRET: process.env.JWT_SECRET,
    FRONTEND_URL: process.env.FRONTEND_URL,
    R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID,
    R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY,
    R2_BUCKET_NAME: process.env.R2_BUCKET_NAME,
  };

  const withDefaults = Value.Default(envSchema, raw);

  if (!Value.Check(envSchema, withDefaults)) {
    const errors = [...Value.Errors(envSchema, withDefaults)].map(
      (err) => `${err.path} ${err.message}`,
    );
    throw new Error(`Invalid environment variables:\n${errors.join("\n")}`);
  }

  return withDefaults;
}

export const env = loadEnv();
