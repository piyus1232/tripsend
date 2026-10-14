# My Trips Listing + Individual Trip Detail Page

Implements `specs/context/003_seprate_trip.md`: separates trip creation from invite generation, adds a My Trips listing and a per-trip detail page, and moves invite generation into the context of a specific trip.

## Decision made (confirmed with user before building)

**`/trips/[tripId]/invite` pattern**: implemented as a true Next.js intercepting-route modal, not a plain Dialog with local state and not a pure full-page navigation. Clicking "Invite members" from `/trips/[tripId]` opens the invite UI as an overlay (background stays the trip page); the URL updates to `/trips/[tripId]/invite`; a hard refresh or direct link still works via a full-page fallback. This reconciles the spec's two statements that seemed to be in tension ("opens as a modal" vs. "preserve the existing dedicated route") — both are true at once with this pattern.

## Routes

- `/trips` — My Trips listing.
- `/trips/new` — unchanged, but now redirects to `/trips/[tripId]` on success (not the invite page).
- `/trips/[tripId]` — trip detail page.
- `/trips/[tripId]/invite` — full-page fallback (direct nav/refresh).
- `/trips/[tripId]/@modal/(.)invite` — the intercepted modal version (same content, different wrapper), rendered via a parallel `@modal` slot on `trips/[tripId]/layout.tsx`.
- `/join?token=...` — replaces the old `/invite/[token]` path-param route, per the spec's explicit route list. The old route was deleted (not kept alongside — "avoid creating multiple routes that serve the same purpose").

## Backend endpoints added (originally out of scope, added after user correction)

The spec explicitly said not to touch backend code in this task and to document the gap instead — which is what happened initially. The user then clarified they did want the backend built despite the spec's wording, so these were added on top of the existing `trip.service.ts` / `trip.routes.ts` patterns (same auth middleware, same `AppError` hierarchy, same test conventions):

- **`GET /trips`** → `listTripsForUser(userId)`. One membership-joined query for the trip rows, one grouped-count query for member counts, merged in memory — two queries total regardless of trip count, not N+1. Response: `{ trips: Array<Trip & { memberCount: number }> }`.
- **`GET /trips/:tripId`** → `getTripById(tripId, requesterId)`. 404 if the trip doesn't exist, 403 if the requester isn't a member, 200 with the trip otherwise.

Both covered by service-level tests (membership scoping, 403/404 cases, member-count correctness) and route-level tests (auth required, full create→list/get round trip) against the real local Postgres container — 38/38 passing. No schema changes were needed, so no new migration.

### The `knownTrips` cache — still useful, now just an optimization

`lib/api/trips.ts` keeps a small in-memory `Map<string, Trip>` populated whenever a full `Trip` object is already in hand (after `createTrip`, or after a successful `getTrip`). `getTrip()` checks this before calling the backend. This isn't fake data — it's the literal response the backend already gave us — it just avoids one redundant round trip for the one flow where we already have everything we need (create → land on that trip's page). It does nothing for trips the client hasn't already fetched a full record for.

## Component structure

- `components/trips/trip-card.tsx`, `trips-list.tsx` — My Trips grid, loading skeletons, empty state with a Create Trip CTA, API error state.
- `components/trips/trip-detail.tsx` — validates the trip ID is a plausible UUID *before* calling the API (purely derived from the route param, computed during render — not in an effect, to avoid the derived-state anti-pattern); handles loading/not-found/unauthorized/error/ready states; never does its own authorization logic beyond interpreting the backend's 401/403/404.
- `components/invites/use-generate-invite.ts` — the invite-generation state machine, shared between the modal and full-page versions so the logic isn't duplicated.
- `components/invites/generate-invite-body.tsx` — the shared presentational body (button/result/copy), used inside both a `Card` (full page) and a `Dialog` (modal) wrapper.
- `components/invites/generate-invite-card.tsx` / `invite-modal.tsx` — the two thin wrappers around the shared body.
- `components/invites/use-trip-name.ts` — best-effort trip name for the invite UI header; silently omits the name if the fetch fails rather than blocking the invite flow on a non-critical lookup.
- `lib/format.ts` — consolidated the three near-identical date formatters that had accumulated across `trip-card`, `trip-detail`, and the invite card into one shared `formatDate`.

## Sidebar

Added "My Trips" (→ `/trips`) above the existing "Create Trip" (→ `/trips/new`). Active-state logic: "My Trips" highlights on `/trips` and any `/trips/[tripId]` sub-route; "Create Trip" highlights only on the exact `/trips/new` path — satisfies the spec's explicit "don't incorrectly highlight Create Trip on a trip detail page" requirement.

## Bug found and fixed during this task

`react-hooks/set-state-in-effect` correctly flagged `trip-detail.tsx`: the invalid-UUID "not-found" state was being set inside a `useEffect`, but it's pure derived state (computed entirely from the `tripId` prop, available synchronously) — a genuine instance of the anti-pattern this rule exists to catch, unlike the two prior false-positives on data-fetching-on-mount. Fixed by computing `isValidId` during render and short-circuiting before the effect ever runs, rather than routing it through `setState`.

## Quality checks (all actually run)

- `bun run typecheck` — clean (had to regenerate `.next/types` via `next typegen` after deleting the old `/invite/[token]` route — Next's route-type generation doesn't auto-prune stale entries)
- `bun run lint` — clean
- `bun run build` — clean; route table confirms the intercepting route (`/trips/[tripId]/(.)invite`) and its full-page sibling both exist as separate segments
- Dev server smoke test: `/trips`, `/trips/[invalid-id]`, `/join` (with and without token) all return 200 with no server-side errors

Not verified (no browser tool available): actual modal-open interaction, background-page-preserved-behind-modal visual confirmation, card grid responsiveness, toast appearance on join.
