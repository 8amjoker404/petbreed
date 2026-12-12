#!/bin/sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
OUT="$ROOT/infrastructure/backups"
mkdir -p "$OUT"
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
FILE="$OUT/petlov-$STAMP.sql.gz"
docker exec petlov-mysql mysqldump \
  -uroot -p"${MYSQL_ROOT_PASSWORD:-petlov_root_dev}" \
  --single-transaction --routines --triggers petlov \
  | gzip > "$FILE"
echo "$FILE"
