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
