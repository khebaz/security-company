#!/usr/bin/env node
/**
 * Ensure Postgres schema exists and import local data/store.json if the DB is empty.
 *
 * Usage:
 *   DATABASE_URL=postgres://... npm run db:migrate
 *   DATABASE_URL=postgres://... STORE_PATH=./data/store.json npm run db:migrate
 */
import fs from 'node:fs'
import path from 'node:path'
import pg from 'pg'

const databaseUrl = (process.env.DATABASE_URL || '').trim()
if (!databaseUrl) {
  console.error('DATABASE_URL is required')
  process.exit(1)
}

const storePath = process.env.STORE_PATH || path.join(process.cwd(), 'data', 'store.json')
const pool = new pg.Pool({
  connectionString: databaseUrl,
  ssl: databaseUrl.includes('sslmode=require') || databaseUrl.includes('neon.tech') || databaseUrl.includes('supabase') ? { rejectUnauthorized: false } : undefined,
})

try {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS app_store (
      id SMALLINT PRIMARY KEY CHECK (id = 1),
      data JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS password_resets (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      token_hash TEXT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      used_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      ip TEXT
    );
    CREATE INDEX IF NOT EXISTS password_resets_email_idx ON password_resets(email);
    CREATE INDEX IF NOT EXISTS password_resets_expires_idx ON password_resets(expires_at);
  `)

  const existing = await pool.query('SELECT data FROM app_store WHERE id = 1')
  if (existing.rows[0]?.data && Object.keys(existing.rows[0].data).length) {
    console.log('DB already has app_store row; schema ensured.')
    process.exit(0)
  }

  if (!fs.existsSync(storePath)) {
    console.error(`No local store to import at ${storePath}. Create/import data first.`)
    process.exit(1)
  }
  const raw = fs.readFileSync(storePath, 'utf8')
  const data = JSON.parse(raw)
  await pool.query(
    `INSERT INTO app_store (id, data, updated_at) VALUES (1, $1::jsonb, NOW())
     ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
    [JSON.stringify(data)],
  )
  const count = k => Array.isArray(data[k]) ? data[k].length : 0
  console.log(`Imported ${storePath} into Postgres.`)
  console.log(`  staff ${count('staff')} · sites ${count('sites')} · attendance ${count('attendance')} · payroll ${count('payroll')}`)
} finally {
  await pool.end()
}