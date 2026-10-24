 # Overview
Implement backend support for media downloads in Trip Memories with two flows:
- download-media
- download-all-as-zip
Follow production-grade practices for authorization, streaming, database consistency, validation, retries, and edge cases.

# Instructions
- Inspect the existing backend structure, Drizzle schema, authentication, R2 integration, routes, services, migrations, worker/queue setup, and tests before making changes.
- Follow existing project conventions and reuse existing utilities and dependencies.
- Backend only unless a small frontend change is explicitly required by the existing task scope. Do not implement unrelated features.
- Implement the complete functionality, not just a plan.
- Keep route handlers thin and put business logic in service functions.
- Use Elysia's t validation for request parameters and bodies if that matches the existing project.
- Use Drizzle ORM and PostgreSQL with proper foreign keys, constraints, and indexes.
- Infer database types from Drizzle models ($inferSelect and $inferInsert) instead of duplicating database types manually.
- Reuse the existing Cloudflare R2 client and authentication/membership helpers.
- Add migrations and focused tests.
- Avoid unnecessary dependencies, abstractions, microservices, or refactoring.
- Do not hold entire media files or ZIP archives in application memory.


# API Flows
1. Download Individual Media
- Require authentication.
- Validate tripId and mediaId.
- Verify the user currently has permission to access the trip and media item.
- Read the R2 object key from trusted server-side media metadata; never accept arbitrary object keys from client input.
- Generate a short-lived presigned R2 GET URL.
- Return the URL and expiration using the existing API response conventions.
- Do not expose R2 credentials or log full presigned URLs.
- Return consistent, client-safe errors for missing media, missing objects, and unauthorized access.
Suggested endpoint, adjusted to existing routing conventions:
GET /trips/:tripId/media/:mediaId/download-url

2. Download All Media as ZIP
- Require authentication and verify current access to the trip.
- Create a persistent export job and snapshot eligible media records from the database.
- Include only completed uploads with valid server-side media records.
- Do not accept source object keys from the client.
- Process ZIP creation asynchronously in a background worker; do not perform large exports inside a normal HTTP request.
- Use the existing durable queue/worker infrastructure if available. If none exists, inspect deployment constraints and implement the smallest production-appropriate durable job mechanism rather than an in-memory-only queue.
- Stream source objects from R2 into the ZIP archive and upload the resulting archive to private R2 storage without buffering the full archive in memory.
- Track job status and progress.
- Make retries bounded and safe; avoid duplicate or corrupt archives.
- Generate a short-lived presigned GET URL only after the archive is ready and authorization has been checked again.
- Add cleanup for expired archives and orphaned partial uploads.
- Enforce configurable limits for concurrent exports, source-file count, total bytes, and job duration.
- Handle missing or unreadable source objects without falsely reporting a complete export.
Suggested endpoints, adjusted to existing conventions:
- POST /trips/:tripId/exports
- GET /exports/:exportJobId
- GET /exports/:exportJobId/download-url
# Database Design
Media Export Jobs
Reuse existing tables and naming conventions where applicable. Add a table such as media_export_jobs with fields appropriate to the project:
- id
- tripId
- requestedByUserId
- status — queued, processing, ready, failed, cancelled, or expired
- totalFiles
- processedFiles
- archiveObjectKey
- archiveSizeBytes, if available
- errorCode, without sensitive details
- createdAt
- updatedAt
- expiresAt
- completedAt, if needed
# Requirements:
- Add foreign keys where appropriate, plus indexes for requester history, status/worker claiming, and expiration cleanup.
- Define deletion behavior for trips and users deliberately.
- Do not cascade-delete the only record of an export if that would break cleanup or audit requirements.
- Store the export's source media snapshot in a related media_export_job_items table when appropriate, including trusted source object keys and sanitized archive filenames.
- Ensure job state transitions are validated server-side.
ZIP Requirements
- Include photos and videos unless the existing product requirements specify otherwise.
- Sanitize archive filenames and prevent path traversal.
- Handle duplicate filenames deterministically, for example IMG_2048.jpg, IMG_2048 (2).jpg.
- Preserve original media bytes; do not re-encode.
- Optionally organize entries into photos/ and videos/.
- Mark the export ready only after the archive upload completes and the object is verified.
- Clearly report partial failure if one or more source objects cannot be included; never silently claim the archive is complete.
Security and Performance
- Keep source media and generated ZIP archives private in R2.
- Re-check authorization whenever a download URL is requested, including after an export job finishes.
- A removed trip member must not obtain new download URLs after access is revoked.
- Treat presigned URLs as bearer links and keep their expiration short.
- Apply rate limits and configurable export limits.
- Use indexed queries and select only required columns.
- Avoid N+1 queries and full-table scans.
- Use database transactions for related writes and atomic job claiming where needed.
- Do not claim guaranteed O(1) database performance.
- Do not log credentials, raw signed URLs, or unnecessary personal data.
- Do not make the R2 bucket public to support downloads.
# Validation and Error Handling
- Validate all request parameters and bodies.
- Derive the user identity from authentication; never trust a client-supplied userId.
- Reuse existing authentication, authorization, and error-handling conventions.
- Return consistent, client-safe error responses.
- Handle missing trips/media, unauthorized access, empty trips, expired exports, invalid job IDs, missing R2 objects, queue failures, worker retries, and export-limit violations.
- Do not expose SQL errors, stack traces, internal object keys, or implementation details.
# Testing
Add focused tests for:
- Authorized and unauthorized individual downloads.
- Missing media and missing R2 objects.
- Export creation and media snapshot correctness.
- Empty trips and incomplete uploads.
- ZIP contents, duplicate filenames, and filename sanitization.
- Missing/unreadable source objects and partial-failure reporting.
- Job status transitions and worker retry behavior.
- Preventing one user from reading another user's job or obtaining its URL.
- Access revocation before URL generation.
- Export limits, expiry cleanup, and idempotent job processing.
- Large exports being streamed rather than buffered in full memory.
Use integration tests for database authorization, persistence, and concurrency wherever possible. Do not claim concurrency safety based only on mocked unit tests.
Migrations
- Inspect existing Drizzle migrations and conventions.
- Create required migrations for new tables and indexes.
- Do not use destructive schema changes or delete existing data.
- Do not rely on drizzle-kit push as the production migration strategy.
# Scope Restrictions
Implement only:
1. Individual media download URL generation.
2. Download-all ZIP export jobs.
3. Required database schema, migrations, authorization, validation, worker/job handling, cleanup, and tests.
Do not implement  frontend gallery redesign, notifications, expenses, settlements, collages, reels, or unrelated functionality. Add supporting functionality only when strictly required for these flows.
Execution
1. Inspect the repository and existing conventions.
2. Briefly summarize the intended changes.
3. Implement the complete backend functionality.
4. Add migrations, worker/job handling, cleanup, and tests.
5. Run available type checks, lint, tests, and migration validation.
6. Report changed files, endpoints, migration steps, test results, and assumptions.
After implementing the complete flow, write the specification and implementation notes under the features/ folder.