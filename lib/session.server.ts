import 'server-only'
import { createHmac, randomBytes, timingSafeEqual as nodeTimingSafeEqual } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { cookies } from 'next/headers'
import { companyIdOf } from './tenant'

export const PORTAL_COOKIE = 'ps_session'
export const GUARD_COOKIE = 'ps_guard'
/** Separate cookie for the platform (subscription owner) portal. */
export const PLATFORM_COOKIE = 'ps_platform'

/** Session lifetime (8 hours). */
const MAX_AGE_SECONDS = 8 * 60 * 60

/** Tenant is server-resolved; never trusted from a client. */
export type PortalSession = { kind: 'portal'; name: string; email: string; role: string; mustChange?: boolean; sv?: number; exp: number; companyId?: string }
export type GuardSession = { kind: 'guard'; id: string; name: string; empNo: string; site: string; role: string; exp: number; companyId?: string }
/**
 * Platform-owner session. Completely separate from a company portal session:
 * it is only issued for an active row in `platform_admins`, never for a company
 * Administrator, and it is what the subscription-control portal uses.
 */
export type PlatformSession = { kind: 'platform'; name: string; email: string; role: string; sv?: number; exp: number }
export type AnySession = PortalSession | GuardSession | PlatformSession

let cachedSecret: string | null = null

/**
 * Resolve the HMAC signing secret. Prefers `SESSION_SECRET`; otherwise
 * generates one once and persists it under the (gitignored) data directory so
 * it survives restarts.
 */
async function getSecret(): Promise<string> {
  if (cachedSecret) return cachedSecret

  const fromEnv = process.env.SESSION_SECRET
  if (fromEnv && fromEnv.length >= 16) {
    cachedSecret = fromEnv
    return cachedSecret
  }

  const dataDir = process.env.DATA_DIR || 'data'
  const file = path.resolve(process.cwd(), dataDir, '.session-secret')
  try {
    const stored = (await fs.readFile(file, 'utf8')).trim()
    if (stored.length >= 16) {
      cachedSecret = stored
      return cachedSecret
    }
  } catch {}

  const generated = randomBytes(48).toString('base64url')
  try {
    await fs.mkdir(path.dirname(file), { recursive: true })
    await fs.writeFile(file, generated, { mode: 0o600 })
  } catch {}
  cachedSecret = generated
  return cachedSecret
}

async function sign(payload: object): Promise<string> {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const sig = createHmac('sha256', await getSecret()).update(body).digest('base64url')
  return `${body}.${sig}`
}

async function verify<T extends { exp: number }>(token: string | undefined): Promise<T | null> {
  if (!token || !token.includes('.')) return null
  const [body, sig] = token.split('.')
  if (!body || !sig) return null

  const expected = createHmac('sha256', await getSecret()).update(body).digest()
  let provided: Buffer
  try {
    provided = Buffer.from(sig, 'base64url')
  } catch {
    return null
  }
  if (provided.length !== expected.length || !nodeTimingSafeEqual(provided, expected)) return null

  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T
    if (!payload || typeof payload.exp !== 'number' || Date.now() > payload.exp) return null
    return payload
  } catch {
    return null
  }
}

export type SessionInput =
  | Omit<PortalSession, 'exp'>
  | Omit<GuardSession, 'exp'>
  | Omit<PlatformSession, 'exp'>

export async function createSessionToken(session: SessionInput): Promise<string> {
  return sign({ ...session, exp: Date.now() + MAX_AGE_SECONDS * 1000 })
}

export async function createPlatformSessionToken(session: Omit<PlatformSession, 'exp'>): Promise<string> {
  return sign({ ...session, exp: Date.now() + MAX_AGE_SECONDS * 1000 })
}

export async function readPortalSession(): Promise<PortalSession | null> {
  const token = (await cookies()).get(PORTAL_COOKIE)?.value
  const payload = await verify<PortalSession>(token)
  if (!payload || payload.kind !== 'portal') return null
  try {
    const { readData } = await import('./fileStore')
    const data = await readData()
    const email = String(payload.email ?? '').trim().toLowerCase()
    const pcid = String(payload.companyId ?? '').trim().toLowerCase()
    // Scope to the caller's company; never trust a client-supplied tenant.
    const { findCompanyUser, isActiveCompanyUser } = await import('./companyUsers')
    const u = findCompanyUser(data, email, pcid || undefined)
    if (!u || !isActiveCompanyUser(u)) return null
    const sv = Number(u.sessionVersion || 0)
    if (Number(payload.sv || 0) !== sv) return null
  } catch {
    // Fail open only on storage read errors would be risky; fail closed.
    return null
  }
  return payload
}

/**
 * Resolve the platform-owner session. Requires an active `platform_admins` row
 * and a matching session version, so revoking/rotating an admin kills existing
 * sessions. A company Administrator session never satisfies this.
 */
export async function readPlatformSession(): Promise<PlatformSession | null> {
  const token = (await cookies()).get(PLATFORM_COOKIE)?.value
  const payload = await verify<PlatformSession>(token)
  if (!payload || payload.kind !== 'platform') return null
  try {
    const { readData } = await import('./fileStore')
    const data = await readData()
    const { findPlatformAdmin } = await import('./companyUsers')
    const admin = findPlatformAdmin(data, payload.email)
    if (!admin || String(admin.status || 'Active') !== 'Active') return null
    const sv = Number(admin.sessionVersion || 0)
    if (Number(payload.sv || 0) !== sv) return null
  } catch {
    return null
  }
  return payload
}

export async function readGuardSession(): Promise<GuardSession | null> {
  const token = (await cookies()).get(GUARD_COOKIE)?.value
  const payload = await verify<GuardSession>(token)
  return payload && payload.kind === 'guard' ? payload : null
}

/** Cookie options. `secure` is derived from the request protocol so local HTTP dev still works. */
export function cookieOptions(request: Request, maxAge: number = MAX_AGE_SECONDS) {
  const proto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim()
    || new URL(request.url).protocol.replace(':', '')
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: proto === 'https',
    path: '/',
    maxAge,
  }
}

/** Constant-time string comparison (for legacy plaintext credential migration only). */
export function timingSafeEqualStrings(a: string, b: string): boolean {
  const ab = Buffer.from(a)
  const bb = Buffer.from(b)
  if (ab.length !== bb.length) return false
  return nodeTimingSafeEqual(ab, bb)
}
