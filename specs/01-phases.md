# Build Phases

Order matters: each phase is a usable increment, not a throwaway step. Phases 0-4 form the MVP — ship and dogfood on a real trip before building the harder, optional phases below.

## Phase 0 — Foundations & infra
Monorepo scaffold, Supabase project (Postgres + Auth), Google sign-in, Tailwind + shadcn, CI.
**Exit criteria:** log in with Google on the deployed app, see a protected "Hello, \<name\>" page.

## Phase 1 — Trips & membership
Create a trip, generate a shareable invite link, join as a member, trip dashboard shell.
**Exit criteria:** two accounts can land inside the same trip via an invite link.

## Phase 2 — Shared photo album
Resumable uploads, EXIF-based timeline, duplicate detection (perceptual hash), original-quality download, permissions.
**Exit criteria:** multiple members upload photos into one deduplicated, chronological album.

## Phase 3 — Expenses
Add expense, unequal splits, per-expense participants, receipt linked to a moment, balances/settlement.
**Exit criteria:** a group can log a trip's expenses and see who owes whom.

## Phase 4 — Unified trip timeline
Merge photos + expenses + notes into one chronological view by day.
**Exit criteria:** a trip's day-by-day story is visible without manually cross-referencing.

--- MVP checkpoint: usable on a real trip ---

## Phase 5 — Group curation
Favorites, swipe-through curation, popular-photo aggregation, cover photo vote.

## Phase 6 — Auto collage + reel generation
Blur/duplicate scoring, collage layouts, FFmpeg job pipeline, beat-synced music, regenerate/replace UI.

## Phase 7 — Automatic trip recap
Compose curation + reel + spend summary into one shareable "wrapped" artifact per trip.

## Phase 8 — Hardening
Backups, monitoring, security pass on uploads/auth.
