/**
 * Phase 2 — multi-tenant foundation (pure, no server-only imports, testable).
 *
 * Every business record belongs to exactly one company. The tenant is ALWAYS
 * resolved server-side (from a session + stored record); it is never trusted
 * from a client. Untagged legacy records (created before tenancy) belong to
 * the default company `port-sahara`, so the current single-tenant Port Sahara
 * app keeps working unchanged.
 */

import type { Rec } from './modules'
import type { Data } from './seed'

export const DEFAULT_COMPANY_ID = 'port-sahara'
export const COMPANY_FIELD = 'companyId'
export const COMPANY_FIELD_LEGACY = 'company_id'

/** Normalise a raw company id; blank → default company. */
export function normalizeCompanyId(v: unknown): string {
  const s = String(v ?? '').trim()
  return s || DEFAULT_COMPANY_ID
}

/** Which company a record belongs to. Untagged legacy → default company. */
export function companyIdOf(r: unknown): string {
  if (!r || typeof r !== 'object') return DEFAULT_COMPANY_ID
  const o = r as Record<string, unknown>
  return normalizeCompanyId(o[COMPANY_FIELD] ?? o[COMPANY_FIELD_LEGACY])
}

export function withCompanyId<T extends object>(r: T, companyId: string): T & { companyId: string } {
  const out = { ...(r as Record<string, unknown>) }
  delete out[COMPANY_FIELD_LEGACY] // canonicalise to one field
  out[COMPANY_FIELD] = normalizeCompanyId(companyId)
  return out as T & { companyId: string }
}

/** Filter a module array to one company. */
export function scopeRowsToCompany(rows: unknown, companyId: string): Rec[] {
  if (!Array.isArray(rows)) return []
  const c = normalizeCompanyId(companyId)
  return (rows as Rec[]).filter(r => companyIdOf(r) === c)
}

/** Shallow copy of `data` with every array scoped to one company. */
export function scopeDataToCompany(data: Data, companyId: string): Data {
  const c = normalizeCompanyId(companyId)
  const out: Data = {}
  for (const [key, val] of Object.entries(data)) {
    if (Array.isArray(val)) out[key] = scopeRowsToCompany(val, c)
    else out[key] = val
  }
  return out
}

export type MergeRows = (prev: Rec[], inc: Rec[], dropMissing: boolean) => Rec[]

/**
 * Per-record-id merge confined to one company. Rows in `prev` belonging to
 * OTHER companies are preserved untouched. Incoming rows are forced to
 * `companyId` (client-supplied tenant is ignored). `dropMissing` only removes
 * rows missing from `inc` WITHIN this company, never another company's rows.
 */
export function mergeRowsInCompany(prev: Rec[], inc: Rec[], companyId: string, dropMissing: boolean): Rec[] {
  const c = normalizeCompanyId(companyId)
  const others = (Array.isArray(prev) ? prev : []).filter(r => companyIdOf(r) !== c)
  const prevOwn = (Array.isArray(prev) ? prev : []).filter(r => companyIdOf(r) === c)
  const taggedInc = (Array.isArray(inc) ? inc : []).map(r => withCompanyId(r, c))
  const byId = new Map(prevOwn.map(r => [String(r.id), r]))
  const mergedOwn: Rec[] = []
  for (const r of taggedInc) {
    const id = String(r.id)
    const ex = byId.get(id)
    mergedOwn.push({ ...(ex || {}), ...r } as Rec)
    if (ex) byId.delete(id)
  }
  if (!dropMissing) for (const r of byId.values()) mergedOwn.push(r)
  return [...others, ...mergedOwn]
}

/** Tag every incoming row with the caller's company, ignoring client-supplied tenant. */
export function tagIncomingWithCompany(rows: unknown, companyId: string): Rec[] {
  if (!Array.isArray(rows)) return []
  const c = normalizeCompanyId(companyId)
  return (rows as Rec[]).map(r => withCompanyId(r, c))
}

/** Per-company tombstone key. */
export function tombstoneKey(companyId: string, slug: string): string {
  return `${normalizeCompanyId(companyId)}|${slug}`
}
