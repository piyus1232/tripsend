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

/**
 * Every field except the two presigned URLs.
 *
 * listTripMedia signs a fresh R2 URL for every row on every call — the
 * signature embeds the current timestamp — so the URLs always differ and tell
 * us nothing about whether the item actually changed.
 */
function sameExceptUrls(a: TripMedia, b: TripMedia): boolean {
  return (
    a.id === b.id &&
    a.uploaderUserId === b.uploaderUserId &&
    a.originalFilename === b.originalFilename &&
    a.mimeType === b.mimeType &&
    a.sizeBytes === b.sizeBytes &&
    a.createdAt === b.createdAt &&
    a.width === b.width &&
    a.height === b.height &&
    a.durationMs === b.durationMs &&
    a.processingStatus === b.processingStatus &&
    a.isFavorited === b.isFavorited
  );
}

/**
 * Keeps the previous object for any item that did not actually change.
 *
 * Replacing the list wholesale handed React a new src for every tile on every
 * refresh, so the browser discarded images it already had and refetched them —
 * which is why the gallery blanked and refilled once per processed upload, and
 * why an open lightbox went blank mid-session.
 *
 * An item whose processingStatus moved on does take the new row, URLs
 * included: that is exactly when the derived thumbnail replaces the original.
 *
 * Caveat: a reused URL keeps its original one-hour expiry, so a tab left open
 * longer than that holds stale links for untouched items. That was already
 * true of any gallery nobody refreshed, and is the trade for not re-downloading
 * every thumbnail several times a minute.
 */
function mergeMedia(previous: TripMedia[], next: TripMedia[]): TripMedia[] {
  const byId = new Map(previous.map((item) => [item.id, item]));
  const merged = next.map((item) => {
    const existing = byId.get(item.id);
    return existing && sameExceptUrls(existing, item) ? existing : item;
  });

  // Hand back the previous array itself when nothing moved, so the gallery and
  // lightbox skip the re-render entirely rather than diffing identical items.
  const unchanged =
    merged.length === previous.length && merged.every((item, index) => item === previous[index]);
  return unchanged ? previous : merged;
}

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
        if (!active) return;
        setState((prev) =>
          prev.status === "ready"
            ? { status: "ready", media: mergeMedia(prev.media, result.media) }
            : { status: "ready", media: result.media },
        );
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
