#!/usr/bin/env bash
# Build locally, ship to the Lightsail box, restart.
#
# The Next.js build runs HERE, not on the server: the instance has 512MB of RAM
# and `next build` needs roughly 1.5-2GB. The box only ever runs the traced
# standalone output.
#
# Usage:  SSH_KEY=~/path/to/key.pem deploy/deploy.sh [--migrate]
set -euo pipefail

SSH_HOST="${SSH_HOST:-admin@3.105.72.191}"
SSH_KEY="${SSH_KEY:?set SSH_KEY to the Lightsail .pem path}"
REMOTE_API="/opt/tripsend/api"
REMOTE_WEB="/opt/tripsend/web"

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

SSH=(ssh -i "$SSH_KEY" -o StrictHostKeyChecking=accept-new "$SSH_HOST")
RSYNC_RSH="ssh -i $SSH_KEY -o StrictHostKeyChecking=accept-new"

# NEXT_PUBLIC_* is inlined into the client bundle at build time. We use a
# RELATIVE "/api" rather than an absolute URL, which keeps the bundle portable
# across hostnames — nothing has to be rebuilt if the domain changes.
#
# Safe because every consumer is client-side: lib/api/client.ts (fetch),
# lib/api/auth.ts (an <a href>) and lib/api/notifications.ts (EventSource) all
# run in the browser, where a relative path resolves against the page origin.
# The app has no server components that fetch, no next/headers, no "use server".
# If that ever changes, this must become an absolute URL again.
NEXT_PUBLIC_API_URL="${NEXT_PUBLIC_API_URL:-/api}"

echo "==> Building web (NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL)"
NEXT_PUBLIC_API_URL="$NEXT_PUBLIC_API_URL" bun run --filter @tripsend/web build

echo "==> Shipping web standalone bundle"
# Next's standalone output omits static assets and public/ by design; both have
# to be placed next to server.js by hand.
rsync -az --delete --rsh="$RSYNC_RSH" \
  apps/web/.next/standalone/ "$SSH_HOST:$REMOTE_WEB/"
rsync -az --delete --rsh="$RSYNC_RSH" \
  apps/web/.next/static/ "$SSH_HOST:$REMOTE_WEB/apps/web/.next/static/"
rsync -az --delete --rsh="$RSYNC_RSH" \
  apps/web/public/ "$SSH_HOST:$REMOTE_WEB/apps/web/public/"

echo "==> Shipping api source"
# --exclude .env: the production env file lives only on the box and must
# survive deploys.
rsync -az --delete --rsh="$RSYNC_RSH" \
  --exclude 'node_modules' --exclude '.env' --exclude 'dist' \
  --exclude 'tests' --exclude 'docker-compose.yml' \
  --relative \
  package.json bun.lock tsconfig.base.json apps/api \
  "$SSH_HOST:$REMOTE_API/"

echo "==> Installing api dependencies"
"${SSH[@]}" "cd $REMOTE_API && /usr/local/bin/bun install --frozen-lockfile 2>&1 | tail -5"

# Record what is actually deployed so the server can answer "which version is
# this?" without guessing. The CI workflow stamps the same file.
SHA="$(git rev-parse HEAD)"
git diff --quiet || SHA="$SHA (dirty)"
"${SSH[@]}" "echo '$SHA' > /opt/tripsend/DEPLOYED_SHA"
echo "    deployed: $SHA"

if [[ "${1:-}" == "--migrate" ]]; then
  echo "==> Running migrations"
  "${SSH[@]}" "cd $REMOTE_API/apps/api && /usr/local/bin/bun run db:migrate"
fi

echo "==> Reloading pm2"
"${SSH[@]}" "pm2 reload /opt/tripsend/ecosystem.config.cjs --update-env && pm2 save && pm2 list"

echo "==> Done"
