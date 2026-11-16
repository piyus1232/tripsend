import { createRequire } from "node:module";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import type { ReelClip, ReelProps } from "@tripsend/reel-templates";
import { env } from "@/config/env";
import { R2_BUCKET, r2 } from "@/storage/client";
import {
  REEL_SOURCE_URL_EXPIRY_SECONDS,
  type ReelJobItemRow,
  type ReelJobRow,
} from "@/types";
import { logger } from "@/utils/logger";

/**
 * Chrome needs roughly 1.4GB resident at concurrency 1. Two parallel tabs cost
 * a further ~1.5GB and, measured on this composition, rendered no faster —
 * the work is image decode and H.264 encode, not parallel frame painting.
 */
const RENDER_CONCURRENCY = 1;

/** @remotion/media rejects anything below 240MB, so this is its floor. */
const MEDIA_CACHE_BYTES = 240 * 1024 * 1024;

/**
 * Remotion defaults to 30s per delayRender handle. A video clip is fetched
 * from R2 through Remotion's proxy and a large original does not arrive in
 * that window, which fails the whole render on an otherwise healthy job.
 */
const RENDER_TIMEOUT_MS = 120_000;

const require = createRequire(import.meta.url);

let bundlePromise: Promise<string> | null = null;

/**
 * Bundling runs webpack over the templates package and takes seconds, so it
 * happens once per worker process and is reused for every render. The promise
 * itself is cached rather than the resolved value so two jobs starting at the
 * same moment share one bundle instead of racing to build two.
 */
export function getReelBundle(): Promise<string> {
  if (!bundlePromise) {
    const entryPoint = require.resolve("@tripsend/reel-templates/entry");
    // The bundled font lives in the package's public/ directory; Remotion will
    // not find it from the API's working directory.
    const publicDir = resolve(dirname(entryPoint), "..", "public");

    bundlePromise = bundle({ entryPoint, publicDir }).catch((error) => {
      // Do not cache a failed bundle — the next job should retry it.
      bundlePromise = null;
      throw error;
    });
  }
  return bundlePromise;
}

async function signSource(objectKey: string): Promise<string> {
  return getSignedUrl(r2, new GetObjectCommand({ Bucket: R2_BUCKET, Key: objectKey }), {
    expiresIn: REEL_SOURCE_URL_EXPIRY_SECONDS,
  });
}

function toReelClip(item: ReelJobItemRow, url: string): ReelClip {
  return {
    url,
    width: item.width,
    height: item.height,
    rotation: item.rotation,
    durationMs: item.durationMs,
    mimeType: item.mimeType,
  };
}

export interface RenderedReel {
  outputObjectKey: string;
  outputSizeBytes: number;
  durationMs: number;
}

/**
 * Renders one job to MP4 and uploads it. Always removes its temp directory,
 * which holds a file the size of the finished video.
 */
export async function renderReel(params: {
  job: ReelJobRow;
  items: ReelJobItemRow[];
  onProgress: (renderedFrames: number) => void;
}): Promise<RenderedReel> {
  const { job, items } = params;

  const serveUrl = await getReelBundle();
  const dir = await mkdtemp(join(tmpdir(), `tripsend-reel-${job.id}-`));
  const outputLocation = join(dir, "reel.mp4");

  try {
    // Signed for hours, not the usual 5 minutes: Chrome re-requests clips as
    // the timeline advances and a render runs for minutes.
    const urls = await Promise.all(items.map((item) => signSource(item.sourceObjectKey)));
    const inputProps: ReelProps = {
      title: job.title,
      clips: items.map((item, index) => toReelClip(item, urls[index]!)),
      // The template resolves this to a bundled file; no URL crosses the wire.
      trackId: job.trackId,
    };

    // selectComposition launches its own browser, so it needs the same
    // executable override as renderMedia — otherwise the override only half
    // applies and the default download is used for metadata.
    const composition = await selectComposition({
      serveUrl,
      id: job.templateId,
      inputProps,
      browserExecutable: env.REEL_BROWSER_EXECUTABLE ?? null,
      timeoutInMilliseconds: RENDER_TIMEOUT_MS,
    });

    const startedAt = Date.now();
    await renderMedia({
      composition,
      serveUrl,
      codec: "h264",
      outputLocation,
      inputProps,
      concurrency: RENDER_CONCURRENCY,
      mediaCacheSizeInBytes: MEDIA_CACHE_BYTES,
      browserExecutable: env.REEL_BROWSER_EXECUTABLE ?? null,
      timeoutInMilliseconds: RENDER_TIMEOUT_MS,
      onProgress: ({ renderedFrames }) => params.onProgress(renderedFrames),
    });

    const outputObjectKey = `reels/${job.tripId}/${job.id}.mp4`;
    const file = Bun.file(outputLocation);
    const outputSizeBytes = (await stat(outputLocation)).size;

    await r2.send(
      new PutObjectCommand({
        Bucket: R2_BUCKET,
        Key: outputObjectKey,
        Body: Buffer.from(await file.arrayBuffer()),
        ContentType: "video/mp4",
      }),
    );

    const durationMs = Math.round((composition.durationInFrames / composition.fps) * 1000);

    logger.info("Reel rendered", {
      reelJobId: job.id,
      templateId: job.templateId,
      frames: composition.durationInFrames,
      outputSizeBytes,
      elapsedMs: Date.now() - startedAt,
    });

    return { outputObjectKey, outputSizeBytes, durationMs };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}
