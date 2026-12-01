# Hosting Port Sahara Security

The app keeps its live database in `data/store.json` (plus `data/backups/` and
`data/media/`). That means it needs a **persistent disk**, not a read-only
serverless filesystem. Run **one instance** against one volume.

Vercel is not a good fit for this codebase as-is: Vercel Functions cannot write
to the project filesystem, so logins/saves would reset. Use Railway, Render, or
a small VPS. If you later need Vercel, the store must first be moved to Postgres
or Vercel Blob/KV.

---

## Option 1 — Railway (fastest)

1. Push this folder to a GitHub repository (`.gitignore` already excludes
   `data/`, so private data is not committed).
2. Railway → **New Project → Deploy from GitHub repo**. Railway detects the
   `Dockerfile`.
3. Add a **Volume** to the service, mount path: `/app/data`.
4. Set environment variables:
   - `SESSION_SECRET` = a long random string (see below)
   - `NODE_ENV` = `production`
5. Deploy. Open the generated `*.up.railway.app` URL.

### Move your current data into the volume

After the first deploy, open a shell on the service (`railway ssh`) and write
the store file:

```sh
mkdir -p /app/data
cat > /app/data/store.json
# paste the contents of your local data/store.json, then Ctrl+D
```

Then restart the service. The app will use that store instead of seeding.

Generate a secret:

```sh
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

---

## Option 2 — Render

1. New **Web Service** → Docker → your repo.
2. Plan: **Starter** (persistent disks are not available on the free plan).
3. Add a **Disk**: name `data`, mount path `/app/data`, size 1 GB.
4. Environment:
   - `SESSION_SECRET` = long random string
   - `NODE_ENV` = `production`
5. Health check path: `/api/health`.
6. Deploy, then use the Render Shell to place `data/store.json` in `/app/data`
   (same `cat >` method as above).

---

## Option 3 — VPS + Docker (cheapest long-term, most control)

Any Ubuntu 22/24 VPS with 1 GB RAM (Hetzner, DigitalOcean, Contabo, etc.).

```sh
# on the server
sudo apt update && sudo apt install -y docker.io docker-compose-plugin git
git clone <your-repo> /opt/port-sahara
cd /opt/port-sahara

# put your live data in place before first start
mkdir -p data
# scp data/store.json from your PC to /opt/port-sahara/data/store.json

cat > .env <<'EOF'
SESSION_SECRET=replace-with-a-long-random-string
EOF

sudo docker compose up -d --build
```

The app listens on `:3000`. Put Caddy in front for HTTPS:

```caddyfile
your-domain-or-ip {
    reverse_proxy 127.0.0.1:3000
}
```

Backups (daily, keep 14 days):

```sh
0 2 * * * tar -czf /opt/backups/port-sahara-$(date +\%F).tar.gz -C /opt/port-sahara data && find /opt/backups -name 'port-sahara-*.tar.gz' -mtime +14 -delete
```

---

## Capacity notes

- One Next.js instance with 1 GB RAM is fine for testing and low/medium traffic.
- Do **not** run multiple replicas against the same local file store. The store
  is read-modify-write on `data/store.json`; horizontal scaling needs a real
  database.
- The app already rate-limits login/change-password and writes atomically with
  backups. Keep the volume backed up.
- If traffic grows or you need multiple instances, migrate `lib/fileStore.ts` to
  Postgres (Neon/Supabase) or Vercel Blob/KV, then you can move to Vercel or
  scale horizontally.

---

## Seeding / old data fix

The store now carries two durable flags in `settings[0]`:

- `initialized: 'true'` — an existing store is never re-seeded. Missing module
  tables are created empty, not filled with sample rows.
- `payrollSetupDone: 'true'` — the salary-sheet bootstrap runs once and never
  re-adds staff/deployment rows after you edit or delete them.

The flags were written into the current `data/store.json`. On any older copy
they are set automatically on the next read.
