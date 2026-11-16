import type { ReelTemplateMeta } from "./types";

/**
 * Template metadata, separate from the components so the API can validate a
 * request and size a render without importing React.
 *
 * Each template is a `script`: an ordered arc of scenes rather than one unit
 * repeated. `opening` and `closing` play at most once and `body` cycles to
 * absorb the rest, so a template has a shape — something to establish with, a
 * rhythm, something to land on — at any clip count between min and max.
 *
 * Scene lengths are in beats, so every number here is relative to the chosen
 * track's tempo. A scene at 2 beats is half the length of one at 4 whatever
 * the BPM, which is what keeps cuts landing on the music.
 *
 * `backend` records whether a template's transitions need WebGL. The render
 * box has no GPU, so a "gpu" template falls back to software rasterisation and
 * costs real render time — it is surfaced here so the choice is visible rather
 * than buried in a component.
 */
export const REEL_TEMPLATES = {
  cinematic: {
    id: "cinematic",
    name: "Cinematic",
    description: "A curtain opens, cards deal in, memories play out, one last frame.",
    minClips: 3,
    maxClips: 12,
    fps: 30,
    width: 1080,
    height: 1920,
    // Five distinct movements, the way a hand-cut reel is built: a curtain
    // reveal to open, cards dealt onto a backdrop, a run of memories playing
    // out inside one scene, a single held shot, then an ending that breathes
    // longer than anything before it.
    //
    // The memory scene is the one that earns its keep at high clip counts: it
    // absorbs three photos without spending three scene transitions on them.
    script: {
      opening: [
        { clips: 1, beats: 5, layout: "curtain", motion: "slow-push", transition: "fade" },
      ],
      body: [
        { clips: 3, beats: 5, layout: "cards", motion: "hold", transition: "fade" },
        { clips: 3, beats: 9, layout: "memory", motion: "push-in", transition: "fade" },
        { clips: 1, beats: 3, layout: "full", motion: "push-in", transition: "cut" },
      ],
      closing: [
        { clips: 1, beats: 9, layout: "card", motion: "slow-push", transition: "fade" },
      ],
    },
    transitionFrames: 14,
    backend: "dom",
    fallbackBpm: 100,
  },
  polaroid: {
    id: "polaroid",
    name: "Polaroid",
    description: "Prints dropped one by one, then a scrapbook page, then a last print.",
    minClips: 3,
    maxClips: 12,
    fps: 30,
    width: 1080,
    height: 1920,
    // Hard cuts between prints on purpose: a scrapbook is a stack of discrete
    // objects, and dissolving one print into the next destroys that reading.
    script: {
      opening: [
        { clips: 1, beats: 5, layout: "polaroid", motion: "slow-push", transition: "fade" },
      ],
      body: [
        { clips: 1, beats: 3, layout: "polaroid", motion: "hold", transition: "cut" },
        { clips: 1, beats: 3, layout: "polaroid", motion: "punch", transition: "cut" },
        { clips: 3, beats: 6, layout: "grid", motion: "hold", transition: "fade" },
      ],
      closing: [
        { clips: 1, beats: 8, layout: "polaroid", motion: "slow-push", transition: "fade" },
      ],
    },
    transitionFrames: 10,
    backend: "dom",
    fallbackBpm: 100,
  },
  fastcuts: {
    id: "fastcuts",
    name: "Fast cuts",
    description: "A shot a second, hard cuts, a whip pan to break it up.",
    minClips: 6,
    maxClips: 12,
    fps: 30,
    width: 1080,
    height: 1920,
    // Two beats a shot, about a second at 120 BPM. One beat was tried and is
    // too fast to read a holiday photo at all. Three short cuts then a longer
    // one on a whip pan gives the run a downbeat instead of a flat stream.
    script: {
      opening: [
        { clips: 1, beats: 3, layout: "full", motion: "punch", transition: "fade" },
      ],
      body: [
        { clips: 1, beats: 2, layout: "full", motion: "punch", transition: "cut" },
        { clips: 1, beats: 2, layout: "full", motion: "hold", transition: "cut" },
        { clips: 1, beats: 2, layout: "full", motion: "punch", transition: "cut" },
        { clips: 1, beats: 3, layout: "full", motion: "push-in", transition: "whip-pan" },
      ],
      closing: [
        { clips: 1, beats: 6, layout: "full", motion: "pull-out", transition: "fade" },
      ],
    },
    transitionFrames: 6,
    backend: "dom",
    fallbackBpm: 120,
  },
  punch: {
    id: "punch",
    name: "Punch",
    description: "Zoom hits on the beat, wipes and whip pans between them.",
    minClips: 4,
    maxClips: 12,
    fps: 30,
    width: 1080,
    height: 1920,
    script: {
      opening: [
        { clips: 1, beats: 4, layout: "full", motion: "punch", transition: "fade" },
      ],
      body: [
        { clips: 2, beats: 4, layout: "split", motion: "punch", transition: "wipe-up" },
        { clips: 1, beats: 3, layout: "full", motion: "punch", transition: "cut" },
        { clips: 1, beats: 3, layout: "card", motion: "push-in", transition: "whip-pan" },
      ],
      closing: [
        { clips: 1, beats: 8, layout: "full", motion: "slow-push", transition: "fade" },
      ],
    },
    transitionFrames: 8,
    backend: "dom",
    fallbackBpm: 120,
  },
  collage: {
    id: "collage",
    name: "Collage",
    description: "A single frame, then grids of four, broken up by paired shots.",
    minClips: 4,
    maxClips: 16,
    fps: 30,
    width: 1080,
    height: 1920,
    // A grid already has four things moving, so grid scenes get the longest
    // holds in the script — there is more to read in them.
    script: {
      opening: [
        { clips: 1, beats: 5, layout: "card", motion: "slow-push", transition: "fade" },
      ],
      body: [
        { clips: 4, beats: 8, layout: "grid", motion: "hold", transition: "fade" },
        { clips: 2, beats: 5, layout: "split", motion: "drift", transition: "slide-left" },
        { clips: 4, beats: 8, layout: "grid", motion: "push-in", transition: "fade" },
      ],
      closing: [
        { clips: 1, beats: 8, layout: "card", motion: "slow-push", transition: "fade" },
      ],
    },
    transitionFrames: 12,
    backend: "dom",
    fallbackBpm: 110,
  },
  panorama: {
    id: "panorama",
    name: "Panorama",
    description: "The camera travels across three photos, pauses on one, travels again.",
    minClips: 3,
    maxClips: 15,
    fps: 30,
    width: 1080,
    height: 1920,
    // The travelling scenes are long because the move needs room; the single
    // between them is short, so the reel is not one unbroken slow drift.
    script: {
      opening: [
        { clips: 1, beats: 5, layout: "card", motion: "slow-push", transition: "fade" },
      ],
      body: [
        { clips: 3, beats: 9, layout: "panorama", motion: "hold", transition: "slide-left" },
        { clips: 1, beats: 3, layout: "full", motion: "push-in", transition: "cut" },
      ],
      closing: [
        { clips: 1, beats: 10, layout: "card", motion: "slow-push", transition: "fade" },
      ],
    },
    transitionFrames: 10,
    backend: "dom",
    fallbackBpm: 100,
  },
} as const satisfies Record<string, ReelTemplateMeta>;

export type ReelTemplateId = keyof typeof REEL_TEMPLATES;

export const REEL_TEMPLATE_IDS = Object.keys(REEL_TEMPLATES) as ReelTemplateId[];

export function isReelTemplateId(value: string): value is ReelTemplateId {
  return Object.hasOwn(REEL_TEMPLATES, value);
}

export function getReelTemplate(id: ReelTemplateId): ReelTemplateMeta {
  return REEL_TEMPLATES[id];
}
