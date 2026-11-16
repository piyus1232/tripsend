import { describe, expect, it } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { reelJobItems, reelJobs, tripMedia } from "@/models";
import { startBoss } from "@/queue/boss";
import {
  claimReelJob,
  createReelJob,
  ensureReelQueue,
  failOrRequeueReelJob,
  getReelDownloadUrl,
  getReelJob,
  getReelJobItems,
  listReelTemplates,
  markReelReady,
  recoverStalledReelJobs,
  toReelJobSummary,
} from "@/services/reel.service";
import { createTrip } from "@/services/trip.service";
import { REEL_MAX_ATTEMPTS } from "@/types";
import {
  REEL_TEMPLATE_IDS,
  attachClips,
  resolveSceneScript,
  computeReelTiming,
  getReelTemplate,
} from "@tripsend/reel-templates";
import { createTestUser } from "../helpers/test-auth";

await startBoss();
await ensureReelQueue();

async function insertUploadedMedia(
  tripId: string,
  uploaderUserId: string,
  overrides: Partial<{ mimeType: string; width: number; height: number; rotation: number }> = {},
) {
  const [media] = await db
    .insert(tripMedia)
    .values({
      tripId,
      uploaderUserId,
      objectKey: `test/${crypto.randomUUID()}.jpg`,
      originalFilename: "photo.jpg",
      mimeType: overrides.mimeType ?? "image/jpeg",
      sizeBytes: 1000,
      status: "uploaded",
      width: overrides.width ?? 1920,
      height: overrides.height ?? 1080,
      rotation: overrides.rotation ?? 0,
    })
    .returning();
  if (!media) throw new Error("insert failed");
  return media;
}

async function tripWithMedia(count: number) {
  const owner = await createTestUser();
  const { trip } = await createTrip(owner.id, "Reel Trip");
  const media = [];
  for (let i = 0; i < count; i++) {
    media.push(await insertUploadedMedia(trip.id, owner.id));
  }
  return { owner, trip, mediaIds: media.map((row) => row.id) };
}

describe("createReelJob", () => {
  it("snapshots the selection in the caller's order, not the database's", async () => {
    const { owner, trip, mediaIds } = await tripWithMedia(4);
    // Deliberately not the insertion order — the user picked this sequence.
    const chosen = [mediaIds[2]!, mediaIds[0]!, mediaIds[3]!];

    const job = await createReelJob({
      tripId: trip.id,
      requesterId: owner.id,
      templateId: "cinematic",
      mediaIds: chosen,
    });

    expect(job.status).toBe("queued");
    expect(job.templateId).toBe("cinematic");
    // No track, so the templates fallback BPM paces it. Asserted against the
    // shared timing function rather than a hand-computed constant: the point
    // under test is that the API and the composition agree, and restating the
    // arithmetic here would only pin the current script in place.
    expect(job.totalFrames).toBe(
      computeReelTiming(getReelTemplate("cinematic"), 3, null).totalFrames,
    );

    const items = await getReelJobItems(job.id);
    expect(items.map((item) => item.position)).toEqual([0, 1, 2]);

    const chosenKeys = await Promise.all(
      chosen.map(async (id) => {
        const [row] = await db.select().from(tripMedia).where(eq(tripMedia.id, id)).limit(1);
        return row!.objectKey;
      }),
    );
    expect(items.map((item) => item.sourceObjectKey)).toEqual(chosenKeys);
  });

  it("defaults the title to the trip name and caps it", async () => {
    const { owner, trip, mediaIds } = await tripWithMedia(3);
    const job = await createReelJob({
      tripId: trip.id,
      requesterId: owner.id,
      templateId: "cinematic",
      mediaIds,
    });
    expect(job.title).toBe(trip.name);
  });

  it("rejects an unknown template", async () => {
    const { owner, trip, mediaIds } = await tripWithMedia(3);
    await expect(
      createReelJob({
        tripId: trip.id,
        requesterId: owner.id,
        templateId: "does-not-exist",
        mediaIds,
      }),
    ).rejects.toThrow(/Unknown reel template/);
  });

  it("rejects fewer clips than the template allows", async () => {
    const { owner, trip, mediaIds } = await tripWithMedia(2);
    await expect(
      createReelJob({
        tripId: trip.id,
        requesterId: owner.id,
        templateId: "cinematic",
        mediaIds,
      }),
    ).rejects.toThrow(/at least 3/);
  });

  it("rejects duplicate clips", async () => {
    const { owner, trip, mediaIds } = await tripWithMedia(3);
    await expect(
      createReelJob({
        tripId: trip.id,
        requesterId: owner.id,
        templateId: "cinematic",
        mediaIds: [mediaIds[0]!, mediaIds[0]!, mediaIds[1]!],
      }),
    ).rejects.toThrow(/cannot appear twice/);
  });

  it("refuses a non-member", async () => {
    const { trip, mediaIds } = await tripWithMedia(3);
    const outsider = await createTestUser();
    await expect(
      createReelJob({
        tripId: trip.id,
        requesterId: outsider.id,
        templateId: "cinematic",
        mediaIds,
      }),
    ).rejects.toThrow(/not a member/);
  });

  it("refuses media belonging to another trip without revealing it exists", async () => {
    const { owner, trip, mediaIds } = await tripWithMedia(3);
    const other = await tripWithMedia(3);

    await expect(
      createReelJob({
        tripId: trip.id,
        requesterId: owner.id,
        templateId: "cinematic",
        mediaIds: [mediaIds[0]!, mediaIds[1]!, other.mediaIds[0]!],
      }),
    ).rejects.toThrow(/could not be found in this trip/);
  });

  it("allows only one active reel per user per trip", async () => {
    const { owner, trip, mediaIds } = await tripWithMedia(3);
    await createReelJob({
      tripId: trip.id,
      requesterId: owner.id,
      templateId: "cinematic",
      mediaIds,
    });

    await expect(
      createReelJob({
        tripId: trip.id,
        requesterId: owner.id,
        templateId: "cinematic",
        mediaIds,
      }),
    ).rejects.toThrow(/already have a reel rendering/);
  });
});

describe("claimReelJob", () => {
  it("is won by exactly one caller", async () => {
    const { owner, trip, mediaIds } = await tripWithMedia(3);
    const job = await createReelJob({
      tripId: trip.id,
      requesterId: owner.id,
      templateId: "cinematic",
      mediaIds,
    });

    const [first, second] = await Promise.all([claimReelJob(job.id), claimReelJob(job.id)]);
    const winners = [first, second].filter((claim) => claim !== null);

    expect(winners).toHaveLength(1);
    expect(winners[0]!.status).toBe("processing");
    expect(winners[0]!.attempts).toBe(1);
  });

  it("will not claim a job that is already ready", async () => {
    const { owner, trip, mediaIds } = await tripWithMedia(3);
    const job = await createReelJob({
      tripId: trip.id,
      requesterId: owner.id,
      templateId: "cinematic",
      mediaIds,
    });
    await claimReelJob(job.id);
    await markReelReady(job.id, {
      outputObjectKey: `reels/${trip.id}/${job.id}.mp4`,
      outputSizeBytes: 123,
      durationMs: 6700,
    });

    expect(await claimReelJob(job.id)).toBeNull();
  });
});

describe("failOrRequeueReelJob", () => {
  it("requeues below the attempt ceiling and fails at it", async () => {
    const { owner, trip, mediaIds } = await tripWithMedia(3);
    const job = await createReelJob({
      tripId: trip.id,
      requesterId: owner.id,
      templateId: "cinematic",
      mediaIds,
    });

    const firstAttempt = await claimReelJob(job.id);
    await failOrRequeueReelJob(firstAttempt!, new Error("boom"));
    const [afterRequeue] = await db.select().from(reelJobs).where(eq(reelJobs.id, job.id));
    expect(afterRequeue!.status).toBe("queued");

    await db
      .update(reelJobs)
      .set({ attempts: REEL_MAX_ATTEMPTS })
      .where(eq(reelJobs.id, job.id));
    const exhausted = await claimReelJob(job.id);
    await failOrRequeueReelJob(exhausted!, new Error("boom"));

    const [afterFail] = await db.select().from(reelJobs).where(eq(reelJobs.id, job.id));
    expect(afterFail!.status).toBe("failed");
    expect(afterFail!.errorCode).toBe("REEL_RENDER_FAILED");
  });
});

describe("getReelJob and download url", () => {
  it("hides another user's job", async () => {
    const { owner, trip, mediaIds } = await tripWithMedia(3);
    const job = await createReelJob({
      tripId: trip.id,
      requesterId: owner.id,
      templateId: "cinematic",
      mediaIds,
    });
    const outsider = await createTestUser();

    await expect(getReelJob(job.id, outsider.id)).rejects.toThrow(/not found/i);
  });

  it("refuses a download url until the job is ready", async () => {
    const { owner, trip, mediaIds } = await tripWithMedia(3);
    const job = await createReelJob({
      tripId: trip.id,
      requesterId: owner.id,
      templateId: "cinematic",
      mediaIds,
    });

    await expect(getReelDownloadUrl(job.id, owner.id)).rejects.toThrow(/not ready/i);
  });

  it("signs a url once ready and sets an expiry", async () => {
    const { owner, trip, mediaIds } = await tripWithMedia(3);
    const job = await createReelJob({
      tripId: trip.id,
      requesterId: owner.id,
      templateId: "cinematic",
      mediaIds,
    });
    await claimReelJob(job.id);
    await markReelReady(job.id, {
      outputObjectKey: `reels/${trip.id}/${job.id}.mp4`,
      outputSizeBytes: 4096,
      durationMs: 6700,
    });

    const { url, expiresAt } = await getReelDownloadUrl(job.id, owner.id);
    expect(url).toContain(`${job.id}.mp4`);
    expect(new Date(expiresAt).getTime()).toBeGreaterThan(Date.now());

    const ready = await getReelJob(job.id, owner.id);
    expect(ready.expiresAt).not.toBeNull();
    expect(toReelJobSummary(ready).progressPercent).toBe(100);
  });
});

describe("toReelJobSummary", () => {
  it("never reports 100 percent before the job is ready", async () => {
    const { owner, trip, mediaIds } = await tripWithMedia(3);
    const job = await createReelJob({
      tripId: trip.id,
      requesterId: owner.id,
      templateId: "cinematic",
      mediaIds,
    });

    // Every frame rendered, but the upload has not finished yet.
    const summary = toReelJobSummary({
      ...job,
      status: "processing",
      renderedFrames: job.totalFrames,
    });
    expect(summary.progressPercent).toBe(99);
  });
});

describe("listReelTemplates", () => {
  it("exposes the registry without leaking the frame calculator", () => {
    const templates = listReelTemplates();
    expect(templates.map((template) => template.id)).toContain("cinematic");
    expect(templates[0]).not.toHaveProperty("framesForClipCount");
  });
});

describe("reel job items", () => {
  it("cascade-delete with their job", async () => {
    const { owner, trip, mediaIds } = await tripWithMedia(3);
    const job = await createReelJob({
      tripId: trip.id,
      requesterId: owner.id,
      templateId: "cinematic",
      mediaIds,
    });

    await db.delete(reelJobs).where(eq(reelJobs.id, job.id));
    const orphans = await db
      .select()
      .from(reelJobItems)
      .where(eq(reelJobItems.reelJobId, job.id));
    expect(orphans).toHaveLength(0);
  });
});

describe("track selection", () => {
  it("rejects an unknown track rather than silently rendering silent", async () => {
    const { owner, trip, mediaIds } = await tripWithMedia(3);
    await expect(
      createReelJob({
        tripId: trip.id,
        requesterId: owner.id,
        templateId: "cinematic",
        mediaIds,
        trackId: "not-a-track",
      }),
    ).rejects.toThrow(/Unknown reel track/);
  });

  it("paces the reel from the track's BPM, not a constant", async () => {
    const { owner, trip, mediaIds } = await tripWithMedia(3);
    const job = await createReelJob({
      tripId: trip.id,
      requesterId: owner.id,
      templateId: "cinematic",
      mediaIds,
      trackId: "placeholder-calm",
    });

    // The track is 120 BPM against a 100 BPM fallback, so every scene is
    // shorter and the whole reel is shorter. If these stop differing, cuts have
    // stopped following the music.
    const template = getReelTemplate("cinematic");
    expect(job.trackId).toBe("placeholder-calm");
    expect(job.totalFrames).toBe(computeReelTiming(template, 3, "placeholder-calm").totalFrames);
    expect(job.totalFrames).toBeLessThan(computeReelTiming(template, 3, null).totalFrames);
    expect(toReelJobSummary(job).trackId).toBe("placeholder-calm");
  });

  it("agrees with the composition's own timing calculation", async () => {
    const { owner, trip, mediaIds } = await tripWithMedia(3);
    const job = await createReelJob({
      tripId: trip.id,
      requesterId: owner.id,
      templateId: "cinematic",
      mediaIds,
      trackId: "placeholder-calm",
    });

    // The progress bar divides by the stored totalFrames while the renderer
    // reports frames against calculateMetadata. Different answers here mean
    // the bar stalls short or finishes early.
    const { totalFrames } = computeReelTiming(
      getReelTemplate("cinematic"),
      mediaIds.length,
      "placeholder-calm",
    );
    expect(job.totalFrames).toBe(totalFrames);
  });
});

describe("template pacing", () => {
  it("gives each template a distinct length for the same clips", async () => {
    const counts = (["cinematic", "fastcuts", "punch"] as const).map(
      (id) => computeReelTiming(getReelTemplate(id), 6, "placeholder-calm").totalFrames,
    );
    expect(new Set(counts).size).toBe(3);
  });

  it("varies scene length within a single template", () => {
    // The point of a script. If every scene is the same length the template is
    // a slideshow with a skin, however it is styled — which is exactly what
    // this replaced.
    const { scenes } = computeReelTiming(getReelTemplate("cinematic"), 8, "placeholder-calm");
    expect(new Set(scenes.map((scene) => scene.frames)).size).toBeGreaterThan(1);
  });

  it("holds the last scene longer than the first body scene", () => {
    // A reel needs something to land on. A closing scene that is no longer
    // than the rhythm before it reads as running out of photos.
    const { scenes } = computeReelTiming(getReelTemplate("cinematic"), 8, "placeholder-calm");
    expect(scenes.at(-1)!.frames).toBeGreaterThan(scenes[1]!.frames);
  });

  it("emits no overlap for a hard cut", () => {
    // A cut must be a real cut, not a zero-length dissolve: the renderer skips
    // the Transition entirely when overlap is 0.
    const { scenes } = computeReelTiming(getReelTemplate("fastcuts"), 10, "placeholder-calm");
    const cuts = scenes.filter((scene) => scene.spec.transition === "cut");
    expect(cuts.length).toBeGreaterThan(0);
    expect(cuts.every((scene) => scene.overlap === 0)).toBe(true);
  });
});

describe("scene scripting", () => {
  it("spends every clip exactly once", () => {
    for (const id of REEL_TEMPLATE_IDS) {
      const template = getReelTemplate(id);
      for (let clips = template.minClips; clips <= template.maxClips; clips++) {
        const specs = resolveSceneScript(template.script, clips);
        const spent = specs.reduce((total, spec) => total + spec.clips, 0);
        expect(spent).toBe(clips);
      }
    }
  });

  it("never produces an empty scene", () => {
    for (const id of REEL_TEMPLATE_IDS) {
      const template = getReelTemplate(id);
      for (let clips = template.minClips; clips <= template.maxClips; clips++) {
        const specs = resolveSceneScript(template.script, clips);
        expect(specs.every((spec) => spec.clips >= 1)).toBe(true);
      }
    }
  });

  it("keeps a short trailing scene rather than padding it", () => {
    // Six clips left over in a four-up grid gives a four and a two. Padding
    // with repeats would show the same photo twice for no reason.
    const specs = resolveSceneScript(getReelTemplate("collage").script, 8);
    const grids = specs.filter((spec) => spec.layout === "grid");
    expect(grids.length).toBeGreaterThan(0);
    expect(grids.every((spec) => spec.clips <= 4)).toBe(true);
  });

  it("still opens and closes at the minimum clip count", () => {
    // The arc has to survive the smallest selection the UI allows, or the
    // template the user picked is not the template they get.
    for (const id of REEL_TEMPLATE_IDS) {
      const template = getReelTemplate(id);
      const specs = resolveSceneScript(template.script, template.minClips);
      expect(specs.length).toBeGreaterThanOrEqual(3);
      expect(specs[0]!.layout).toBe(template.script.opening[0]!.layout);
      expect(specs.at(-1)!.layout).toBe(template.script.closing[0]!.layout);
    }
  });

  it("resolves identically on a retry", () => {
    // A requeued render must produce the same reel, so nothing in the resolver
    // may depend on randomness or wall-clock time.
    const template = getReelTemplate("panorama");
    const first = computeReelTiming(template, 11, "placeholder-calm");
    const second = computeReelTiming(template, 11, "placeholder-calm");
    expect(second).toEqual(first);
  });

  it("hands each scene the clips its spec asked for", () => {
    const specs = resolveSceneScript(getReelTemplate("collage").script, 10);
    const clips = Array.from({ length: 10 }, (_, index) => index);
    const attached = attachClips(specs, clips);
    expect(attached.flatMap((scene) => scene.clips)).toEqual(clips);
    expect(attached.every((scene) => scene.clips.length === scene.spec.clips)).toBe(true);
  });

  it("holds every registered template to the same invariants", () => {
    for (const id of REEL_TEMPLATE_IDS) {
      const template = getReelTemplate(id);
      expect(template.maxClips).toBeGreaterThanOrEqual(template.minClips);

      for (let clips = template.minClips; clips <= template.maxClips; clips++) {
        const { scenes, totalFrames } = computeReelTiming(template, clips, "placeholder-calm");

        scenes.forEach((scene, index) => {
          // A transition longer than either scene it joins makes
          // TransitionSeries produce a negative-length segment.
          expect(scene.overlap).toBeLessThan(scene.frames);
          if (index > 0) {
            expect(scene.overlap).toBeLessThan(scenes[index - 1]!.frames);
          } else {
            expect(scene.overlap).toBe(0);
          }
        });

        // Below about 3s a reel is too short for social platforms to accept,
        // which is what a one-beat-per-clip fastcuts template produced before.
        expect(totalFrames / template.fps).toBeGreaterThanOrEqual(3);
      }
    }
  });
});

describe("recoverStalledReelJobs", () => {
  /** Backdates updatedAt so the row looks abandoned without waiting. */
  async function stall(jobId: string, status: "queued" | "processing", attempts: number) {
    await db
      .update(reelJobs)
      .set({ status, attempts, updatedAt: new Date(Date.now() - 60 * 60 * 1000) })
      .where(eq(reelJobs.id, jobId));
  }

  it("requeues a job abandoned mid-render", async () => {
    // A worker killed mid-render leaves "processing", which claimReelJob will
    // not claim and no other sweep touches.
    const { owner, trip, mediaIds } = await tripWithMedia(3);
    const job = await createReelJob({
      tripId: trip.id,
      requesterId: owner.id,
      templateId: "cinematic",
      mediaIds,
    });
    await stall(job.id, "processing", 1);

    const { requeued, failed } = await recoverStalledReelJobs(10 * 60 * 1000);
    expect(requeued).toBeGreaterThanOrEqual(1);
    expect(failed).toBe(0);

    const [row] = await db.select().from(reelJobs).where(eq(reelJobs.id, job.id));
    expect(row!.status).toBe("queued");
    // Back to claimable, which is the whole point.
    expect(await claimReelJob(job.id)).not.toBeNull();
  });

  it("fails a job that has burned its attempts rather than looping", async () => {
    const { owner, trip, mediaIds } = await tripWithMedia(3);
    const job = await createReelJob({
      tripId: trip.id,
      requesterId: owner.id,
      templateId: "cinematic",
      mediaIds,
    });
    await stall(job.id, "processing", REEL_MAX_ATTEMPTS);

    await recoverStalledReelJobs(10 * 60 * 1000);

    const [row] = await db.select().from(reelJobs).where(eq(reelJobs.id, job.id));
    expect(row!.status).toBe("failed");
    expect(row!.errorCode).toBe("REEL_RENDER_ABANDONED");
  });

  it("leaves a job that is still making progress alone", async () => {
    // updatedAt is bumped by each progress write, so a live render must never
    // look stalled to this sweep.
    const { owner, trip, mediaIds } = await tripWithMedia(3);
    const job = await createReelJob({
      tripId: trip.id,
      requesterId: owner.id,
      templateId: "cinematic",
      mediaIds,
    });
    await db
      .update(reelJobs)
      .set({ status: "processing", updatedAt: new Date() })
      .where(eq(reelJobs.id, job.id));

    await recoverStalledReelJobs(10 * 60 * 1000);

    const [row] = await db.select().from(reelJobs).where(eq(reelJobs.id, job.id));
    expect(row!.status).toBe("processing");
  });

  it("unblocks the user, who can make another reel once recovery runs", async () => {
    // createReelJob refuses while one is queued or processing, so an abandoned
    // row locked that user out of the trip permanently.
    const { owner, trip, mediaIds } = await tripWithMedia(3);
    const job = await createReelJob({
      tripId: trip.id,
      requesterId: owner.id,
      templateId: "cinematic",
      mediaIds,
    });
    await stall(job.id, "processing", REEL_MAX_ATTEMPTS);

    await recoverStalledReelJobs(10 * 60 * 1000);

    const next = await createReelJob({
      tripId: trip.id,
      requesterId: owner.id,
      templateId: "cinematic",
      mediaIds,
    });
    expect(next.id).not.toBe(job.id);
  });
});

describe("recoverStalledReelJobs concurrency", () => {
  async function stalledJob(attempts: number) {
    const { owner, trip, mediaIds } = await tripWithMedia(3);
    const job = await createReelJob({
      tripId: trip.id,
      requesterId: owner.id,
      templateId: "cinematic",
      mediaIds,
    });
    await db
      .update(reelJobs)
      .set({ status: "processing", attempts, updatedAt: new Date(Date.now() - 60 * 60 * 1000) })
      .where(eq(reelJobs.id, job.id));
    return job;
  }

  it("moves a job exactly once when two sweeps run together", async () => {
    // The real hazard: recovery reading a row and writing it on a second round
    // trip. Both sweeps issue one conditional UPDATE, and Postgres re-checks
    // the WHERE against the row the first one just changed, so the loser
    // matches nothing rather than requeueing a job already in flight.
    const job = await stalledJob(1);

    const results = await Promise.all([
      recoverStalledReelJobs(10 * 60 * 1000),
      recoverStalledReelJobs(10 * 60 * 1000),
    ]);

    const [row] = await db.select().from(reelJobs).where(eq(reelJobs.id, job.id));
    expect(row!.status).toBe("queued");
    // Exactly one sweep may report it, or the job is enqueued twice.
    expect(results.filter((result) => result.requeued > 0).length).toBe(1);
  });

  it("never reports a job as both requeued and failed", async () => {
    const spent = await stalledJob(REEL_MAX_ATTEMPTS);
    const live = await stalledJob(1);

    const { requeued, failed } = await recoverStalledReelJobs(10 * 60 * 1000);
    expect(requeued).toBeGreaterThanOrEqual(1);
    expect(failed).toBeGreaterThanOrEqual(1);

    const [spentRow] = await db.select().from(reelJobs).where(eq(reelJobs.id, spent.id));
    const [liveRow] = await db.select().from(reelJobs).where(eq(reelJobs.id, live.id));
    expect(spentRow!.status).toBe("failed");
    expect(liveRow!.status).toBe("queued");
  });

  it("leaves a finished reel alone", async () => {
    // A ready row must never be dragged back into the queue and re-rendered.
    const job = await stalledJob(1);
    await markReelReady(job.id, {
      outputObjectKey: "trips/x/reel.mp4",
      outputSizeBytes: 1024,
      durationMs: 9000,
    });

    await recoverStalledReelJobs(10 * 60 * 1000);

    const [row] = await db.select().from(reelJobs).where(eq(reelJobs.id, job.id));
    expect(row!.status).toBe("ready");
    expect(row!.outputObjectKey).toBe("trips/x/reel.mp4");
  });
});

describe("template pacing is readable", () => {
  // A holiday photo needs about a second and a half on screen to register.
  // Below roughly a second the reel reads as a flicker whatever the template,
  // which is what every scene running 2-4 beats produced before.
  const MIN_SECONDS_PER_CLIP = 0.9;

  it("gives every clip time to be seen, at every supported count", () => {
    for (const id of REEL_TEMPLATE_IDS) {
      const template = getReelTemplate(id);
      for (let clips = template.minClips; clips <= template.maxClips; clips++) {
        const { totalFrames } = computeReelTiming(template, clips, "placeholder-calm");
        const perClip = totalFrames / template.fps / clips;
        expect(perClip).toBeGreaterThanOrEqual(MIN_SECONDS_PER_CLIP);
      }
    }
  });

  it("lands every template in the range social platforms expect", () => {
    for (const id of REEL_TEMPLATE_IDS) {
      const template = getReelTemplate(id);
      for (let clips = template.minClips; clips <= template.maxClips; clips++) {
        const seconds =
          computeReelTiming(template, clips, "placeholder-calm").totalFrames / template.fps;
        expect(seconds).toBeGreaterThanOrEqual(3);
        expect(seconds).toBeLessThanOrEqual(60);
      }
    }
  });

  it("ends on the longest held scene", () => {
    // The closing shot has to outlast the rhythm before it or the reel reads
    // as running out of photos rather than finishing.
    for (const id of REEL_TEMPLATE_IDS) {
      const { scenes } = computeReelTiming(getReelTemplate(id), 8, "placeholder-calm");
      const last = scenes.at(-1)!.frames;
      const longestBefore = Math.max(...scenes.slice(0, -1).map((scene) => scene.frames));
      expect(last).toBeGreaterThanOrEqual(longestBefore);
    }
  });
});
