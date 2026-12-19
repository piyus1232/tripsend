# TripSend

TripSend is where a friend group's trip comes together — before, during, and after. One shared album, expenses that settle themselves, and an automatic recap that turns everyone's photos into a story worth keeping.

## Why

Right now a trip is scattered across four apps: WhatsApp for photos, Splitwise for expenses, Google Photos for albums, CapCut for the recap video. None of them talk to each other, so nobody can answer "what did we spend on the day this photo was taken?" TripSend unifies that into one place, and automatically generates a shareable recap combining memories and spend.

## Monorepo structure

```
tripsend/
├── apps/
│   ├── web/              # Next.js app (TypeScript, Tailwind, shadcn/ui)
│   └── api/              # Elysia.js API (Bun, Drizzle ORM, pg-boss queues)
├── packages/
│   ├── reel-templates/     # Remotion scene compositions for trip recap videos
│   └── collage-templates/  # Shared photo carousel layouts
├── specs/                # Product and system design specs
└── tsconfig.base.json    # Shared strict TypeScript config
```

## Stack

- **Runtime:** Bun
- **Frontend:** Next.js (App Router) + TypeScript + Tailwind + shadcn/ui
- **Backend:** Elysia.js, Drizzle ORM, PostgreSQL (Neon), pg-boss for background jobs
- **Auth:** Custom JWT sessions + Google OAuth (self-implemented, no third-party auth provider)
- **Media:** S3-compatible storage (Cloudflare R2), ffmpeg for thumbnail/metadata extraction, Remotion for automated recap video rendering
- **Realtime:** Server-Sent Events for live notifications and job progress
- **Language:** TypeScript everywhere, strict mode

## Notable engineering details

- **Debt simplification:** group expense settlement uses a greedy largest-debtor/largest-creditor matching algorithm, bounded at `debtors + creditors - 1` transfers — see `apps/api/src/services/debt-simplification.service.ts`.
- **Async pipelines:** media processing and recap video rendering run as background jobs via pg-boss, with live progress streamed to the UI over SSE.
- **Concurrency correctness:** serializable transactions + retry-on-conflict for operations where a stale read could produce a wrong settlement or race on membership state.
- **Production constraint:** the Lightsail instance has 512MB RAM, so the Next.js build runs locally/in CI and only the traced standalone output is deployed — see `deploy/deploy.sh`.

## Getting started

```bash
bun install
bun dev
```

See `specs/` for the product phases and system design behind each feature.
