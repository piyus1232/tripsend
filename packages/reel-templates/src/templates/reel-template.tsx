import { TransitionSeries, linearTiming, type TransitionPresentation } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { slide } from "@remotion/transitions/slide";
import { wipe } from "@remotion/transitions/wipe";
import { AbsoluteFill, Easing } from "remotion";
import { attachClips, computeReelTiming } from "../duration";
import { Scene } from "../layouts";
import { getReelTemplate, type ReelTemplateId } from "../registry";
import { whipPan } from "../transitions";
import type { MotionKind, ReelProps, SceneLayout, TransitionKind } from "../types";
import { Grade, KineticTitle } from "../decor";
import {
  FONT_FAMILY,
  ReelAudio,
  SceneTitle,
  fontFace,
  useBundledFont,
  type ClipMotion,
} from "./shared";

// fade()/slide()/wipe() each carry their own props type and are invariant, so
// they cannot share a record without widening. TransitionSeries only needs to
// render them, never to read their props, so widen once here rather than
// making every lookup generic over its presentation type.
type AnyPresentation = TransitionPresentation<Record<string, unknown>>;
const widen = (presentation: unknown) => presentation as AnyPresentation;

/**
 * A scene's named transition resolved to a real presentation.
 *
 * Built once at module scope, not per render: these are plain descriptors, and
 * rebuilding them every frame would churn props identity for no reason.
 *
 * "cut" has no entry — computeReelTiming gives it zero overlap, so no
 * TransitionSeries.Transition is emitted at all and the scenes butt up against
 * each other. That is the point; a cut is not a zero-length dissolve.
 */
const PRESENTATIONS: Record<Exclude<TransitionKind, "cut">, AnyPresentation> = {
  fade: widen(fade()),
  "slide-left": widen(slide({ direction: "from-right" })),
  "slide-right": widen(slide({ direction: "from-left" })),
  "slide-up": widen(slide({ direction: "from-bottom" })),
  "wipe-up": widen(wipe({ direction: "from-bottom" })),
  "wipe-left": widen(wipe({ direction: "from-right" })),
  "whip-pan": widen(whipPan()),
};

/**
 * Named motions resolved to interpolation ranges.
 *
 * Scripts name a feel rather than carrying numbers so the registry stays plain
 * data the API can read, and so retuning "punch" everywhere is one edit here.
 */
const MOTIONS: Record<MotionKind, ClipMotion> = {
  hold: { zoomFrom: 1.02, zoomTo: 1.02 },
  "push-in": { zoomFrom: 1, zoomTo: 1.08 },
  "slow-push": { zoomFrom: 1, zoomTo: 1.05 },
  "pull-out": { zoomFrom: 1.12, zoomTo: 1 },
  drift: { zoomFrom: 1.06, zoomTo: 1.06, panX: 40 },
  punch: { zoomFrom: 1.04, zoomTo: 1, punchFrames: 6, punchScale: 1.12 },
};

/** Slow scenes read mechanical on linear timing; fast cuts do not care. */
const EASING = Easing.inOut(Easing.ease);

/**
 * Titles are per-layout because one treatment does not suit all of them: a
 * card has empty space below it for kinetic type, a full-bleed shot needs a
 * scrim to stay readable, and a grid cannot carry either without covering
 * cells.
 */
function Title({ layout, title }: { layout: SceneLayout; title: string }) {
  if (layout === "card" || layout === "polaroid" || layout === "curtain") {
    return <KineticTitle text={title} fontFamily={FONT_FAMILY} bottom={150} />;
  }
  if (layout === "full") {
    return <SceneTitle text={title} variant="scrim" />;
  }
  return <SceneTitle text={title} variant="chip" />;
}

/** Templates whose look depends on a shared colour wash across every scene. */
const GRADED: ReadonlySet<ReelTemplateId> = new Set<ReelTemplateId>(["cinematic", "polaroid"]);

/**
 * One component drives every template; the template's script supplies the
 * choreography. Keeping a single component means a fix to timing, audio or
 * titles lands everywhere at once, and a new template is a registry entry
 * rather than another near-copy of this file.
 */
export function makeReelTemplate(templateId: ReelTemplateId) {
  const template = getReelTemplate(templateId);
  const graded = GRADED.has(templateId);

  function ReelTemplate({ title, clips, trackId }: ReelProps) {
    useBundledFont();

    // Identical call to the one the API made when it stored totalFrames.
    const { scenes } = computeReelTiming(template, clips.length, trackId);
    const withClips = attachClips(
      scenes.map((scene) => scene.spec),
      clips,
    );

    return (
      <AbsoluteFill style={{ background: "#090d18" }}>
        <style>{fontFace}</style>
        <ReelAudio trackId={trackId} />

        <TransitionSeries>
          {scenes.map((scene, index) => {
            const { spec, frames, overlap } = scene;
            const sceneClips = withClips[index]!.clips;
            return [
              overlap > 0 && spec.transition !== "cut" ? (
                <TransitionSeries.Transition
                  key={`t-${index}`}
                  presentation={PRESENTATIONS[spec.transition]}
                  timing={linearTiming({
                    durationInFrames: overlap,
                    // A whip pan is a fast move that settles; easing it is most
                    // of why it reads as a camera rather than a slide.
                    easing: spec.transition === "whip-pan" ? Easing.out(Easing.cubic) : EASING,
                  })}
                />
              ) : null,
              <TransitionSeries.Sequence key={`s-${index}`} durationInFrames={frames}>
                <Scene
                  layout={spec.layout}
                  clips={sceneClips}
                  slotFrames={frames}
                  motion={MOTIONS[spec.motion]}
                />
                {graded ? <Grade /> : null}
                {index === 0 ? <Title layout={spec.layout} title={title} /> : null}
              </TransitionSeries.Sequence>,
            ];
          })}
        </TransitionSeries>
      </AbsoluteFill>
    );
  }

  ReelTemplate.displayName = `ReelTemplate(${templateId})`;
  return ReelTemplate;
}
