# Petlov

A better life for every companion.

Petlov is an animal marketplace, supply shop, care-record, and professional-services platform. Sibling folders: `backend/` and `frontend/`.

## Local

| Service | Address |
| --- | --- |
| Site | http://127.0.0.1:5177 |
| API | http://127.0.0.1:8077 |
| MySQL | 127.0.0.1:3306 |
| Redis | 127.0.0.1:6380 |
| Mailpit | http://127.0.0.1:8025 |

```sh
docker compose up -d
cd backend && cp .env.example .env
# Set JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, SANDBOX_WEBHOOK_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD.
npm install
node scripts/migrate.js
node scripts/seed.js
node server.js
node src/workers/index.js
```

```sh
cd frontend && npm install && npm run dev
```

Checks: `cd backend && npm test`  
Health: `GET /api/v1/health` · Ready: `GET /api/v1/ready`

## VPS / live

Experienced-ops path lives in [`deploy/README.md`](deploy/README.md).

- Compose: `docker-compose.prod.yml` (loopback only)
- Proxy: `infrastructure/Caddyfile` → `lovingheartspet.site`
- Units: `deploy/systemd/petlov-api.service`, `petlov-worker.service`
- Env template: `backend/.env.production.example`
- Release: `./deploy/deploy.sh`
