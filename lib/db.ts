import 'server-only'
import { Pool } from 'pg'
import { env } from './env'

type GlobalDb = typeof globalThis & { __portSaharaPool?: Pool }

let schemaReady: Promise<void> | null = null

export function hasDatabase(): boolean {
  return env.databaseUrl.length > 0
}

export function getPool(): Pool {
  const g = globalThis as GlobalDb
  if (g.__portSaharaPool) return g.__portSaharaPool
  if (!hasDatabase()) throw new Error('DATABASE_URL is not configured')
  g.__portSaharaPool = new Pool({
    connectionString: env.databaseUrl,
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ssl: env.databaseUrl.includes('sslmode=require') || env.databaseUrl.includes('neon.tech') || env.databaseUrl.includes('supabase')
      ? { rejectUnauthorized: false }
      : undefined,
  })
  return g.__portSaharaPool
}

export async function ensureSchema(): Promise<void> {
  if (!hasDatabase()) return
  if (schemaReady) return schemaReady
  schemaReady = (async () => {
    const pool = getPool()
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
  })().catch(err => {
    schemaReady = null
    throw err
  })
  return schemaReady
}