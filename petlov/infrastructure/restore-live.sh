#!/usr/bin/env bash
# Run on VPS after rsync of the .sql.gz into /srv/petlov/infrastructure/backups/
set -euo pipefail
ROOT="$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)"
DUMP="${1:-}"
if [[ -z "$DUMP" || ! -f "$DUMP" ]]; then
  echo "usage: $0 /path/to/petlov-live-....sql.gz" >&2
  exit 1
fi
cd "$ROOT"
ENV_FILE="$ROOT/.env.prod.compose"
if [[ ! -f "$ENV_FILE" ]]; then
  echo "missing $ENV_FILE — recreate it (rsync --delete will remove it if it is not excluded)" >&2
  exit 1
fi
# load compose passwords
set -a
# shellcheck disable=SC1091
source "$ENV_FILE"
set +a
docker compose -f docker-compose.prod.yml --env-file "$ENV_FILE" up -d mysql redis
# wait for mysql
for i in $(seq 1 60); do
  if docker exec petlov-mysql mysqladmin ping -h127.0.0.1 -uroot -p"$MYSQL_ROOT_PASSWORD" --silent; then
    break
  fi
  sleep 2
done
gunzip -c "$DUMP" | docker exec -i petlov-mysql mysql -uroot -p"$MYSQL_ROOT_PASSWORD" petlov
echo "restored $DUMP"
