"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api/client";
import {
  deleteTripMedia,
  deleteTripMediaBulk,
  favoriteMedia,
  listTripMedia,
  unfavoriteMedia,
  type TripMedia,
} from "@/lib/api/media";

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; media: TripMedia[] };

export function useTripMedia(tripId: string, refreshKey: number) {
  const [state, setState] = useState<State>({ status: "loading" });
  const prevTripId = useRef(tripId);

  useEffect(() => {
    const tripChanged = prevTripId.current !== tripId;
    prevTripId.current = tripId;

    let active = true;
    setState((prev) => (!tripChanged && prev.status === "ready" ? prev : { status: "loading" }));
    listTripMedia(tripId)
      .then((result) => {
        if (active) setState({ status: "ready", media: result.media });
      })
      .catch((err) => {
        if (!active) return;
        const message =
          err instanceof ApiError ? err.message : "Couldn't load media for this trip.";
        setState({ status: "error", message });
      });
    return () => {
      active = false;
    };
  }, [tripId, refreshKey]);

  async function removeMedia(mediaId: string) {
    let removed: TripMedia | undefined;
    setState((prev) => {
      if (prev.status !== "ready") return prev;
      removed = prev.media.find((item) => item.id === mediaId);
      return { status: "ready", media: prev.media.filter((item) => item.id !== mediaId) };
    });
    if (!removed) return;

    try {
      await deleteTripMedia(tripId, mediaId);
    } catch (err) {
      const restored = removed;
      setState((prev) =>
        prev.status === "ready" ? { status: "ready", media: [...prev.media, restored] } : prev,
      );
      throw err;
    }
  }

  async function removeMediaBulk(mediaIds: string[]): Promise<{ skippedCount: number }> {
    if (mediaIds.length === 0) return { skippedCount: 0 };
    const idSet = new Set(mediaIds);
    let removed: TripMedia[] = [];
    setState((prev) => {
      if (prev.status !== "ready") return prev;
      removed = prev.media.filter((item) => idSet.has(item.id));
      return { status: "ready", media: prev.media.filter((item) => !idSet.has(item.id)) };
    });
    if (removed.length === 0) return { skippedCount: 0 };

    try {
      const { deletedIds } = await deleteTripMediaBulk(tripId, mediaIds);
      const deletedSet = new Set(deletedIds);
      const notDeleted = removed.filter((item) => !deletedSet.has(item.id));
      if (notDeleted.length > 0) {
        setState((prev) =>
          prev.status === "ready" ? { status: "ready", media: [...prev.media, ...notDeleted] } : prev,
        );
      }
      return { skippedCount: notDeleted.length };
    } catch (err) {
      const restored = removed;
      setState((prev) =>
        prev.status === "ready" ? { status: "ready", media: [...prev.media, ...restored] } : prev,
      );
      throw err;
    }
  }

  async function toggleFavorite(mediaId: string) {
    let nextFavorited: boolean | undefined;
    setState((prev) => {
      if (prev.status !== "ready") return prev;
      const target = prev.media.find((item) => item.id === mediaId);
      if (!target) return prev;
      nextFavorited = !target.isFavorited;
      return {
        status: "ready",
        media: prev.media.map((item) =>
          item.id === mediaId ? { ...item, isFavorited: nextFavorited! } : item,
        ),
      };
    });
    if (nextFavorited === undefined) return;

    try {
      await (nextFavorited ? favoriteMedia(tripId, mediaId) : unfavoriteMedia(tripId, mediaId));
    } catch (err) {
      const revertedFavorited = !nextFavorited;
      setState((prev) =>
        prev.status === "ready"
          ? {
              status: "ready",
              media: prev.media.map((item) =>
                item.id === mediaId ? { ...item, isFavorited: revertedFavorited } : item,
              ),
            }
          : prev,
      );
      throw err;
    }
  }

  return { state, removeMedia, removeMediaBulk, toggleFavorite };
}
