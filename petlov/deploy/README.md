# Petlov VPS

Experienced-ops checklist. App root: `/srv/petlov`.

**Never** `rsync --delete` without excluding server-only secrets — it deletes `.env.prod.compose` and `backend/.env`.

```sh
# from Mac
rsync -az --delete \
  --exclude node_modules --exclude .git \
  --exclude backend/.env --exclude .env.prod.compose \
  --exclude backend/uploads --exclude frontend/dist \
  --exclude 'infrastructure/backups/*.gz' --exclude 'infrastructure/backups/*.sql' \
  ./ root@VPS:/srv/petlov/
```

```sh
# data
cp .env.prod.compose.example .env.prod.compose   # then set MYSQL_* once
docker compose -f docker-compose.prod.yml --env-file .env.prod.compose up -d
# MySQL is published on 127.0.0.1:3307 (not 3306)

# app user + code
sudo useradd -r -m -d /srv/petlov -s /usr/sbin/nologin petlov || true
# sync repo into /srv/petlov (git or rsync)
sudo mkdir -p /srv/petlov/backend/uploads
sudo chown -R petlov:petlov /srv/petlov

cd /srv/petlov/backend
cp .env.production.example .env
# fill secrets, then:
npm ci --omit=dev
node scripts/migrate.js
# seed only on empty DB if you need the bootstrap admin

cd /srv/petlov/frontend && npm ci && npm run build

sudo cp deploy/systemd/petlov-*.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now petlov-api petlov-worker

# This VPS uses nginx (not Caddy). HTTP→HTTPS must be 308 so POSTs keep their method.
sudo cp infrastructure/nginx-lovingheartspet.site.conf /etc/nginx/sites-available/lovingheartspet.site
sudo nginx -t && sudo systemctl reload nginx

./deploy/deploy.sh   # later releases
```

Health: `curl -fsS https://www.lovingheartspet.site/api/v1/health` and `/api/v1/ready`.

Auth probe (logged out): `curl -sS -o /dev/null -w '%{http_code}\n' -X POST https://www.lovingheartspet.site/api/v1/auth/refresh` → `204`.
