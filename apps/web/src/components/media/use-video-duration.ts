"use client";

import { useEffect, useState } from "react";

export function useVideoDuration(url: string): number | null {
  const [duration, setDuration] = useState<number | null>(null);

  useEffect(() => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.src = url;

    function handleLoadedMetadata() {
      setDuration(video.duration);
    }

    video.addEventListener("loadedmetadata", handleLoadedMetadata);
    return () => {
      video.removeEventListener("loadedmetadata", handleLoadedMetadata);
      video.src = "";
    };
  }, [url]);

  return duration;
}
