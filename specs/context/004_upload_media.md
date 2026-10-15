# Overview
Currently in this app we do not have media upload functionality inside each trip we have to make a functionality where in each trip user can upload media like img,video  and it gets associated with that trip so when another member joins that particular trip can see all media properly and can download them. 


# Instructions
We can do this in multiple layers by picking three at a time mentioned below and completing it properly production grade.
after completing 3 steps acknowledge me and move to next 3 only if i allow.


# Context 
 
1. We have to Configure Cloudflare R2, build the required backend APIs for generating presigned upload URLs, and implement direct browser-to-R2 uploads.

The browser must upload actual file bytes directly to Cloudflare R2. The Bun backend must never proxy or receive the actual file bytes.
2. Database and Upload Metadata

Inspect the existing Drizzle schema first. Reuse existing media/upload tables if available; otherwise, add a migration for an upload/media table.

Persist the minimum metadata required for a reliable upload lifecycle:

Unique upload ID

Trip ID with a foreign key

Uploader user ID with a foreign key

Server-generated, unique R2 object key

Original filename

Declared MIME type

Declared file size in bytes

Upload status, such as pending, uploaded, or failed

Created and updated timestamps

Add appropriate indexes and constraints. Prevent duplicate object keys and enforce the relationships supported by the existing schema.

Do not store actual file bytes in PostgreSQL.

3. Presigned Upload API

Implement an authenticated endpoint following the existing API conventions, such as:

POST /trips/:tripId/media/uploads

The endpoint accepts an array of file metadata, not the actual files.

Example request:

{
"files": [
{
"clientFileId": "client-generated-id-1",
"filename": "beach.jpg",
"mimeType": "image/jpeg",
"size": 2000000
},
{
"clientFileId": "client-generated-id-2",
"filename": "video.mp4",
"mimeType": "video/mp4",
"size": 50000000
}
]
}

Requirements:

Authenticate the user.

Verify the user is authorized to upload media to the specified trip using existing membership/authorization logic.

Validate the payload using the project's existing validation conventions.

Enforce a maximum batch size and per-file size limits on the backend.

Allow only explicitly supported image and video MIME types.

Reject invalid metadata and oversized files before generating URLs.

Generate unpredictable, server-controlled object keys. Never use client-supplied filenames as object keys.

Create corresponding pending database records.

Generate a short-lived presigned PUT URL for each accepted file.

Sign the request with the intended content type and ensure the frontend sends the same content type.

Return the upload ID, client file ID, object key where needed, and presigned URL for each file.

Return consistent error responses following existing project conventions.

Use a configurable expiration, with a reasonable default such as five minutes.

For the initial version, use single-request presigned PUT uploads. Multipart uploads for large videos are explicitly out of scope for Phase 1.

Important: A backend metadata check alone does not strictly enforce the size of a later direct PUT upload. Do not claim that a presigned URL inherently enforces the declared size. Implement appropriate upload verification and rejection/cleanup of oversized objects.

4. Direct Browser-to-R2 Upload

Implement the upload functionality in the existing frontend architecture.

The browser must:

Let the user select multiple supported files.

Validate file types and sizes before requesting upload URLs.

Send the file metadata array to the backend presigning endpoint.

Match each response to its original file using clientFileId, never filename alone.

Upload the actual file bytes directly to the returned R2 URL using HTTP PUT.

Never send file bytes through the Bun backend.

Handle network failures and unsuccessful HTTP responses.

Show useful per-file error states.

Use XMLHttpRequest or an appropriate upload library that exposes upload progress. Standard fetch() does not provide a standard browser upload-progress callback.

Track independent progress for every file, including:

Waiting

Uploading with percentage

Upload complete

Failed

Limit concurrent uploads to four files at a time. Do not start every upload simultaneously.

The interface should follow the existing UI system and component conventions. Do not redesign unrelated screens.

5. Upload Completion and Verification API

Implement an authenticated endpoint following existing conventions, such as:

POST /trips/:tripId/media/uploads/:uploadId/complete

The frontend calls this endpoint only after the direct R2 PUT succeeds.

Requirements:

Verify trip membership and ownership/authorization for the upload record.

Ensure the upload record belongs to the specified trip and current user, according to the application's authorization model.

Verify that the expected object exists in R2.

Verify the actual object size and relevant metadata against server-side limits.

Reject and clean up invalid or oversized objects according to a safe cleanup strategy.

Mark the database record as uploaded only after verification succeeds.

Make completion idempotent so retries do not create duplicate media records or corrupt state.

Handle failed or interrupted uploads without incorrectly marking them as complete.

Do not trust client-provided completion claims, object keys, sizes, or ETags without server-side verification.

6. R2 CORS and Browser Requirements

Document the required bucket CORS configuration for the actual frontend origin.

Allow only the necessary origins, methods, and headers. Ensure browser PUT requests work with the presigned URLs.

Do not disable browser security or make the bucket public to solve CORS errors.

7. Testing

Add tests following the project's existing testing setup.

Cover at least:

Unauthenticated presign requests

Users who are not members of the trip

Invalid MIME types

Oversized files and oversized batches

Unique object keys

Presigned URL generation

Failed direct uploads

Completion for a missing object

Actual object size validation

Unauthorized completion requests

Repeated completion requests

Successful end-to-end upload lifecycle where test infrastructure permits

Use mocked R2 calls for unit tests where appropriate.

8. Scope Boundaries

Phase 1 includes only:

R2 client and environment configuration

Database metadata and migrations

Presigned upload endpoint

Direct browser-to-R2 uploads

Per-file upload progress

Bounded upload concurrency

Completion and server-side verification

Basic failure handling and tests

Do not implement video transcoding, thumbnail generation, background workers, collages, reels, multipart/resumable uploads, media galleries, shared albums, or other future features in this phase.

Definition of Done

A user authorized for a trip can select multiple supported files, obtain presigned URLs from the backend, upload each file's bytes directly to private Cloudflare R2, see independent upload progress, and have each successful upload verified and persisted in PostgreSQL.

The implementation must follow the existing project's architecture and be production-conscious, typed, validated, tested, and free from exposed R2 credentials.

Before finishing, summarize the files changed, migration steps, required Cloudflare dashboard configuration, environment variables, and commands needed to test the complete flow.