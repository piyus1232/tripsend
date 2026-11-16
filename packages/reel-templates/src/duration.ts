import { findReelTrack } from "./tracks";
import type { ReelClip, ReelScript, ReelTemplateMeta, SceneSpec } from "./types";

/** A scene spec with its clip count settled and its clips attached. */
export interface ResolvedScene<T = ReelClip> {
  spec: SceneSpec;
  clips: T[];
  /** Frames this scene occupies before overlap is subtracted. */
  frames: number;
  /** Frames it overlaps the previous scene. 0 for the first, and for cuts. */
  overlap: number;
}

export interface ReelTiming {
  scenes: ResolvedScene<number>[];
  totalFrames: number;
}

/**
 * Fits a template's choreography to the clips the user actually picked.
 *
 * Deterministic, and that is load-bearing: a retried render must produce the
 * same reel, so nothing here may depend on randomness or on wall-clock time.
 *
 * Allocation order is opening, then closing, then the body cycles to soak up
 * whatever is left. Closing is reserved before the body so the reel always has
 * something to land on — if the body ran first it would eat every clip and a
 * six-photo reel would simply stop.
 */
export function resolveSceneScript(script: ReelScript, clipCount: number): SceneSpec[] {
  let budget = Math.max(1, clipCount);

  const opening: SceneSpec[] = [];
  for (const spec of script.opening) {
    // Leave at least one clip behind, or the opening consumes the whole reel.
    if (budget - spec.clips < 1) break;
    opening.push(spec);
    budget -= spec.clips;
  }

  const closing: SceneSpec[] = [];
  for (const spec of script.closing) {
    if (budget - spec.clips < 1) break;
    closing.push(spec);
    budget -= spec.clips;
  }

  const body: SceneSpec[] = [];
  if (script.body.length > 0) {
    for (let index = 0; budget > 0; index++) {
      const spec = script.body[index % script.body.length]!;
      // A trailing scene can be short — a four-up grid with two clips left
      // shows two, rather than the caller padding with a repeated photo.
      const clips = Math.min(spec.clips, budget);
      body.push({ ...spec, clips });
      budget -= clips;
    }
  } else if (budget > 0) {
    body.push({ clips: budget, beats: 4, layout: "full", motion: "push-in", transition: "fade" });
  }

  return [...opening, ...body, ...closing];
}

/** Walks the resolved specs and hands each one its slice of the clips. */
export function attachClips<T>(specs: SceneSpec[], clips: T[]): { spec: SceneSpec; clips: T[] }[] {
  let cursor = 0;
  return specs.map((spec) => {
    const slice = clips.slice(cursor, cursor + spec.clips);
    cursor += spec.clips;
    return { spec, clips: slice };
  });
}

/**
 * The one place reel length is computed.
 *
 * Both sides must agree exactly: the API stores totalFrames up front to drive
 * the progress bar, and calculateMetadata sizes the actual render. If they
 * disagree the bar either stalls short of the end or claims to finish early,
 * so this is deliberately a single pure function imported by both rather than
 * two implementations that look the same today.
 *
 * TransitionSeries overlaps neighbours, so the total is the sum of the scenes
 * minus the sum of the overlaps — which now varies per scene, because scenes
 * no longer share one length or one transition.
 */
export function computeReelTiming(
  template: ReelTemplateMeta,
  clipCount: number,
  trackId: string | null,
): ReelTiming {
  const specs = resolveSceneScript(template.script, clipCount);
  const bpm = findReelTrack(trackId)?.bpm ?? template.fallbackBpm;

  // frames per beat = fps * (60 / bpm)
  const framesPerBeat = (template.fps * 60) / bpm;

  const scenes: ResolvedScene<number>[] = [];
  let totalFrames = 0;

  specs.forEach((spec, index) => {
    const frames = Math.max(2, Math.round(framesPerBeat * spec.beats));

    // A transition cannot be longer than either scene it joins, or
    // TransitionSeries produces a negative-length segment. Fast scenes at high
    // BPM can be shorter than the template's nominal transition, so clamp
    // against both neighbours rather than trusting the constant.
    const previous = scenes[index - 1];
    const wanted = spec.transitionFrames ?? template.transitionFrames;
    const overlap =
      index === 0 || spec.transition === "cut"
        ? 0
        : Math.max(0, Math.min(wanted, frames - 1, previous!.frames - 1));

    scenes.push({ spec, clips: [], frames, overlap });
    totalFrames += frames - overlap;
  });

  return { scenes, totalFrames: Math.max(2, totalFrames) };
}

/** Convenience for callers that have the clips rather than a count. */
export function sceneCountForClips(template: ReelTemplateMeta, clips: ReelClip[]): number {
  return computeReelTiming(template, clips.length, null).scenes.length;
}
