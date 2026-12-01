import 'server-only'
import { createHash, randomBytes } from 'node:crypto'
import { ensureSchema, getPool, hasDatabase } from './db'
import { env } from './env'

const RESET_MINUTES = 30

export type ResetRecord = { email: string; expiresAt: number }

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

function now() { return Date.now() }

function filePath() {
  const path = require('node:path') as typeof import('node:path')
  return path.join(process.cwd(), env.dataDir, '.password-resets.json')
}

async function readFileResets(): Promise<Array<{ id: string; email: string; tokenHash: string; expiresAt: number; usedAt?: number }>> {
  const fs = require('node:fs/promises') as typeof import('node:fs/promises')
  try {
    const raw = await fs.readFile(filePath(), 'utf8')
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch { return [] }
}

async function writeFileResets(rows: Array<{ id: string; email: string; tokenHash: string; expiresAt: number; usedAt?: number }>) {
  const fs = require('node:fs/promises') as typeof import('node:fs/promises')
  const path = require('node:path') as typeof import('node:path')
  const p = filePath()
  await fs.mkdir(path.dirname(p), { recursive: true })
  await fs.writeFile(p, JSON.stringify(rows), 'utf8')
}

export function resetMinutes() { return RESET_MINUTES }

export async function createPasswordReset(email: string, ip?: string): Promise<string> {
  const token = randomBytes(32).toString('base64url')
  const tokenHash = hashToken(token)
  const expiresAt = now() + RESET_MINUTES * 60_000
  const id = randomBytes(12).toString('hex')
  const normalized = email.trim().toLowerCase()

  if (hasDatabase()) {
    await ensureSchema()
    const pool = getPool()
    await pool.query('DELETE FROM password_resets WHERE email = $1 OR expires_at < NOW() OR used_at IS NOT NULL', [normalized])
    await pool.query(
      'INSERT INTO password_resets (id, email, token_hash, expires_at, ip) VALUES ($1,$2,$3,to_timestamp($4/1000.0),$5)',
      [id, normalized, tokenHash, expiresAt, ip || null],
    )
  } else {
    const rows = (await readFileResets()).filter(r => r.email !== normalized && r.expiresAt > now() && !r.usedAt)
    rows.push({ id, email: normalized, tokenHash, expiresAt })
    await writeFileResets(rows)
  }
  return token
}

export async function consumePasswordReset(token: string): Promise<ResetRecord | null> {
  const tokenHash = hashToken(String(token || ''))
  if (hasDatabase()) {
    await ensureSchema()
    const pool = getPool()
    const res = await pool.query<{ email: string; expires_at: Date }>(
      `UPDATE password_resets
       SET used_at = NOW()
       WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW()
       RETURNING email, expires_at`,
      [tokenHash],
    )
    const row = res.rows[0]
    if (!row) return null
    return { email: String(row.email), expiresAt: new Date(row.expires_at).getTime() }
  }

  const rows = await readFileResets()
  const idx = rows.findIndex(r => r.tokenHash === tokenHash && !r.usedAt && r.expiresAt > now())
  if (idx < 0) return null
  const row = rows[idx]
  rows[idx] = { ...row, usedAt: now() }
  // cleanup
  await writeFileResets(rows.filter(r => r.expiresAt > now() - 86_400_000))
  return { email: row.email, expiresAt: row.expiresAt }
}

export function buildResetUrl(token: string, request: Request): string | null {
  const base = env.appUrl
  if (base) return `${base}/portal/reset-password?token=${encodeURIComponent(token)}`
  try {
    const url = new URL(request.url)
    return `${url.origin}/portal/reset-password?token=${encodeURIComponent(token)}`
  } catch {
    return null
  }
}