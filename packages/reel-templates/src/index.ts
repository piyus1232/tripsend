/**
 * Server-safe surface: types, registries and timing only.
 *
 * The compositions live behind "./entry" so that importing this from the API
 * never pulls React or Remotion into a Bun server process.
 */
export {
  attachClips,
  computeReelTiming,
  resolveSceneScript,
  type ReelTiming,
  type ResolvedScene,
} from "./duration";
export {
  REEL_TEMPLATES,
  REEL_TEMPLATE_IDS,
  getReelTemplate,
  isReelTemplateId,
  type ReelTemplateId,
} from "./registry";
export {
  REEL_TRACKS,
  REEL_TRACK_IDS,
  findReelTrack,
  getReelTrack,
  isReelTrackId,
  type ReelTrackId,
} from "./tracks";
export {
  isVideoClip,
  type ReelClip,
  type ReelProps,
  type ReelTemplateMeta,
  type ReelTrack,
  type SceneLayout,
  type SceneSpec,
  type ReelScript,
  type MotionKind,
  type TransitionKind,
  type TransitionBackend,
} from "./types";
