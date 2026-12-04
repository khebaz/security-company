/**
 * Per-company users (Phase 2). `company_users` is canonical; legacy `users`
 * is kept as an alias so current single-tenant Port Sahara keeps working.
 * Never trusts a client-supplied company id; matching is server-side.
 */

import type { Rec } from './modules'
import type { Data } from './seed'
import { companyIdOf, DEFAULT_COMPANY_ID, normalizeCompanyId } from './tenant.ts'

export const COMPANY_USERS = 'company_users'
export const USERS = 'users'
export const PLATFORM_ADMINS = 'platform_admins'

function emailOf(u: unknown): string {
  return String((u as Record<string, unknown>)?.email ?? '').trim().toLowerCase()
}

function list(data: Data, key: string): Rec[] {
  const v = (data as Record<string, unknown>)[key]
  return Array.isArray(v) ? (v as Rec[]) : []
}

/** `company_users` + legacy `users`, de-duplicated by (companyId, id). */
export function companyUsersView(data: Data): Rec[] {
  const out: Rec[] = []
  const seen = new Set<string>()
  for (const key of [COMPANY_USERS, USERS]) {
    for (const u of list(data, key)) {
      const k = `${companyIdOf(u)}|${String(u.id ?? u.email ?? '')}`
      if (seen.has(k)) continue
      seen.add(k)
      out.push(u)
    }
  }
  return out
}

/** Find a company user by email, optionally scoped to a company. Never global-cross-tenant. */
export function findCompanyUser(data: Data, email: string, companyId?: string): Rec | null {
  const e = email.trim().toLowerCase()
  if (!e) return null
  const scoped = companyId ? normalizeCompanyId(companyId) : null
  const candidates = companyUsersView(data).filter(u => emailOf(u) === e)
  if (!candidates.length) return null
  if (scoped) return candidates.find(u => companyIdOf(u).toLowerCase() === scoped.toLowerCase()) || null
  // Without a company scope, require a unique match; never silently pick another tenant.
  return candidates.length === 1 ? candidates[0] : null
}

export function listCompanyUsers(data: Data, companyId: string): Rec[] {
  const c = normalizeCompanyId(companyId)
  return companyUsersView(data).filter(u => companyIdOf(u) === c)
}

/** Platform owner check — separate `platform_admins`, never a company admin. */
export function isPlatformAdmin(data: Data, email: string): boolean {
  const e = email.trim().toLowerCase()
  if (!e) return false
  return list(data, PLATFORM_ADMINS).some(a => emailOf(a) === e && String(a.status || 'Active') === 'Active')
}

/** Find a platform admin row by email (case-insensitive). */
export function findPlatformAdmin(data: Data, email: string): Rec | null {
  const e = email.trim().toLowerCase()
  if (!e) return null
  return list(data, PLATFORM_ADMINS).find(a => emailOf(a) === e) ?? null
}

/** Active company user check. */
export function isActiveCompanyUser(u: Rec | null): boolean {
  if (!u) return false
  return String(u.status || 'Active') === 'Active'
}

/** Keep `users` and `company_users` in sync for one company (additive alias). */
export function syncCompanyUsersAlias(data: Data, companyId: string): void {
  const c = normalizeCompanyId(companyId)
  const own = listCompanyUsers(data, c)
  ;(data as Record<string, Rec[]>)[COMPANY_USERS] = [
    ...list(data, COMPANY_USERS).filter(u => companyIdOf(u) !== c),
    ...own.map(u => ({ ...u, companyId: c })),
  ]
  ;(data as Record<string, Rec[]>)[USERS] = [
    ...list(data, USERS).filter(u => companyIdOf(u) !== c),
    ...own.map(u => ({ ...u, companyId: c })),
  ]
}

export { DEFAULT_COMPANY_ID }
