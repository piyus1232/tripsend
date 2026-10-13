# Trip Creation & Invite Flow

Implements the three flows from `specs/context/001_trip_flow.md`: create a trip, generate a shareable invite, join via invite.

## Schema

- `trips`: id, name, status (`active`, enum — only value for now), createdByUserId → users.id, createdAt, updatedAt.
- `trip_members`: id, tripId → trips.id, userId → users.id, permissions (`owner` | `member`), createdAt. Unique index on `(tripId, userId)`; separate index on `userId` for "trips a user belongs to" lookups.
- `trip_invites`: id, tripId → trips.id, createdByUserId → users.id, tokenHash, expiresAt, revokedAt, maxUses (nullable), usesCount, createdAt. Unique index on `tokenHash`; index on `tripId`.

Migration: `drizzle/0001_cheerful_norrin_radd.sql`.

## Decisions made (confirmed with user before building)

- **Who can generate an invite**: any existing trip member, not just the owner.
- **Usage limits**: schema supports `maxUses`/`usesCount` (per spec), but `generate-invite` doesn't expose a client-facing limit in v1 — invites are unlimited-use until expiry/revocation. The limit-enforcement logic is still implemented and tested, just not reachable via the public API yet.
- **Expiry**: fixed 7-day expiration, not client-configurable.

## Endpoints

- `POST /trips` — body `{ name }`. Creates the trip and the creator's `owner` membership in one transaction; rolls back both if either insert fails.
- `POST /trips/:tripId/invites` — requester must be an existing member. Generates a cryptographically random token (`crypto.randomBytes(32)`, base64url), stores only its SHA-256 hash, returns the raw token once. Never persisted or logged in raw form.
- `POST /invites/join` — body `{ token }`. Hashes the token, looks it up via the unique index, derives `tripId` from the invite record (never from client input). Validates not expired/revoked/exhausted. Idempotent: if the user is already a member, returns success without creating a duplicate membership or incrementing `usesCount`.

## Concurrency safety

`joinViaInvite` runs in a transaction that `SELECT ... FOR UPDATE`s the invite row by `tokenHash` before validating it. This serializes all concurrent joins against the same invite — whether from the same user (double-click) or different users racing a usage limit — so the membership-exists check and the `usesCount` increment both see a consistent view. Verified with real concurrent-request tests (`Promise.allSettled`) against the live Postgres container, not mocks.

## Error handling

New `AppError` subclasses (`utils/errors.ts`): `NotFoundError` (404), `ForbiddenError` (403), `InvalidInviteError` (400), `InviteExpiredError` / `InviteRevokedError` / `InviteExhaustedError` (410). Wired into the existing global `error-handler.middleware.ts`, so controllers stay thin — they just await the service call and let errors propagate.

## Tests

- `tests/services/trip.service.test.ts` — successful creation + owner membership; transaction rollback proof (forced FK failure on the second insert leaves no trip row behind).
- `tests/services/invite.service.test.ts` — not-found trip, non-member forbidden, token secrecy (raw token never equals or appears as the stored hash), default `member` role on join, invalid/expired/revoked/exhausted invites, idempotent repeat join, concurrent usage-limit race (exactly one of two simultaneous joins succeeds when `maxUses: 1`), concurrent double-join by the same user (no duplicate membership).
- `tests/routes/trip.routes.test.ts` — auth required on all three endpoints, validation (empty name → 422), non-member generating an invite → 403, full create → invite → join round trip at the HTTP layer.

All against the real local Postgres container (`docker-compose.yml`), not mocked — required for the transaction/concurrency guarantees to mean anything.
