import { Video } from "@remotion/media";
import { AbsoluteFill, Img, interpolate, useCurrentFrame } from "remotion";
import { Media, type ClipMotion } from "./templates/shared";
import { isVideoClip, type ReelClip } from "./types";

/**
 * The photo scaled up, blurred and darkened, sitting behind a smaller framed
 * copy of itself.
 *
 * This is the move that reads as "designed" rather than "full screen photo":
 * it fills the vertical frame without cropping a landscape shot to death, and
 * it colour-matches the surround to the subject for free.
 */
export function Backdrop({ clip }: { clip: ReelClip }) {
  const style = {
    width: "100%",
    height: "100%",
    objectFit: "cover",
    imageOrientation: "from-image",
    // Scaled past the frame so the blur has no visible soft edge.
    transform: "scale(1.35)",
    filter: "blur(44px) saturate(1.3) brightness(0.45)",
  } as const;

  return (
    <AbsoluteFill style={{ overflow: "hidden", background: "#090d18" }}>
      {isVideoClip(clip) ? (
        // Must branch: <Img> on an mp4 throws "The source image cannot be
        // decoded" and fails the whole render, which is what happened the
        // first time a reel selection included a video.
        <Video src={clip.url} volume={0} objectFit="cover" style={style} />
      ) : (
        <Img src={clip.url} style={style} />
      )}
    </AbsoluteFill>
  );
}

export interface FrameStyle {
  /** Border thickness in px; 0 for a borderless card. */
  border: number;
  borderColor: string;
  radius: number;
  /** Degrees of tilt, alternated by index so stacked cards do not look parallel. */
  tilt: number;
  /** Fraction of frame width the card occupies. */
  widthRatio: number;
  /** Fraction of frame height. */
  heightRatio: number;
}

export const POLAROID: FrameStyle = {
  border: 18,
  borderColor: "#f7f5ef",
  radius: 8,
  tilt: 2.2,
  widthRatio: 0.82,
  heightRatio: 0.56,
};

export const CARD: FrameStyle = {
  border: 0,
  borderColor: "transparent",
  radius: 28,
  tilt: 0,
  widthRatio: 0.86,
  heightRatio: 0.62,
};

/**
 * A photo presented as an object on the canvas rather than as the canvas.
 *
 * Entrance is a settle rather than a fade: the card arrives slightly over-
 * rotated and over-scaled and relaxes into place, which is what makes it feel
 * placed by a designer instead of cross-faded by a slideshow.
 */
export function FramedPhoto({
  clip,
  slotFrames,
  motion,
  frame: frameStyle,
  index = 0,
}: {
  clip: ReelClip;
  slotFrames: number;
  motion: ClipMotion;
  frame: FrameStyle;
  index?: number;
}) {
  const frame = useCurrentFrame();

  const settle = interpolate(frame, [0, 16], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const direction = index % 2 === 0 ? 1 : -1;
  const tilt = frameStyle.tilt * direction * (1 + (1 - settle) * 1.6);
  const scale = interpolate(settle, [0, 1], [0.9, 1]);
  const opacity = interpolate(frame, [0, 10], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
      <div
        style={{
          width: `${frameStyle.widthRatio * 100}%`,
          height: `${frameStyle.heightRatio * 100}%`,
          background: frameStyle.borderColor,
          padding: frameStyle.border,
          borderRadius: frameStyle.radius + frameStyle.border,
          boxShadow: "0 30px 70px rgba(0,0,0,.55)",
          opacity,
          transform: `rotate(${tilt}deg) scale(${scale})`,
        }}
      >
        <div
          style={{
            width: "100%",
            height: "100%",
            overflow: "hidden",
            borderRadius: frameStyle.radius,
          }}
        >
          <Media clip={clip} slotFrames={slotFrames} motion={motion} />
        </div>
      </div>
    </AbsoluteFill>
  );
}

/**
 * A colour wash over the whole frame.
 *
 * Small, but it is most of why a set of unrelated holiday photos reads as one
 * piece: without a shared grade each shot carries its own white balance and
 * the reel looks like a camera roll.
 */
export function Grade({ tint = "rgba(255,138,76,.10)" }: { tint?: string }) {
  return (
    <AbsoluteFill
      style={{ background: tint, mixBlendMode: "soft-light", pointerEvents: "none" }}
    />
  );
}

/**
 * Title where each word arrives on its own, a couple of frames apart.
 *
 * A single block of text fading in is the default everywhere and reads as a
 * caption. Staggering the words is cheap and is what makes it read as
 * typography that was animated on purpose.
 */
export function KineticTitle({
  text,
  fontFamily,
  size = 76,
  bottom = 150,
}: {
  text: string;
  fontFamily: string;
  size?: number;
  bottom?: number;
}) {
  const frame = useCurrentFrame();
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute",
          bottom,
          left: 64,
          right: 64,
          display: "flex",
          flexWrap: "wrap",
          gap: "0 18px",
        }}
      >
        {words.map((word, index) => {
          const start = 6 + index * 5;
          const opacity = interpolate(frame, [start, start + 10], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          });
          const lift = interpolate(frame, [start, start + 14], [34, 0], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          });
          return (
            <span
              key={`${word}-${index}`}
              style={{
                color: "white",
                font: `bold ${size}px ${fontFamily}`,
                letterSpacing: "-0.02em",
                textShadow: "0 4px 24px rgba(0,0,0,.6)",
                opacity,
                transform: `translateY(${lift}px)`,
              }}
            >
              {word}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
}
