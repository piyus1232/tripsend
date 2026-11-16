import type {
  TransitionPresentation,
  TransitionPresentationComponentProps,
} from "@remotion/transitions";
import { useId } from "react";
import { AbsoluteFill } from "remotion";

type WhipPanProps = {
  /** Peak blur in px along the pan axis, at the midpoint of the move. */
  strength: number;
};

/**
 * A fast horizontal pan with directional motion blur, the way an editor whips
 * the camera between two shots.
 *
 * Not available in @remotion/transitions, and worth hand-rolling: it is the
 * one transition that reads as "edited" rather than "dissolved", and the
 * shipped alternatives that come close (zoom-blur, blur-slide) are WebGL and
 * would drop the render box into software rasterisation.
 *
 * The blur is an SVG filter rather than CSS `blur()` because CSS has no
 * directional blur — a uniform blur on a horizontal move reads as out of
 * focus, not as speed.
 */
const WhipPanPresentation = ({
  children,
  presentationProgress,
  presentationDirection,
  passedProps: { strength },
}: TransitionPresentationComponentProps<WhipPanProps>) => {
  // Unique per instance so two whip pans in one reel do not share a filter.
  // useId is derived from tree position, so it stays stable across a retry.
  const rawId = useId();
  const filterId = `whip${rawId.replace(/[^a-zA-Z0-9]/g, "")}`;

  // Blur peaks mid-move and is gone at both ends, so the held frames either
  // side of the transition stay sharp.
  const bell = Math.sin(presentationProgress * Math.PI);
  const blur = bell * strength;

  const offset =
    presentationDirection === "exiting"
      ? -presentationProgress * 100
      : 100 - presentationProgress * 100;

  return (
    <AbsoluteFill>
      <svg width={0} height={0} style={{ position: "absolute" }}>
        <defs>
          <filter id={filterId} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation={`${blur} 0`} />
          </filter>
        </defs>
      </svg>
      <AbsoluteFill
        style={{
          transform: `translateX(${offset}%)`,
          filter: blur > 0.3 ? `url(#${filterId})` : undefined,
        }}
      >
        {children}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export const whipPan = (
  { strength = 22 }: Partial<WhipPanProps> = {},
): TransitionPresentation<WhipPanProps> => ({
  component: WhipPanPresentation,
  props: { strength },
});
