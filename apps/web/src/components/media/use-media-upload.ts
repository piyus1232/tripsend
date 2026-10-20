"use client";

import { useState } from "react";
import { completeMediaUpload, notifyMediaUploaded, requestPresignedUploads } from "@/lib/api/media";
import {
  formatMaxSize,
  isSupportedMimeType,
  MAX_BATCH_SIZE,
  maxSizeFor,
} from "@/lib/media/constants";

export type UploadItemStatus = "waiting" | "uploading" | "complete" | "failed";

export interface UploadItem {
  clientFileId: string;
  file: File;
  status: UploadItemStatus;
  progress: number;
  error?: string;
}

const CONCURRENCY_LIMIT = 4;

function uploadFileToR2(
  file: File,
  presignedUrl: string,
  mimeType: string,
  onProgress: (percent: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", presignedUrl);
    xhr.setRequestHeader("Content-Type", mimeType);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        reject(new Error(`Upload failed (${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error("Network error during upload"));
    xhr.send(file);
  });
}

async function runWithConcurrency(
  count: number,
  limit: number,
  worker: (index: number) => Promise<void>,
): Promise<void> {
  let next = 0;

  async function runner(): Promise<void> {
    const current = next++;
    if (current >= count) return;
    await worker(current);
    return runner();
  }

  await Promise.all(Array.from({ length: Math.min(limit, count) }, runner));
}

export function useMediaUpload(tripId: string, onUploaded?: () => void) {
  const [items, setItems] = useState<UploadItem[]>([]);

  function updateItem(clientFileId: string, patch: Partial<UploadItem>) {
    setItems((prev) =>
      prev.map((item) => (item.clientFileId === clientFileId ? { ...item, ...patch } : item)),
    );
  }

  async function addFiles(files: File[]): Promise<{ rejected: string[] }> {
    const rejected: string[] = [];
    const accepted: { file: File; clientFileId: string }[] = [];

    for (const file of files.slice(0, MAX_BATCH_SIZE)) {
      if (!isSupportedMimeType(file.type)) {
        rejected.push(`${file.name}: unsupported file type`);
        continue;
      }
      if (file.size > maxSizeFor(file.type)) {
        rejected.push(`${file.name}: exceeds ${formatMaxSize(file.type)} limit`);
        continue;
      }
      accepted.push({ file, clientFileId: crypto.randomUUID() });
    }

    if (files.length > MAX_BATCH_SIZE) {
      rejected.push(`Only the first ${MAX_BATCH_SIZE} files were queued`);
    }

    if (accepted.length === 0) {
      return { rejected };
    }

    setItems((prev) => [
      ...prev,
      ...accepted.map(({ file, clientFileId }) => ({
        clientFileId,
        file,
        status: "waiting" as const,
        progress: 0,
      })),
    ]);

    let uploads;
    try {
      const result = await requestPresignedUploads(
        tripId,
        accepted.map(({ file, clientFileId }) => ({
          clientFileId,
          filename: file.name,
          mimeType: file.type,
          size: file.size,
        })),
      );
      uploads = result.uploads;
    } catch {
      for (const { clientFileId } of accepted) {
        updateItem(clientFileId, { status: "failed", error: "Couldn't start upload" });
      }
      return { rejected };
    }

    const uploadByClientId = new Map(uploads.map((upload) => [upload.clientFileId, upload]));
    const completedMediaIds: string[] = [];

    await runWithConcurrency(accepted.length, CONCURRENCY_LIMIT, async (index) => {
      const { file, clientFileId } = accepted[index]!;
      const upload = uploadByClientId.get(clientFileId);

      if (!upload) {
        updateItem(clientFileId, { status: "failed", error: "No upload URL returned" });
        return;
      }

      updateItem(clientFileId, { status: "uploading" });

      try {
        await uploadFileToR2(file, upload.presignedUrl, file.type, (percent) =>
          updateItem(clientFileId, { progress: percent }),
        );
        await completeMediaUpload(tripId, upload.uploadId);
        updateItem(clientFileId, { status: "complete", progress: 100 });
        completedMediaIds.push(upload.uploadId);
        onUploaded?.();
      } catch (err) {
        const message = err instanceof Error ? err.message : "Upload failed";
        updateItem(clientFileId, { status: "failed", error: message });
      }
    });

    if (completedMediaIds.length > 0) {
      notifyMediaUploaded(tripId, completedMediaIds).catch(() => undefined);
    }

    return { rejected };
  }

  return { items, addFiles };
}
