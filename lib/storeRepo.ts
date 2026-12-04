import 'server-only'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { seedData, type Data } from './seed'
import { ensurePayrollSetup } from './payrollSetup'
import { ensureLicenseKeys } from './licenseKeys.ts'
import { env } from './env'
import { ensureSchema, getPool, hasDatabase } from './db'

const DIR = path.resolve(process.cwd(), env.dataDir)
const FILE = path.join(DIR, 'store.json')
const BAK = path.join(DIR, 'store.backup.json')
const BACKUPS = path.join(DIR, 'backups')
const KEEP_BACKUPS = 30

/** Opportunistic lock to avoid clobbers in single-process file mode. */
let fileLock: Promise<void> = Promise.resolve()

async function withFileLock<T>(fn: () => Promise<T>): Promise<T> {
  const prev = fileLock
  let release!: () => void
  fileLock = new Promise<void>(r => { release = r })
  await prev.catch(() => {})
  try { return await fn() } finally { release() }
}

async function readJson(p: string): Promise<Data | null> {
  try {
    let text = await fs.readFile(p, 'utf8')
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)
    const parsed = JSON.parse(text) as Data
    return parsed && Object.keys(parsed).length ? parsed : null
  } catch {
    return null
  }
}

function normalizeData(current: Data): { data: Data; changed: boolean } {
  const seeded = seedData()
  let changed = false
  for (const key of Object.keys(seeded)) {
    if (key in current) continue
    current[key] = key === 'settings' || key === 'content' || key === 'companies' ? seeded[key] : []
    changed = true
  }
  // Phase 2: existing stores have no companies; backfill Port Sahara as first tenant.
  if (!current.companies?.length) {
    current.companies = seeded.companies
    changed = true
  }
  if (!current.settings?.length) {
    current.settings = [{ ...(seeded.settings?.[0] || {}), initialized: 'true' }]
    changed = true
  } else if (current.settings[0].initialized !== 'true') {
    current.settings[0].initialized = 'true'
    changed = true
  }
  const payrollChanged = ensurePayrollSetup(current)
  // Older stores have subscriptions but no licence keys. Issue them once,
  // server-side, on the next read and persist the result.
  const licenseChanged = ensureLicenseKeys(current)
  return { data: current, changed: changed || payrollChanged || licenseChanged }
}

async function writeFileStore(data: Data): Promise<void> {
  const json = JSON.stringify(data)
  await fs.mkdir(DIR, { recursive: true })
  if (await readJson(FILE)) { try { await fs.copyFile(FILE, BAK) } catch {} }
  const tmp = `${FILE}.${process.pid}.${Date.now()}.${randomBytes(4).toString('hex')}.tmp`
  await fs.writeFile(tmp, json, 'utf8')
  try {
    await fs.rename(tmp, FILE)
  } catch {
    await fs.writeFile(FILE, json, 'utf8')
    try { await fs.rm(tmp, { force: true }) } catch {}
  }
  await snapshotDaily()
}

async function snapshotDaily(): Promise<void> {
  try {
    const d = new Date()
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    await fs.mkdir(BACKUPS, { recursive: true })
    try { await fs.copyFile(FILE, path.join(BACKUPS, `store-${day}.json`)) } catch {}
    const names = await fs.readdir(BACKUPS)
    const cutoff = Date.now() - KEEP_BACKUPS * 86400000
    for (const n of names) {
      const m = /^store-(\d{4}-\d{2}-\d{2})\.json$/.exec(n)
      if (!m) continue
      const t = new Date(`${m[1]}T00:00:00`).getTime()
      if (!Number.isFinite(t) || t < cutoff) { try { await fs.rm(path.join(BACKUPS, n), { force: true }) } catch {} }
    }
  } catch {}
}

async function readFileStore(): Promise<Data> {
  return withFileLock(async () => {
    const current = await readJson(FILE)
    if (current) {
      const { data, changed } = normalizeData(current)
      if (changed) { try { await writeFileStore(data) } catch {} }
      return data
    }
    const backup = await readJson(BAK)
    if (backup) {
      try { await fs.copyFile(BAK, FILE) } catch {}
      const { data, changed } = normalizeData(backup)
      if (changed) { try { await writeFileStore(data) } catch {} }
      return data
    }
    const seeded = normalizeData(seedData()).data
    await writeFileStore(seeded)
    return seeded
  })
}

async function readDbStore(): Promise<Data> {
  await ensureSchema()
  const pool = getPool()
  const res = await pool.query<{ data: Data }>('SELECT data FROM app_store WHERE id = 1')
  if (res.rows[0]?.data && Object.keys(res.rows[0].data).length) {
    const { data, changed } = normalizeData(res.rows[0].data)
    if (changed) await writeDbStore(data)
    return data
  }
  // Bootstrap DB from local file if present, else seed.
  const local = await readJson(FILE) || await readJson(BAK)
  const base = local ? normalizeData(local).data : normalizeData(seedData()).data
  await writeDbStore(base)
  // Keep a local backup copy for disaster recovery.
  try { await writeFileStore(base) } catch {}
  return base
}

async function writeDbStore(data: Data): Promise<void> {
  await ensureSchema()
  const pool = getPool()
  await pool.query(
    `INSERT INTO app_store (id, data, updated_at) VALUES (1, $1::jsonb, NOW())
     ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
    [JSON.stringify(data)],
  )
  // Keep a local mirror backup; useful on the desktop and harmless in hosted envs.
  try { await writeFileStore(data) } catch {}
}

export async function readData(): Promise<Data> {
  return hasDatabase() ? readDbStore() : readFileStore()
}

export async function writeData(data: Data): Promise<void> {
  return hasDatabase() ? writeDbStore(data) : withFileLock(() => writeFileStore(data))
}

export function storeMode(): 'postgres' | 'file' {
  return hasDatabase() ? 'postgres' : 'file'
}

/**
 * Read-modify-write under a lock.
 *  - file mode: serialised per-process with an in-process promise queue.
 *  - Postgres: BEGIN; SELECT ... FOR UPDATE; mutate; UPDATE; COMMIT.
 * Prevents concurrent hourly reports from losing updates.
 */
export async function mutateData<T>(fn: (data: Data) => Promise<T> | T): Promise<T> {
  if (hasDatabase()) {
    await ensureSchema()
    const client = await getPool().connect()
    try {
      await client.query('BEGIN')
      const res = await client.query<{ data: Data }>('SELECT data FROM app_store WHERE id = 1 FOR UPDATE')
      const raw = res.rows[0]?.data && Object.keys(res.rows[0].data).length ? res.rows[0].data : seedData()
      const { data } = normalizeData(raw)
      const result = await fn(data)
      await client.query(
        `INSERT INTO app_store (id, data, updated_at) VALUES (1, $1::jsonb, NOW())
         ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
        [JSON.stringify(data)],
      )
      await client.query('COMMIT')
      return result
    } catch (err) {
      try { await client.query('ROLLBACK') } catch {}
      throw err
    } finally {
      client.release()
    }
  }

  return withFileLock(async () => {
    const current = await readJson(FILE)
    const base = current || await readJson(BAK) || seedData()
    const { data } = normalizeData(base)
    const result = await fn(data)
    await writeFileStore(data)
    return result
  })
}