# Phase 1 — Existing Software Audit

**Product direction:** convert the current single‑tenant **Port Sahara Security** suite into a commercial multi‑tenant **Security Management Suite (SaaS)**. Port Sahara becomes the first live tenant; the platform stays company‑agnostic.

**Status:** Phase 1 complete. **No application code was changed.** This document is the audit + tested baseline + multi‑tenant conversion plan for Phase 2.

---

## 0. Method, scope, and honesty notes

- I inspected source read-only. **“Read”** below = file opened and quoted. **“Inferred”** = conclusion from reading related code, not a separate runtime test. I did not exhaustively read every line of every file; gaps are listed as “not fully audited.”
- **Baseline verified** (this session): `npx tsc --noEmit` → clean; `npm test` (`node --test "lib/**/*.test.ts"`) → **60 pass / 0 fail**; module inventory read. `npm run build` (Next 16 Turbopack + TS, `output: standalone`, `distDir` `NEXT_DIST_DIR||'.next'`) passed earlier and is part of CI; **not re-run in Phase 1** (would rewrite `.next` under the live server; no code changed). Staging build still required before any change.
- No secrets, PII dumps, or `data/store.json` contents are reproduced here.
- **Money note:** subscription billing is a *separate* system from company payroll. Nothing here changes payroll.

---

## 1. Executive summary

The current app is a **well-built, single-tenant** system. Most required SaaS components **do not exist**; the biggest risk is **tenant isolation**, not feature completeness.

**Already good (reuse; don’t rebuild):**
- PBKDF2 password hashing `lib/password.ts`; session HMAC + `timingSafeEqual` + expiry `lib/session.server.ts`; **TOTP 2FA** `lib/totp.ts`; password reset `lib/passwordReset.ts`; `sessionVersion` invalidation; `mustChangePassword`; `originCheck` CSRF `lib/apiGuard.server.ts`; `rateLimit` `lib/rateLimit.ts`.
- **Role-based access** `lib/access.ts` (`can`/`allowed`); **server-only** boundary `'server-only'`; **credential stripping** + **user-credential protection** in `app/api/data/route.ts`; guard restrictions (`GUARD_READABLE`/`GUARD_WRITABLE`, guard-identity authority, terminal attendance states, fence recomputation server-side, tombstones, per-id merge, never-delete for guards); **no `NEXT_PUBLIC_*` secrets** (only `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SENTRY_DSN`); secrets in gitignored `.env`; `.gitignore` excludes `.env`, `data/store.json`, backups, secrets, logs, `tools/`.
- **Hourly on-post + shift-aware monitoring** `lib/hourly.ts`, `lib/hourlyRepo.ts` (`appendHourlyReport`, `closeHourlyHour`, idempotent `hourKey`, cross-midnight night shifts, `Day`/`Night`/explicit-hours `shiftPattern`, `Rotating 12h`, unknown-pattern exclusion, 12h open-shift cap, `expectedGuards`, `buildSiteMonitoring`, `unstaffed`), `app/api/hourly-reports`, `app/api/hourly-close` (`CRON_SECRET` Bearer), `app/api/site-monitoring`.
- **Payroll** `lib/payroll.ts`, `lib/payrollSetup.ts`: `isConfirmed` (incl. `state==='Open'&&clockOut` fix), `hourlyPayDays` + `hourly-reports` → **hourly deduction**, `calcNet`, `runPayroll`, period scoping, `minutesBetween`, `leaveDaysIn`, `monthBounds`, `PAY_SITES`, `DEFAULT_RATE`, one-time `ensurePayrollSetup` with `payrollSetupDone` + `source==='import'` + `lib/payrollHistory.json`, `PortalView`, `money2`, `r2`.
- **Reliability:** `lib/storeRepo.ts` — `mutateData` (Postgres `BEGIN/SELECT FOR UPDATE/COMMIT/ROLLBACK`; file per-process lock), **atomic temp+rename**, `store.backup.json`, daily `data/backups` keep-30, restore-from-backup, `seedData`, `normalizeData`, tombstones; `lib/db.ts` pool + `ensureSchema`; `scripts/backup.mjs`, `scripts/db-migrate.mjs`, `npm run db:migrate`, `npm run backup`; `/api/health` (`ok`/`degraded`, store check, env issues); `lib/env.ts` 12-factor + `envIssues`; `NEXT_DIST_DIR`; `output: standalone`; CI `.github/workflows/ci.yml`; `Dockerfile`.
- **Website** (single-tenant): `app/page.tsx`, `lib/modules.ts` `DEFAULT_CONTENT`, `app/portal/(app)/website`, `components/portal/WebsiteView.tsx`, `app/api/quote/route.ts`, `lib/quoteMessage.ts`, `lib/mail.ts`. Quote form → save + `mailto`/SMTP + `QUOTE_INBOX` (`portsahara@proton.me`); WhatsApp deep-link; `channel`.
- **Security headers** `next.config.mjs` (CSP, X-Content-Type-Options, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy, COOP, HSTS), `poweredByHeader:false`.
- **Git hygiene:** git repo; `.gitignore`; private push target.

**Must change for SaaS (Phase 2+):** no tenancy, no company accounts, no subscription engine, no payment engine, no master admin, no per-company website, relational DB not enforced, `can()` not re-enforced server-side on `/api/data`, etc. See §5.

---

## 2. Current architecture snapshot

```
Next.js 16.4.1 (App Router, Turbopack, `output: standalone`, nodejs runtime)
  ├─ public website (app/page.tsx + lib/modules.ts content)        [single-tenant]
  ├─ admin portal  /portal/*   (roles: Administrator/Operations Manager/Control Room/HR/Finance)  [single-tenant]
  ├─ guard app     /guard/*    (separate guard session)            [single-tenant]
  └─ API routes app/api/*      (nodejs, force-dynamic)
Storage:
  ├─ default: file data/store.json + store.backup.json + data/backups/ + data/media/ + data/.session-secret
  └─ optional: Postgres DATABASE_URL → app_store(jsonb, id=1) + password_resets   (NOT relational multi-tenant)
Auth: PBKDF2 + HMAC session cookies (ps_session / ps_guard) + TOTP + reset; sessionVersion; mustChangePassword
Payroll: attendance→pay + hourly→deduction; one-time history import; Pula; period scoping; NOT subscription billing
```

**Read:** `lib/fileStore.ts` re-exports `readData/writeData/storeMode/mutateData` from `storeRepo`; `lib/store.tsx` client store; `app/api/data/route.ts` single read/write gateway.

---

## 3. Module & data inventory

### 3.1 28 modules (`lib/modules.ts`, read via slug scan; fields not exhaustively transcribed)
`staff`, `clients`, `contracts`, `sites`, `deployment`, `rosters`, `attendance`, `shift-swaps`, `timesheets`, `leave`, `holidays`, `incidents`, `occurrence-book`, `visitors`, `gate-log`, `patrols`, `equipment`, `uniforms`, `licences`, `training`, `vehicles`, `payroll`, `invoices`, `expenses`, `messages`, `quotes`, `calls`, `users`. (`users` is admin.)

### 3.2 Non-module keys (`seedData`, read)
`settings`, `content`, `services`, `towns`, `why`, `steps`, `contacts`, `slides`, `cameras`, `chat`, `audit`, plus runtime `hourly-reports`, `payroll`, `quotes`, `users`, `deleted` tombstones, `payrollSetupDone`, `initialized`, `deployment`, `leave`, `holidays`, etc. `Data = Record<string, Rec[]>`. `Rec` values `string|number`.

### 3.3 `DEFAULT_SETTINGS` (read; incl. hourly + payroll + company)
`id`, company fields, `dailyRate`, `standardDays`, `phFactor`, `restFactor`, `sickFactor`, `annualFactor`, `shiftHours`, `timezone`, `hourlyGraceMinutes`, `payrollSetupDone`, `payrollActive`, etc. (not exhaustive).

### 3.4 Tenant-ownership requirement (Phase 2)
Every business record (all 28 modules + runtime keys + `audit` + `hourly-reports` + `payroll` + `quotes` + `users` + `settings` + `content` + website keys + `deleted`) **must carry `company_id`**. `settings`/`content`/`users` become per-company. New SaaS tables are separate (§6). **Currently: no `company_id` anywhere (read).**

---

## 4. Authentication & access audit

**Read:** `lib/password.ts`, `lib/session.server.ts`, `lib/totp.ts`, `lib/passwordReset.ts`, `lib/access.ts`, `lib/apiGuard.server.ts`, `app/api/auth/*`, `app/api/data/route.ts`, `app/api/site-monitoring`, `app/api/hourly-*`, `app/api/media`, `app/api/quote`.

**Strengths:**
- `pbkdf2-sha256`, 210k iters, random salt, `timingSafeEqual`, malformed→false, no plaintext reliance; legacy plaintext migrated to hash on sign-in; `mustChangePassword`.
- Session: HMAC-SHA256, `base64url`, `timingSafeEqual`, `exp`, `kind`, **`sv`/`sessionVersion` recheck against stored user each request**, **fail-closed** on storage error; `httpOnly`, `sameSite=lax`, `secure` by protocol, `path=/`, 8h; `SESSION_SECRET` ≥16 else persisted `data/.session-secret`.
- TOTP (`lib/totp.ts`), `/api/auth/2fa/*`, reset tokens hashed + expiring + `used_at` + `password_resets` + `APP_URL`.
- `originCheck` on all state-changing routes; rate limits (`hourly-report`, `quote`, auth, etc.); `CRON_SECRET`.
- Portal `can(role, slug)` on `/api/site-monitoring`, `/api/hourly-reports`, `/api/hourly-close`(via secret), portal pages; guard restrictions on `/api/data`, `/api/media`, `/api/hourly-reports`; `mustChange` blocks `PUT`.
- `stripCredentials`, `mergeUsers`, admin-only user edits, `password` never returned/accepted as stored hash.

**Findings (Phase 2 must fix; ranked in §8):**
1. **No tenancy.** No `company_id`, no `companies`, no `company_users`. `can()` checks role only, **not** which company the records belong to. Two companies share one `app_store`/`store.json`. (read)
2. **`/api/data` does not re-enforce `can()`.** Any authenticated user receives full portal data (`{...data}` minus `users` creds); module writes aren't permission-checked server-side; `can()` is UI + a few APIs. (read) **Cross-company + intra-company risk.**
3. **No `platform_admins`.** No separate master-admin, no platform 2FA, no `platform_admins` table. `users` are company users only. (read)
4. **Guard session isn't tenant-checked.** `GuardSession` has no `company_id`; guard reads whole `staff`/`sites`/etc. once tenant added must scope. `guardOwnsFile` scans all `incidents`/`occurrence-book` not per-tenant. (read)
5. **`hourly-close` is global.** Cron would run `closeHourlyHour` across **all** tenants in one store; needs per-tenant scoping + audit. (read) `CRON_SECRET` single secret.
6. **CSRF note.** `originCheck` allows no-Origin/no-Sec-Fetch-Site server-to-server; fine now; re-evaluate per public subscription webhooks. (read)
7. **Session cookie not `sameSite=strict`.** `lax`; acceptable; revisit. (read)
8. **No login-link token type.** No `loginToken`/activation token; planned for subscription journey. (read)
9. **`NEXT_PUBLIC_SENTRY_DSN`** non-sensitive; fine. No `NEXT_PUBLIC_*` secret. (read)
10. **Frontend clarification (honest):** browser receives HTML/JS; we protect source repo, backend, DB, business logic, secrets, config; cannot make delivered frontend invisible. Currently `output: standalone` serves app; no source served; `.gitignore`. (read)

---

## 5. Data & storage audit

**Read:** `lib/storeRepo.ts`, `lib/fileStore.ts`, `lib/db.ts`, `lib/seed.ts`, `scripts/backup.mjs`, `scripts/db-migrate.mjs`, `lib/env.ts`.

**Current:** single `Data`; file `data/store.json` + `store.backup.json` + daily backups + `data/media`; optional `app_store` JSONB `id=1`. `mutateData` atomic per process; Postgres row-lock; rollback. Seeding + `normalizeData`. `ensurePayrollSetup`. Tombstones (500). `MAX_BODY`/size; `sanitizeSite`. `CACHE no-store`.

**Findings:**
1. **Not relational; no `company_id`; no DB-level tenant isolation.** JSONB `app_store` cannot enforce per-tenant access; app must + DB must scope. **Biggest change.**
2. **File mode not safe for multi-instance hosted.** `envIssues()` says so; `/api/health` flags. SaaS requires **centralized Postgres** (`pg` present) + tested restore; keep file mode for current Port Sahara testing + migration only.
3. **Single `app_store` row** → all tenants in one JSON; need per-tenant rows/schema + backups per tenant + retention.
4. **Migration needed** for Port Sahara `data/store.json`, `payroll` `source==='import'`, `payrollSetupDone`, `deleted`, `users`, `data/media`, `.session-secret`, settings. **Additive, tested, rollback.** (inferred from reading store shape + `ensurePayrollSetup`)
5. **Backups** exist (file daily + backup + `scripts/backup.mjs`); **restore must be tested**; DB-mode local mirror; **no tested restore evidence in Phase 1**. Need retention + per-tenant + immutable audit.
6. **`normalizeData`/`ensurePayrollSetup`** mutates on read & writes; with tenancy, scope per company; `PAY_SITES`/history import must not cross tenants. (read)
7. **Atomicity vs payments:** `mutateData` is good base, but subscription activation + payment recording must be **atomic, idempotent, retry-safe** (see §8 Payments). (inferred)
8. **Money:** payroll uses `r2` on floats (fine for current Pula, tested 60/60) but **subscription billing must use integer minor units**; separate from payroll. (read + inferred)

---

## 6. Proposed multi-tenant schema draft (Phase 2/3; no code yet)

Additive; `company_id` on every business table; `Rec` ids → string PKs; money integer minor units for subscription; payroll unchanged per tenant.

**SaaS (new):** `platform_admins`, `companies`, `company_users`, `tenant_settings`, `subscription_plans`, `subscriptions`, `subscription_payments`, `payment_transactions`, `subscription_events`, `company_websites`, `website_domains`, `audit_logs`, `notifications`.
**Company tables (add `company_id`):** all 28 modules + `users`, `settings`, `content`, `services`, `towns`, `why`, `steps`, `contacts`, `slides`, `cameras`, `chat`, `audit`, `hourly-reports`, `payroll`, `quotes`, `deleted`, `payrollHistory`(import, per-tenant), `data/media` (per-tenant paths).
**Keys/uniques:** `companies.slug` unique; `company_users(company_id,email)` unique; `subscriptions` per company; `payment_transactions.transactionId` unique (idempotency); `company_websites` per company; `website_domains` unique; `audit_logs` append-only; `subscription_events` append-only.
**Your proposed entities** (companies, company_users, subscription_plans, subscriptions, subscription_payments, payment_transactions, subscription_events, company_websites, website_domains, audit_logs, notifications, tenant_settings, platform_admins) are adopted.

**Naming reconciliation:** existing `lib/payroll.ts` `PayLine`/`payroll` (company payroll) is **not** `subscription_payments`. Subscription `audit_logs` is separate from company `audit`. 

---

## 7. Migration & rollback plan (non-negotiable; no code yet)

1. **Audit first (this doc).** Freeze baseline (tsc+tests green; note `.next`).
2. **Backup + restore test** current `data/` + `data/store.json` + `store.backup.json` + `data/backups` + `data/media` + DB if any; verify restore. 
3. **Staging environment**; never first on production.
4. **Additive schema**; don't drop/alter destructively; `npm run db:migrate`; **tested migrations**.
5. **Backfill `company_id='port-sahara'`** for all Port Sahara rows; new `companies` row for Port Sahara; migrate `users`→`company_users`; preserve `payrollSetupDone`, `source==='import'`, `deleted`, `data/media`, `.session-secret`, `SESSION_SECRET`, settings, `APP_URL`, etc. **No data loss; no auto-delete on expiry.**
6. **Feature flags** for tenancy + subscription; **parallel run**; verify Port Sahara identical behavior + isolation; **rollback** flag + restore + revert additive schema; **controlled delete** later.
7. **Post-migration** re-run tsc + 60 tests + build + smoke + tenant-isolation tests + payroll regression (`isConfirmed`, hourly deduction, `payrollSetupDone`) + restore test.
8. **Rollback rehearsal** before production.

---

## 8. Security findings & non-negotiables (ranked)

### Critical (must fix before any SaaS release)
1. **C-1 Tenant isolation absent.** No `company_id`, no `companies`, no `company_users`, no DB-level scoping, no per-tenant `settings`/`content`/`users`. **Backend + DB, not UI.** URL `/portal/<slug>` must not grant access; authenticate + scope; **never trust client tenant ids.**
2. **C-2 `/api/data` not permission- + tenant-scoped.** Re-enforce `can()` server-side per module + per company; least privilege; never return other tenants; credential-strip; guard restrictions per tenant. 
3. **C-3 No platform master admin / 2FA.** Separate `platform_admins`, role-based, **2FA**, audited. 
4. **C-4 No payment engine.** Non-negotiables in §8-Payments. (not yet present; plan only)

### High
5. **H-1 Guard session not tenant-checked.** Add `company_id`; scope `staff`/`sites`/`deployment`/`attendance`/`hourly`/`guardOwnsFile`. 
6. **H-2 `hourly-close` global.** Per-tenant + audit + per-tenant secret handling. 
7. **H-3 No subscription entitlement checks.** Gate every protected route/feature on active `subscription` + `features` + `websiteEnabled`; expired/suspended blocked. 
8. **H-4 No login-link/activation token.** Secure one-time token, expires, single-use, account-bound. 
9. **H-5 File mode multi-instance.** Require centralized Postgres for SaaS; tested restore. 
10. **H-6 No tested restore / no staging evidence.** Rehearse backup→restore + rollback. 

### Medium
11. **M-1 No immutable `audit_logs`/`subscription_events`.** Append-only; no delete; backups; retention. (company `audit` capped 300 today → not sufficient for financial immutable.) 
12. **M-2 `sameSite=lax`.** Consider `strict`. 
13. **M-3 `originCheck` allows no-header server-to-server.** Re-evaluate for public `/subscribe` + payment webhooks. 
14. **M-4 Cron single secret.** Per-tenant + scoping. 
15. **M-5 `NEXT_PUBLIC_SENTRY_DSN`.** non-sensitive; verify no secrets. 
16. **M-6 `data/.session-secret`.** keep 0600 gitignored; `SESSION_SECRET` prod; per-env. 
17. **M-7 No subscription rate limits.** on `/subscribe`, payment, renew. 

### Already satisfied / keep
- PBKDF2, TOTP, `sessionVersion`, `mustChangePassword`, `originCheck`, `rateLimit`, `CRON_SECRET`, `server-only`, no secret `NEXT_PUBLIC`, `.gitignore`, `.env.example`, no source served, `stripCredentials`, `mergeUsers`, guard restrictions, terminal attendance, fence server-recompute, tombstones, atomic writes, `mutateData`, backups, `/api/health`, `envIssues`, CI, `output: standalone`, `distDir`. 

### Honesty on source protection
Cannot guarantee zero vulnerabilities; cannot hide delivered frontend; cannot guarantee no errors. Design + testing minimize risk. **Source repo, backend, DB, business logic, secrets, env, server files stay server-side; customers never receive source code; no DB creds; no server files.** 

---

## 9. Subscription & payments audit (nothing exists yet; requirements for Phase 3/4)

**Read:** no `subscriptions`, `payments`, `platform_admins`, `companies`. Payment only `lib/mail.ts`. (read)

### Subscription engine requirements (Phase 3; no code)
- Four tiers only: **3mo $29, 6mo $59, 12mo $99, 24mo $199 USD**; identical functionality; **Suite Only** vs **Suite + Website** (`suiteOnly`/`websiteEnabled`; website add-on separate price, TBD); **integer minor units**; **server-controlled** `startDate`/`endDate` UTC; `status` `pending|active|expiring_soon|grace|expired|renewed|cancelled|suspended|payment_failed`; **grace** recommended 7d; reminders 30/14/7/1; **never auto-delete**; **retention**; **read-only recovery**; `features`; **not client-manipulable**; **not customer-activatable**; **auditable**. 
- Customer journey: `/subscribe` → tier → product type → register company → pay → **server verify** → auto-create isolated company + assign package + compute expiry + activate → **login link** + email. 
- **Company-specific login** `/portal/<slug>`; URL not access; authenticate; own admin + users; **no source code**. 

### Payment correctness (Phase 4; no code) — NON-NEGOTIABLE
- `Payment provider → server verifies payment notification → validate transactionId, amount, currency, status → check not already processed (unique key) → then activate`. 
- **Never activate on client "success page."** 
- Protect: **duplicate notifications**, **incorrect amount**, **currency mismatch**, **reversal**, **failed transaction**, **browser-close during checkout**, **delayed confirmation**, **unauthorized manual activation**, **repeated callbacks cannot extend multiple times**, **server outage must not corrupt records**. 
- **Atomic + retry-safe + reconciliation**; **immutable `payment_transactions` + `audit_logs`**; **manual verification** path + **provider abstraction** + **staging sandbox**; **no PCI card storage**; **website add-on entitlement**; **upgrade without data loss**; **extend/renew/suspend audited**; **no customer self-activation**; **no expiry manipulation**. 
- **Provider** + **manual channels** (bank transfer, mobile money) **TBD** (blocking Phase 4). 
- **Currency** USD billing vs company payroll currency separate. 

---

## 10. Website audit (single-tenant now; Phase 6 per-tenant)

**Read:** `app/page.tsx`, `DEFAULT_CONTENT`, `WebsiteView`, `app/api/quote`, `lib/quoteMessage`, `lib/mail`. 
Current: one company; quote→`quotes` + `mailto`/SMTP + `QUOTE_INBOX`; `originCheck`+`rateLimit`. 
**Phase 6:** `company_websites`, `website_domains`, `company_id`, **subdomain** + custom domain, per-company branding/content/services/contact, inquiry scoped to tenant, **entitlement-gated** (`websiteEnabled`; suite-only hidden; upgrade without new account/data loss); optional careers. **Cannot rebuild; wrap existing.**

---

## 11. Payroll & hourly audit (preserve; scope by tenant later)

**Read:** `lib/payroll.ts`, `lib/payrollSetup.ts`, `lib/hourly.ts`, `lib/hourlyRepo.ts`, `app/api/payroll*`(module), `PayrollView`, `lib/payrollHistory.json`. 
- `isConfirmed` now `state==='Confirmed' || (state==='Open'&&clockOut) || (status==='Present'&&clockOut)` — fixes previously-lost confirmed attendance. 
- `hourlyPayDays` + `hourly-reports` → per-day expected/reported; **1 missing hourly = 1h off duty**; `hourlyDeduction = miss * (rate/shiftHours)`; `calcNet`; `shiftHours` default 12; night shift crossing midnight = **one paid day**; un-monitored historic days paid; `missed`/`voided` handling; `period`. 
- `ensurePayrollSetup` one-time; `payrollSetupDone`; `source==='import'`; `PAY_SITES`; **Botswana payroll** Pula `r2`. 
**Phase 2:** add `company_id`; per-tenant `settings` (`dailyRate`, `shiftHours`, `timezone`, `hourlyGraceMinutes`, `payrollSetupDone`); per-tenant history import; **do not** mix tenants; **payroll ≠ subscription billing**. 
**Reliability:** keep 60 tests; add tenant-scoped regression. **Not re-deriving; preserving.**

---

## 12. Website / source-code protection audit

**Read:** `next.config.mjs`, `.gitignore`, `lib/env.ts`, `lib/session.server.ts`, `app/api/data`, `output: standalone`. 
- Server-side processing; no source served; no `.env`/`.gitignore`d secrets; no `process.env` to client; `NEXT_PUBLIC_*` non-sensitive; `server-only`; `apiGuard`. 
- `.gitignore` already excludes `.env`, `data/store.json`, backups, `.session-secret`, logs, `tools/`, `node_modules`, `.next`. 
- **Gaps:** ensure no secret in `NEXT_PUBLIC_*`; no `process.env` dump; `git` push **private**; keep `.env` out; **staging vs prod secrets**; **no source in Docker image layer exposure** (review `Dockerfile`; not exhaustive in Phase 1); **frontend still delivered** (honest). 
- **Master admin** separate; **role + 2FA**; **no client subscription manipulation**. 

---

## 13. Reliability, migrations, backups, staging audit

**Read:** `storeRepo`, `db`, `scripts/backup.mjs`, `scripts/db-migrate.mjs`, `NEXT_DIST_DIR`, `env`, `/api/health`, CI, `Dockerfile`. 
- Atomic writes; `mutateData`; backups; `snapshotDaily`; `store.backup.json`; `scripts/backup.mjs`. 
- **Gaps:** tested restore evidence; per-tenant backups; retention; immutable `audit_logs`; staging; rollback rehearsal; DB relational; monitoring/error logging beyond `/api/health` + `SENTRY_DSN` (not verified); `envIssues`. **Required Phase 8.** 

---

## 14. What Phase 1 produced

- This `docs/AUDIT.md`.
- **Baseline:** `npx tsc --noEmit` clean; `npm test` **60/0**; module inventory; API inventory; auth/access review; storage review; tenant-isolation gap list; source-protection review; payroll/hourly preservation list; website review; **`company_id` plan**; **schema draft**; **migration + rollback plan**; **security findings**; **non-negotiables checklist status**; Port Sahara migration considerations. 
- **No application code changed.** No subscription/payment implemented. No schema migrated. No blockers raised for Phase 1. 

## 15. Required before later phases (not needed for Phase 1)
As in plan §7: website add-on pricing; payment provider + manual channels; product name/brand; production domain; hosting + backups; legal subscription terms + privacy; data retention; currency confirm; renewal model; tenant DB + migration; Port Sahara specifics; master-admin + 2FA; staging/backup/rollback sign-off; verify `Dockerfile`/`Docker` source exposure; verify no secrets in `NEXT_PUBLIC_*`; re-run full build on staging. 

---

## 16. Recommended next step — Phase 2 (on your command)

Phase 1 found no blocker for Phase 1. On explicit command, Phase 2 will convert to multi-tenant **without breaking Port Sahara**, keeping the 60 tests green:
1. Freeze + backup + restore-test + staging. 
2. `companies`, `company_users`, `platform_admins`, `tenant_settings`, `subscription_*` (schema scaffolding; no payments yet), append-only `audit_logs`. 
3. **Additive `company_id`**; **backend + DB isolation**; inject server-side; never trust client; scope every read/write. 
4. **Re-enforce `can()` + `mustChange` + tenant** on `/api/data`, `/api/media`, `/api/hourly-*`, `/api/site-monitoring`, `/api/quote`, `/api/auth/*`; per-tenant `guardOwnsFile`. 
5. **Per-company admin + users**; **company login `/portal/<slug>`**; keep PBKDF2/TOTP/reset/sessionVersion/`mustChangePassword`. 
6. **Migrate Port Sahara** `data/store.json`→`company_id='port-sahara'`, users, payroll `source==='import'`, `payrollSetupDone`, `deleted`, `data/media`, `.session-secret`, settings; `npm run db:migrate`; **tested rollback**. 
7. **Re-run** tsc + 60 tests + build + smoke + **tenant-isolation tests** + payroll regression + restore. 
**Still no payment/subscription/website/master-admin code in Phase 2.**

*Phase 1 complete. No code written. Awaiting your command to begin Phase 2.*
