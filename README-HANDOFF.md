# Petlov developer handoff

This package has the Petlov source tree plus a full MySQL dump of the local `petlov` database.

## Contents

- `petlov/` — app source (`backend/`, `frontend/`, `database/migrations`, docker compose, deploy docs)
- `database/petlov-full.sql` — full dump (also at `petlov/database/dumps/petlov-full.sql`)
- `petlov/backend/.env` — local-ready env (Docker MySQL/Redis + Mailpit). **Not production secrets.**

## Requirements

- Node.js 20+
- Docker Desktop (MySQL 8.4, Redis, Mailpit)

## First run

```sh
cd petlov
docker compose up -d

# Import the database (replaces empty compose DB contents)
docker exec -i petlov-mysql mysql -uroot -ppetlov_root_dev < database/dumps/petlov-full.sql
# or from the handoff root:
# docker exec -i petlov-mysql mysql -uroot -ppetlov_root_dev < ../database/petlov-full.sql

cd backend
npm install
# .env is already included for local
# If the dump already includes schema_migrations + seed data, skip migrate/seed.
# Only run these on an empty DB:
# node scripts/migrate.js
# node scripts/seed.js

node server.js
# other terminal:
node src/workers/index.js

cd ../frontend
npm install
npm run dev
```

| Service | URL |
| --- | --- |
| Site | http://127.0.0.1:5177 |
| API | http://127.0.0.1:8077 |
| Mailpit | http://127.0.0.1:8025 |
| MySQL | 127.0.0.1:3306 · user `petlov` / `petlov_dev_password` · db `petlov` |
| Redis | 127.0.0.1:6380 |

Health: `GET http://127.0.0.1:8077/api/v1/health`

Admin defaults in this handoff `.env`: `admin@petlov.local` / `admin123456`  
(If the dump already has a different admin user from seed, use that account or re-seed.)

## Notes

- Production SMTP / live payment keys are **not** included. Local mail goes to Mailpit.
- `frontend/public/media` catalogue images are included (large).
- `backend/uploads` local uploads are included when present.
- Sibling layout is required: top-level `backend/` and `frontend/` (not under `apps/`).
