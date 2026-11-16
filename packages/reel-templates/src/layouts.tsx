import {
  AbsoluteFill,
  Easing,
  Sequence,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Backdrop, CARD, FramedPhoto, POLAROID } from "./decor";
import { Media, type ClipMotion } from "./templates/shared";
import type { ReelClip, SceneLayout } from "./types";

export interface LayoutProps {
  clips: ReelClip[];
  slotFrames: number;
  motion: ClipMotion;
}

/** Gap between collage cells, in px at 1080 wide. */
const GUTTER = 10;

/**
 * Cells land one after another rather than together.
 *
 * Simultaneous entrances read as a single block appearing, which is the thing
 * that makes a collage look like a static template. Staggering by a few frames
 * is most of what sells it as composed.
 */
function cellDelay(index: number): number {
  return index * 4;
}

function useCellEntrance(index: number): { opacity: number; scale: number } {
  const frame = useCurrentFrame();
  const start = cellDelay(index);
  const opacity = interpolate(frame, [start, start + 8], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const scale = interpolate(frame, [start, start + 12], [0.88, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return { opacity, scale };
}

function Cell({
  clip,
  index,
  slotFrames,
  motion,
  style,
}: {
  clip: ReelClip;
  index: number;
  slotFrames: number;
  motion: ClipMotion;
  style: React.CSSProperties;
}) {
  const { opacity, scale } = useCellEntrance(index);
  return (
    <div
      style={{
        position: "absolute",
        overflow: "hidden",
        borderRadius: 18,
        opacity,
        transform: `scale(${scale})`,
        ...style,
      }}
    >
      <Media clip={clip} slotFrames={slotFrames} motion={motion} />
    </div>
  );
}

function FullLayout({ clips, slotFrames, motion }: LayoutProps) {
  const clip = clips[0];
  if (!clip) return null;
  return <Media clip={clip} slotFrames={slotFrames} motion={motion} />;
}

/**
 * Up to four clips in a 2x2. A short scene degrades gracefully: three clips
 * give one full-width cell on top, two give a horizontal split, one fills.
 */
function GridLayout({ clips, slotFrames, motion }: LayoutProps) {
  const { width, height } = useVideoConfig();
  const count = Math.min(clips.length, 4);
  if (count === 0) return null;
  if (count === 1)
    return <FullLayout clips={clips} slotFrames={slotFrames} motion={motion} />;

  const halfW = (width - GUTTER) / 2;
  const halfH = (height - GUTTER) / 2;

  const boxes: React.CSSProperties[] =
    count === 2
      ? [
          { left: 0, top: 0, width, height: halfH },
          { left: 0, top: halfH + GUTTER, width, height: halfH },
        ]
      : count === 3
        ? [
            { left: 0, top: 0, width, height: halfH },
            { left: 0, top: halfH + GUTTER, width: halfW, height: halfH },
            {
              left: halfW + GUTTER,
              top: halfH + GUTTER,
              width: halfW,
              height: halfH,
            },
          ]
        : [
            { left: 0, top: 0, width: halfW, height: halfH },
            { left: halfW + GUTTER, top: 0, width: halfW, height: halfH },
            { left: 0, top: halfH + GUTTER, width: halfW, height: halfH },
            {
              left: halfW + GUTTER,
              top: halfH + GUTTER,
              width: halfW,
              height: halfH,
            },
          ];

  return (
    <AbsoluteFill style={{ padding: GUTTER }}>
      {clips.slice(0, count).map((clip, index) => (
        <Cell
          key={index}
          clip={clip}
          index={index}
          slotFrames={slotFrames}
          motion={motion}
          style={boxes[index]!}
        />
      ))}
    </AbsoluteFill>
  );
}

/** Two clips stacked, panning in opposite directions so the frame has motion. */
function SplitLayout({ clips, slotFrames, motion }: LayoutProps) {
  const { width, height } = useVideoConfig();
  const count = Math.min(clips.length, 2);
  if (count === 0) return null;
  if (count === 1)
    return <FullLayout clips={clips} slotFrames={slotFrames} motion={motion} />;

  const halfH = (height - GUTTER) / 2;
  return (
    <AbsoluteFill>
      {clips.slice(0, 2).map((clip, index) => (
        <Cell
          key={index}
          clip={clip}
          index={index}
          slotFrames={slotFrames}
          motion={{
            ...motion,
            // Opposing drift reads as a deliberate composition rather than two
            // unrelated shots that happen to share a frame.
            panX: index === 0 ? 40 : -40,
          }}
          style={{
            left: 0,
            top: index === 0 ? 0 : halfH + GUTTER,
            width,
            height: halfH,
            borderRadius: 0,
          }}
        />
      ))}
    </AbsoluteFill>
  );
}

/**
 * Clips laid side by side on a canvas wider than the frame, with the camera
 * travelling across it. This is the carousel-style move: one continuous
 * sweep rather than a sequence of cuts.
 */
function PanoramaLayout({ clips, slotFrames, motion }: LayoutProps) {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const count = clips.length;
  if (count === 0) return null;
  if (count === 1)
    return <FullLayout clips={clips} slotFrames={slotFrames} motion={motion} />;

  // Each panel is slightly narrower than the frame so neighbours are always
  // partly visible — without that overlap it reads as a hard cut on a timer.
  const panelWidth = width * 0.82;
  const travel = panelWidth * (count - 1);
  const offset = interpolate(frame, [0, slotFrames], [0, -travel], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          left: (width - panelWidth) / 2,
          top: 0,
          width: panelWidth * count,
          height,
          transform: `translateX(${offset}px)`,
        }}
      >
        {clips.map((clip, index) => (
          <div
            key={index}
            style={{
              position: "absolute",
              left: index * panelWidth,
              top: 0,
              width: panelWidth,
              height,
              overflow: "hidden",
              borderRadius: 18,
            }}
          >
            <Media
              clip={clip}
              slotFrames={slotFrames}
              motion={{ zoomFrom: 1.04, zoomTo: 1.04 }}
            />
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
}

/**
 * A photo presented as an object: blurred copy of itself behind, framed card
 * in front. This is the difference between "a photo on screen" and "a photo
 * placed in a composition", and it is what social templates almost all do.
 *
 * It also solves a practical problem — a landscape holiday photo in a 9:16
 * frame either crops to nothing or letterboxes. Here the crop fills the
 * backdrop and the uncropped shot sits on top.
 */
function CardLayout({ clips, slotFrames, motion }: LayoutProps) {
  const clip = clips[0];
  if (!clip) return null;
  return (
    <AbsoluteFill>
      <Backdrop clip={clip} />
      <FramedPhoto
        clip={clip}
        slotFrames={slotFrames}
        motion={motion}
        frame={CARD}
      />
    </AbsoluteFill>
  );
}

/** Same idea with a white border and a tilt, for a scrapbook feel. */
function PolaroidLayout({ clips, slotFrames, motion }: LayoutProps) {
  const clip = clips[0];
  if (!clip) return null;
  return (
    <AbsoluteFill>
      <Backdrop clip={clip} />
      <FramedPhoto
        clip={clip}
        slotFrames={slotFrames}
        motion={motion}
        frame={POLAROID}
      />
    </AbsoluteFill>
  );
}

/**
 * A curtain parts to reveal the opening shot.
 *
 * Worth two panels rather than a fade: a fade says "a photo appeared", a
 * curtain says "something is starting", which is the whole job of an opening
 * scene. The photo is contained over a blurred copy of itself so the reveal
 * uncovers the entire frame rather than a crop of it.
 */
function CurtainLayout({ clips, slotFrames, motion }: LayoutProps) {
  const frame = useCurrentFrame();
  const { width } = useVideoConfig();
  const clip = clips[0];
  if (!clip) return null;

  // Opens over the first ~1.3s and then stays open, independent of scene
  // length — a curtain still moving through a six-second hold is just a wipe.
  const open = interpolate(frame, [0, 38], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const travel = (width / 2) * open;

  const panel: React.CSSProperties = {
    position: "absolute",
    top: 0,
    width: "50%",
    height: "100%",
    zIndex: 10,
  };

  return (
    <AbsoluteFill>
      <Backdrop clip={clip} />
      <Media
        clip={clip}
        slotFrames={slotFrames}
        motion={motion}
        fit="contain"
      />
      <div
        style={{
          ...panel,
          left: -travel,
          background: "linear-gradient(to right,#020202,#191919)",
        }}
      />
      <div
        style={{
          ...panel,
          right: -travel,
          background: "linear-gradient(to left,#020202,#191919)",
        }}
      />
      <AbsoluteFill
        style={{
          background: "linear-gradient(to top,rgba(0,0,0,.7),transparent 60%)",
        }}
      />
    </AbsoluteFill>
  );
}

/**
 * Cards fly in from alternating sides and settle into a stack.
 *
 * The travel is the point. Our other multi-clip layouts fade their cells in
 * where they already are, which reads as a grid being populated; arriving from
 * off-frame reads as someone dealing photos onto a table.
 */
function CardsLayout({ clips, slotFrames, motion }: LayoutProps) {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const count = Math.min(clips.length, 4);
  if (count === 0) return null;
  if (count === 1)
    return <CardLayout clips={clips} slotFrames={slotFrames} motion={motion} />;

  const cardWidth = width * 0.56;
  const cardHeight = cardWidth * 1.2;
  // Spread the stack down the frame, leaving a margin top and bottom.
  const span = Math.max(0, height - cardHeight - 240);
  const step = span / (count - 1);

  // Entrance is sized from the scene rather than fixed frames, so a longer
  // hold means a longer glide instead of the same quick dart followed by dead
  // air. Everything is on screen by settleBy, leaving the tail of the scene
  // for the stack to simply sit there.
  const settleBy = slotFrames * 0.88;
  const stagger = Math.max(4, Math.round(slotFrames * 0.13));
  const travel = Math.max(14, Math.round(settleBy - (count - 1) * stagger));

  return (
    <AbsoluteFill>
      <Backdrop clip={clips[0]!} />
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(to bottom,rgba(0,0,0,.1),rgba(0,0,0,.4))",
        }}
      />
      {clips.slice(0, count).map((clip, index) => {
        const fromLeft = index % 2 === 0;
        // Staggered so the cards land one after another; all of them arriving
        // together is just a collage appearing.
        const start = index * stagger;
        const progress = interpolate(frame, [start, start + travel], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
          // Decelerating, so the card carries speed in and eases to a stop
          // rather than sliding at a constant rate and halting.
          easing: Easing.out(Easing.cubic),
        });
        const offscreen = fromLeft ? -cardWidth - 120 : width + 120;
        const resting = (width - cardWidth) / 2 + (fromLeft ? -40 : 40);
        const left = interpolate(progress, [0, 1], [offscreen, resting]);
        // Rotation settles rather than snapping, so the card has weight.
        const tilt = interpolate(
          progress,
          [0, 1],
          [fromLeft ? -14 : 12, fromLeft ? -6 : 4],
        );

        return (
          <div
            key={index}
            style={{
              position: "absolute",
              left,
              top: 120 + index * step,
              width: cardWidth,
              height: cardHeight,
              padding: 14,
              boxSizing: "border-box",
              background: "#f7f5ef",
              borderRadius: 22,
              boxShadow: "0 25px 70px rgba(0,0,0,.45)",
              transform: `rotate(${tilt}deg)`,
              zIndex: 3 + index,
            }}
          >
            <div
              style={{
                width: "100%",
                height: "100%",
                overflow: "hidden",
                borderRadius: 12,
              }}
            >
              <Media
                clip={clip}
                slotFrames={slotFrames}
                motion={{ zoomFrom: 1.02, zoomTo: 1.06 }}
              />
            </div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
}

/**
 * Clips shown one at a time inside a single scene, each rising into place.
 *
 * The only layout whose clips are sequential rather than simultaneous. That
 * matters for pacing: it gives a run of photos its own internal rhythm without
 * spending a scene transition on each one, which is how a reel fits a dozen
 * photos into fifteen seconds without cutting on every beat.
 */
function MemoryLayout({ clips, slotFrames, motion }: LayoutProps) {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const count = clips.length;
  if (count === 0) return null;

  const each = Math.max(2, Math.floor(slotFrames / count));
  // Clamped so the last frames of the scene still resolve to the final clip
  // rather than running off the end of the array.
  const index = Math.min(count - 1, Math.floor(frame / each));
  const local = frame - index * each;
  const clip = clips[index]!;

  // Two interpolations rather than one four-point range: a short slice makes
  // the midpoints collide, and interpolate rejects a non-monotonic range.
  const fade = Math.min(8, Math.floor((each - 1) / 2));
  const fadeIn = interpolate(local, [0, Math.max(1, fade)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  // The final card holds to the end of the scene, so the transition out has
  // something to dissolve from rather than fading to the backdrop first.
  const fadeOut =
    index === count - 1
      ? 1
      : interpolate(local, [each - Math.max(1, fade), each], [1, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });
  const opacity = fade < 1 ? 1 : fadeIn * fadeOut;
  const scale = interpolate(local, [0, each], [0.88, 1.02], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const lift = interpolate(local, [0, each], [50, -20], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const tilt = index % 2 === 0 ? -4 : 4;

  return (
    // Shifts the time context to this clip's slice. Without it Media and the
    // backdrop Video still see the scene's frame number, so the second card
    // onwards opens with its zoom already clamped at the end and a video starts
    // seconds into its source.
    <Sequence from={index * each} durationInFrames={each} layout="none">
      <AbsoluteFill>
        <Backdrop clip={clip} />
        <AbsoluteFill style={{ background: "rgba(0,0,0,.25)" }} />
        <AbsoluteFill
          style={{ alignItems: "center", justifyContent: "center" }}
        >
          <div
            style={{
              width: width * 0.75,
              height: height * 0.55,
              padding: 14,
              boxSizing: "border-box",
              background: "#f7f5ef",
              borderRadius: 22,
              boxShadow: "0 25px 70px rgba(0,0,0,.45)",
              opacity,
              transform: `translateY(${lift}px) scale(${scale}) rotate(${tilt}deg)`,
            }}
          >
            <div
              style={{
                width: "100%",
                height: "100%",
                overflow: "hidden",
                borderRadius: 12,
              }}
            >
              {/* Sized to its own slice, not the scene, or the zoom would barely move. */}
              <Media clip={clip} slotFrames={each} motion={motion} />
            </div>
          </div>
        </AbsoluteFill>
      </AbsoluteFill>
    </Sequence>
  );
}

const LAYOUTS: Record<SceneLayout, (props: LayoutProps) => React.ReactNode> = {
  full: FullLayout,
  card: CardLayout,
  grid: GridLayout,
  split: SplitLayout,
  panorama: PanoramaLayout,
  polaroid: PolaroidLayout,
  curtain: CurtainLayout,
  cards: CardsLayout,
  memory: MemoryLayout,
};

export function Scene({
  layout,
  ...props
}: LayoutProps & { layout: SceneLayout }) {
  const Layout = LAYOUTS[layout];
  return (
    <AbsoluteFill style={{ background: "#090d18" }}>
      <Layout {...props} />
    </AbsoluteFill>
  );
}
