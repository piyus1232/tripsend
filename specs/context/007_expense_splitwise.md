# Module 1 — Expense Groups & Security Foundation



## 1. Goal & Scope

Build the secure foundation for expense groups inside trips. Later modules (expenses, categories, splitting, balances, settlements) will depend on it, so correctness and authorization are the priority.

In scope: DB schema + migration, service/authorization logic, three API endpoints, tests.

Out of scope (do NOT implement): expenses, categories, expense splitting, balances, settlements, frontend UI, group editing/deletion/member management endpoints (only the authorization rules for them must be defined so future modules can reuse them).

Stack: Bun, Elysia, Drizzle ORM, PostgreSQL.

---

## 2. Phase 1 — Inspect the Existing Architecture

Before writing code, review and summarize:

- Existing schema: `users`, `trips`, trip memberships table (name, columns, constraints, whether it has a surrogate `id` and a unique `(tripId, userId)`).
- Authentication middleware / plugin and how the authenticated user is exposed to handlers.
- Existing authorization helpers (e.g. "is user a member of trip") — reuse them; do not duplicate.
- Route/controller/service/repository layering and file layout.
- Validation approach (Elysia `t` / TypeBox or other) and the error-handling/response format.
- Drizzle migration workflow and naming.
- Test setup (runner, DB strategy, fixtures/helpers, how auth is simulated).
- Trip creation, trip join, invitation acceptance, and member removal flows (these interact with the default group; see Section 5).

Output a brief summary: what you'll reuse, what you'll add, and any risks (e.g. trip membership table lacks a unique `(tripId, userId)` constraint, which is needed for the composite FK below).

---

## 3. Database Design

### 3.1 `expense_groups`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid/serial (match project convention) | PK |
| `tripId` | FK → `trips.id` | `ON DELETE CASCADE`, NOT NULL |
| `name` | text/varchar | NOT NULL, trimmed, 1–100 chars (enforce with a `CHECK` on non-empty trimmed value) |
| `createdByUserId` | FK → `users.id` | NOT NULL |
| `isDefault` | boolean | NOT NULL, default `false` |
| `createdAt`, `updatedAt` | timestamp | NOT NULL, default now (follow existing convention) |

Constraints & indexes
- `UNIQUE (id, tripId)` — target for the composite FK from members (see 3.2).
- Partial unique index `UNIQUE (tripId) WHERE isDefault = true` — guarantees at most one default group per trip at the DB level.
- Index on `(tripId)` for listing.
- Composite FK `(tripId, createdByUserId)` → trip memberships `(tripId, userId)` so the creator must be a member of the parent trip at creation time (if the membership table can't support this, enforce in the service and document why).

### 3.2 `expense_group_members`

| Column | Type | Notes |
|---|---|---|
| `id` | PK | match project convention |
| `expenseGroupId` | FK → `expense_groups.id` | `ON DELETE CASCADE`, NOT NULL |
| `tripId` | denormalized | NOT NULL — exists only to enable composite FKs |
| `userId` | FK → `users.id` | NOT NULL |
| `createdAt` | timestamp | NOT NULL, default now |

Constraints & indexes
- `UNIQUE (expenseGroupId, userId)` — no duplicate membership.
- Composite FK `(expenseGroupId, tripId)` → `expense_groups (id, tripId)` — guarantees the member row's `tripId` equals the group's trip.
- Composite FK `(tripId, userId)` → trip memberships `(tripId, userId)` — guarantees at the database level that a group member is a member of the same trip (cross-trip protection). Requires a `UNIQUE (tripId, userId)` on the trip memberships table; add it in the migration if missing (after checking for existing duplicates).
- Index on `(userId, tripId)` to support "groups visible to me in this trip".
- Index on `(expenseGroupId)` is covered by the unique constraint; don't duplicate it.

> If the existing trip membership table is keyed differently (e.g. a surrogate `id` and role/status columns), adapt the references accordingly but keep the same guarantees. Do not invent a parallel membership concept.

### 3.3 Migration

- Generate with Drizzle (`drizzle-kit`), following the repo's migration workflow. Hand-edit the SQL only where Drizzle can't express something (partial unique index, `CHECK`), and keep schema TypeScript and SQL in sync.
- Include a backfill that creates a default group (and member rows for current trip members) for each existing trip, written idempotently.
- Migration must be safe to run on a database that already has data.

---

## 4. Visibility Model

- Default group (`isDefault = true`): visible to every current trip member.
- Non-default groups are private: visible only to users who are current trip members and have a row in `expense_group_members` for that group. No separate `isPrivate` column is needed.
- `isDefault` is never accepted from client input. The default group is only created by the system.

---

## 5. Membership Lifecycle & Revocation (Design Decision)

Rule: trip membership is the root of access. Removing a user from a trip immediately revokes access to every expense group in that trip, regardless of any stale group-membership rows.

Implementation requirements:

1. Every authorization query must join/check current trip membership in addition to group membership. Never rely on `expense_group_members` alone.
2. When a member is removed from a trip (existing removal flow), delete their `expense_group_members` rows for that trip in the same transaction as a cleanup measure. Access control must still be correct even if cleanup is missed (defense in depth).
3. Default group sync: when a user becomes a trip member (trip creation, invitation acceptance, any existing join path), add them to the trip's default group in the same transaction as the membership insert, idempotently (`ON CONFLICT DO NOTHING`). Hook into the existing flows with minimal changes and without altering their public behavior or responses.
4. If a user is removed and later re-added, they re-join the default group automatically but do not regain private group memberships (their old rows were deleted). Document this.
5. `createdByUserId` is historical metadata and is retained after the creator leaves the trip; it grants no access on its own.

Default group creation: create it when a trip is created (same transaction), plus an idempotent `ensureDefaultGroup(tripId)` used by the backfill and as a safety net. It must be concurrency-safe: insert with `ON CONFLICT DO NOTHING` against the partial unique index, then re-select. Never "select then insert" without conflict handling.

---

## 6. Authorization & Security Rules

| Rule | Expected behavior |
|---|---|
| Trip access | Only authenticated members of a trip can access its expense groups. |
| Group creation | Only a current trip member can create a group within that trip. |
| Creator validation | Creator must be a trip member and is always added to the new group (even if omitted from `memberIds`). |
| Member selection | Only existing members of that trip can be added. |
| Private group isolation | Only members of a private group can view its details or membership. |
| List isolation | Listings exclude private groups the requester can't access. |
| Group ID tampering | Knowing another group's ID grants nothing; access is always re-checked server-side. |
| Cross-trip protection | A group can't reference members from a different trip (enforced by service and DB composite FKs). |
| Default group | At most one per trip (partial unique index); includes all current trip members per Section 5. |
| Unauthorized modification | Non-members cannot modify or manage a group. Provide a reusable `assertCanAccessGroup` / `assertCanManageGroup` authorization utility in the service layer for future modules, even though no modification endpoints exist yet. |
| Transaction safety | Group creation + member assignment succeed or roll back together. |

Authorization must be enforced in the service layer on every endpoint, not only at the route level and never only in frontend visibility.

### Information-leak policy
- For a group the requester cannot access, return the same response as a non-existent group (prefer `404 Not Found` with a generic message). Identical status, body shape, and message — no distinguishing details.
- For trip-scoped endpoints, a non-member of the trip should receive the same response the existing codebase uses for inaccessible trips. If the project has no convention, use `404` to avoid revealing trip existence.
- Never include private group names, member lists, counts, or existence hints in error messages or in responses to unauthorized users.
- Where practical, avoid timing differences between "doesn't exist" and "not authorized" (do a single combined lookup rather than load-then-check-then-branch).

---

## 7. API Endpoints

Route handlers must stay thin: parse/validate → call service → map result. All business and authorization logic lives in the service layer.

### 7.1 `POST /trips/:tripId/expense-groups`

Body
```json
{
  "name": "Dinner crew",
  "memberIds": ["<userId>", "<userId>"]
}
```

- `name`: string, trimmed, 1–100 chars.
- `memberIds`: array of user IDs (valid ID format), may be empty or omitted, max length reasonable (e.g. 100), deduplicated server-side.
- Reject unknown/extra fields (notably `isDefault`, `createdByUserId`, `tripId` in the body) or ignore them safely — follow the project's convention, but they must never be trusted.
- The creator is the authenticated user from the auth context and is always included as a member.

Behavior (single transaction)
1. Verify the requester is a current trip member.
2. Validate that all `memberIds` are current members of that trip with one query (`WHERE tripId = ? AND userId IN (...)`) and compare counts. If any are invalid, fail the whole request with a client-safe validation error that doesn't reveal whether those users exist elsewhere.
3. Insert the group (`isDefault = false`), then bulk-insert member rows (creator + selected, deduped) in one statement.
4. Return the created group with its members.

Responses: `201` on success; `400/422` validation; `401` unauthenticated; `404` (or project convention) for non-member of trip.

### 7.2 `GET /trips/:tripId/expense-groups`

- Returns only groups visible to the requester (default group + private groups they belong to), scoped to current trip membership.
- Implement with one query (join on trip membership and group membership, with member count via aggregate or a single grouped follow-up query). No N+1.
- Deterministic ordering (default group first, then by `createdAt`).
- Add pagination only if the project already has a pagination convention.

### 7.3 `GET /expense-groups/:groupId`

- Resolve the group, its trip, and the requester's access in one authorized query (group → trip membership of requester → default or group membership of requester).
- Returns group details and member list (members limited to users who are still current trip members) only if authorized.
- Inaccessible or non-existent → identical `404`.

### Response shape (suggested; align with project conventions)
```json
{
  "id": "...",
  "tripId": "...",
  "name": "...",
  "isDefault": false,
  "createdByUserId": "...",
  "createdAt": "...",
  "updatedAt": "...",
  "members": [{ "userId": "...", "name": "..." }]
}
```
List items may use `memberCount` instead of a full member array. Expose only the minimum user fields needed (no emails or sensitive fields unless the project already does so for trip members).

---

## 8. Application Security Checklist

- [ ] Validate every path param and body with the project's validation library; reject malformed IDs before they reach the DB.
- [ ] Authenticated user ID comes only from the auth context.
- [ ] All related writes in a transaction.
- [ ] Parameterized queries only (Drizzle); no string-built SQL.
- [ ] Consistent, client-safe error responses via the existing error handler; no SQL errors, constraint names, or stack traces leak. Map DB constraint violations (unique/FK) to generic client errors inside the service.
- [ ] Concurrency-safe default-group creation and default-group membership sync.
- [ ] No N+1 queries; no redundant reads (e.g. don't re-fetch what the authorized query already returned).
- [ ] Log server-side errors with detail; return generic messages to clients.
- [ ] Reuse existing auth/membership utilities; extend them rather than copy them.

---

## 9. Tests

Follow the existing test setup and helpers. Cover success paths and security boundaries.

Creation
- Trip member can create a group; response contains correct data.
- Creator is assigned as a member even when omitted from `memberIds`.
- Duplicate IDs in `memberIds` are deduped without error and produce a single membership row.
- Invalid name (empty, whitespace-only, too long) rejected.
- Client-supplied `isDefault`, `createdByUserId`, or `tripId` in body has no effect.
- Unauthenticated request → `401`.

Isolation & tampering
- Non-member of the trip cannot create or list groups.
- Private group is invisible to a trip member who isn't in the group — in list and via direct-ID request (`404`, identical to a non-existent ID).
- A user from another trip cannot access a group even with a valid ID.
- Error responses for "not authorized" and "doesn't exist" are indistinguishable (status + body).
- Private group name/member data never appears in unauthorized responses.

Cross-trip & membership integrity
- Members from another trip cannot be added (service rejects; whole request fails; nothing persisted).
- Direct DB insert of a cross-trip member violates the composite FK (proves DB-level enforcement).
- Duplicate `(expenseGroupId, userId)` insert violates the unique constraint.
- Second default group for the same trip violates the partial unique index.

Transactions & concurrency
- Rollback: if member assignment fails (force a failure, e.g. invalid member in the bulk insert), no group row remains.
- Concurrent default-group initialization (e.g. `Promise.all` of N calls to `ensureDefaultGroup`) results in exactly one default group.
- Concurrent trip joins / invitation acceptances don't create duplicate default-group memberships.

Lifecycle
- New trip has exactly one default group containing the creator.
- Accepting an invitation adds the new member to the default group.
- Removing a user from a trip immediately denies access to all groups in that trip (list returns none, detail returns `404`), even if stale `expense_group_members` rows are artificially left in place.
- Re-added user rejoins the default group but not previously joined private groups.

Regression
- Existing trip and invitation test suites still pass unmodified.

Query efficiency
- List endpoint issues a bounded number of queries independent of group count (assert via query logging/counter if the test setup allows).

---

## 10. Deliverables & Definition of Done

1. Drizzle schema changes + generated migration (including backfill and any required `UNIQUE (tripId, userId)` on trip memberships).
2. Service layer with reusable authorization helpers (`assertCanAccessGroup`, `assertCanManageGroup`, `ensureDefaultGroup`).
3. Three thin route handlers wired into the app.
4. Minimal hooks into existing trip creation / invitation acceptance / member removal flows for default-group sync and cleanup, in the same transactions.
5. Full test suite per Section 9, all passing along with all pre-existing tests.
6. A short summary at the end listing: files added/changed, design decisions made, any deviations from this spec and why, and any follow-ups for later modules.

Done means: migration applies cleanly on an existing database, all tests pass, no authorization is enforced only at the route level, and no response leaks private group existence or data.