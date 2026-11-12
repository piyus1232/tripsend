import { spawn } from "node:child_process";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import type { Readable } from "node:stream";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { R2_BUCKET, r2 } from "@/storage/client";

/** Longest edge of the grid thumbnail, square-cropped. */
const THUMBNAIL_SIZE = 400;
/** Longest edge of the lightbox preview. */
const PREVIEW_MAX_WIDTH = 1600;
/** ffmpeg/ffprobe must not be able to hang a worker slot forever. */
const PROBE_TIMEOUT_MS = 30_000;
const TRANSCODE_TIMEOUT_MS = 120_000;

export interface MediaMetadata {
  /** Display dimensions — rotation already applied. */
  width: number | null;
  height: number | null;
  durationMs: number | null;
  rotation: number;
}

export interface DerivedAssets {
  metadata: MediaMetadata;
  thumbnailKey: string;
  /** Images only for now; videos get one when the reel editor needs it. */
  previewKey: string | null;
}

function run(cmd: string, args: string[], timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`${cmd} timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(stdout);
      else reject(new Error(`${cmd} exited ${code}: ${stderr.slice(0, 500)}`));
    });
  });
}

interface ProbeStream {
  codec_type?: string;
  width?: number;
  height?: number;
  duration?: string;
  tags?: { rotate?: string };
  side_data_list?: Array<{ rotation?: number }>;
}

export async function probe(filePath: string): Promise<MediaMetadata> {
  const raw = await run(
    "ffprobe",
    ["-v", "error", "-print_format", "json", "-show_streams", "-show_format", filePath],
    PROBE_TIMEOUT_MS,
  );
  const parsed = JSON.parse(raw) as {
    streams?: ProbeStream[];
    format?: { duration?: string };
  };

  const video = parsed.streams?.find((s) => s.codec_type === "video") ?? parsed.streams?.[0];
  if (!video) {
    return { width: null, height: null, durationMs: null, rotation: 0 };
  }

  const rawRotation =
    video.side_data_list?.find((s) => s.rotation !== undefined)?.rotation ??
    (video.tags?.rotate ? Number(video.tags.rotate) : 0);
  // Normalise to 0/90/180/270 — ffprobe reports -90 as readily as 270.
  const rotation = ((Math.round(Number(rawRotation) || 0) % 360) + 360) % 360;

  // ffprobe gives the CODED size. A portrait phone video is coded 1920x1080
  // with rotation 90, so the dimensions must be swapped to get what a viewer
  // actually sees — otherwise every phone video lays out sideways.
  const swap = rotation === 90 || rotation === 270;
  const width = video.width ?? null;
  const height = video.height ?? null;

  const durationSeconds = Number(video.duration ?? parsed.format?.duration ?? NaN);
  // An image has no meaningful duration; ffprobe still reports one for some.
  const durationMs = Number.isFinite(durationSeconds)
    ? Math.round(durationSeconds * 1000)
    : null;

  return {
    width: swap ? height : width,
    height: swap ? width : height,
    durationMs,
    rotation,
  };
}

/**
 * ffmpeg applies the rotation metadata itself when decoding, so derived
 * images come out already upright — no transpose filter needed.
 */
async function makeThumbnail(input: string, output: string, isVideo: boolean): Promise<void> {
  const filter = `scale=${THUMBNAIL_SIZE}:${THUMBNAIL_SIZE}:force_original_aspect_ratio=increase,crop=${THUMBNAIL_SIZE}:${THUMBNAIL_SIZE}`;
  const args = isVideo
    ? ["-v", "error", "-y", "-ss", "1", "-i", input, "-frames:v", "1", "-vf", filter, "-q:v", "6", output]
    : ["-v", "error", "-y", "-i", input, "-vf", filter, "-q:v", "6", output];
  await run("ffmpeg", args, TRANSCODE_TIMEOUT_MS);
}

async function makePreview(input: string, output: string): Promise<void> {
  await run(
    "ffmpeg",
    ["-v", "error", "-y", "-i", input, "-vf", `scale='min(${PREVIEW_MAX_WIDTH},iw)':-2`, "-q:v", "4", output],
    TRANSCODE_TIMEOUT_MS,
  );
}

export function derivedKeyPrefix(tripId: string, mediaId: string): string {
  // Deterministic: a retry or a backfill overwrites in place rather than
  // leaving an orphaned object behind in R2.
  return `trips/${tripId}/derived/${mediaId}`;
}

async function uploadFile(key: string, path: string, contentType: string): Promise<void> {
  const file = Bun.file(path);
  await r2.send(
    new PutObjectCommand({
      Bucket: R2_BUCKET,
      Key: key,
      Body: Buffer.from(await file.arrayBuffer()),
      ContentType: contentType,
    }),
  );
}


/**
 * Downloads the original, probes it, generates derived assets, uploads them
 * and returns what to persist. Always cleans up its temp directory.
 */
export async function processMediaObject(params: {
  tripId: string;
  mediaId: string;
  objectKey: string;
  mimeType: string;
}): Promise<DerivedAssets> {
  const isVideo = params.mimeType.startsWith("video/");
  const dir = await mkdtemp(join(tmpdir(), `tripsend-media-${params.mediaId}-`));

  try {
    // Stream to disk rather than buffering: originals run to 200MB and ffmpeg
    // needs a seekable file anyway.
    const original = join(dir, "original");
    const object = await r2.send(
      new GetObjectCommand({ Bucket: R2_BUCKET, Key: params.objectKey }),
    );
    if (!object.Body) {
      throw new Error("Original object has no body");
    }
    await pipeline(object.Body as Readable, createWriteStream(original));

    const metadata = await probe(original);

    const prefix = derivedKeyPrefix(params.tripId, params.mediaId);
    const thumbnailPath = join(dir, "thumb.jpg");
    await makeThumbnail(original, thumbnailPath, isVideo);
    const thumbnailKey = `${prefix}/thumb.jpg`;
    await uploadFile(thumbnailKey, thumbnailPath, "image/jpeg");

    // Videos deliberately skip the preview proxy for now — transcoding a
    // 200MB clip is minutes of CPU and nothing consumes it until the reel
    // editor's timeline exists. The poster frame covers the lightbox.
    let previewKey: string | null = null;
    if (!isVideo) {
      const previewPath = join(dir, "preview.jpg");
      await makePreview(original, previewPath);
      // Skip the preview when it would be no smaller than the original.
      const [previewStat, originalStat] = await Promise.all([
        stat(previewPath),
        stat(original),
      ]);
      if (previewStat.size < originalStat.size) {
        previewKey = `${prefix}/preview.jpg`;
        await uploadFile(previewKey, previewPath, "image/jpeg");
      }
    }

    return { metadata, thumbnailKey, previewKey };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}
