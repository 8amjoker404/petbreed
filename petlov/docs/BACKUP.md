# Backups

Local MySQL data lives in the `petlov_mysql` Docker volume. Redis on port 6380 is a cache and job helper. It is not the system of record.

## Create a backup

From the repository root, with the `petlov-mysql` container running:

```sh
sh infrastructure/backup.sh
```

The script writes a gzipped dump to `infrastructure/backups/`. Those dumps are gitignored. The default root password is the local development password. Set `MYSQL_ROOT_PASSWORD` before running this against any other database.

## Restore

Restoring replaces the current `petlov` database.

```sh
sh infrastructure/restore.sh infrastructure/backups/petlov-TIMESTAMP.sql.gz
```

After a restore, start the API again and open `/api/v1/ready`. Confirm accounts, listings, and orders that you expect to see. A restore has not been executed against a production database. Production backup storage, retention, and a tested restore remain release gates.
