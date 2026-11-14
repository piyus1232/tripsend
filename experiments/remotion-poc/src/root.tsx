import { Composition } from "remotion";
import { TripReel } from "./trip-reel";

export const RemotionRoot = () => (
  <Composition
    id="TripReel"
    component={TripReel}
    durationInFrames={450}
    fps={30}
    width={1080}
    height={1920}
    defaultProps={{ remotePhotoUrl: null, remoteVideoUrl: null }}
  />
);
