import { Composition, registerRoot } from "remotion";
import { computeReelTiming } from "./duration";
import { REEL_TEMPLATES, type ReelTemplateId } from "./registry";
import { makeReelTemplate } from "./templates/reel-template";
import type { ReelProps } from "./types";

const EMPTY_PROPS: ReelProps = { title: "", clips: [], trackId: null };

/**
 * One <Composition> per registry entry, with the composition id matching the
 * template id — the render worker passes a template id straight through to
 * selectComposition().
 *
 * Duration comes from computeReelTiming, the same function the API calls to
 * store totalFrames, so the progress bar and the render cannot disagree.
 */
export function ReelRoot() {
  return (
    <>
      {(Object.keys(REEL_TEMPLATES) as ReelTemplateId[]).map((id) => {
        const template = REEL_TEMPLATES[id];
        return (
          <Composition
            key={id}
            id={template.id}
            component={makeReelTemplate(id)}
            fps={template.fps}
            width={template.width}
            height={template.height}
            durationInFrames={computeReelTiming(template, template.minClips, null).totalFrames}
            defaultProps={EMPTY_PROPS}
            calculateMetadata={({ props }) => ({
              durationInFrames: computeReelTiming(template, props.clips.length, props.trackId)
                .totalFrames,
            })}
          />
        );
      })}
    </>
  );
}

registerRoot(ReelRoot);
