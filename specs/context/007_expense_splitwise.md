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

# Module 2 — Main Group Expense Management

## 1. Goal & Scope

Implement backend functionality to create and view expenses in a trip's default/main expense group, building on Module 1's expense-group schema and authorization foundation.

In scope: expense schema + migration, create/list/get expense APIs, service logic, validation, authorization, and tests.

Out of scope: private-group expenses, expense splitting, balances, settlements, expense editing/deletion, frontend/UI, receipt uploads, notifications, and unrelated features.

Stack: Bun, Elysia, Drizzle ORM, PostgreSQL.

## 2. Phase 1 — Inspect the Existing Architecture

Before writing code, review and summarize:

- Module 1's expense_groups and expense_group_members schema, services, and authorization helpers.

- Existing users, trips, trip membership, and authentication middleware.

- Existing route/controller/service layering, validation, error handling, and API response conventions.

- Drizzle schema and migration workflow.

- Existing ID, timestamp, currency, category, and monetary-storage conventions.

- Existing test setup, database fixtures, and authorization helpers.

Reuse existing utilities and conventions. Do not duplicate trip/group authorization logic or refactor unrelated code.

## 3. Database Design

### 3.1 expenses

Create an expenses table linked to the existing expense group.

Column  Type  Notes

id  UUID/serial Primary key; follow project convention

expenseGroupId  FK → expense_groups.id  NOT NULL

description text/varchar  NOT NULL; trimmed and length-limited

amount  integer minor units or PostgreSQL NUMERIC NOT NULL; use one consistent, exact monetary strategy

currency  text/varchar  NOT NULL; follow existing conventions or validate ISO currency codes

category  text/enum NOT NULL if required; follow existing category conventions

paidByUserId  FK → users.id NOT NULL; the user who actually paid

createdByUserId FK → users.id NOT NULL; derived from authenticated user

createdAt timestamp NOT NULL, default now

updatedAt timestamp NOT NULL, default now

Constraints and indexes:

- Foreign key from expenseGroupId to expense_groups.

- Appropriate indexes for listing expenses by group and stable pagination, such as (expenseGroupId, createdAt, id).

- Check constraints for positive amounts and other invariants where practical.

- Avoid floating-point storage or arithmetic for money.

- Choose deletion behavior deliberately so a user's departure does not accidentally erase financial history.

- Do not create expense-split, balance, or settlement tables in this module.

The exact schema must follow the repository's existing conventions and be explained in the implementation summary.

## 4. Scope and Authorization Model

- Module 2 accepts expense creation and reads only for a group's default/main expense group (isDefault = true).

- The requester must be authenticated and a current member of the trip.

- Reuse Module 1's assertCanAccessGroup or equivalent authorization helper.

- The payer must be a current member of the same main group.

- The authenticated user is the expense creator; never trust a client-supplied createdByUserId.

- Resolve the expense's group from the database for individual expense reads; never trust a client-supplied trip/group relationship.

- Private-group expense operations are explicitly out of scope, even though Module 1 supports private groups.

- Unauthorized and non-existent resource responses must follow the project's safe error conventions and must not expose private data.

## 5. API Endpoints

Route handlers must stay thin: validate/parse → call service → map result. Business and authorization logic belongs in the service layer.

### 5.1 POST /expense-groups/:groupId/expenses

Create an expense in the default/main group.

Request body (illustrative; align with project conventions):

{

  "description": "Hotel booking",

  "amount": 10000,

  "currency": "INR",

  "category": "accommodation",

  "paidByUserId": "<userId>"

}

Behavior:

1. Require authentication and validate groupId and body.

2. Verify that the group exists, is the default group, and the requester can access it.

3. Validate and normalize the description, amount, currency, and category.

4. Verify paidByUserId is a current member of the same trip/main group.

5. Derive createdByUserId from authentication.

6. Reject or safely ignore server-controlled fields such as tripId, expenseGroupId, createdByUserId, createdAt, and updatedAt in the request body; never trust them.

7. Insert the expense and return the created record using existing response conventions.

Responses should follow project conventions: success 201; validation errors 400/422; unauthenticated 401; inaccessible resources using the established safe error behavior.

Do not calculate shares or balances and do not create split rows.

### 5.2 GET /expense-groups/:groupId/expenses

List expenses in the default/main group.

- Require authentication.

- Verify group access and ensure it is the default/main group.

- Return only expenses belonging to that group.

- Use bounded pagination according to existing project conventions. Use a stable order such as createdAt DESC, id DESC.

- Validate pagination parameters and enforce a maximum page size.

- Select only required columns.

- If payer/creator display details are included, fetch them efficiently without N+1 queries.

- Never return expenses from another group or trip.

### 5.3 GET /expenses/:expenseId

Retrieve one expense.

- Require authentication.

- Resolve the expense and its group, then verify the requester can access the associated default/main group.

- Return only the authorized expense.

- Follow the project's information-leak policy for inaccessible or non-existent records.

- Do not trust a group ID supplied by the client to authorize the expense.

## 6. Validation & Error Handling

Validate every path parameter and request body using the project's validation approach.

Handle at least:

- Invalid or missing group/expense IDs.

- Unauthenticated requests.

- Non-members and inaccessible groups.

- Attempts to create or read through these endpoints for a private group.

- Payer who is not a current member of the trip/group.

- Empty, whitespace-only, or excessively long descriptions.

- Zero, negative, malformed, or excessive amounts.

- Invalid currency/category values.

- Invalid pagination values and excessive page sizes.

- Attempts to override server-controlled fields.

- Database constraint failures.

Reuse existing error types and response conventions. Never expose SQL errors, constraint names, stack traces, internal object details, or sensitive data to clients.

## 7. Performance & Database Requirements

- Use indexed lookups for group authorization and expense listing.

- Add indexes appropriate for group-scoped queries and stable ordering.

- Avoid full-table scans, N+1 queries, and fetching unnecessary columns.

- Use bounded pagination; follow existing cursor/page conventions.

- Use exact monetary storage and validation.

- Use transactions when multiple related writes are introduced.

- Use Promise.all only for independent operations that can safely run concurrently.

- Do not parallelize dependent writes or operations sharing a transaction connection.

- Do not claim guaranteed O(1) database performance.

## 8. Tests

Follow the existing test setup and fixtures. Cover success paths, validation, and security boundaries.

Creation:

- Authorized trip member can create an expense in the main group.

- Correct creator, payer, group, amount, currency, and category are stored.

- Client-supplied server-controlled fields cannot override trusted values.

- Invalid description, amount, currency, category, and IDs are rejected.

- Payer from another trip or a non-member is rejected.

- Unauthenticated request returns the established 401 response.

Read and isolation:

- Authorized member can list main-group expenses.

- Authorized member can retrieve an individual expense.

- Non-member cannot list or retrieve expenses.

- Private-group IDs cannot be used to create or read expenses through these endpoints.

- Cross-trip/group ID tampering is rejected.

- Inaccessible and non-existent resource responses follow the safe error policy.

- Pagination is bounded, stable, and correctly ordered.

- No N+1 query pattern is introduced where the test setup can verify query behavior.

Regression:

- Module 1 group authorization tests remain passing.

- Existing trip creation, invitation acceptance, and membership lifecycle tests remain passing.

- Full existing test suite passes.

Use database integration tests where possible; do not claim authorization or database guarantees based only on mocked unit tests.

## 9. Migrations

- Inspect the existing Drizzle schema and migration conventions.

- Generate and review a migration for expenses, its constraints, and indexes.

- Ensure the migration is safe for a database that already contains trips and expense groups.

- Do not make destructive changes or delete existing data.

- Do not rely on drizzle-kit push as the production migration strategy.

- Keep the TypeScript schema and migration SQL consistent.

## 10. Scope Restrictions

Implement only:

1. Create an expense in the default/main expense group.

2. List expenses in the default/main expense group.

3. Retrieve one expense with authorization.

4. Required database schema, migration, validation, service logic, authorization integration, and tests.

Do not implement private-group expense operations, expense splitting, equal/custom participant splits, balance calculations, settlements, editing/deletion, frontend/UI, receipt uploads, notifications, currency conversion, or unrelated functionality.

## 11. Deliverables & Definition of Done

1. Drizzle schema and migration for expenses.

2. Three thin API route handlers and corresponding service functions.

3. Reuse of Module 1 authorization helpers and enforcement that these endpoints operate only on the default/main group.

4. Validation, safe error mapping, indexes, and exact monetary storage.

5. Focused tests plus all pre-existing tests passing.

6. A short summary listing changed files, endpoints, migration steps, test results, design decisions, deviations, and follow-ups for later modules.

Done means the migration applies cleanly to an existing database, tests pass, only authorized users can access main-group expenses, and no expense splitting, balances, settlements, or frontend work has been added.

## 12. Implementation Notes

After completing Module 2, save the implementation notes under the project's features/ folder.

# Module 4 — Main Group Expense Splitting

## 1. Goal & Scope

Implement reliable equal splitting for expenses in the existing default/main expense group. Each expense must persist the exact share assigned to every current Main group member so later modules can calculate balances and settlements accurately.

In scope: database schema + migration, split calculation, service/API integration, frontend share preview, validation, authorization, and comprehensive tests.

Out of scope (do NOT implement): private-group expenses, selecting a subset of participants, custom amount/percentage/share splits, balances, debt simplification, settlements/repayments, recurring expenses, and unrelated features.

Stack: Bun, Elysia, Drizzle ORM, PostgreSQL. Follow the existing frontend stack and conventions.

## 2. Phase 1 — Inspect the Existing Architecture

Before writing code, review and summarize:

- Modules 1–3 schema, services, API contracts, authorization helpers, and soft-delete behavior.

- Existing expense amount storage, currency precision, IDs, timestamps, indexes, and migration conventions.

- Existing expense create/edit/delete service transactions and creator-only authorization.

- Existing Add/Edit Expense dialog, expense rows, API client, state/cache updates, and UI component conventions.

- Test runner, database fixtures, real HTTP route tests, migration workflow, and existing test commands.

- How current Main group membership is queried and how trip membership changes are handled.

Reuse existing utilities and conventions. Do not duplicate authorization logic or refactor unrelated code.

Before implementation, provide a brief summary of what will be reused, what will change, and any migration/API compatibility risks.

## 3. Database Design

### 3.1 expense_splits

Create a table to persist one share per participant per expense.

Column  Type  Notes

id  UUID/serial Primary key; follow project convention

expenseId FK → expenses.id  NOT NULL

userId  FK → users.id NOT NULL

shareAmount integer NOT NULL; minor currency units, e.g. paise for INR

createdAt, updatedAt  timestamp Follow existing conventions

Constraints & indexes:

- UNIQUE (expenseId, userId) — one share per user per expense.

- Foreign keys to expenses and users, following existing data-retention conventions.

- Add indexes for fetching shares by expense and by user where useful; do not duplicate indexes already covered by constraints.

- Add a non-negative check for shareAmount where compatible with existing rules.

- Keep amount, paidByUserId, and expenseGroupId in expenses as the source of truth. Do not duplicate them in split rows.

- Validate in the service that each participant belongs to the same Main group as the expense. Inspect the current schema before deciding whether additional composite foreign keys are practical.

### 3.2 Migration & Existing Expenses

- Generate and review the migration using the repository's Drizzle workflow. Keep TypeScript schema and SQL in sync.

- The migration must be safe for a database containing existing Modules 1–3 data.

- Decide and document how existing expenses without split rows will be handled. Do not fabricate historical participants or shares if reliable historical membership data is unavailable.

- Do not use drizzle-kit push as a substitute for the production migration workflow.

## 4. Split Rules & Monetary Correctness

- This module applies only to the default/Main group (isDefault = true).

- On expense creation, split the full amount equally among all current Main group members, including the payer.

- Persist participants and shares as a snapshot. Later membership changes must not silently alter historical splits.

- Store money in integer minor units and never use floating-point arithmetic for monetary calculations.

- Divide the amount using integer arithmetic. Distribute any remainder deterministically, such as by stable user-ID order.

- Every share must be a non-negative integer, and all shares must sum exactly to the expense amount.

- Preserve existing validation rules for zero, negative, minimum, and maximum expense amounts.

- When an expense amount is edited, recalculate shares for the same stored participants in the same transaction.

- Editing description, category, or date must not change shares.

- Changing paidByUserId updates payer metadata but must not silently change the stored participant snapshot.

- Soft deletion must follow Module 3 behavior. Deleted expenses must not appear in normal expense/split reads; retain split rows consistently with existing data-retention conventions.

- If no eligible Main group members exist, fail safely without partial writes.

## 5. Service & API Behavior

Route handlers must stay thin: validate/parse → call service → map result. Business and authorization logic belongs in the service layer.

Inspect existing routes and extend their behavior rather than creating duplicate endpoints without a clear need.

### 5.1 Create Expense

- In the existing expense-creation flow, resolve current Main group members on the server.

- Insert the expense and one equal share per current member in a single database transaction.

- Do not accept client-supplied split amounts or participant lists.

- Return split details in the response if consistent with the documented API contract.

### 5.2 Get/List Expenses

- Include persisted split information needed by the UI.

- Use bounded queries and avoid N+1 lookups.

- Do not expose private-group data or change existing authorization behavior.

- Keep response shapes consistent across create, list, and get endpoints.

### 5.3 Edit Expense

- Preserve Module 3 creator-only edit authorization.

- When the amount changes, update all stored participant shares atomically.

- If any split write fails, roll back the expense update and all split changes.

- Editing other fields must leave shares unchanged.

### 5.4 Delete Expense

- Preserve Module 3 soft-delete behavior and authorization.

- Deleted expenses must be excluded from normal expense and split responses.

- Do not physically delete historical data unless that is already the established convention.

### 5.5 Membership Snapshot & Concurrency

- Use a transaction and a deliberate isolation/locking strategy so concurrent membership changes cannot create partial or duplicate split snapshots.

- Document the chosen semantics for an expense created while a member joins or leaves.

- Never recalculate historical splits merely because group membership changes.

## 6. Frontend Requirements

- Extend the existing Add/Edit Expense dialog; do not create a duplicate form.

- Clearly show “Split equally among all Main group members.”

- Display a live per-member share preview using the same deterministic rounding rule as the backend.

- On edit, display persisted historical participants and shares rather than deriving them from current membership.

- Show a compact split summary in the expense row/details where it fits the existing design.

- Handle loading, validation errors, API errors, success states, and duplicate-submit prevention.

- Refresh totals and expense lists after create/edit/delete using authoritative server results or the existing tested cache strategy.

- Keep the UI responsive and accessible, following existing component conventions.

- Frontend visibility is not authorization; the backend remains authoritative.

## 7. Validation & Error Handling

Use the project's existing validation and error-handling conventions.

Handle at least:

- Invalid expense/group IDs and unauthenticated requests.

- Non-members, cross-trip access, and attempts to use private-group IDs with Main-group endpoints.

- Invalid amounts and unsupported monetary precision under existing rules.

- Missing or inconsistent Main group membership.

- Duplicate split rows, invalid foreign keys, and inconsistent share totals.

- Client attempts to submit or override shareAmount, participant IDs, group IDs, or trusted payer/creator fields.

- Split-write failures during create/edit and transaction rollback.

- Attempts to access or edit soft-deleted expenses according to Module 3 behavior.

Preserve the existing information-leak policy. Never expose SQL errors, constraint names, stack traces, or internal details to clients. Failed operations must leave expense and split data consistent.

## 8. Tests

Follow the existing test setup and use layered coverage: calculation unit tests, service/database integration tests, real HTTP route tests, migration/constraint tests where supported, frontend behavior tests, and regression tests. Do not rely only on mocked unit tests for database or authorization guarantees.

### 8.1 Split Calculation

- Test 1, 2, 3, and many participants.

- Test even splits and remainders, including 100 paise / 3, 40000 paise / 3, and amounts smaller than the participant count where allowed.

- Assert every share is an integer and non-negative, and sum(shares) === expenseAmount.

- Assert remainder allocation is deterministic regardless of input-array order.

- Test smallest valid and largest allowed amounts.

- Test invalid amounts and invalid participant counts.

- If a property-based testing library already exists, generate many amount/count combinations and assert the invariants. Do not add a dependency solely for this.

### 8.2 Create & Database Integration

- Creating an expense stores exactly one split for each current Main group member, including the payer.

- Assert persisted expenseId, userId, and shareAmount values.

- A one-member group receives the full share.

- Missing/inconsistent Main group membership fails safely with no orphan expense or split rows.

- Force a split-insert failure and assert the expense and split writes both roll back.

- Verify duplicate submissions cannot create duplicate participant rows for an expense.

### 8.3 Historical Membership & Concurrency

- A member who joins later is included in new expenses but not earlier expense snapshots.

- Removing a member does not rewrite historical split rows; current access still follows existing authorization rules.

- Concurrent membership changes and expense creation follow documented transaction semantics and never create partial or duplicate snapshots.

- Concurrent edits cannot leave split totals inconsistent with the final persisted amount.

### 8.4 Edit, Delete & Read Regression

- Editing description/category/date leaves amount and shares unchanged.

- Editing amount recalculates shares for the same stored participants.

- Test amount changes that alter remainder allocation.

- Changing payer updates payer metadata without silently changing participants.

- Invalid edits leave the expense and all shares unchanged.

- A forced split-write failure rolls back both expense and share changes.

- Soft-deleted expenses do not appear in normal list/get responses or split payloads.

- Repeated delete and edit/get after deletion follow Module 3 semantics and never resurrect the expense.

- Totals and counts exclude soft-deleted expenses and remain correct after mutations.

### 8.5 Authorization & Information-Leak Tests

- Non-members and cross-trip users cannot create/read/edit/delete expense or split data.

- Main-group-only routes reject private-group IDs.

- Inaccessible and nonexistent resources follow the existing 403/404 policy and response shape.

- Client-supplied participant IDs, shares, group IDs, or payer IDs cannot forge relationships.

- Authorization failures produce no database mutations.

### 8.6 Real HTTP API Contract Tests

- Exercise real requests through app.handle() or the repository's equivalent integration harness.

- Assert status codes, response shapes, serialized amounts, split ordering, and error shapes.

- Cover create/list/get/edit/delete responses and consistency of split data.

- Test malformed IDs, wrong types, invalid amounts, unsupported precision, oversized values, and invalid fields.

- Verify existing Module 2/3 clients and request payloads remain compatible wherever compatibility is promised.

### 8.7 Migration & Database Constraints

- Apply the migration to a database containing existing Modules 1–3 data without loss or corruption.

- Test the documented handling of old expenses without split rows.

- Verify foreign keys, uniqueness constraints, indexes, and applicable checks.

- Directly attempt duplicate (expenseId, userId) rows and invalid foreign keys and assert database rejection.

- Follow repository conventions for migration rollback without affecting unrelated data.

### 8.8 Frontend & Accessibility

- Preview shares match backend rounding for representative amounts and member counts.

- Test loading, validation errors, API failures, and successful create/edit/delete flows.

- Edit mode uses persisted historical shares.

- Prevent double submission while saving.

- Verify totals and lists update correctly after mutations.

- Test labels, keyboard operation, dialog focus handling, and error announcements where supported by the existing test stack.

### 8.9 Regression & Quality Gates

- All Modules 1–3 tests continue to pass.

- Every failure-path test asserts both the returned error and unchanged database state.

- Avoid brittle assertions tied to internal function names or SQL query order unless ordering is part of the API contract.

- Run and report actual results for the full test suite, typecheck, lint, and production build. Do not claim checks passed unless they were run.

## 9. Performance & Database Requirements

- Use indexes for fetching shares by expense and participant.

- Avoid N+1 queries and unnecessary user fields.

- Use transactions for expense + split writes.

- Choose transaction isolation/locking deliberately for membership snapshots and document the trade-offs.

- Keep reads bounded and follow existing pagination conventions.

- Do not add caching before there is a measured need.

- Do not claim guaranteed O(1) database performance.

## 10. Scope Restrictions

Implement only Main group equal splitting and the necessary persistence, service/API integration, frontend preview, validation, authorization, migration, and tests.

Do NOT implement private-group expense workflows, subset selection, custom split modes, balances, debt simplification, settlements, repayments, recurring expenses, or unrelated features.

## 11. Deliverables & Definition of Done

1. Drizzle schema changes and reviewed migration.

2. Persisted expense_splits records and deterministic equal-split calculation.

3. Service/API integration for create/read/edit/delete using existing route conventions.

4. Updated Add/Edit Expense UI with equal-split preview and persisted split summary.

5. High-quality calculation, integration, security, migration, frontend, and regression tests.

6. A short implementation summary listing changed files, migration steps, API changes, actual test results, design decisions, deviations, and follow-ups.

Done means: every split sums exactly to the expense amount, related writes are atomic, historical shares remain stable when membership changes, authorization remains server-side, Modules 1–3 stay compatible, and all checks are run and reported.

## 12. Implementation Notes

After completing Module 4, save implementation notes under the project's features/ folder, following the existing documentation conventions.

# Module 5 — Net Balances & Debt Simplification

## 1. Goal & Scope

Implement Splitwise-style net balance calculation and suggested payments for TripSend's existing Main group expense system.

Module 4 persists each expense's participant shares. Module 5 uses recorded expenses and persisted shares to calculate each member's net position and generate a simplified set of suggested payments that settles the group's net balances.

In scope: balance calculation, debt-simplification algorithm, read API(s), dashboard UI, authorization, validation, performance considerations, and comprehensive tests.

Out of scope (do NOT implement): recording repayments, partial settlement transactions, settlement history, private-group expense workflows, advanced split modes, recurring expenses, currency conversion, and unrelated features.

Stack: Bun, Elysia, Drizzle ORM, PostgreSQL. Follow existing frontend and project conventions.

## 2. Phase 1 — Inspect the Existing Architecture

Before writing code, review and summarize:

- Modules 1–4 schema, expense APIs, persisted split records, soft deletion, and authorization helpers.

- Main group membership and trip-member lifecycle behavior.

- Existing expense totals, currency representation, minor-unit arithmetic, and response conventions.

- Existing route/controller/service layering, transaction patterns, migrations, and test fixtures.

- Existing expense dashboard and API client.

Reuse existing conventions and authorization utilities. Do not duplicate access-control logic or refactor unrelated code.

Before implementation, provide a brief summary of what will be reused, what will change, and any migration/API compatibility risks.

## 3. Balance Calculation

For each eligible member and each currency, calculate:

netBalance = totalPaid − totalShare

Where:

- totalPaid is the sum of amounts actually paid by that member for active, non-deleted expenses in the group.

- totalShare is the sum of that member's persisted shares for those same expenses.

- Positive net balance means the member should receive money.

- Negative net balance means the member owes money.

- Zero means the member is settled within the current expense records.

Requirements:

- Use persisted Module 4 shares; never infer historical shares from current group membership.

- Exclude soft-deleted expenses and their shares from calculations.

- Use integer minor units throughout; never use floating-point arithmetic for money.

- Balance calculations must be deterministic and consistent with expense data.

- Balances must sum to zero for each currency, subject to valid data invariants. Detect and safely surface inconsistent data rather than silently hiding discrepancies.

- Do not combine different currencies into one balance. Calculate and present each currency separately unless a documented currency-conversion feature already exists; currency conversion is out of scope.

- Use bounded, efficient database queries and avoid N+1 query patterns.

## 4. Historical Members & Access

- Financial history must remain consistent when trip membership changes.

- Do not rewrite or discard historical split rows when a member leaves.

- Preserve the existing authorization rule: a former trip member does not regain access merely because historical expenses or splits reference them.

- Define which members appear in the balance view based on existing product access rules. Current authorized trip members should be able to see relevant Main group balances; do not expose private data to non-members.

- A former member's historical shares may still affect the group's financial calculation. Do not silently remove those shares or fabricate a repayment. Document how the UI represents a historical participant who no longer has trip access.

- Module 5 only suggests payments; it must not create repayment or settlement records.

## 5. Debt Simplification

Generate suggested transfers that settle all calculated net balances with as few transfers as practical.

Requirements:

- Debtors are members with negative net balances; creditors are members with positive net balances.

- Match debtor amounts to creditor amounts, emitting transfers in integer minor units.

- Every transfer must have a positive amount, a debtor as payer, and a creditor as recipient.

- The total outgoing amount for each debtor must equal the absolute value of their negative net balance.

- The total incoming amount for each creditor must equal their positive net balance.

- Applying all suggested transfers must bring every included member's net balance to zero.

- Use deterministic tie-breaking (for example, stable user-ID order) so the same balances yield the same suggestions.

- Avoid duplicate, self-directed, zero-value, or negative transfers.

- Do not claim a globally minimum transfer count unless the chosen algorithm actually guarantees it. A deterministic greedy debtor-creditor matching algorithm is acceptable for this module; document its trade-offs.

- Handle a group with no expenses, all-zero balances, one debtor/one creditor, multiple debtors/creditors, and uneven remainders.

- Do not persist suggested transfers as actual settlements.

## 6. API & Service Behavior

Inspect current route conventions and choose endpoints that fit the existing API structure. Avoid creating duplicate or unnecessary endpoints.

Implement service logic to:

- Verify the requester can access the requested Main group using existing server-side authorization helpers.

- Calculate balances from active expenses and persisted shares.

- Return member identity fields needed by the UI, net balances, and totals in a documented response shape.

- Generate simplified suggested transfers from those balances.

- Return separate results per currency.

- Exclude soft-deleted expenses and their shares.

- Keep handlers thin; business logic and authorization belong in the service layer.

- Follow the existing safe error policy for inaccessible and nonexistent resources.

- Never trust client-supplied balances, paid totals, shares, or suggested transfers.

- Keep the calculations read-only. Do not create or update expenses, split rows, repayments, or settlement records.

A suggested response shape, adapted to project conventions, should include the currency, each member's total paid, total share, net balance, and a list of suggested transfers with fromUserId, toUserId, and integer amount in minor units. Include display names only where authorized and needed by the UI.

## 7. Frontend Requirements

Build a clear balance section in the existing Main group expense dashboard.

- Show a summary of total recorded spending and each member's net balance.

- Clearly distinguish “gets back”, “owes”, and “settled” states without implying a repayment has occurred.

- Show suggested transfers in plain language, for example: “B pays A ₹200”.

- Keep currency totals separate; never sum INR and another currency into one total.

- Provide loading, empty, error, and inconsistent-data states.

- For a group with no expenses, show a useful empty state rather than fabricated zero-payment suggestions.

- Refresh balances after successful expense create, edit, or delete using the existing cache/state conventions.

- Make the UI responsive and accessible, and reuse the existing design system.

- Label the transfers as suggestions. Do not show a “Mark as paid” or “Settle” action in Module 5; actual repayment tracking belongs to Module 6.

- Frontend visibility is not authorization; backend access checks remain authoritative.

## 8. Validation & Error Handling

Use existing validation and error conventions.

Handle at least:

- Invalid group IDs and unauthenticated requests.

- Non-members, cross-trip access, and attempts to use private-group IDs with Main group endpoints.

- Missing or malformed expense/split data that violates expected invariants.

- Mixed currencies and invalid monetary values.

- Inaccessible or nonexistent resources according to the existing information-leak policy.

- Database/query failures without exposing SQL details or stack traces.

- Inconsistent totals where total paid does not reconcile with persisted shares for the same included expense set.

Do not silently “fix” financial inconsistencies in read requests. Log diagnostic details server-side, return a safe error response, and document the expected recovery workflow.

## 9. Performance & Data Correctness

- Use aggregate queries or a small bounded set of queries; avoid N+1 lookups.

- Filter out soft-deleted expenses consistently in paid totals and participant shares.

- Use persisted Module 4 split records as the share source of truth.

- Use integer minor units and deterministic sorting.

- Ensure the paid and share totals are based on the same active expense set.

- Do not add balance caches or materialized summaries before there is measured need.

- If the expense volume requires pagination for expense details, balance calculation must still use the complete eligible expense set or a correctly maintained aggregate; never calculate a “total balance” from only the currently displayed page.

- Do not claim guaranteed O(1) performance.

## 10. Tests — Production-Quality Coverage

Use layered testing: pure unit tests for balance/debt algorithms, database/service integration tests, real HTTP route tests, frontend behavior tests, and regression tests. Do not rely only on mocks for database, authorization, or aggregation guarantees.

### 10.1 Net Balance Calculation

- No expenses: all eligible members have zero net balance and no suggested transfers.

- One expense paid by one member and shared equally by all participants.

- Multiple expenses with different payers and different amounts.

- Members who paid more than their share, less than their share, and exactly their share.

- Assert netBalance = totalPaid − totalShare for each member.

- Assert net balances sum to zero for each currency when source data is valid.

- Include zero balances, many members, very large valid amounts, and remainder-cent/paise shares.

- Verify results are deterministic regardless of database row order.

- Verify all arithmetic remains integer-based and does not use floating-point calculations.

### 10.2 Debt-Simplification Algorithm

- One debtor and one creditor.

- Multiple debtors and one creditor.

- One debtor and multiple creditors.

- Multiple debtors and multiple creditors with exact matches and uneven amounts.

- Example: balances A +₹400, B −₹200, C −₹200 produce transfers that settle all three balances.

- Test that each debtor's outgoing total exactly equals their debt and each creditor's incoming total exactly equals their credit.

- Applying the suggested transfers to the starting balances results in zero for every included member.

- No zero, negative, self-directed, duplicate, or unnecessary invalid transfers are emitted.

- Deterministic tie-breaking produces the same output for the same balances regardless of input ordering.

- Empty, all-zero, and already-balanced groups return no transfers.

- Verify the algorithm's documented guarantees without asserting globally minimal transfer count unless the implementation guarantees it.

### 10.3 Currency & Monetary Precision

- Multiple currencies are calculated separately and never netted against each other.

- Different minor-unit precision follows the existing currency model; if the project only supports INR at this stage, explicitly test and document that limitation.

- Very large valid totals do not overflow the chosen storage or runtime representation.

- Rounding in Module 4 shares is respected exactly; Module 5 must not recalculate or redistribute shares.

- Invalid or inconsistent currency/amount data fails safely.

### 10.4 Soft Delete & Historical Membership

- Soft-deleted expenses and their shares are excluded from total paid, total share, net balances, and suggested transfers.

- Editing an expense updates the result based on the current persisted amount and shares.

- A newly joined member affects only expenses whose persisted split includes them; historical splits are not recomputed.

- Removing a member does not erase historical financial records or silently clear a balance.

- A former member's records are handled according to the documented visibility policy and cannot be used to bypass current authorization.

- Deleting or editing expenses in concurrent operations does not yield a response combining paid totals from one data state with shares from another; use a consistent query/transaction strategy where needed.

### 10.5 Authorization & Information-Leak Tests

- Authorized current Main group members can retrieve balances and suggestions.

- Non-members and cross-trip users cannot access balances or infer expense data.

- Private-group IDs are rejected by Main group-only endpoints.

- Inaccessible and nonexistent resources follow the existing status/body policy.

- Authorization failures cause no database mutations.

- Client-supplied balances, totals, and suggested transfers are ignored or rejected; server results are authoritative.

### 10.6 Real HTTP API Contract Tests

- Exercise requests through app.handle() or the existing real HTTP integration harness.

- Assert status codes, response shapes, integer amount serialization, stable ordering, and safe error bodies.

- Test malformed IDs, unauthenticated access, unauthorized access, missing groups, and inconsistent source data.

- Verify that the endpoint does not return soft-deleted expenses or private-group information.

- Confirm existing Module 1–4 endpoints and response contracts remain compatible.

### 10.7 Frontend Tests

- Correctly render positive, negative, and zero balances.

- Render suggested transfers with the correct payer, recipient, and amount.

- Handle no-expense, loading, API-error, and inconsistent-data states.

- Keep currencies separate in summaries and suggested transfers.

- Refresh displayed balances after expense create, edit, and delete.

- Verify there is no action that records a settlement or falsely marks a suggestion as paid.

- Test accessible labels, keyboard operation, and responsive layout behavior where supported by the existing test stack.

### 10.8 Regression & Quality Gates

- All Modules 1–4 tests continue to pass.

- Every failure-path test asserts the returned error and verifies no unintended database mutation occurred.

- Use realistic fixtures with multiple expenses, payers, participants, currencies where supported, and membership changes.

- Avoid brittle assertions tied to internal function names or SQL query order unless ordering is part of the API contract.

- Run and report actual results for the full test suite, typecheck, lint, and production build. Do not claim a check passed unless it was run.

## 11. Scope Restrictions

Implement only net balance calculation, simplified payment suggestions, the required read API/service logic, Main group dashboard UI, authorization, and tests.

Do NOT implement repayment recording, partial settlements, settlement history, “mark as paid”, private-group expense workflows, advanced split modes, currency conversion, recurring expenses, or unrelated functionality.

## 12. Deliverables & Definition of Done

1\. Balance calculation service using active expenses and persisted Module 4 split records.

2\. Deterministic debt-simplification function with documented guarantees and limitations.

3\. Authorized read endpoint(s) and documented response shape.

4\. Main group dashboard UI showing member balances and suggested payments.

5\. Production-quality unit, integration, security, API, frontend, and regression tests.

6\. A short implementation summary listing changed files, API changes, design decisions, deviations, actual test results, and follow-ups for Module 6.

Done means: balances reconcile exactly per currency, suggested transfers settle the calculated net balances, soft-deleted expenses are excluded, historical shares are respected, authorization remains server-side, no actual settlement is recorded, Modules 1–4 remain compatible, and all checks are run and reported.

## 13. Implementation Notes

After completing Module 5, save implementation notes under the project's features/ folder, following existing documentation conventions.


Note- Module 6,7 i have done in chat only so ignore that.

# Module 8 — Private Expense Groups & Isolated Financial Calculations

## 1. Goal & Scope

Extend TripSend's existing expense system to support multiple persistent Private Expense Groups inside the same trip/Main Expense Group. Each Private Expense Group must have its own members, expenses, balances, debt simplification, and settlement history.

The existing Main Expense Group continues to work exactly as it does today. Private Expense Groups must remain financially isolated from the Main Group and from every other Private Expense Group.

Reuse the existing expense, split, balance, debt-simplification, and settlement infrastructure wherever practical. Do not create a duplicate expense-management system.

In scope: schema + migrations, Private Expense Group membership, scope-aware expense operations, isolated balances and debt simplification, scope-aware settlements and undo, backend authorization, frontend UX/UI, and comprehensive tests.

Out of scope: unrelated trip features, currency conversion, advanced split modes, recurring expenses, receipt uploads, notifications, and unrelated refactors.

Stack: Bun, Elysia, Drizzle ORM, PostgreSQL. Follow existing frontend and project conventions.

## 2. Phase 1 — Inspect the Existing Architecture

Before writing code, review and summarize:

- Module 1's expense_groups and expense_group_members schema, default-group behavior, membership lifecycle, and authorization helpers.

- Modules 2–4 expense and split schemas, create/list/get/edit/delete flows, soft-delete behavior, and historical split snapshots.

- Module 5 balance calculation and debt-simplification services, including currency handling and sign conventions.

- The completed settlement implementation: expense_settlements schema, settlement validation, record/list/undo behavior, authorization rules, and how settlements affect net balances.

- Current trip membership and expense-group membership lifecycle behavior.

- Existing route/controller/service/repository layering, validation, error handling, response conventions, and API client patterns.

- Existing frontend trip navigation, expense pages, balance pages, settlement history, dialogs, components, design tokens, and responsive behavior.

- Drizzle schema/migration workflow, test runner, DB fixtures, integration-test strategy, and existing test commands.

Reuse existing utilities and conventions. Do not duplicate authorization, split, balance, or settlement logic. Do not assume the current schema matches the conceptual design below; adapt it after inspecting the repository.

Before implementation, provide a brief architecture summary, proposed schema/API changes, migration risks, and a staged implementation plan.

## 3. Product Model & Terminology

### 3.1 Main Expense Group

- The existing default/Main Expense Group represents the whole trip.

- Existing Main Group expenses, splits, balances, debt simplification, and settlements must continue working exactly as they do today.

- Main Group expenses follow the existing Main Group membership and split rules.

- Existing data must remain valid and must not be silently reclassified.

### 3.2 Private Expense Groups

A Private Expense Group is a persistent subgroup inside the same trip/Main Expense Group.

Examples: Roommates, Bike Trip, Shopping Team.

Each Private Expense Group has:

- A user-defined name.

- A parent Main Expense Group / trip.

- A creator.

- Its own member list, selected from eligible members of the parent trip.

- Its own expenses and persisted expense splits.

- Its own balances and debt-simplification results.

- Its own settlement history.

A trip may contain multiple Private Expense Groups. A user may belong to multiple Private Expense Groups at the same time.

Private Expense Groups are not separate trips and must not duplicate trip-level expense infrastructure.

### 3.3 Financial scope

Every expense and every settlement must belong to exactly one financial scope:

- The existing Main Expense Group; or

- One specific Private Expense Group.

An expense or settlement must never belong to multiple scopes simultaneously. A Private Group's calculations must never include Main Group or another Private Group's records.

### 3.4 Expense splitting behavior

For the initial implementation, a Private Expense Group expense is split equally among the eligible members of that Private Expense Group, using the existing deterministic integer-minor-unit split logic.

Do not add per-expense subset selection or custom split modes in this module unless they already exist and can be reused without expanding scope. The selected members of a Private Expense Group define the participants for that group's expenses.

## 4. Database Design

Inspect the current schema and migrations first. The following is the intended conceptual model; adapt field names, IDs, timestamps, relations, and constraints to repository conventions. Do not duplicate existing tables or columns unnecessarily.

### 4.1 private_expense_groups

Create a table for persistent Private Expense Groups if no equivalent structure already exists.

Suggested fields:

| Column | Type | Notes |

|---|---|---|

| id | UUID/serial | Primary key; follow project convention |

| expenseGroupId | FK → existing expense_groups.id | NOT NULL; parent Main Expense Group |

| name | text/varchar | NOT NULL; trimmed, 1–100 characters |

| createdByUserId | FK → users | NOT NULL; derived from authenticated user |

| createdAt, updatedAt | timestamp | Follow existing conventions |

| lifecycle fields | existing convention | Add only if required by current deletion/archive behavior |

Constraints and indexes:

- Every Private Expense Group belongs to exactly one existing Main Expense Group.

- Validate that the creator is a current member of the parent trip/Main Expense Group at creation time.

- Add indexes for parent group and creator as appropriate.

- Prevent duplicate membership rows in the member table.

- Define deletion/archive behavior deliberately. Do not cascade-delete financial history without an explicit product rule.

### 4.2 private_expense_group_members

Create a membership table if no equivalent structure exists.

Suggested fields:

| Column | Type | Notes |

|---|---|---|

| privateExpenseGroupId | FK → private_expense_groups.id | NOT NULL |

| userId | FK → users.id | NOT NULL |

| joinedAt | timestamp | NOT NULL, default now |

| status/lifecycle fields | project convention | Only if needed by existing membership patterns |

Constraints and indexes:

- Unique (privateExpenseGroupId, userId).

- A user can be added only if they are an eligible current member of the parent trip/Main Expense Group.

- Add indexes that support membership checks and listing Private Groups for a user.

- Where practical, use composite foreign keys/constraints to prevent a membership row from associating a user with a Private Expense Group in a different trip. Otherwise enforce the same invariant in the service and explain the database limitation.

- Do not invent a parallel trip-membership concept. Reuse the existing trip membership table and Module 1 authorization rules.

### 4.3 Existing expenses table

Reuse the existing expenses table. Do not create a separate private_expenses table.

Add a scope discriminator and private-group reference only if the existing schema does not already represent the relationship. Conceptually:

- scope: GROUP or PRIVATE.

- privateExpenseGroupId: nullable FK → private_expense_groups.id.

Required invariants:

- GROUP expenses have privateExpenseGroupId = NULL and belong to the existing Main Expense Group identified by expenseGroupId.

- PRIVATE expenses reference exactly one valid privateExpenseGroupId.

- The referenced Private Expense Group must belong to the same parent Main Expense Group as the expense.

- An expense cannot simultaneously belong to Main Group and Private Group scope.

- Existing expenses must remain Main Group expenses after migration.

- Preserve existing amount, currency, payer, creator, description, category, timestamp, and soft-delete behavior.

Use database constraints where supported, plus service-level validation. Do not rely only on frontend validation.

### 4.4 Existing expense_splits table

Reuse the existing expense_splits table. Do not create a duplicate private split table.

- Main Group expenses continue creating splits according to existing Main Group rules.

- Private Group expenses create splits only for eligible members of that exact Private Expense Group at expense creation time.

- A user who is not a member of that Private Expense Group must not receive a split for its expenses.

- Persist historical participant/share snapshots exactly as the existing system does.

- Later membership changes must not silently rewrite historical splits.

- Continue using integer minor currency units and the existing deterministic remainder distribution logic.

- On amount edits, recalculate shares for the same stored participant snapshot, following the existing expense-edit behavior.

### 4.5 Existing expense_settlements table

Inspect the completed settlement implementation before changing it. Reuse the existing settlement table and service.

Every settlement must identify the exact financial scope it settles:

- Main Group; or

- One specific Private Expense Group.

Conceptually add a scope discriminator and nullable privateExpenseGroupId, or use a more explicit balance-scope reference if that better fits the current schema.

Required invariants:

- A Main Group settlement has no Private Expense Group reference.

- A Private Group settlement references exactly one Private Expense Group belonging to the same parent Main Expense Group.

- A settlement in Private Group A must never reduce balances in Private Group B or the Main Group.

- Preserve existing payer/recipient validation, partial settlement behavior, recorded-by authorization, history, and undo semantics unless a security issue requires a documented correction.

- Do not infer settlement scope from payer/recipient IDs alone; the same users may share multiple scopes.

### 4.6 Migration and backfill

- Use the repository's Drizzle migration workflow.

- Existing expenses and expense_splits must remain Main Group scoped after migration.

- Existing settlements must remain Main Group scoped after migration.

- Backfill existing records explicitly and safely; do not assume a new nullable column automatically guarantees correct semantics.

- Preserve existing records and historical split snapshots.

- Add appropriate foreign keys, indexes, unique constraints, and scope consistency checks.

- Make the migration safe for a database containing real trip, expense, split, and settlement data.

- Keep TypeScript schema definitions and migration SQL in sync.

- Do not use drizzle-kit push as a substitute for the production migration workflow.

## 5. Private Group Membership & Lifecycle

- Only current members of the parent trip/Main Expense Group can be added to a Private Expense Group.

- The creator must be a member of the parent trip and must be included in the Private Expense Group's member list.

- Only authorized users may create a Private Expense Group or manage its membership. Follow the existing product's ownership/management conventions; document the exact permission model before implementation.

- A user may belong to multiple Private Expense Groups in the same trip.

- Removing a user from one Private Expense Group must not remove them from other Private Expense Groups or the Main Group.

- Removing a user from the parent trip must immediately revoke access to every Private Expense Group in that trip, regardless of stale private membership rows.

- Clean up private membership rows on parent-trip removal in the same transaction where practical, but authorization must remain correct even if cleanup is missed.

- Re-adding a user to the trip must not silently restore previous Private Expense Group memberships. They must be explicitly added again.

- Removing a Private Expense Group member must not delete or rewrite their historical splits, balances, or settlement records.

- Define how former members' historical obligations are represented and settled, following existing historical-data behavior.

- Do not silently transfer group ownership or delete financial history.

## 6. Scope-Aware Expense Operations

### 6.1 Create expense

Reuse the existing expense creation service and route patterns, adding explicit scope resolution.

For Main Group expenses:

- Preserve current behavior exactly.

- Resolve current Main Group members and create splits using the existing Main Group logic.

For Private Group expenses:

- Resolve the Private Expense Group from the authorized route/resource context.

- Verify the requester can access the parent trip and is authorized to create expenses in that Private Expense Group.

- Resolve the current eligible members of that exact Private Expense Group on the server.

- Create the expense and all split rows in one transaction.

- Do not accept client-supplied split amounts or participant IDs as authoritative.

- Verify payer eligibility according to the existing payer rules and ensure the payer is a valid participant if the current split rules require it.

- Derive creator identity from authenticated context.

- Reject cross-trip, cross-group, mismatched-scope, and tampered IDs.
6.2 List/get expenses
- Main Group expense endpoints must return only Main Group expenses.

- Private Group expense endpoints must return only expenses belonging to the requested Private Expense Group.

- Every private read must verify current parent-trip membership and Private Expense Group membership.

- A non-member must not learn private expense descriptions, amounts, payer details, participants, or settlement information.

- Preserve soft-delete filtering and stable pagination.

- Avoid N+1 queries and select only required fields.
6.3 Edit/delete expenses
- Reuse existing creator-only edit/delete authorization and soft-delete behavior unless current product rules explicitly differ.

- An expense must be edited or deleted only within its actual persisted scope.

- Changing amount recalculates shares for the same stored participant snapshot, atomically.

- Editing description/category/date must not change participants or shares.

- Do not allow an expense to be moved from Main Group to a Private Group, or between Private Groups, through an ordinary edit request. Treat moving financial records as out of scope unless a separately designed migration workflow is approved.

- Deleted expenses must be excluded from normal expense, split, balance, and settlement calculations according to existing behavior.

## 7. Independent Balance & Debt-Simplification Calculations

### 7.1 Separate financial scopes

Calculate balances independently for:

- Main Group: only Main Group expenses, their persisted splits, and Main Group settlements.

- Private Group A: only expenses, splits, and settlements belonging to Private Group A.

- Private Group B: only expenses, splits, and settlements belonging to Private Group B.

- Any additional Private Expense Group: only records belonging to that exact group.

Never aggregate all trip expenses and attempt to infer private balances from a combined result.

### 7.2 Net balance

Reuse the existing calculation convention and sign direction. Conceptually:

netBalance = totalPaid - totalShare + settlementsSent - settlementsReceived

For a requested scope, include only:

- Paid amounts from active expenses in that exact scope.

- Persisted splits belonging to those same expenses.

- Settlements explicitly belonging to that exact scope.

Use integer minor units throughout. Keep currencies separate exactly as the existing Module 5 implementation does.

### 7.3 Debt simplification

Reuse the existing debt-simplification algorithm, but run it independently for each scope.

- Main Group suggestions use only Main Group balances.

- Private Group A suggestions use only A balances.

- Private Group B suggestions use only B balances.

- Never create a suggested transfer between users based on balances from different scopes.

- Preserve deterministic ordering, integer amounts, and existing algorithm guarantees.

### 7.4 Shared calculation service

Prefer one reusable calculation engine with an explicit scope identity instead of duplicating balance/debt algorithms.

Conceptual type:

type BalanceScope =

  | { type: "GROUP"; expenseGroupId: string }

  | {

      type: "PRIVATE";

      expenseGroupId: string;

      privateExpenseGroupId: string;

    };



calculateBalances(scope: BalanceScope);

Adapt this to existing service patterns. Every database query must filter by the complete scope identity, not only the parent trip or expense group ID.

Do not accept client-calculated balances, paid totals, shares, or suggested transfers.

### 7.5 Isolation example

Suppose:

- Main Group members: Piyush, Rahul, Aman, Karan.

- Private Group A members: Piyush, Rahul, Aman.

- Private Group B members: Piyush, Karan.

If Piyush owes Rahul ₹500 in Private Group A and owes Karan ₹300 in Private Group B:

- Paying Rahul ₹500 changes only Private Group A's balance.

- It does not change Private Group B's balance.

- It does not change Main Group balances.

This must remain true in database queries, services, APIs, UI summaries, and settlement history.

## 8. Scope-Aware Settlements & Undo

- Reuse the existing settlement service and validation logic.

- Record a settlement only within the explicitly selected financial scope.

- Re-derive live balances for that exact scope at mutation time; never trust a client-supplied balance or debt amount.

- Validate that the payer genuinely owes the recipient within that same scope at the time of recording.

- Preserve partial settlement behavior and recomputation semantics.

- Preserve existing authorization rules for who may record a settlement, including the current rule that the recorded-by user must be one of the actual payer/recipient where applicable.

- Preserve existing undo permissions and confirmation behavior, unless the current implementation has a documented security requirement to change them.

- Undoing a settlement must restore only the balance in the settlement's own scope.

- Settlement history must be queried and displayed only within the selected scope.

- A settlement cannot be used to offset a debt from another Private Group or the Main Group, even when the same payer and recipient are involved in multiple groups.

- Make settlement writes and balance validation atomic using the existing transaction/concurrency strategy.

## 9. Backend API & Authorization

Inspect existing route naming and API conventions first. Extend them consistently rather than introducing a disconnected API style.

Required capabilities:

- Create a Private Expense Group.

- List Private Expense Groups visible to the requester within a trip.

- Get Private Expense Group details and members.

- Add/remove members with parent-trip membership validation and authorization.

- Rename a Private Expense Group if supported by existing product permissions.

- Create/list/get/edit/delete expenses in a specific scope.

- Fetch balances and simplified debts for a specific scope.

- Record/list/undo settlements for a specific scope.

Authorization requirements:

- Validate current parent-trip/Main Expense Group membership.

- Validate Private Expense Group membership for every private read and write.

- Only authorized users may manage Private Expense Group settings and membership.

- Do not expose private group names, member lists, expense descriptions, amounts, payer details, participants, balances, or settlement history to non-members.

- Validate that every ID belongs to the same parent trip and exact scope.

- Never trust client-supplied scope, group membership, split amount, balance, or settlement amount without server-side validation.

- Recalculate financial eligibility from persisted records at mutation time.

- Prevent IDOR vulnerabilities by checking authorization in the service layer on every relevant read and write endpoint, not only in frontend visibility or route middleware.

- Follow Module 1's information-leak policy: inaccessible and non-existent private resources should have indistinguishable safe responses, following the project's established convention.

- Keep route handlers thin: validate/parse → call service → map result.

## 10. UX / UI Requirements — Highest Priority

Core principle: users must always understand which group they are viewing and exactly who will share an expense. There must be no ambiguity between Main Group and Private Group activity.

The interface must be simple, obvious, and difficult to misuse. Avoid complicated terminology, hidden scope rules, crowded screens, or workflows that make users guess who can see or owes an expense.

### 10.1 Make the active group unmistakable

- Always identify the current context as Main Group or Private Group · [group name].

- Show the selected group clearly in the page header and navigation context.

- Use plain-language labels. Never expose technical labels such as GROUP, PRIVATE, scope, or ledger in ordinary user-facing UI.

- Do not rely only on color, a tiny icon, or a subtle highlight to distinguish scopes.

- Keep the selected group context visible while navigating between Expenses, Balances, and Settlements.

### 10.2 Simple group navigation

- Within a trip, provide a clear way to switch between Main Group and Private Groups.

- Use a simple group selector or clearly separated navigation section, following the existing TripSend navigation patterns.

- Display Private Groups using their user-created names, such as Roommates or Bike Trip.

- Do not mix expenses from different scopes into one undifferentiated list by default.

- If an existing trip-wide activity view includes multiple scopes, label every item with its owning group and make the scope clear before users open or act on it.

### 10.3 Expense creation must prevent wrong-scope mistakes

When creating an expense:

- Clearly show the group where the expense is being created.

- Create it only in the currently selected scope.

- Clearly show who will share the expense.

- In Main Group, explain that it is shared with Main Group members.

- In a Private Group, show the Private Group name and the members who will share it.

- Never make users infer participants from an icon, color, or hidden setting.

- If the target group changes, update the displayed group name and participant preview before submission.

- Never silently move an expense between groups.

- Use contextual submit wording where helpful, such as Add expense to Roommates, instead of an ambiguous generic action.

- Prevent duplicate submission and show clear validation/error feedback.

### 10.4 Private Group creation

Keep the flow short and understandable:
1. Enter a group name.
2. Select members from eligible trip members.
3. Review the selected members.
4. Create the Private Expense Group.
Explain in plain language that expenses and balances in this group are separate from the Main Group and other Private Groups. Do not overload the flow with advanced financial settings.

### 10.5 Group overview

Each group should have a focused overview showing:

- Group name and member list/count.

- Total expenses in this group only.

- Current user's balance in this group only.

- Clear navigation to Expenses, Balances, and Settlements.

Do not show combined totals as if they belong to the selected group. If trip-wide totals appear elsewhere, label them explicitly as trip-wide and never mix them into a group's balances.

### 10.6 Expenses, balances, and settlements UI

- Expenses: show only expenses belonging to the selected scope by default.

- Balances: show only balances and suggested transfers belonging to the selected scope.

- Settlements: show only settlement history belonging to the selected scope.

- Clearly label the current group on all three pages.

- Make it difficult to record or undo a settlement in the wrong group.

- Never show a combined balance that could be mistaken for a scope-specific balance.

- Preserve existing confirmation and authorization patterns for financially meaningful actions.

### 10.7 Visual design

- Inspect and follow existing TripSend components, spacing, typography, color tokens, dialogs, and responsive conventions.

- Keep the interface clean, calm, and easy to scan.

- Use clear hierarchy and whitespace.

- Avoid excessive cards, borders, gradients, decorative illustrations, and unnecessary badges.

- Do not rely on color alone to distinguish Main and Private Groups; use explicit names and text labels.

- Ensure mobile layouts are equally understandable.

- Include loading, empty, error, and permission-denied states.

- Empty states should explain the next useful action in plain language.

- Do not redesign unrelated pages or introduce a new visual design system.

### 10.8 Prevent confusing/destructive actions

- Clearly distinguish deleting a Private Expense Group from leaving it.

- Before deleting/archiving a Private Expense Group, explain what happens to its expenses, splits, balances, and settlements.

- Follow the existing product's deletion policy. Never cascade-delete financial history without an explicit approved rule.

- Do not show actions to unauthorized users.

- Never imply that a Private Group expense is shared with the whole trip.

## 11. Membership History & Financial Data Retention

- Adding a new member affects only expenses created after they join; it must not rewrite historical split snapshots.

- Removing a member must not erase their historical obligations, shares, or settlement records.

- A former member must not retain access to private group information merely because historical financial records still reference them.

- Keep historical records available to authorized current members for correct accounting, following existing product policy.

- Define behavior for a user removed from the parent trip, a user removed from one Private Group, and a user later re-added to the trip.

- Do not silently clear balances, fabricate settlements, or transfer obligations when membership changes.

- Document any lifecycle edge case not already defined by Modules 1–7 before implementing it.

## 12. Validation, Error Handling & Performance

- Validate every path parameter and request body using the project's existing validation approach.

- Reject malformed IDs, invalid names, duplicate memberships, non-trip members, cross-trip references, and mismatched expense/settlement scopes.

- Reject client attempts to override trusted creator, group, scope, participant, split, balance, or settlement fields.

- Use parameterized Drizzle queries only.

- Map database constraint failures to safe client errors using existing conventions.

- Never expose SQL errors, constraint names, stack traces, or private data to clients.

- Use indexes for parent-group listing, private membership checks, scope-filtered expenses, splits, balances, and settlement history.

- Avoid N+1 queries and unbounded reads.

- Use transactions for group creation + member assignment, expense + split writes, and settlement mutations.

- Use a consistent transaction/isolation strategy so concurrent membership changes, expense creation, and settlement operations cannot produce partial or cross-scope financial state.

- Do not add caching or materialized summaries before there is a measured need.

## 13. Tests — Production-Quality Coverage

Follow existing test setup. Use layered unit, database integration, real HTTP API, frontend, migration/constraint, and regression tests. Do not rely only on mocks for database or authorization guarantees.

### 13.1 Private Expense Group management

- Authorized trip member can create a Private Expense Group.

- Creator is included as a member.

- Eligible trip members can be selected and added.

- Users from another trip or non-members are rejected.

- Duplicate membership is prevented.

- A user can belong to multiple Private Expense Groups.

- Listing returns only groups visible to the requester.

- Non-member cannot retrieve a private group's details or member list, including by guessing/knowing its ID.

- Unauthorized responses follow the same safe status/body policy as nonexistent resources.

- Parent-trip removal immediately revokes access to all private groups, even if stale membership rows remain.

- Re-adding a user to the trip does not silently restore old private memberships.

### 13.2 Expense scope and split isolation

- Existing Main Group expense creation/list/get/edit/delete behavior remains unchanged.

- Main Group expenses create splits using the existing Main Group participant rules.

- Private Group A expenses create splits only for A members.

- Private Group B expenses create splits only for B members.

- A user belonging to both A and B has separate split records for each group's expenses.

- A non-member cannot read private expense details or split information.

- Cross-trip, cross-group, and mismatched-scope IDs are rejected.

- Editing an amount recalculates shares only for the stored participant snapshot in that same scope.

- Soft-deleted expenses are excluded from normal reads and calculations.

- Expense and split writes roll back together on failure.

### 13.3 Balance isolation

- Main Group balances exclude every Private Group expense and settlement.

- Private Group A balances exclude Main Group and Group B expenses and settlements.

- Private Group B balances exclude Main Group and Group A expenses and settlements.

- Users who belong to multiple Private Groups have independent balances in each.

- Net balances reconcile to zero per currency for valid source data.

- Debt simplification never creates cross-scope transfers.

- Soft-deleted expenses are excluded consistently.

- Historical split snapshots are respected after membership changes.

### 13.4 Settlement isolation

- Main Group settlement changes only Main Group balances.

- Private Group A settlement changes only A balances.

- Private Group B settlement changes only B balances.

- A settlement cannot be recorded against a debt from another scope.

- Partial settlement recomputes the remaining debt only within the same scope.

- Undo restores only the relevant scope's balance.

- Existing recorded-by authorization and undo permissions remain enforced.

- Settlement history queries never mix scopes.

- Concurrent settlement attempts cannot over-settle or apply a payment to the wrong scope.

### 13.5 UX and frontend tests

- Active group name and scope are clearly visible on Expenses, Balances, and Settlements pages.

- Switching groups updates all relevant data and participant context.

- Expense creation clearly shows who will share the expense before submission.

- Main Group and Private Group expenses cannot be confused in lists or details.

- Private Group creation clearly explains that it is separate from Main Group calculations.

- Empty, loading, error, and permission-denied states are understandable.

- Mobile layouts preserve clear scope context.

- Destructive actions show appropriate confirmation and consequences.

- Test keyboard operation, accessible labels, dialog focus, and error announcements where supported by the existing test stack.

### 13.6 Migration, API, security, and regression tests

- Migration applies to a database containing existing Modules 1–7 data without loss or corruption.

- Existing expenses and settlements remain Main Group scoped after migration.

- Database constraints reject invalid scope/group combinations and cross-trip membership references where implemented.

- Real HTTP tests verify response shapes, status codes, safe errors, and scope isolation.

- IDOR tests cover every private read and write endpoint.

- Existing Modules 1–7 test suites continue passing.

- Every failure-path test verifies both the returned error and unchanged database state where appropriate.

- Run and report actual results for full tests, typecheck, lint, and production build. Do not claim checks passed unless they were run.

## 14. Implementation Workflow

Work incrementally. Do not implement the entire feature as one unreviewed change.

1\. Inspect Modules 1–7 and report the actual current architecture, schema, service flows, authorization rules, and frontend conventions.

2\. Propose the smallest compatible schema changes for Private Expense Groups, membership, expense scope, and settlement scope.

3\. Explain the migration/backfill strategy for existing expenses, splits, and settlements before changing data.

4\. Implement Private Expense Group persistence, membership management, and authorization.

5\. Add scope-aware expense create/list/get/edit/delete behavior while preserving Main Group behavior.

6\. Add independent balance and debt-simplification calculations using the existing calculation engine.

7\. Add scope-aware settlement recording, listing, and undo using the existing settlement engine.

8\. Implement the simple, unmistakable UX for switching groups and managing Private Expense Groups.

9\. Add and run focused tests after each stage.

10\. Run the full test suite, type checks, lint, and relevant production build checks.

Do not perform unrelated refactors. Follow existing project conventions and reuse existing components and services. If implementation reveals a conflict with this specification or existing Modules 1–7 behavior, stop and explain the conflict before making a destructive or breaking change.

## 15. Deliverables & Definition of Done

1\. Drizzle schema changes and reviewed migrations, including safe backfill of existing financial records.

2\. Private Expense Group persistence and membership services with reusable authorization helpers.

3\. Scope-aware expense operations reusing existing expense and split tables.

4\. Independent Main Group and per-Private-Group balance/debt-simplification results.

5\. Scope-aware settlement record/list/undo behavior reusing existing settlement infrastructure.

6\. Simple, clear frontend navigation and group-scoped Expenses, Balances, and Settlements experiences.

7\. Production-quality tests covering isolation, authorization, membership lifecycle, settlements, migrations, UI, and regressions.

8\. A short implementation summary listing files added/changed, migration steps, API changes, design decisions, deviations, actual test results, and follow-ups.

Done means:

- A trip can contain multiple Private Expense Groups.

- Each Private Expense Group has its own members.

- Every expense and settlement belongs to exactly one financial scope.

- Main Group calculations are unaffected by Private Group activity.

- Every Private Expense Group has independent balances, debt simplification, and settlements.

- Cross-scope settlement contamination is impossible.

- Private data is protected by backend authorization.

- Historical splits and settlements remain accurate after membership changes.

- The UI makes the active group and expense participants unmistakably clear.

- Users cannot easily confuse Main Group expenses with Private Group expenses.

- Existing Modules 1–7 workflows and tests continue working.

- All migrations and quality checks are actually run and reported.

## 16. Final Product Principle

One trip. One existing Main Expense Group. Multiple optional Private Expense Groups. One reusable expense engine. Completely separate financial calculations and an unmistakably clear user experience.

## 17. Implementation Notes

After completing this module, save implementation notes under the project's features/ folder, following existing documentation conventions.