# TripSend

TripSend is where a friend group's trip comes together — before, during, and after. One shared album, expenses that settle themselves, and an automatic recap that turns everyone's photos into a story worth keeping.

## Why

Right now a trip is scattered across four apps: WhatsApp for photos, Splitwise for expenses, Google Photos for albums, CapCut for the recap video. None of them talk to each other, so nobody can answer "what did we spend on the day this photo was taken?" TripSend unifies that into one place, and automatically generates a shareable recap combining memories and spend.

## Monorepo structure

```
tripsend/
├── apps/
│   └── web/            # Next.js app (TypeScript, Tailwind, shadcn/ui)
├── packages/
│   └── types/           # Shared domain types used across apps
├── specs/               # Product and system design specs
└── tsconfig.base.json    # Shared strict TypeScript config
```

## Stack

- **Runtime:** Bun
- **Frontend:** Next.js (App Router) + TypeScript + Tailwind + shadcn/ui
- **Auth/DB:** Supabase (Postgres + Auth, Google OAuth)
- **Language:** TypeScript everywhere, strict mode

## Getting started

```bash
bun install
bun dev
```

See `specs/` for the product phases and system design behind each feature.
