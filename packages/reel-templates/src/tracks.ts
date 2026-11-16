import type { ReelTrack } from "./types";

/**
 * Music beds, bundled under public/audio.
 *
 * Every track must be loudness-normalised before it lands here — target
 * about -16 LUFS. ffmpegs amix divides by the number of inputs, and an
 * un-normalised file renders a reel that is technically correct and
 * practically silent. Check with:
 *   ffmpeg -i track.m4a -af volumedetect -f null /dev/null
 * mean_volume should be near -16dB, not -40dB.
 *
 * `bpm` is not decoration — it sets how long each clip is held, which is what
 * makes cuts land on the beat. Get it wrong and the reel reads as a slideshow
 * no matter which transition is used. Measure it per track rather than
 * guessing; an error of a few BPM drifts visibly over a 15s reel.
 */
export const REEL_TRACKS = {
  "placeholder-calm": {
    id: "placeholder-calm",
    name: "Placeholder (calm)",
    file: "audio/placeholder-calm.m4a",
    // Synthesised at 2Hz tremolo = 120 BPM exactly, so beat alignment is
    // verifiable rather than approximate while real tracks are pending.
    bpm: 120,
    durationSec: 60,
  },
} as const satisfies Record<string, ReelTrack>;

export type ReelTrackId = keyof typeof REEL_TRACKS;

export const REEL_TRACK_IDS = Object.keys(REEL_TRACKS) as ReelTrackId[];

export function isReelTrackId(value: string): value is ReelTrackId {
  return Object.hasOwn(REEL_TRACKS, value);
}

export function getReelTrack(id: ReelTrackId): ReelTrack {
  return REEL_TRACKS[id];
}

/** Null-safe lookup for the render path, where a reel may be silent. */
export function findReelTrack(id: string | null): ReelTrack | null {
  if (id === null || !isReelTrackId(id)) return null;
  return REEL_TRACKS[id];
}
