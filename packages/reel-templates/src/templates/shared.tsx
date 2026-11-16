import { Audio, Video } from "@remotion/media";
import { useEffect } from "react";
import {
  AbsoluteFill,
  Img,
  cancelRender,
  continueRender,
  delayRender,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { findReelTrack } from "../tracks";
import { isVideoClip, type ReelClip } from "../types";

export const FONT_FAMILY = "TripReelSans";

/**
 * Music is the only audio in a reel, so it sits near the track level rather
 * than ducked under anything. Combined with loudness-normalised tracks this
 * lands around -16dB mean, which is roughly what social platforms expect.
 */
const MUSIC_VOLUME = 0.85;

export const fontFace = `@font-face { font-family: ${FONT_FAMILY}; src: url('${staticFile(
  "fonts/DejaVuSans-Bold.ttf",
)}') format('truetype'); font-weight: 700; }`;

/**
 * Fails the render rather than silently substituting a system font, which
 * would change text metrics between a laptop and the Debian render box.
 */
export function useBundledFont(): void {
  useEffect(() => {
    const handle = delayRender(`Load bundled ${FONT_FAMILY} Bold`);
    document.fonts
      .load(`700 64px ${FONT_FAMILY}`)
      .then((faces) => {
        if (!faces.some((face) => face.family === FONT_FAMILY && face.status === "loaded")) {
          cancelRender(new Error(`Bundled ${FONT_FAMILY} Bold did not load`));
          return;
        }
        continueRender(handle);
      })
      .catch(cancelRender);
  }, []);
}

/**
 * The music bed, trimmed to the reel and faded out at the end.
 *
 * Served from the bundle rather than fetched, so there is no network request
 * inside Chrome and no signed URL that can expire mid-render.
 */
export function ReelAudio({ trackId }: { trackId: string | null }) {
  const { durationInFrames, fps } = useVideoConfig();
  const track = findReelTrack(trackId);
  if (!track) return null;

  const fadeFrames = Math.min(fps, Math.floor(durationInFrames / 4));

  return (
    <Audio
      src={staticFile(track.file)}
      trimAfter={durationInFrames}
      volume={(frame) =>
        interpolate(frame, [durationInFrames - fadeFrames, durationInFrames], [MUSIC_VOLUME, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      }
    />
  );
}

export interface ClipMotion {
  /** Scale at the start and end of the scene. */
  zoomFrom: number;
  zoomTo: number;
  /** Extra scale applied as a quick hit at the start, for beat-driven looks. */
  punchFrames?: number;
  punchScale?: number;
  /** Horizontal drift in px across the scene. Layouts use it to oppose cells. */
  panX?: number;
}

/**
 * One photo or video, filling whatever box its parent gives it.
 *
 * Deliberately has no gradient, caption or background: layouts compose those,
 * and a collage cell must not carry a full-frame scrim.
 */
export function Media({
  clip,
  slotFrames,
  motion,
  fit = "cover",
}: {
  clip: ReelClip;
  slotFrames: number;
  motion: ClipMotion;
  /** "contain" shows the whole photo, for layouts that put a backdrop behind it. */
  fit?: "cover" | "contain";
}) {
  const frame = useCurrentFrame();

  const base = interpolate(frame, [0, slotFrames], [motion.zoomFrom, motion.zoomTo], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // A short overshoot on the first frames reads as hitting the beat. Separate
  // from the slow zoom so the two compose instead of fighting.
  const punch =
    motion.punchFrames && motion.punchScale
      ? interpolate(frame, [0, motion.punchFrames], [motion.punchScale, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      : 1;

  const panX = motion.panX
    ? interpolate(frame, [0, slotFrames], [0, motion.panX], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      })
    : 0;

  // Rotation is left to the browser: Chrome applies EXIF orientation to <img>
  // and the container rotation matrix to video. trip_media.rotation is stored
  // for layout decisions, not re-applied here, which would double-rotate.
  const mediaStyle = {
    width: "100%",
    height: "100%",
    objectFit: fit,
    imageOrientation: "from-image",
    transform: `translateX(${panX}px) scale(${base * punch})`,
  } as const;

  return isVideoClip(clip) ? (
    <Video src={clip.url} volume={0} objectFit={fit} style={mediaStyle} />
  ) : (
    <Img src={clip.url} style={mediaStyle} />
  );
}

/**
 * Title card overlay.
 *
 * Rises and fades in rather than cutting. Only shown on the opening scene —
 * repeating it on every scene is the tell of a template that has nothing else
 * to say.
 *
 * Two treatments, because one does not fit both: a full-bleed shot can carry a
 * bottom scrim, but over a grid that same scrim darkens two cells and the text
 * lands on an arbitrary photo. Composed layouts get a contained chip instead.
 */
export function SceneTitle({ text, variant = "scrim" }: { text: string; variant?: "scrim" | "chip" }) {
  const frame = useCurrentFrame();
  if (!text) return null;

  const opacity = interpolate(frame, [4, 18], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const lift = interpolate(frame, [4, 22], [28, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  if (variant === "chip") {
    return (
      <AbsoluteFill style={{ pointerEvents: "none" }}>
        <div
          style={{
            position: "absolute",
            bottom: 70,
            left: 40,
            padding: "14px 28px",
            borderRadius: 999,
            background: "rgba(9,13,24,.82)",
            color: "white",
            font: `bold 48px ${FONT_FAMILY}`,
            opacity,
            transform: `translateY(${lift}px)`,
          }}
        >
          {text}
        </div>
      </AbsoluteFill>
    );
  }

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <AbsoluteFill
        style={{
          background: "linear-gradient(transparent 58%, rgba(0,0,0,.72))",
          opacity,
        }}
      />
      <div
        style={{
          position: "absolute",
          bottom: 180,
          left: 70,
          right: 70,
          color: "white",
          font: `bold 64px ${FONT_FAMILY}`,
          textShadow: "0 2px 14px rgba(0,0,0,.5)",
          opacity,
          transform: `translateY(${lift}px)`,
        }}
      >
        {text}
      </div>
    </AbsoluteFill>
  );
}
