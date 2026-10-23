"use client";

import { useCallback, useEffect, useState } from "react";
import { createExportJob, getExportJob, type ExportJob } from "@/lib/api/export";

const TERMINAL_STATUSES = new Set<ExportJob["status"]>(["ready", "failed", "cancelled", "expired"]);
const POLL_INTERVAL_MS = 2500;

export function useExportJob(tripId: string) {
  const [job, setJob] = useState<ExportJob | null>(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    if (!job || TERMINAL_STATUSES.has(job.status)) return;

    const interval = setInterval(() => {
      getExportJob(job.id)
        .then(setJob)
        .catch(() => undefined);
    }, POLL_INTERVAL_MS);

    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deliberately keyed on id/status only, so the interval isn't torn down and recreated on every poll tick's new job object
  }, [job?.id, job?.status]);

  const start = useCallback(async () => {
    setStarting(true);
    try {
      const created = await createExportJob(tripId);
      setJob(created);
    } finally {
      setStarting(false);
    }
  }, [tripId]);

  return { job, starting, start };
}
