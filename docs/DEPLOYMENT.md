# Deployment & Operations — Sekkha Apps

## 1. Topology & Environments

| Component | Development | Staging | Production |
| :--- | :--- | :--- | :--- |
| **Frontend** | Local (`:3000`) | Vercel Preview (`staging` branch) | Vercel Production (`main` branch, `sekkha-puggala.vercel.app`) |
| **Backend API** | Local Bun (`:4000`) | Personal Server Docker | Personal Server Docker (`sekkha-api`, `:4000`) |
| **Ingress** | Direct localhost | Cloudflare Tunnel → Nginx → Container | Cloudflare Tunnel → Nginx → Container (`TRUST_PROXY=2`) |
| **Database** | Local PostgreSQL | Isolated DB | PostgreSQL 16 (`postgres_data` volume) |
| **Cache / Sessions** | Local Redis | Isolated Redis | Redis 7 AOF (`--appendonly yes`, `redis_data` volume) |

## 2. Backend Docker Deployment (`sekkha-api`)

`sekkha-api/Dockerfile` menggunakan multi-stage build (`oven/bun:1.2-alpine`), non-root user `bun`, serta healthcheck `/health`.

### Deploy / Update Production
```bash
cd /opt/docker/apps/sekkha_api
docker compose pull sekkha-api
docker compose run --rm sekkha-api bun run db:migrate:deploy
docker compose up -d --no-deps --force-recreate sekkha-api
```

### Resource Limits (`docker-compose.prod.yml` & `docker-compose.yml`)
- `sekkha-api`: `memory: 768M` (`reservations: 192M`), `cpus: "1.00"`, log rotation `10m` × `3`.
- `postgres`: `memory: 512M`, `shm_size: 128mb`, `shared_buffers=128MB`, `work_mem=4MB`.
- `redis`: `memory: 320M`, `--maxmemory 256mb --maxmemory-policy volatile-lru`, `--appendonly yes --save ""`.

### Required Production `.env` Keys
- `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, `ENCRYPTION_KEY`, `BLIND_INDEX_KEY`
- `CORS_ORIGIN=https://sekkha-puggala.vercel.app`
- `COOKIE_DOMAIN` (jika first-party subdomain dipakai)
- `TRUST_PROXY=2` (Cloudflare → Nginx → container)
- `WEBAUTHN_RP_ID=sekkha-puggala.vercel.app`, `WEBAUTHN_RP_NAME=Sekkha Apps`, `WEBAUTHN_ORIGIN=https://sekkha-puggala.vercel.app`

## 3. Backup & Rollback

### Database Backup (PostgreSQL)
```bash
docker exec sekkha-postgres pg_dump -U sekkha -Fc sekkha_db > backup_$(date +%F).dump
```

### Rollback
1. **Frontend (Vercel)**: Promote deployment sebelumnya di dashboard Vercel.
2. **Backend (Docker)**: Pin image tag versi sebelumnya di `compose.yaml` (mis. `ferdignatius/sekkha-api:1.4.3`), lalu jalankan `docker compose up -d --no-deps --force-recreate sekkha-api`.
3. **Database**: Jika migrasi perlu dibatalkan, restore dump sebelum migrasi (`pg_restore`) atau buat migrasi kompensasi baru (hindari mengubah file migrasi yang sudah ter-apply).
