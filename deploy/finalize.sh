#!/usr/bin/env bash
# Runs ON THE BOX. Takes the two values that aren't known until the external
# services exist, then completes the deploy: env -> nginx -> TLS -> migrate -> API.
#
#   sudo -u admin deploy/finalize.sh <duckdns-host> '<neon-direct-url>'
#
# Idempotent: safe to re-run.
set -euo pipefail

HOST="${1:?usage: finalize.sh <host.duckdns.org> '<DATABASE_URL>'}"
DB_URL="${2:?usage: finalize.sh <host.duckdns.org> '<DATABASE_URL>'}"
CERTBOT_EMAIL="${CERTBOT_EMAIL:-chitorra707@gmail.com}"

ENVFILE=/opt/tripsend/api/apps/api/.env
NGINX_SITE=/etc/nginx/sites-available/tripsend.conf

# Guard the two mistakes that fail silently rather than loudly.
case "$HOST" in */*|http*) echo "HOST must be a bare hostname, not a URL"; exit 1;; esac
case "$DB_URL" in *-pooler*)
  echo "That is Neon's POOLED endpoint. pg-boss needs the direct one (host without '-pooler')."; exit 1;;
esac

echo "==> Filling $ENVFILE"
# FRONTEND_URL must have no trailing slash: @elysiajs/cors compares it to the
# Origin header by exact string match, and Origin never carries one.
python3 - "$ENVFILE" "$HOST" "$DB_URL" <<'PY'
import sys
path, host, db = sys.argv[1], sys.argv[2], sys.argv[3]
vals = {
    "DATABASE_URL": db,
    "FRONTEND_URL": f"https://{host}",
    "GOOGLE_REDIRECT_URI": f"https://{host}/api/auth/google/callback",
}
out = []
for line in open(path):
    k = line.split("=", 1)[0].strip()
    out.append(f"{k}={vals.pop(k)}\n" if k in vals else line)
open(path, "w").writelines(out)
PY
chmod 600 "$ENVFILE"

echo "==> Pointing nginx at $HOST"
sudo sed -i -E "s/^(\s*server_name\s+).*;/\1${HOST};/" "$NGINX_SITE"
sudo nginx -t
sudo systemctl reload nginx

echo "==> Issuing TLS certificate"
# --redirect adds the http->https redirect. Without HTTPS the session cookie
# never gets its Secure flag and Google refuses the OAuth redirect URI.
sudo certbot --nginx -d "$HOST" --non-interactive --agree-tos \
  -m "$CERTBOT_EMAIL" --redirect --keep-until-expiring

echo "==> Running migrations"
cd /opt/tripsend/api/apps/api && /usr/local/bin/bun run db:migrate

echo "==> Starting API"
pm2 start /opt/tripsend/ecosystem.config.cjs --only tripsend-api --update-env
pm2 save --force
sleep 6
pm2 list

echo "==> Checks"
curl -sS -o /dev/null -w "  https://$HOST/        %{http_code}\n" "https://$HOST/"
curl -sS       -w "  https://$HOST/api/health %{http_code}\n" -o /dev/stdout "https://$HOST/api/health"; echo
