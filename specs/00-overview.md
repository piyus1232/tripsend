# TripSend — Overview

## The problem

Trips get planned and remembered across four disconnected apps:
- WhatsApp — photos, scattered and re-compressed
- Splitwise — expenses, disconnected from what the money was actually for
- Google Photos — albums, with a generic auto-"Memories" movie
- CapCut / Canva — manual editing for a recap worth sharing

None of them share a data model, so nobody can connect a receipt to the photos from that same day, or get a single recap that blends money and memories.

## The product

One shared trip space per friend group:
1. Everyone uploads photos/videos to one album via a shared link — no forwarding, no duplicate copies.
2. Expenses are logged against the trip, split unequally if needed, settled automatically.
3. Receipts link to the moment/day they belong to.
4. The group curates favorites together (swipe mode, votes, cover photo pick).
5. The app auto-generates collages and a beat-synced reel from the best shots.
6. Months later, opening the trip gives a single recap: highlight reel + spend summary + timeline — a "wrapped" for the trip.

## Non-goals (for now)

- Not a general photo backup tool (Google Photos already does that fine).
- Not a bookkeeping app outside the context of a trip.
- Not trying to replace WhatsApp as a chat tool — just the photo/expense/recap workflow around a trip.

## Cost model

Target: near-$0/month running cost at friend-group scale.
- Supabase free tier — Postgres + Auth (Google OAuth)
- Object storage — evaluate Supabase Storage vs. Cloudflare R2 as usage grows
- Hosting — Vercel/Cloudflare Pages free tier for the Next.js app

See `specs/01-phases.md` for the build order and `specs/02-schema.md` for the data model.
