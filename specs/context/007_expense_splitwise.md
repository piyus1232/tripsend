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
Column	Type	Notes
id	UUID/serial	Primary key; follow project convention
expenseId	FK → expenses.id	NOT NULL
userId	FK → users.id	NOT NULL
shareAmount	integer	NOT NULL; minor currency units, e.g. paise for INR
createdAt, updatedAt	timestamp	Follow existing conventions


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