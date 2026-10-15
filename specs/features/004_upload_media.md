# Media Upload — Presigned Direct-to-R2

Implements `specs/context/004_upload_media.md`, steps 1–6 (step 7, testing, and the final end-to-end summary are a separate batch per the user's own "three at a time" instruction).

## Decisions confirmed with user before building

- R2 credentials: build with placeholder env vars now (same pattern as Google OAuth), real values added later.
- Limits: images 25MB, video 200MB, 20 files per batch.
- Supported types: `image/jpeg`, `image/png`, `image/webp`, `video/mp4`, `video/quicktime`.
- UI placement: a new "Upload media" card in the same right-column panel as "Invite friends" on the trip detail page — not a separate route, no gallery view (explicitly out of scope for Phase 1).

## Schema

New `trip_media` table: `id, tripId (fk→trips, cascade), uploaderUserId (fk→users, cascade), objectKey (unique), originalFilename, mimeType, sizeBytes, status (pending|uploaded|failed), createdAt, updatedAt`. Indexes on `objectKey` (unique), `tripId`, `uploaderUserId`. Migration `drizzle/0002_quiet_ben_parker.sql`, generated and applied.

## Endpoints

- `POST /trips/:tripId/media/uploads` — membership-checked, validates batch size/count/MIME/size in the service layer, generates **server-controlled** object keys (`trips/{tripId}/{uuid}.{ext}` — never the client's filename), inserts `pending` rows, returns a presigned PUT URL per file (5 min expiry, `ContentType` signed into the URL) matched back via `clientFileId`.
- `POST /trips/:tripId/media/uploads/:uploadId/complete` — verifies the record belongs to the specified trip and was uploaded by the requester (not just "any trip member" — the actual uploader), then does a real `HeadObjectCommand` against R2 to verify the object exists, its size is within limits, and its `ContentType` matches what was declared. Only then is the row marked `uploaded`. A failed verification deletes the R2 object and marks the row `failed`. **Idempotent**: calling complete again on an already-`uploaded` row short-circuits without re-verifying.

Important nuance implemented per the spec's own warning: a presigned URL does **not** inherently enforce the declared size — R2 will accept whatever bytes the browser sends. The completion endpoint is where actual size/type enforcement happens, via `HeadObject` against the real stored object, not trust in client-declared metadata.

## Frontend

- `lib/media/constants.ts` — mirrors the backend's MIME allowlist and size limits for client-side pre-validation (rejecting obviously-bad files before even requesting a presigned URL).
- `components/media/use-media-upload.ts` — orchestration hook: validates files client-side, requests presigned URLs in one batch call, then uploads each file's bytes directly to R2 via `XMLHttpRequest` (chosen over `fetch` specifically because `fetch` has no standard upload-progress event), bounded to 4 concurrent uploads via a simple worker-pool runner (not all-at-once). On each successful PUT, calls the completion endpoint. Per-file state: `waiting → uploading (with %) → complete | failed`.
- `components/media/upload-media-card.tsx` — the UI: file picker (hidden native input, triggered by a styled button), per-file progress list using shadcn's `Progress` component (newly added).
- The Bun backend never sees file bytes at any point — confirmed by the architecture itself (the backend only ever handles JSON metadata; the actual PUT goes straight from the browser to the presigned R2 URL).

## R2 bucket CORS configuration (required, not yet applied — needs real bucket)

Cloudflare dashboard → R2 → your bucket → Settings → CORS Policy:

```json
[
  {
    "AllowedOrigins": ["http://localhost:3000"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["content-type"],
    "MaxAgeSeconds": 3600
  }
]
```

Add the real production frontend origin to `AllowedOrigins` once deployed. Only `PUT` is allowed (that's all direct uploads need); only `content-type` needs to be an allowed header since that's the only one the presigned PUT request sets beyond what the browser adds automatically. The bucket itself should stay **private** — CORS only controls which origins may *call* the bucket, it does not make objects publicly readable.

## What's NOT done yet (correctly out of scope for this phase)

Video transcoding, thumbnails, background workers, galleries, shared albums, multipart/resumable uploads — all explicitly deferred per the spec's own scope boundaries.

## Verified live (R2 credentials are still placeholders, so noted precisely what could and couldn't be tested)

**Fully verified against the real local Postgres + a real (signed, correctly-shaped) presigned URL:**
- Successful presign: correct server-generated object keys (never the client filename), correct per-file extension mapping, correct `pending` DB rows, correctly-shaped presigned PUT URLs.
- Oversized file → 400, unsupported MIME type → 400, non-member → 403.
- Completion endpoint: unauthenticated → 401, wrong uploader → 403, nonexistent upload → 404.
- **The critical safety property**: when `HeadObject` can't find the object (expected — no real R2 bucket exists yet), the row stays `pending`, not incorrectly marked `uploaded` or even `failed` — leaving room for a legitimate retry once the real PUT actually happens.
- Idempotency: manually flipping a row to `uploaded` and calling complete again correctly short-circuits with 200, no re-verification.

**Cannot be verified without a real R2 bucket** (honest limitation, not glossed over): the actual `HeadObject`-succeeds path — i.e., a real file genuinely uploaded and verified end-to-end. That needs real credentials in `.env` and a real bucket with the CORS policy above applied.
