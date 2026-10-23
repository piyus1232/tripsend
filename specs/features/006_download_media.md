# Media Downloads — Single File + ZIP Export

Implements `specs/context/006_download_media.md` in full: individual media download URLs and background-processed "download all as ZIP" export jobs. Backend only, per the spec's explicit scope restriction.

## Decisions made (and why), confirmed with the user where it mattered

- **Queue/worker: pg-boss (Postgres-backed), not a hand-rolled `SELECT ... FOR UPDATE SKIP LOCKED` loop.** The original plan was to hand-roll claiming using the same row-locking pattern already used for invite-token claiming in `invite.service.ts`. The user asked for pg-boss instead — a mature library that already implements exactly this (claiming, visibility timeout, crash recovery) on top of Postgres, with zero new infrastructure (no Redis). Verified empirically that it runs correctly under Bun before building on it.
- **Two new dependencies, both judged necessary, not incidental**: `archiver` (no built-in streaming ZIP writer in Node/Bun) and `@aws-sdk/lib-storage` (official AWS SDK helper for streaming multipart upload without buffering the body — same vendor family as the two `@aws-sdk/*` packages already in use). Hand-rolling either would have been the actual spec violation ("avoid unnecessary... reinventing").
  - `archiver` is pinned to **v7**, not the just-released v8 — v8 rewrote its public API to a class-based shape that `@types/archiver` hasn't caught up to yet (the installed types still describe the old factory-function API), so v8 would have been unverifiable at the type level. v7 + `@types/archiver@^6` is the stable, documented, type-accurate combination.
  - A real, non-obvious Bun/library interop bug discovered and fixed during integration: `archiver`'s stream implementation isn't the same `Readable` class `@aws-sdk/lib-storage` checks against via `instanceof`, so passing the archiver instance directly as the upload `Body` throws `"Body Data is unsupported format"`. Standard fix: pipe through an explicit `node:stream` `PassThrough` first and hand lib-storage that instead.
- **Retention / limits** (all user-confirmed, not guessed): 24h archive retention, 500 files / 2GB per export, 2 concurrent exports per process (`localConcurrency` on the pg-boss worker).
- **Retry policy lives entirely in the domain table, not in pg-boss.** The queue is configured with `retryLimit: 0` and the worker handler never throws — `processExportJob` makes its own bounded retry decision (`attempts` column, `EXPORT_MAX_ATTEMPTS = 3`) and either re-enqueues itself or marks the job permanently `failed`. This keeps retry/failure state fully visible through the domain API (`GET /exports/:id`) instead of being split across two systems with different semantics.
- **`media_export_jobs.tripId` has no FK constraint** — same decision already made for `notifications.tripId` and for the same reason: a trip can be hard-deleted (cascading away `trip_members`/`trip_media`), but the export job/archive must survive for audit and so an in-flight download link doesn't break. `requestedByUserId` is `ON DELETE SET NULL` (mirrors `notifications.actorUserId`).

## A real correctness bug found and fixed during testing, not just planning

The original claim step in `processExportJob` was `SELECT` the row, check its status, then `UPDATE` it — a classic check-then-act race. It didn't show up as a test failure, but it was caught indirectly: a stray `bun --watch` dev server left running from earlier work in the session was polling the *same* pg-boss queue in the *same* database as the test suite, and 30 unexpected tiny archive objects turned up in R2 afterward — jobs the live worker had picked up and fully processed independently of what any test expected, because the SELECT-then-UPDATE left a window where both the live worker and a test's direct call could pass the "not yet claimed" check for the same row. Fixed by making the claim a single atomic statement:

```ts
UPDATE media_export_jobs
SET status = 'processing', attempts = attempts + 1
WHERE id = $1 AND status = 'queued'
RETURNING *
```

Only one caller's `UPDATE` can ever match that `WHERE` clause; the loser sees zero rows and returns immediately as a no-op. This is also what makes "a stuck job from a crashed process eventually retried by a different poll cycle" and "the same job delivered twice by pg-boss" both safe by construction, not by convention.

## Schema

`media_export_jobs`: `id, tripId (plain uuid, no FK), requestedByUserId (fk→users, set null), status (queued|processing|ready|failed|cancelled|expired), totalFiles, processedFiles, missingFiles, attempts, archiveObjectKey, archiveSizeBytes, errorCode, createdAt, updatedAt, expiresAt, completedAt`. Indexes: `(requestedByUserId, createdAt desc)` for history, `(status, createdAt)` for worker claiming, `(expiresAt)` for cleanup, `(tripId)`.

`media_export_job_items`: `id, exportJobId (fk→media_export_jobs, cascade), sourceObjectKey, archiveFilename, mimeType, sizeBytes, status (pending|included|missing), createdAt`. Index on `exportJobId`. This is a full snapshot taken at job-creation time — trusted server-side values, never re-derived from `trip_media` at processing time — so a file deleted after the job was queued just shows up as `missing` instead of corrupting or breaking the job.

Migration: `drizzle/0005_sturdy_roland_deschain.sql`, generated and applied.

## Endpoints

- `GET /trips/:tripId/media/:mediaId/download-url` — membership-checked, short-lived (1h) presigned GET with `Content-Disposition: attachment` so it downloads with the original filename instead of rendering inline. 404 for media in a different trip or not yet `uploaded`.
- `POST /trips/:tripId/exports` — any trip member (not owner-only) can request an export. Rejects: non-member (403), empty trip / no `uploaded` media (400), over 500 files or 2GB total (400), a second active (`queued`/`processing`) export already in flight for the same trip+requester (400). On success: snapshots every eligible file into `media_export_job_items` with sanitized, deduplicated archive filenames (`photos/IMG_2048.jpg`, `photos/IMG_2048 (2).jpg`, ...), routes images to `photos/` and videos to `videos/`, and enqueues the job.
- `GET /exports/:exportJobId` — status/progress, scoped to the requester (404 for anyone else's job — including another member of the *same* trip, deliberately, since a job is a personal download request, not shared trip data).
- `GET /exports/:exportJobId/download-url` — 409 if not yet `ready`; otherwise re-checks the requester's **current** trip membership (not just job ownership) before issuing a 1h presigned GET, so a member removed from the trip after requesting the export can't still pull a fresh download link for it.

## Processing pipeline (`runExportArchive`)

For each snapshotted item: `GetObjectCommand` from R2 → `archive.append(stream, { name })`. A missing/unreadable source object is caught **per item** and recorded as `missing` on that one `media_export_job_items` row — it does not fail the whole job. The archive stream is piped through a `PassThrough` into an `@aws-sdk/lib-storage` `Upload` (multipart, streamed — the ZIP is never buffered whole in memory or on disk, source objects are read and re-streamed one at a time). On completion, a real `HeadObjectCommand` against the written archive confirms it actually landed before the job is marked `ready`; `processedFiles`/`missingFiles` are set from the real per-item outcomes, so a job with some missing sources is still `ready` but visibly partial — never silently reported as complete.

An archiver stream error is explicitly forwarded to the `PassThrough` via `.destroy(err)` (Node's `.pipe()` does **not** propagate source errors to the destination automatically — a known gotcha that would otherwise leave the upload hanging indefinitely instead of failing). On any unrecoverable failure the in-flight multipart upload is aborted before the retry/fail decision is made, so a crashed attempt never leaves a dangling partial upload as its only trace.

## Cleanup (runs every 15 minutes, in-process alongside the pg-boss worker)

- `cleanupExpiredExports` — deletes the R2 archive object and marks the job `expired` for every `ready` job past its `expiresAt`.
- `cleanupOrphanedMultipartUploads` — lists in-progress multipart uploads under the `exports/` prefix via `ListMultipartUploadsCommand` and aborts any older than 1 hour, catching the case where a process crashed mid-upload before its own `.abort()` could run.

## What's deliberately not handled (scope decision, not an oversight)

A mid-stream read failure on an R2 object *after* it's already been handed to `archive.append()` (as opposed to a 404 at the initial `GetObjectCommand` call, which **is** handled per-item) surfaces as a whole-archive `archiver` error and fails the job for retry, rather than being isolated to just that one entry. True per-entry recovery from a mid-stream fault would need considerably more machinery for a failure mode that's rare against a reliable backend like R2; the job still never falsely reports success in that case, which is the actual safety property the spec asks for.

## Verified live — real integration tests against the real local DB and real R2, not mocks

26 new tests (`tests/services/media.service.test.ts`, `tests/services/export.service.test.ts`, `tests/routes/export.routes.test.ts`), full suite 69/69 passing. Notably real (not simulated): two genuinely separate R2 objects streamed through the full `archiver → PassThrough → lib-storage → R2` pipeline into a real multipart-uploaded ZIP, verified by reading real `processedFiles`/`missingFiles`/`archiveSizeBytes` off the row afterward; a deliberately-missing source object proven to produce a partial-but-`ready` job instead of a failure; idempotent re-processing of an already-`ready` job; access-revocation proven by removing a member from a trip *after* their export was already `ready` and confirming `getExportDownloadUrl` then rejects them. All test-created R2 objects and DB users were cleaned up after each run.
