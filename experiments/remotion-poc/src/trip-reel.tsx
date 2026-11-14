import { Audio, Video } from "@remotion/media";
import { useEffect } from "react";
import { AbsoluteFill, cancelRender, continueRender, delayRender, Img, interpolate, Sequence, staticFile, useCurrentFrame } from "remotion";

const photos = [
  "annapurna-night.jpg",
  "aurora-mountain.jpg",
  "mountain-valley.jpg",
  "orion-nebula.jpg",
  "tokyo-night-street.jpg",
];
const slotFrames = 75;
const fadeFrames = 12;
const photoStepFrames = slotFrames - fadeFrames;
const videoStartFrame = photos.length * photoStepFrames;

const fontFace = `@font-face { font-family: TripReelSans; src: url('${staticFile("fonts/DejaVuSans-Bold.ttf")}') format('truetype'); font-weight: 700; }`;

function Photo({ file, index, remotePhotoUrl }: { file: string; index: number; remotePhotoUrl: string | null }) {
  const frame = useCurrentFrame();
  const opacity = index === 0 ? 1 : interpolate(frame, [0, fadeFrames], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const scale = interpolate(frame, [0, slotFrames], [1, 1.08], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return (
    <AbsoluteFill style={{ opacity, overflow: "hidden" }}>
      <Img
        src={index === 0 && remotePhotoUrl ? remotePhotoUrl : staticFile(`media/${file}`)}
        style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${scale})` }}
      />
      <AbsoluteFill style={{ background: "linear-gradient(transparent 65%, rgba(0,0,0,.65))" }} />
      <div style={{ position: "absolute", bottom: 180, left: 70, color: "white", font: "bold 64px TripReelSans" }}>
        {index === 0 ? "Trip memories" : `Moment ${index + 1}`}
      </div>
    </AbsoluteFill>
  );
}

export function TripReel({ remotePhotoUrl = null, remoteVideoUrl = null }: { remotePhotoUrl?: string | null; remoteVideoUrl?: string | null }) {
  useEffect(() => {
    const handle = delayRender("Load bundled TripReelSans Bold");
    document.fonts.load("700 64px TripReelSans")
      .then((faces) => {
        if (!faces.some((face) => face.family === "TripReelSans" && face.status === "loaded")) {
          cancelRender(new Error("Bundled TripReelSans Bold did not load"));
        } else {
          continueRender(handle);
        }
      })
      .catch(cancelRender);
  }, []);
  const frame = useCurrentFrame();
  const videoOpacity = interpolate(frame, [videoStartFrame, videoStartFrame + fadeFrames], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return (
    <AbsoluteFill style={{ background: "#090d18" }}>
      <style>{fontFace}</style>
      <Audio src={staticFile("media/guide-audio.m4a")} volume={0.25} />
      {photos.map((file, index) => (
        <Sequence key={file} from={index * photoStepFrames} durationInFrames={slotFrames}>
          <Photo file={file} index={index} remotePhotoUrl={remotePhotoUrl} />
        </Sequence>
      ))}
      <Sequence from={videoStartFrame} durationInFrames={450 - videoStartFrame}>
        <AbsoluteFill style={{ opacity: videoOpacity }}>
        <Video
          src={remoteVideoUrl ?? staticFile("media/sample.mp4")}
          trimBefore={30}
          volume={0}
          objectFit="cover"
          style={{ width: "100%", height: "100%" }}
        />
        </AbsoluteFill>
      </Sequence>
    </AbsoluteFill>
  );
}
