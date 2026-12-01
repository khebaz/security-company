# Port Sahara Security — Operations & Payroll System

Next.js app for managing guards, site patrols, check-ins, incident reports and the
attendance-driven payroll for Port Sahara Security (Gaborone, Botswana). It runs
the whole operation from one place:

- **Public website** — services, quote request form, contact
- **Portal** (`/portal`) — staff, deployments, attendance, incidents, gate log,
  vehicles, inventory, payroll with the salary-sheet pay rules (P122.31/day;
  ⅔ day = P81.54, 4⁄3 = P163.08, 2 = P244.62), invoices, expenses, reports.
  Every table and report exports to PDF.
- **Guard app** (`/guard`) — phone check-in/out with post geofence, SOS,
  incident reports with photos, occurrences, gate log, leave requests.

## Important

**Real data lives in `data/` and is never committed to this repository**
(`data/store.json`, backups, media, `.session-secret` are all git-ignored).
A fresh checkout seeds a sample company you log in and configure; `data/` on
your live machine is what your production runs on.

## Storage modes

- **File mode (default):** no `DATABASE_URL` set. Data persists in `data/store.json` with atomic writes + backups. Use for single desktop testing.
- **Postgres mode (recommended for hosted/trusted):** set `DATABASE_URL`. The app stores the full store in `app_store` JSONB and uses `password_resets` for recovery links. On first DB boot it imports existing `data/store.json` if DB is empty and keeps local file mirror backups.

## Run in production (this machine)

```cmd
node node_modules\next\dist\bin\next build
ops\serve-hidden.vbs
```

- Serves on **:3100** (port 3000 is reserved for MetaTrader on this machine).
- `ops/serve-hidden.vbs` starts the server with **no console window**.
- `ops/watchdog.ps1` checks `:3100` every 30s and starts the server if it is
  down — it never kills anything. Auto-started at logon via
  `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\port-sahara-watchdog.vbs`.

Manual start (visible console, for debugging):

```cmd
npm run start -- -p 3100
```

## Logging in

- Portal: `<admin email>` set in the Users module; first login forces a password
  change. Guard app: employee number + phone last 4/8 digits as configured per
  staff row.
- Tokens are signed with the HMAC secret in `data/.session-secret`
  (auto-generated, stable across restarts). Set `SESSION_SECRET` in `.env` to pin
  it explicitly (see `.env.example`).

## How data persists (and the bug that was fixed)

- The single source of truth is `data/store.json`, written atomically
  (`*.tmp` + rename) on every save; changes from any logged-in user land there.
- Saves are **per-module AND per-record** on the server: a stale browser tab
  cannot revert/overwrite what another user (guard check-in) just saved.
- Portal deletes happen by omission; attendance is append-protective so a stale
  dashboard never erases a colleague's shift.
- **Payroll import runs exactly once** (`lib/payroll.ts::ensurePayrollSetup`):
  while imported pay rows exist, staff/deployment records that users delete
  stay deleted — earlier versions re-created guards deleted from Staff (e.g.
  records imported from the salary workbook) on every page load. If you want to
  re-import the salary sheet, clear `data/` on a fresh machine.
- Backups: previous-good copy `data/store.backup.json` before each write, plus a
  daily snapshot `data/backups/store-YYYY-MM-DD.json` (30 days kept). To
  restore: stop the server, copy the desired snapshot over `data/store.json`,
  restart the server.

## Website quote requests

The public form has two send options, both of which save the lead under
**Quote Requests** in the portal:

- **Send by email** — posts to `/api/quote` and emails the full inquiry to
  `QUOTE_INBOX` (default `portsahara@proton.me`). With SMTP configured this is
  automatic; without SMTP the browser opens a fully written `mailto:` draft.
- **Send on WhatsApp** — opens `wa.me/<company WhatsApp>` with the complete
  inquiry (name, company, town, phone, email, service, guards, site details)
  ready to send, and saves a copy in the portal.

Set `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` and optionally `SMTP_FROM` /
`QUOTE_INBOX` in `.env` for automatic office email.

## Runtime layout

| Path | Global role |
|---|---|
| `data/store.json` | Live operational store (all modules) |
| `data/backups/` | Daily snapshots, rotated to 30 days |
| `data/media/` | Uploaded incident/occurrence photos & videos |
| `lib/payrollHistory.json` | One-time salary-sheet history used by the payroll bootstrap |
| `lib/seed.ts` | Sample content used only when `data/` is empty (first run) |

## CI

A GitHub workflow (`.github/workflows/ci.yml`) typechecks + builds each push to
`main` — currently kept out of the remote until the deploy token gains the
`workflow` scope; the file is in the repo when present.

## Deployment checklist (trusted rollout)

1. **Set env vars:** `SESSION_SECRET`, `APP_URL`, `DATABASE_URL` (Neon/Supabase/Postgres), and SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`) for password reset emails.
2. **Migrate/import data:** `npm run db:migrate` (imports local `data/store.json` into Postgres when DB is empty).
3. **Backups:** run `npm run backup` on schedule; set `BACKUP_DIR` to offsite/synced storage. On Windows desktop use `scripts/desktop-backup-task.ps1`.
4. **HTTPS/reverse proxy:** keep one app instance behind Caddy/nginx/Cloudflare Tunnel; do not expose raw Node port publicly without HTTPS.
5. **Auth hardening:** change default passwords, enable 2FA in Settings for admin/control-room accounts, verify reset-email flow.
6. **Operational checks:** confirm `/api/health` returns `ok`, test geofence check-in on real phones at all 3 sites, test CCTV/RTSP path, run one supervised restore from backup.
7. **Monitoring:** point uptime monitor at `/api/health`; wire `SENTRY_DSN`/log shipping before public traffic.

## Development

```bash
npm install        # Node >= 20
npm run dev        # dev server (use -p 3200 on this machine, 3000 is taken)
npm run typecheck
npm test
npm run build
```

Note: this tree uses a newer Next.js (check `node_modules/next/dist/docs/`
before adding route-side code — several APIs differ from older conventions).
