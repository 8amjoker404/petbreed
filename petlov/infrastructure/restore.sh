#!/bin/sh
set -eu
if [ $# -ne 1 ]; then
  echo "Usage: infrastructure/restore.sh infrastructure/backups/petlov-TIMESTAMP.sql.gz" >&2
  exit 1
fi
gunzip -c "$1" | docker exec -i petlov-mysql mysql \
  -uroot -p"${MYSQL_ROOT_PASSWORD:-petlov_root_dev}" petlov
echo "Restored $1 into the petlov database."
