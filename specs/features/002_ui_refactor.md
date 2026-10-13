# Frontend UI: Auth, Create Trip, Invite Flows

Implements the frontend from `specs/context/002_UI_refactor.md`: a consistent shadcn/ui design system plus real screens for Google sign-in, create-trip, generate-invite, and join-via-invite — nothing else (no dashboard, photos, expenses).

## Context that shaped the build

The spec referenced two screenshots, but those turned out to be from a separate Claude.ai mockup/demo ("no real Google sign-in or backend"), not our actual prior frontend — our real frontend was still the bare auth test page. So this was effectively building these screens for the first time, using the screenshots as loose visual/IA reference and the spec's written design-system rules as the actual source of truth (e.g. the mockup showed Destination/Start/End date fields on create-trip; dropped since the real `POST /trips` only accepts `name`).

## Decisions made (confirmed with user before building)

- **Form validation**: `react-hook-form` + `zod`, matching what shadcn's own Form component is built around — even though this registry's `form` component turned out to be an empty stub (see Known limitations).

## Routing architecture

Next.js route groups, since none existed before this task:

- `(auth)/login` — unauthenticated, no sidebar.
- `(app)/trips/new`, `(app)/trips/[tripId]/invite` — authenticated shell (sidebar).
- `(public)/invite/[token]` — works whether signed in or not; no sidebar.
- `/` — redirect-only, routes to `/trips/new` or `/login` based on auth state.

Dedicated routes (not dialogs) were used for create-trip and generate-invite, since the spec's quality checks require direct navigation and refresh to work on supported routes — a dialog-only flow wouldn't satisfy that.

## Key architectural choices

- **Auth state**: a lightweight `AuthProvider` (plain React context, no new dependency) checks `/auth/me` once on mount and is shared by every route via the root layout.
- **API client**: centralized `lib/api/client.ts` fetch wrapper + `lib/api/{auth,trips}.ts`, reading `NEXT_PUBLIC_API_URL`, never hardcoding URLs.
- **Redirect preservation for invite links**: achieved entirely frontend-side, no backend changes. Before sending an unauthenticated user to Google, the intended destination (e.g. `/invite/<token>`) is stored in `sessionStorage` (a path, not a token — doesn't conflict with the "no tokens in localStorage" rule) and consumed once auth status flips to `authenticated`.
- **Sidebar**: used shadcn's official `sidebar` block as-is (collapsible desktop + automatic mobile Sheet + tooltips when collapsed) rather than hand-building this.
- **Trip name on the invite page**: since there's no `GET /trips/:id` (correctly out of scope), the generate-invite page receives the trip name via a query param set right after creation, not a lookup. A user landing on that URL without the param just won't see a name — acceptable degradation, not an error state.

## Known limitations (documented, not silently worked around)

- **`shadcn add form` is an empty stub** in this registry (base-nova / Base UI variant, not classic Radix). Used `react-hook-form` directly with the existing `Input`/`Label` instead.
- **Cancelled/failed Google OAuth has no graceful frontend state.** The backend currently returns raw JSON instead of redirecting back with an error on failure, so a cancelled login briefly leaves the Next.js app. Backend changes were out of scope for this task.
- **No redirect to a trip-specific page after create/join**, since no trip detail UI exists yet (tracked as the next piece of work — `GET /trips/:id` + a real trip page, discussed separately).
- **Invites are public-link only** (anyone with the token can join) — email-locked invites are a planned future addition, deliberately deferred since the link model already works end-to-end and email invites need new infra (a transactional email service) not yet set up.

## Bugs found via real usage and fixed

- `DropdownMenuLabel` (user menu) wraps Base UI's `Menu.GroupLabel`, which requires a `Menu.Group` ancestor — unlike classic Radix shadcn, where `Label` didn't need one. Fixed by wrapping in `DropdownMenuGroup`.
- Sidebar logo text wasn't hiding when the sidebar collapsed to icon-only mode, causing visual overlap. Fixed with the `group-data-[collapsible=icon]:hidden` convention the sidebar component already uses internally.
- Next 16's experimental Cache Components mode flagged `/trips/[tripId]/invite`, `/invite/[token]`, and `/trips/new` as unable to statically verify instant navigation (their rendering depends on client-side auth state via a `"use client"` layout). Fixed with `export const instant = false` on each — not valid on `/` or `/login` since those are themselves `"use client"` pages, but those already build fully static so no fix was needed there.

## Quality checks (all actually run)

- `bun run typecheck` — clean
- `bun run lint` — clean (fixed 2 pre-existing `react-hooks/set-state-in-effect` false-positives: shadcn's auto-generated `use-mobile.ts`, and the auth context's fetch-on-mount — both are React's own documented data-fetching-in-effects pattern, not bugs)
- `bun run build` — clean production build
- Dev server route smoke test (no browser tool available this session): all routes return 200, no server-side errors, correct dynamic param passthrough, dark theme applied
- Not verified (flagged, not claimed): actual click-through, visual spacing/alignment against the reference screenshots, responsive breakpoints, copy-to-clipboard/toast, and the real Google OAuth round-trip — these need manual testing in a real browser, which the user has since done and found/reported the two bugs listed above.

## New dependencies

`react-hook-form`, `zod`, `@hookform/resolvers` (form validation). `next-themes`, `sonner` pulled in automatically via `shadcn add`.
