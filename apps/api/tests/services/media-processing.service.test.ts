import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { probe } from "@/services/media-processing.service";

function run(cmd: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: "ignore" });
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`))));
  });
}

let dir: string;
const landscape = () => join(dir, "landscape.mp4");
const rotated = () => join(dir, "rotated.mp4");
const image = () => join(dir, "still.jpg");

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "tripsend-probe-test-"));
  // Synthesised fixtures — no network, no R2, no committed binaries.
  await run("ffmpeg", [
    "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=640x360:rate=30:duration=2",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", landscape(),
  ]);
  // Same frames, but tagged the way a phone tags a portrait recording.
  await run("ffmpeg", ["-v", "error", "-y", "-display_rotation", "90", "-i", landscape(), "-c", "copy", rotated()]);
  await run("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=800x600", "-frames:v", "1", image()]);
});

afterAll(async () => {
  await rm(dir, { recursive: true, force: true }).catch(() => undefined);
});

describe("probe", () => {
  it("reads dimensions and duration from a video", async () => {
    const meta = await probe(landscape());
    expect(meta.width).toBe(640);
    expect(meta.height).toBe(360);
    expect(meta.rotation).toBe(0);
    expect(meta.durationMs).toBeGreaterThan(1500);
    expect(meta.durationMs).toBeLessThan(2500);
  });

  it("returns DISPLAY dimensions for a rotated video, not the coded ones", async () => {
    const meta = await probe(rotated());

    // ffprobe reports this file as 640x360 with rotation 90. Storing that raw
    // is what makes every portrait phone video lay out sideways in the grid.
    expect(meta.rotation).toBe(90);
    expect(meta.width).toBe(360);
    expect(meta.height).toBe(640);
  });

  it("reads dimensions from a still image", async () => {
    const meta = await probe(image());
    expect(meta.width).toBe(800);
    expect(meta.height).toBe(600);
    expect(meta.rotation).toBe(0);
  });

  it("fails loudly on a file ffprobe cannot parse", async () => {
    const junk = join(dir, "junk.mp4");
    await Bun.write(junk, "definitely not a video");
    await expect(probe(junk)).rejects.toThrow();
  });
});
