#!/usr/bin/env bash
# Run on the VPS from /srv/petlov as a user that can sudo systemctl.
set -euo pipefail
ROOT="$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [[ ! -f .env.prod.compose ]]; then
  echo "missing /srv/petlov/.env.prod.compose (do not rsync --delete it away)" >&2
  exit 1
fi
if [[ ! -f backend/.env ]]; then
  echo "missing /srv/petlov/backend/.env" >&2
  exit 1
fi

if [[ -d .git ]]; then
  git pull --ff-only
fi

cd "$ROOT/backend"
npm ci --omit=dev
node scripts/migrate.js

cd "$ROOT/frontend"
npm ci
npm run build

sudo systemctl restart petlov-api petlov-worker
sudo systemctl --no-pager --full status petlov-api petlov-worker | sed -n '1,40p'
curl -fsS "http://127.0.0.1:8077/api/v1/health"
echo
curl -fsS "http://127.0.0.1:8077/api/v1/ready"
echo
