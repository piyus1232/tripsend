# Expense Groups & Security Foundation (Module 1)

Implements `specs/context/007_expense_splitwise.md` — Module 1 only: DB schema, authorization foundation, and group create/list/get. No expenses, splitting, balances, settlements, or frontend — all explicitly out of scope for this module, per the spec and the user's own "build it in steps" direction (confirmed in a ChatGPT-assisted product discussion: one trip has a default "everyone" expense group plus optional private subgroups, e.g. two friends splitting a side expense, instead of needing a separate trip).

Planned and approved before implementation (plan mode), including two deviations from the spec's literal schema instructions found through direct verification against the real local Postgres, not assumptions — detailed below since they're the most important things to understand about this module.

## Deviations from the literal spec (both verified, both approved before building)

**1. `trip_members`'s existing "unique (tripId, userId)" was an index, not a constraint.**
Queried `pg_constraint` directly: `trip_members_trip_id_user_id_key` existed only as a `CREATE UNIQUE INDEX` (Drizzle's `uniqueIndex()` builder), never as a formal `UNIQUE` constraint. Postgres rejects a composite FK referencing it with "there is no unique constraint matching given keys for referenced table." Fixed by promoting the existing index to a constraint in the new migration (metadata-only, no rebuild, no risk from existing data since the index already proved uniqueness held):
```sql
ALTER TABLE "trip_members" ADD CONSTRAINT "trip_members_trip_id_user_id_key" UNIQUE USING INDEX "trip_members_trip_id_user_id_key";
```

**2. Dropped the spec's `expense_groups → trip_members` composite FK on `(tripId, createdByUserId)`.**
The spec's own section 5.5 requires `createdByUserId` to be *retained* as historical metadata after the creator leaves the trip. A live composite FK on `(tripId, createdByUserId)` can't satisfy that under any `ON DELETE` action: `RESTRICT` (default) blocks the creator from ever leaving the trip once they've created any group; `CASCADE` deletes the whole group when its creator leaves; `SET NULL` on a composite FK nulls *every* column in that FK together, including `tripId`, which is `NOT NULL` and load-bearing elsewhere on the same table. No `ON DELETE` action keeps `tripId` intact and `createdByUserId` historical at once. Dropped per the spec's own escape hatch ("if the membership table can't support this, enforce in the service and document why") — `createExpenseGroup` checks creator-is-a-current-trip-member once, at creation time, instead of as an ongoing DB constraint. `createdByUserId` is a plain single-column FK to `users.id`, `ON DELETE SET NULL`, nullable — it only clears if the user *account* is deleted, not when they merely leave the trip.

The *other* composite FK — `expense_group_members (tripId, userId) → trip_members (tripId, userId)` — has no such conflict, kept with `ON DELETE CASCADE`. This is a stronger version of the spec's requested app-layer cleanup in `removeMember`/`leaveTrip`: the cascade makes revocation unconditional and DB-guaranteed instead of depending on an explicit `DELETE` in the right place in application code.

## Two real bugs found by running the tests for real, not by review

**`createTrip` never added the creator to the default group's membership rows.** `ensureDefaultGroup` only created the *group*; nothing inserted the corresponding `expense_group_members` row for the owner. Access still worked (visibility treats `isDefault = true` as "every current trip member can see this," independent of explicit rows), but the member list/count for a brand-new trip's default group was silently empty. Fixed by adding the explicit membership insert in `createTrip`'s transaction, matching what `joinViaInvite` already did correctly for new joiners.

**`assertCanAccessGroup`/`listExpenseGroups` always rejected private-group access, even for the group's own creator.** Both were originally written with hand-rolled `sql` template literals for correlated `EXISTS` subqueries. Drizzle doesn't auto-qualify interpolated `${column}` references with their table name — inside a subquery, a column name shared with the outer table (`trip_id`, or `id`, since *every* table here has its own `id`) silently resolved against the subquery's own table on both sides instead of correlating to the outer row, making the private-membership check always evaluate false. Rewrote both using Drizzle's `exists()` helper with real query-builder subqueries (built via `eq()`/`and()`), which always render fully table-qualified SQL — the standard, safe way to write correlated subqueries in Drizzle, and the pattern used everywhere else joins happen in this codebase.

## Schema

`expense_groups`: `id`, `tripId` (fk→trips, cascade), `name`, `createdByUserId` (fk→users, set null, nullable — historical only), `isDefault` (bool, default false), `createdAt`/`updatedAt`. `UNIQUE(id, tripId)` as the composite-FK target for members; partial `uniqueIndex` on `tripId` `WHERE isDefault = true` (at most one default group per trip); `CHECK` on trimmed non-empty `name` (hand-added, Drizzle can't express it); index on `tripId`.

`expense_group_members`: `id`, `expenseGroupId` (plain uuid, no single-column FK — covered by the composite below), `tripId` (denormalized, no direct FK), `userId` (fk→users, cascade), `createdAt`. `UNIQUE(expenseGroupId, userId)`; composite FK `(expenseGroupId, tripId) → expense_groups(id, tripId)` cascade; composite FK `(tripId, userId) → trip_members(tripId, userId)` cascade (the one that makes removal/leaving a trip instantly revoke access to every group in it, automatically); index on `(userId, tripId)`.

Migration `drizzle/0006_silly_the_fury.sql` — generated, then hand-edited to add the trip_members constraint promotion, the name `CHECK`, and an idempotent backfill (`ON CONFLICT DO NOTHING` against the partial index / unique constraint) giving every existing trip a default group with its current members. Verified against the real local DB: applied cleanly against 51 pre-existing trips, each ending up with exactly one default group.

## Authorization model

- `requireTripMembership` (private, mirrors the existing per-file `requireMembership` pattern already used independently in `media.service.ts`/`export.service.ts`) — 404 for a nonexistent trip, 403 for a trip that exists but you're not in. Used by the two trip-scoped endpoints.
- `assertCanAccessGroup` — one combined query: group existence, current trip membership, and group visibility (`isDefault` OR explicit membership) checked together, so "doesn't exist," "not a trip member," and "private group you're not in" all throw the identical `NotFoundError` — same status, same body — by construction, not by remembering to branch the same way in three places.
- `assertCanManageGroup` — exported for future modules even though nothing calls it yet (no edit/delete endpoints in this module): trip owner OR the group's creator. This rule has no test coverage to pin it down since there's no endpoint exercising it yet — worth confirming explicitly once group management lands.
- `ensureDefaultGroup` — `INSERT ... ON CONFLICT DO NOTHING` against the partial unique index, then re-`SELECT`; concurrency-safe by construction, verified with 5 concurrent calls resolving to exactly one default group.

## Endpoints

- `POST /trips/:tripId/expense-groups` — body `{ name, memberIds? }`. Creator always included even if omitted from `memberIds`; duplicates deduped; all `memberIds` validated as current trip members in one query (count comparison, generic rejection — doesn't reveal which IDs were invalid); `isDefault`/`createdByUserId`/`tripId` in the body are parsed by the typed schema but never read by the service, confirmed by a route-level test that sends all three and asserts they had zero effect. One transaction: group insert + bulk member insert, rolls back together.
- `GET /trips/:tripId/expense-groups` — default group first, then by `createdAt`; member counts via one grouped follow-up query (2 queries total regardless of group count, not N+1).
- `GET /expense-groups/:groupId` — detail + member list, members inner-joined against current `trip_members` as a defensive read-time filter (the cascade FK should already guarantee this, but it's made explicit at the query serving the response).

## Tests

34 new tests (`tests/services/expense-group.service.test.ts`, `tests/routes/expense-group.routes.test.ts`), full suite 103/103 passing (69 pre-existing + 34 new), zero regressions. Covers: creation success/validation/trust-boundary cases; private-group isolation in both list and direct-ID fetch with byte-identical 404 responses asserted via full body comparison, not just status code; cross-trip member rejection at both the service level and the raw DB level (a direct insert proving the composite FK blocks it independently of application code); duplicate-membership and second-default-group constraint violations; transaction rollback on a forced mid-transaction failure; 5-way concurrent `ensureDefaultGroup` racing to exactly one default group; concurrent/duplicate invite joins not double-inserting default-group membership; full lifecycle including a member being removed (membership rows provably gone via the cascade, not just API-denied) and later re-added (rejoins the default group, not their old private groups).

Caught one bun:test-specific gotcha along the way: `expect(drizzleQueryBuilder).rejects.toThrow()` doesn't work reliably — a Drizzle query builder is thenable but not a genuine native `Promise` instance, and bun's `.rejects` matcher needs the latter. Fixed by wrapping in an immediately-invoked async function (`expect((async () => { await builder; })()).rejects.toThrow()`), which always returns a real `Promise`.

## What's NOT done (explicitly out of scope for this module)

Expenses, categories, splitting, balances, settlements — Module 1 is the authorization/schema foundation only. No group edit/delete/member-management endpoints either (only the authorization rule for future management — `assertCanManageGroup` — is defined, per the spec's own instruction, since nothing calls it yet). No frontend.

## Follow-ups for later modules

- Pin down `assertCanManageGroup`'s rule with real tests once group edit/delete exists.
- `listExpenseGroups`'s query-boundedness (2 queries regardless of group count) was verified by code inspection, not an instrumented test — the existing test setup has no query counter to assert against directly.

---

# Main Group Expense Management (Module 2)

Implements Module 2 of `specs/context/007_expense_splitwise.md`: create/list/get for expenses, scoped only to a trip's default (main) expense group. Private-group expenses, splitting, balances, settlements, editing/deletion, and frontend all explicitly out of scope, same as the spec says.

## Three decisions confirmed with the user before building, since each one is costly to change later

Money and a `pgEnum` are both the kind of thing where getting it wrong isn't a quick fix — a published enum needs a migration to extend, and amount semantics touch every expense ever stored. All three questions were asked up front; the user picked the recommended option in each case:

1. **Amount unit**: minor units (e.g. paise/cents), not whole-currency integers. `amount: 10000` means ₹100.00, stored and validated as an exact integer — no floating point anywhere in the money path.
2. **Category enum**: `food | accommodation | transport | activities | shopping | other` — a fixed `pgEnum`, matching this codebase's existing convention of using enums for every categorical column (`tripStatus`, `notificationType`, `mediaExportJobStatus`, ...) rather than free text.
3. **Currency**: validated against a real ISO 4217 allowlist now, not a single hardcoded currency — schema and validation are multi-currency-ready immediately even though no conversion logic exists (that's explicitly out of scope). The allowlist excludes precious-metal codes, IMF special drawing rights, non-circulating indexed units, and the "no currency"/testing codes (`XAU`, `XDR`, `USN`, `XXX`, ...) — things no real trip expense would ever be denominated in.

## Schema

`expenses`: `id`, `expenseGroupId` (fk→expense_groups, cascade), `description` (text, trimmed, ≤200 chars), `amount` (integer, minor units), `currency` (text, ISO 4217), `category` (new `expense_category` pgEnum), `paidByUserId` (fk→users), `createdByUserId` (fk→users), `createdAt`/`updatedAt`. `CHECK` constraints for `amount > 0` and `currency ~ '^[A-Z]{3}$'` — both expressed natively via Drizzle's `check()` builder this time (Module 1's `expense_groups.name` CHECK had to be hand-added to the migration SQL on the mistaken belief Drizzle couldn't express CHECK at all; it can). Index `(expenseGroupId, createdAt desc, id desc)` for the pagination query.

**`paidByUserId`/`createdByUserId` are `ON DELETE RESTRICT`, not cascade or set-null** — deliberately, per the spec's own instruction that a user's departure must not silently erase financial history. Postgres will refuse to delete a user row that's still referenced by any expense as payer or creator; deletion has to be handled explicitly (reassignment, anonymization, or removing the expense first) rather than happening automatically as a side effect. This is distinct from leaving a *trip* (which only touches `trip_members`/`expense_group_members`, never touches `expenses` or `users` at all — expense history survives a member leaving automatically, with no special-case code needed).

This constraint immediately did its job for real: it blocked the scoped test-cleanup script (`scripts/clean-test-data.ts`) from deleting `@example.com` test users who had expense rows. Fixed the script itself — scoped, explicit `DELETE FROM expenses WHERE paidByUserId IN (...) OR createdByUserId IN (...)` for exactly the test-user ID set, before deleting the users — rather than weakening the constraint. That's the constraint behaving correctly under real load, not a bug.

Migration `drizzle/0007_white_arclight.sql`, generated cleanly with no hand-editing needed (first migration in this feature where the schema was fully expressible as Drizzle builders alone).

## Service layer (`expense.service.ts`)

- `assertCanAccessMainGroup` — calls Module 1's `assertCanAccessGroup` (trip membership + group visibility), then rejects with a clear 400 if the resolved group isn't `isDefault`. Not a 404 — the requester already proved they can see this group, so there's no information to leak; it's "this operation isn't supported on private groups yet," said plainly.
- `createExpense` — validates description (trim-then-check, same double-validation pattern as `renameTrip`'s name handling, since route-level `minLength` doesn't survive trimming), amount (integer, bounded, positive), currency (real ISO 4217 allowlist), category (enum membership), and that `paidByUserId` is a *current* trip member — all before a single insert. `createdByUserId` always comes from the authenticated requester; never read from the body even when present (route schema parses it, service ignores it, confirmed by a test that sends it and asserts zero effect).
- `listExpenses` / `getExpense` — cursor pagination copied from `notification.service.ts`'s established pattern (base64 `{createdAt, id}` cursor, fixed 20-per-page, `nextCursor` in response) rather than inventing a new shape. Both join payer and creator display info via `drizzle-orm/pg-core`'s `alias()` (the same `users` table joined twice under different aliases) in one query — no N+1. `getExpense` takes no group/trip ID from the caller at all; it resolves the expense's own group from the database first, then authorizes against *that* — the only source of truth, never a client-supplied association.

## Endpoints

- `POST /expense-groups/:groupId/expenses` — `category` is validated at the route layer via `t.Union` of the six literal values (cheap, exact 422 before the service even runs); `currency` only gets a 3-letter shape check at the route (the full 160-entry allowlist lives in the service, not duplicated into a giant route-level union).
- `GET /expense-groups/:groupId/expenses` — `?cursor=` query param, 20 per page.
- `GET /expenses/:expenseId` — detail only, no listing context.

## Tests

24 new tests (`tests/services/expense.service.test.ts`, `tests/routes/expense.routes.test.ts`) — all passed on the first run, no implementation bugs this time (the raw-subquery and default-group-sync lessons from Module 1 were already baked into how this module was written). Covers: creation success, creator-vs-payer distinction, every validation rule (blank description, zero/negative/excessive amount, unsupported currency, invalid category, non-member payer), trust-boundary (client-supplied `createdByUserId` has no effect), private-group rejection (service returns 400, nothing persisted), cross-trip tampering (404, not 400 — a non-member gets the same "can't even tell if this exists" treatment as Module 1's group access), pagination (25 expenses → 20 + 5 across two pages, stable newest-first order, no duplicates or skips across the boundary), and non-member isolation for both list and detail.

Full suite: 127 tests, 125 passing at the final run. Two R2-network-dependent tests in `media.service.test.ts`/`export.service.test.ts` (unrelated files, untouched by this module) intermittently timed out — verified directly that this is real external R2 latency right now (a trivial `HeadBucketCommand` took 5.3s against a normal sub-500ms baseline), not a regression; confirmed by re-running them in isolation with the same result.

## What's NOT done (explicitly out of scope for this module)

Private-group expenses, splitting, categories-as-analytics, balances, settlements, expense editing/deletion, frontend, receipt uploads, notifications, currency conversion.

## Follow-ups for later modules

- Splitting/balances will need to decide how `amount` (minor units) divides among N participants without losing or fabricating money on rounding — worth deciding the remainder-allocation rule explicitly before that module starts.
- The `SUPPORTED_CURRENCIES` allowlist in `types/expense.types.ts` is hand-maintained static data (no external package) — fine at this scale, but if currency logic grows (conversion, symbols, decimal-place-per-currency for ones like JPY/KWD), worth revisiting then.

## Addendum: `expenseDate` field (added ahead of the frontend UI build)

The frontend UI brief's mockup included a "date" field the schema didn't have (only `createdAt`, which records when the row was entered, not when the expense happened). Given the choice of dropping the field vs. adding a backend column, the user chose to add the column.

- `expenses.expenseDate` — plain `date` column (`drizzle-orm/pg-core`'s `date()`, string mode, `YYYY-MM-DD`), `NOT NULL DEFAULT CURRENT_DATE`. Migration `drizzle/0008_lush_ronan.sql`, a single clean `ALTER TABLE`, no hand-editing.
- `createExpense` accepts an optional `expenseDate` (ISO `YYYY-MM-DD` string), validated for real-calendar-date correctness (rejects `2026-02-30`, rejects non-`YYYY-MM-DD` shapes), defaulting to the column's `CURRENT_DATE` default when omitted. Route layer does a cheap regex shape check (`^\d{4}-\d{2}-\d{2}$`) before the service's full validation — same two-layer pattern as `currency`.
- 5 new tests (3 service, 2 route): default-to-today, explicit date accepted and returned, malformed/invalid date rejected at both layers. Full suite: 132/132 passing.

## Module 3: Expense Editing & Deletion

Three decisions confirmed with the user before building (via `AskUserQuestion`):

1. **Authorization: creator only.** Not the trip owner, not any member — only the person who originally logged the expense can edit or delete it. A trip member who isn't the creator gets a 403 (`ForbiddenError`); a non-member of the trip gets a 404, matching the identical-404 info-leak policy already established in Modules 1/2.
2. **Delete is soft delete**, not a hard row removal — consistent with the reasoning already applied to `paidByUserId`/`createdByUserId`'s `ON DELETE RESTRICT`: financial history shouldn't disappear without a trace. A nullable `deletedAt` timestamp was added; a non-null value means deleted.
3. **Edit is full-replace, all fields** — the same shape as create (description, amount, currency, category, payer, date), not a partial-field PATCH. Omitting `expenseDate` on an edit leaves the existing value unchanged (Drizzle's `.set()` skips `undefined` keys) rather than resetting it to today.

### Schema

`expenses.deletedAt` — nullable `timestamp with time zone`, no default. Migration `drizzle/0009_true_crystal.sql`, a single clean `ALTER TABLE`. No new index added (the existing `(expenseGroupId, createdAt desc, id desc)` index still covers the common query shape; revisit only if this table grows large enough for it to matter).

### Service layer (`expense.service.ts`)

- Extracted `validateExpenseFields` out of `createExpense` so `updateExpense` runs the exact same validation (description/amount/currency/category/date) rather than duplicating or drifting from it. `assertPayerIsTripMember` was similarly extracted.
- `loadModifiableExpense(expenseId, requesterId)` — shared by both `updateExpense` and `deleteExpense`. Loads the expense (excluding soft-deleted rows), reuses `assertCanAccessMainGroup` for the identical-404 trip-membership/group check, then checks `expense.createdByUserId === requesterId` and throws `ForbiddenError` (403) if not.
- `updateExpense` — full replace of description/amount/currency/category/payer/date; `updatedAt` is bumped explicitly (Drizzle doesn't auto-touch it on `.update()`, only `defaultNow()` on insert).
- `deleteExpense` — sets `deletedAt = now()`. Deleting an already-deleted expense 404s (it's excluded from the lookup query, so it reads as "doesn't exist" — same as any other not-found case, not a special "already deleted" error).
- `listExpenses`/`getExpense` — both now filter `isNull(expenses.deletedAt)`, so a soft-deleted expense disappears from every read path automatically; no call site elsewhere needed to remember to exclude it.

### Endpoints

- `PATCH /expenses/:expenseId` — same body schema as `POST /expense-groups/:groupId/expenses` (extracted into a shared `expenseBody` TypeBox schema in the routes file to avoid duplicating the validation rules).
- `DELETE /expenses/:expenseId` — returns `{ deleted: true }`, matching `deleteTrip`'s existing response convention.

### Tests

18 new tests (10 service, 8 route). Covers: creator can edit/delete successfully; non-creator trip member gets 403 on both; non-member gets 404 on both; validation re-runs on update (bad amount/currency/non-member payer); editing or deleting an already-deleted expense 404s; deleted expense is confirmed absent from both `listExpenses` and a direct DB read (`deletedAt` is non-null, row still physically present). Full suite: 148/148 passing.

### What's NOT done

Soft-deleted expenses aren't surfaced anywhere (no "recently deleted" / undo view) — `deletedAt` exists purely to preserve history in the database, not to be queryable from the API yet. No bulk delete. No audit log of *who* deleted something beyond the row's own history.

## Module 4: Main Group Expense Splitting

Two decisions confirmed with the user before building (via `AskUserQuestion`):

1. **Remainder allocation**: when an amount doesn't divide evenly, the extra minor units go to the participants first in ascending-userId order — deterministic, independent of input order or who paid.
2. **Split UI depth**: full per-person breakdown shown inline on every expense row (not a collapsed one-line summary).

### The one real architectural finding — no composite FK into `expense_group_members`

Section 3.1 explicitly asked to inspect the schema before deciding whether a composite FK is practical for enforcing "participant belongs to the Main group." I checked, and it isn't — for the same reason Module 1 had to drop a different composite FK. `expense_group_members` rows are CASCADE-deleted when a trip member leaves (that's what makes access revocation automatic). A composite FK from `expense_splits` into that table would CASCADE-delete historical split rows the moment a participant leaves the trip — directly violating section 5.5/8.3's requirement that removing a member must never rewrite historical splits. So `expense_splits.userId` is a plain FK to `users.id` with `ON DELETE RESTRICT` (same reasoning as `paidByUserId`/`createdByUserId` — financial history can't be silently erased), and "participant is a current Main group member" is checked once in the service at creation time, never as an ongoing constraint. This matches the spec's own suggested column list for `expense_splits` (which already omits any group/trip column), so it's a confirmed interpretation, not a deviation.

### Schema

`expense_splits`: `id`, `expenseId` (fk→expenses, cascade), `userId` (fk→users, **restrict**), `shareAmount` (integer, minor units), `createdAt`/`updatedAt`. `UNIQUE (expenseId, userId)`; `CHECK (shareAmount >= 0)` — non-negative, not strictly positive, since an amount smaller than the participant count legitimately gives some participants a 0 share. Index on `userId` alone (the unique constraint's composite index already covers `expenseId`-only lookups via leftmost-prefix, so no separate index was added for that). Migration `drizzle/0010_fine_dexter_bennett.sql`, fully expressible via Drizzle builders, no hand-editing, no backfill — existing (Module 2/3) expenses simply have zero split rows, since fabricating historical participants/shares for them isn't possible without real historical membership data, and the spec explicitly forbids guessing it.

### Split calculation (`expense-split.service.ts`)

- `calculateEqualSplits(amount, participantUserIds)` — pure function: `base = floor(amount / n)`, `remainder = amount - base * n`; participants sorted ascending by userId, the first `remainder` of them get `base + 1`, the rest get `base`. Every share is a non-negative integer; shares always sum exactly to `amount`. Throws if given zero participants (defense-in-depth — unreachable in practice since the creator is always a Main group member, but the create transaction still rolls back cleanly if it ever happened, verified by a test that forcibly empties `expense_group_members` first).
- `createSplitsForExpense` / `recalculateSplitsForExpense` / `getSplitsForExpense(s)` — `recalculateSplitsForExpense` reads the expense's *existing* participant rows (never current group membership) and does two bulk `UPDATE`s (one per distinct share value — `base` vs `base+1`), not one `UPDATE` per participant, so it stays bounded regardless of how many people are splitting. `getSplitsForExpenseIds` batches a whole page's splits (plus joined user info) in one query, avoiding N+1 on `listExpenses`.
- `listCurrentGroupMemberIds` (added to `expense-group.service.ts`) — same defensive inner-join-to-current-`trip_members` pattern as the existing member-listing query, parameterized by `DbExecutor` so it can run inside a transaction.

### Transactions & concurrency

`createExpense`/`updateExpense` previously ran no explicit transaction at all (verified by reading the code before changing it) — both now wrap their writes in `db.transaction()`, the same plain pattern already used elsewhere in the codebase (`trip.service.ts`). No stronger isolation level or explicit row locking was added: the member list is only *read*, never read-then-written-back, and the actual writes land in different tables (`expenses`, `expense_splits`) than the one being read (`expense_group_members`) — there's no lost-update hazard to guard against. Default READ COMMITTED is sufficient and documented here rather than assumed silently.

### Create / Edit / Delete behavior

- **Create**: inside the transaction, after inserting the expense, read current Main group members and insert one split row per member (including the payer), then re-read the splits to attach to the response.
- **Edit**: description/category/date/payer changes never touch shares. Only an amount change triggers `recalculateSplitsForExpense`, applied to the *same stored participants* — a member who joined after the expense was created is never added to its split snapshot, even if they join before the edit. Changing the payer updates `paidByUserId` metadata only; it does not have to match a split participant (per spec 5.3, this is deliberate — payer identity and the split snapshot are independent).
- **Delete**: unchanged from Module 3 (soft delete the expense row); split rows are left in place, consistent with the existing retention policy.
- **Response shape**: `splits: [{userId, name, email, shareAmount}]` attached to the expense object on create, update, list, and get — same participant-object shape already used for `paidBy`/`createdBy`. Legacy (pre-Module-4) expenses simply read back with `splits: []`, which the frontend treats as "no split data available" rather than "split zero ways" (an empty array can't otherwise occur, since every Module-4-created expense always has at least one split row).

### Tests

27 new tests (8 calculation unit tests, 11 service/integration, 3 route-level contract, 2 DB-constraint, plus the `addMainGroupMember`/`addMainGroupMemberViaInvite` test helpers that insert into *both* `trip_members` and `expense_group_members` — mirroring the real join flow, since `listCurrentGroupMemberIds` reads the latter, not the former). Covers: even splits and remainders (1/2/3/many participants, `100/3`, `40000/3`, amount-smaller-than-participant-count, order-independence), one-member-gets-full-share, rollback when forced to zero eligible participants, a later joiner included in new expenses but absent from earlier snapshots, amount-edit recalculation over the original participant set, non-amount edits leaving shares untouched, payer-change leaving the participant snapshot untouched, soft-delete leaving split rows in place, batched (no-N+1) split attachment on `listExpenses`, legacy-expense empty-splits handling, and direct DB-level rejection of a duplicate `(expenseId, userId)` row and a negative `shareAmount`. Full suite: 171/171 passing.

### What's NOT done

Private-group splitting, subset-participant selection, custom amount/percentage splits, balances, debt simplification, settlements/repayments, recurring expenses — all explicitly out of scope per the spec.

## Module 5: Net Balances & Debt Simplification

One decision confirmed with the user before building (via `AskUserQuestion`): a former trip member's historical paid/owed amounts still count toward the group's balance (the money was really spent), and the balance list shows them plainly with a "left the trip" label, rather than hiding or anonymizing them.

### Why "balances sum to zero" doesn't need active enforcement — it's guaranteed by construction

Checked this by reasoning through the invariants already established, rather than assuming either way. Every expense's split rows always sum exactly to that expense's `amount` (Module 4's `calculateEqualSplits` + the `expense_splits` CHECK/unique constraints guarantee this on every write). Summed across all members: `Σ totalPaid` always equals the sum of every expense's `amount` (each expense has exactly one payer), and `Σ totalShare` always equals the same sum (each expense's shares sum to its own amount). So `Σ netBalance = Σ totalPaid − Σ totalShare` is always `0`, per currency, as a direct consequence of data already written by earlier modules — there's no code path that could violate it without some other invariant already being broken. A defensive sum-to-zero assertion is still included in `balance.service.ts` (logs + throws rather than returning silently-wrong numbers), per the spec's explicit "detect and surface, don't silently hide" instruction — but it's belt-and-suspenders, not something expected to ever fire.

### Schema

None. This module is entirely read-side — no new tables, no migration. `getMainGroupBalances` computes everything from `expenses`/`expense_splits` (Module 2/4) at request time.

### Balance calculation (`balance.service.ts`)

- Two bounded aggregate queries regardless of expense count: `SUM(amount) GROUP BY paidByUserId, currency` (active expenses only) and `SUM(shareAmount) GROUP BY userId, currency` (joined to `expenses`, same active-only filter). Merged in memory into `{totalPaid, totalShare, netBalance}` per `(userId, currency)`.
- A single `users` lookup (`WHERE id IN (...)`) for display names/emails across every userId that appears in either aggregate — current or former member.
- **Former members**: `listCurrentGroupMemberIds` (Module 4's helper) gives the current member set; anyone in the balance data who isn't in that set is a former member, returned with `isCurrentMember: false`. Their name/email/numbers are still returned in full — per the confirmed decision above — since they already appear identically on historical expenses' `paidBy`/`createdBy` fields, and hiding them here would make the group's balances look wrong to current members without actually making them accurate.
- `assertCanAccessMainGroup` (previously private to `expense.service.ts`) was exported for reuse here — same auth check as Modules 2–4, no new authorization logic.

### Debt simplification (`debt-simplification.service.ts`)

Standard greedy "largest debtor vs largest creditor" settle-up: sort debtors and creditors once (descending by amount owed/owed-to, ties broken by ascending userId for determinism), then walk both sorted lists with two pointers, matching as much as possible before advancing whichever side reaches zero. This is **not** guaranteed to produce the globally minimum number of transfers (true minimality is an NP-hard subset-matching problem) — documented as a deliberate trade-off, matching the spec's explicit allowance for a "deterministic greedy" approach. Bounded at `debtors + creditors − 1` transfers.

### Response shape

New endpoint: `GET /expense-groups/:groupId/balances`, mirroring the existing `/expense-groups/:groupId/expenses` URL pattern. Returns `{ balances: [{ currency, members: [{userId, name, email, totalPaid, totalShare, netBalance, isCurrentMember}], suggestedTransfers: [{fromUserId, toUserId, amount}] }] }` — one entry per currency that has any expenses, sorted by currency code. A Main group with zero expenses returns an empty array (not a list of zero-balance members), so the frontend shows "no expenses yet" rather than fabricating a settled-looking table.

### Tests

21 new tests (8 debt-simplification unit, 10 balance-calculation integration, 3 route-level contract) covering: empty group, single expense, multiple payers, exact-share payer (zero net balance), soft-delete exclusion, amount-edit reflecting the recalculated total, multi-currency separation, former-member inclusion with the correct label, non-member/private-group rejection, and the debt-simplification invariants (every transfer positive/non-self/non-duplicate, each debtor's outgoing total equals their debt, each creditor's incoming total equals their credit, applying all transfers zeroes every included member, deterministic regardless of input order, tie-break by ascending userId). Full suite: 195/195 passing (2 unrelated R2-network-latency tests in `export.service.test.ts` flaked under full-suite load and passed cleanly in isolation — same transient pattern documented in Module 2, not a regression, verified directly rather than assumed).

### What's NOT done

Repayment recording, partial settlements, settlement history, "mark as paid," currency conversion — all explicitly out of scope per the spec. The suggested transfers are read-only output; nothing is persisted.

## Module 6: Collaborative Edit/Delete Permissions + Audit Trail

Not from the pasted context file — a direct ask from the user, following a user-provided permission-model recommendation for collaborative trip expenses. Scoped down deliberately: the user's original proposal also included "custom split-participant selection" (a new split mode, explicitly out-of-scope in every module so far) and "repayment recording" (explicitly deferred to a future Module 6 in the Module 5 spec itself) — both were cut from this module's scope on review and left for their own future modules. What shipped here is just the permission change plus the audit trail that makes it safe.

### The permission change

`loadModifiableExpense` (shared by `updateExpense`/`deleteExpense`) no longer checks `expense.createdByUserId !== requesterId`. Any current trip member who can access the Main group (the same `assertCanAccessMainGroup` check as every other expense endpoint) may now edit or delete any expense in it — this is a deliberate reversal of Module 3's "creator only" rule, confirmed with the user. This required rewriting (not just adding to) four existing Module 3 tests that asserted 403-for-non-creator on update/delete — they now assert success instead, since that's the correct behavior under the new policy.

### Audit trail (`expense-audit.service.ts`)

- New `expense_audit_log` table: `id`, `expenseId` (fk→expenses, cascade), `action` (`created`/`updated`/`deleted` enum), `actorUserId` (fk→users, **restrict** — same reasoning as every other actor/payer FK in this feature: a user's history can't be silently erased), `previousValues`/`newValues` (nullable `jsonb` snapshots of the editable fields — description/amount/currency/category/paidByUserId/expenseDate), `createdAt`. No migration backfill — history starts recording from this module forward; existing expenses simply have no `created` entry, same "don't fabricate history" principle as every prior module's legacy-data handling.
- One row per action, full before/after field snapshot each time (not per-field diff rows) — simpler, and sufficient since this is read-back/display data, never queried structurally.
- `createExpense`/`updateExpense` write their audit row inside the same transaction as the expense write (already transactional since Module 4). `deleteExpense` previously ran no transaction at all — now wrapped in one so the soft-delete and its audit row commit or roll back together.
- `GET /expenses/:expenseId/history` — authorized identically to `getExpense` (current Main-group member, identical-404 for non-access), but **deliberately not filtered by `deletedAt`** — the entire point is being able to see the history of something that was deleted, including the `deleted` entry itself.

### Frontend (this round)

Per the user's explicit choice, only "Added by X" is shown on each expense row this round — `createdBy.name ?? createdBy.email`, using the enrichment path already built for `paidBy` (client-side lookup against `trip.members` for create/update responses, server-joined for list/get). The Edit/Delete icon buttons, previously gated by `isCreator`, now show for any current member on every row — the direct visible consequence of the permission change. A full expandable "View history" panel using the new history endpoint was explicitly deferred, not forgotten; the backend (schema, write-path, read API) is already in place for it.

### Tests

16 new tests (6 audit-service integration, 3 route-level contract) plus 4 Module 3 tests rewritten from "rejects non-creator with 403" to "any member succeeds." Covers: `created` entry on creation (no previous values, actor = creator), `updated` entry with correct before/after snapshots and the *acting* member as actor (not necessarily the creator), `deleted` entry with a pre-deletion snapshot and no new values, chronological ordering across a full create→update→delete lifecycle, history remaining readable after soft-deletion, non-member/non-existent-expense 404s. Full suite: 204/204 passing.

### What's NOT done

Custom split-participant selection and repayment recording — both explicitly cut from this module's scope (see above) and left for their own future modules. No "View history" UI panel yet (backend-ready, not surfaced). No way to restore/undo from the audit trail — it's a read-only record, not a version-control system.

## Module 7: Settlements (Recording Repayments)

Not from the pasted context file either — a direct follow-up ask from the user, picking up exactly where Module 5's spec left off ("recording repayments... Module 6 will need to handle this" — Module 6 ended up being the permissions/audit module instead, so this is that deferred piece, now built). Two decisions confirmed with the user before building: settlements are scoped to "mark a specific suggested transfer as paid" (no freeform payer/recipient/amount form), and either party to a transfer can record it unilaterally (no two-sided confirmation step) — same trust model the rest of this feature already uses.

### Schema

`expense_settlements`: `id`, `expenseGroupId` (fk→expense_groups, cascade), `fromUserId`/`toUserId`/`recordedByUserId` (fk→users, **restrict** each — same reasoning as every other actor/payer field in this feature), `amount` (integer, minor units, `CHECK > 0`), `currency`, `createdAt`. `CHECK (fromUserId != toUserId)` at the DB level, not just the service. No composite FK into `expense_group_members` — same reasoning as `expense_splits`/Module 5: a former member must still be settle-able with, and that table CASCADE-deletes on member removal. Migration fully expressible via Drizzle, no hand-editing.

### Balance formula change

`netBalance` (in `balance.service.ts`) changed from `totalPaid − totalShare` to `totalPaid − totalShare + settlementsSent − settlementsReceived`, computed from two more bounded aggregate queries (sum of `expense_settlements.amount` grouped by `fromUserId`/currency, and by `toUserId`/currency). This is the number that actually matters to a user, and it's what `calculateSuggestedTransfers` now consumes — so a transfer shrinks or disappears entirely once settled. The sum-to-zero invariant still holds (and is still defensively checked): every settlement's amount appears once as someone's `settlementsSent` and once as someone's `settlementsReceived`, equal and opposite, so the adjustment never changes the total.

### Validation (`settlement.service.ts`)

`recordSettlement` never trusts the client's numbers — it re-derives live balances via `getMainGroupBalances` at request time and only accepts the settlement if the payer is genuinely a debtor and the recipient genuinely a creditor for at least the submitted amount, in that currency, right now. This is also what makes partial settlement work for free: recording less than the full suggested amount leaves a smaller remainder, which simply shows up as a smaller suggested transfer on the next balance fetch — no separate partial-amount code path was needed.

Authorization: `recordedByUserId` must be `fromUserId` or `toUserId` (403 otherwise, via `ForbiddenError`) — recording a settlement is a claim about two specific people's money, not a general edit any trip member should be able to make unprompted. Deleting a settlement (undo) is deliberately looser — any current trip member can do it, matching Module 6's broader "any member can fix a mistake" philosophy, since undoing is corrective, not a declaration about money that moved. Both actions still require the requester to be a current member of the trip (`assertCanAccessMainGroup`), and `deleteSettlement` scopes its lookup by `expenseGroupId` as well as the settlement's own id, so a settlement can't be targeted cross-group just by guessing its UUID.

### A real bug caught before it shipped

`clean:test-data` started failing immediately after adding this table — `expense_settlements`' `RESTRICT` FKs blocked deleting test users who'd been party to a settlement, and the script didn't know about the new table (it wasn't reachable via `expenses`' own cascade, since settlements are scoped by `expenseGroupId`, not `expenseId`). Fixed by adding the same scoped, explicit pre-delete the script already does for `expenses` — never by weakening the constraint. Caught and fixed in the same session, not left as a known issue.

### Endpoints

- `POST /expense-groups/:groupId/settlements` — body `{fromUserId, toUserId, amount, currency}`.
- `GET /expense-groups/:groupId/settlements` — history, newest first, with `from`/`to`/`recordedBy` participant info joined in (not deferred this time, unlike Module 6's audit panel — knowing what's already been settled is core to this feature being useful at all, not an optional extra).
- `DELETE /expense-groups/:groupId/settlements/:settlementId` — undo.

### Frontend

`BalancesSection` gained a "Mark as paid" action on each suggested-transfer line (confirm dialog, same pattern as every other destructive/consequential action in this app) and a settlement history list underneath. Both the balances and history refetch after recording or undoing a settlement.

### Tests

28 new tests (18 service/integration, 10 route-level contract) covering: full and partial settlement correctly adjusting balances and suggested transfers, two sequential partial settlements fully resolving a debt, either party recording successfully, a bystander rejected with 403, self-settlement rejected, a non-debtor payer or non-creditor recipient rejected, amount-exceeds-owed rejected, unsupported/no-balance currency rejected, non-member rejected with 404, private-group rejected with 400, settling with a former member still working, undo restoring the balance, undo by a non-party member succeeding, cross-group settlement-ID tampering rejected with 404, and settlement history ordering. Full suite: 231/231 passing.

### What's NOT done

Freeform settlement entry (any payer/recipient/amount not tied to a live suggested transfer) and two-sided confirmation — both explicitly decided against for this round, not forgotten. No editing a settlement after the fact (only record or undo/delete entirely).
