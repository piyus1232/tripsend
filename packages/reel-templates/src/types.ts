/**
 * The contract between TripSend and every reel template.
 *
 * Deliberately dependency-free: the API imports this to validate a request and
 * to compute a render's frame count, and it must not drag React or Remotion
 * into a Bun server process to do that.
 */

/** One photo or video in a reel, already resolved to something Chrome can load. */
export interface ReelClip {
  /** Presigned R2 URL. */
  url: string;
  /** Display dimensions with rotation already applied, straight from trip_media. */
  width: number | null;
  height: number | null;
  /** 0, 90, 180 or 270. Normalised by the media pipeline. */
  rotation: number;
  /** null for a photo. */
  durationMs: number | null;
  mimeType: string;
}

/**
 * Every template takes exactly these props. Templates differ in how they
 * animate the clips, never in what they are handed — otherwise the render
 * worker needs per-template branching, which is the thing this avoids.
 */
export type ReelProps = {
  title: string;
  clips: ReelClip[];
  /** Registry id; null renders silent. The template resolves it to a file. */
  trackId: string | null;
};

/**
 * A music bed, bundled with this package rather than fetched at render time.
 *
 * Fetching audio from R2 during a render means a network round trip inside
 * headless Chrome — the same path that already cost a 28s timeout and a CORS
 * fallback for video. Tracks are a small curated set, not user content, so
 * shipping them in the bundle is both faster and deterministic.
 */
export interface ReelTrack {
  id: string;
  name: string;
  /** Path under the package's public/ directory. */
  file: string;
  /** Drives slot length, so cuts land on the beat. */
  bpm: number;
  durationSec: number;
}

/**
 * Whether a transition is drawn by the DOM compositor or a WebGL shader.
 *
 * Render boxes have no GPU, so a shader transition falls back to software
 * rasterisation. This is a cost a template opts into, never an accident.
 */
export type TransitionBackend = "dom" | "gpu";

/**
 * How one scene arranges the clips it was given.
 *
 * Layouts are the compositional vocabulary: templates pick a layout and a
 * pace, rather than each hardcoding its own positioning.
 */
export type SceneLayout =
  | "full"
  | "card"
  | "polaroid"
  | "grid"
  | "split"
  | "panorama"
  | "curtain"
  | "cards"
  | "memory";

/**
 * How the clips inside a scene move.
 *
 * A string rather than numbers so a scene script stays plain data that the API
 * can read without pulling in React. reel-template.tsx resolves each kind to
 * the actual interpolation.
 */
export type MotionKind =
  | "hold"
  | "push-in"
  | "pull-out"
  | "drift"
  | "punch"
  | "slow-push";

/**
 * How a scene arrives from the one before it.
 *
 * "cut" is a real choice, not an absence of one: a hard cut on the beat is
 * what separates a reel from a slideshow, and every scene having a transition
 * is the thing that makes a template read as automated.
 */
export type TransitionKind =
  | "cut"
  | "fade"
  | "slide-left"
  | "slide-right"
  | "slide-up"
  | "wipe-up"
  | "wipe-left"
  | "whip-pan";

/**
 * One beat of choreography: how many clips, for how long, arranged how, moving
 * how, arriving how.
 *
 * This is the unit that was missing. Previously a template had one of each of
 * these for all of its scenes, so every scene was the same length, held the
 * same number of photos and moved the same way — which is a slideshow with a
 * skin, however it is styled.
 */
export interface SceneSpec {
  /** Clips shown simultaneously. 1 is a single shot; higher is a collage. */
  clips: number;
  /** Musical beats held for, so length follows the track's tempo. */
  beats: number;
  layout: SceneLayout;
  motion: MotionKind;
  /** How this scene arrives. Ignored on the first scene of a reel. */
  transition: TransitionKind;
  /** Overlap with the previous scene, in frames. Ignored when kind is "cut". */
  transitionFrames?: number;
}

/**
 * A template's choreography, fitted to however many clips the user picked.
 *
 * Three parts rather than one list, because a reel has a shape: something to
 * establish with, a rhythm to spend the bulk of the clips in, and something to
 * land on. `opening` and `closing` play at most once; `body` cycles to absorb
 * whatever is left. That gives an arc at any clip count, which is exactly what
 * hand-authored per-photo-count templates buy — without binding a template to
 * one exact count and leaving gaps where the user picked an unsupported
 * number.
 */
export interface ReelScript {
  opening: SceneSpec[];
  body: SceneSpec[];
  closing: SceneSpec[];
}

export interface ReelTemplateMeta {
  id: string;
  name: string;
  description: string;
  /** How many clips the template is designed around. */
  minClips: number;
  maxClips: number;
  fps: number;
  width: number;
  height: number;
  /** The choreography. Fitted to the real clip count by resolveSceneScript. */
  script: ReelScript;
  /** Default overlap for a scene that does not name its own, in frames. */
  transitionFrames: number;
  /** Cheapest backend this template needs; "gpu" costs render time. */
  backend: TransitionBackend;
  /** Used when no track is chosen, so a silent reel still has sane pacing. */
  fallbackBpm: number;
}

export function isVideoClip(clip: ReelClip): boolean {
  return clip.mimeType.startsWith("video/");
}
