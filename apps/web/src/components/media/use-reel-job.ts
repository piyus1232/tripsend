"use client";

import { useCallback, useEffect, useState } from "react";
import { createReelJob, getReelJob, listTripReels, type ReelJob } from "@/lib/api/reels";

const TERMINAL_STATUSES = new Set<ReelJob["status"]>(["ready", "failed", "expired"]);

/**
 * Renders take minutes, so a 2.5s poll is plenty. Progress is polled rather
 * than pushed because the render worker runs in its own process and cannot
 * reach the API's in-memory SSE registry.
 */
const POLL_INTERVAL_MS = 2500;

/** Polls at 2.5s, so this is roughly a minute of no worker picking the job up. */
const STALLED_AFTER_POLLS = 24;

export function useReelJob(tripId: string, { resume }: { resume: boolean }) {
  const [job, setJob] = useState<ReelJob | null>(null);
  const [starting, setStarting] = useState(false);
  const [loading, setLoading] = useState(resume);
  // Counted from polls rather than wall-clock: reading Date.now() during
  // render is impure and gives a different answer on every re-render.
  const [queuedPolls, setQueuedPolls] = useState(0);

  // Job state lives on the server, not in this component. Without this, closing
  // the dialog or reloading the page loses track of a render that is still
  // running — or has already finished — and the user is sent back to the
  // template picker with no way to reach their reel.
  useEffect(() => {
    if (!resume) return;
    let cancelled = false;

    listTripReels(tripId)
      .then(({ items }) => {
        if (cancelled) return;
        const latest = items.find(
          (item) => item.status !== "expired" && item.status !== "failed",
        );
        setJob(latest ?? null);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [tripId, resume]);

  useEffect(() => {
    if (!job || TERMINAL_STATUSES.has(job.status)) return;

    const interval = setInterval(() => {
      getReelJob(job.id)
        .then((next) => {
          setJob(next);
          setQueuedPolls((count) => (next.status === "queued" ? count + 1 : 0));
        })
        .catch(() => undefined);
    }, POLL_INTERVAL_MS);

    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on id/status only, so a poll tick's new object doesn't tear down and recreate the interval
  }, [job?.id, job?.status]);

  const start = useCallback(
    async (body: { templateId: string; mediaIds: string[]; trackId?: string | null; title?: string }) => {
      setStarting(true);
      try {
        const created = await createReelJob(tripId, body);
        setJob(created);
        setQueuedPolls(0);
        return created;
      } finally {
        setStarting(false);
      }
    },
    [tripId],
  );

  /** Drops the finished reel from view so the picker is reachable again. */
  const reset = useCallback(() => setJob(null), []);

  return {
    job,
    starting,
    loading,
    start,
    reset,
    /** Nothing has claimed the job for about a minute; the worker is likely down. */
    stalled: job?.status === "queued" && queuedPolls >= STALLED_AFTER_POLLS,
  };
}
