import { NextResponse } from 'next/server'
import { readData, writeData } from '@/lib/fileStore'
import { readPortalSession, readGuardSession } from '@/lib/session.server'
import { originCheck } from '@/lib/apiGuard.server'
import { hashPassword } from '@/lib/password'
import { checkFence, sanitizeSite } from '@/lib/geo'
import { can, ALL_SLUGS } from '@/lib/access'
import {
  DEFAULT_COMPANY_ID, companyIdOf, normalizeCompanyId, scopeDataToCompany, scopeRowsToCompany,
  mergeRowsInCompany, tagIncomingWithCompany, tombstoneKey, withCompanyId,
} from '@/lib/tenant'
import type { Rec } from '@/lib/modules'
import type { Data } from '@/lib/seed'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Keys the public website needs to render (no operations/PII/credentials). */
const PUBLIC_KEYS = ['settings', 'content', 'services', 'towns', 'why', 'steps', 'contacts', 'slides'] as const

/** Modules a signed-in guard may write. Everything else is preserved server-side. */
const GUARD_WRITABLE = ['attendance', 'leave', 'shift-swaps', 'incidents', 'occurrence-book', 'visitors', 'gate-log', 'audit'] as const

/** Modules a signed-in guard may read. Everything else (payroll, clients, contracts, users…) is withheld. */
const GUARD_READABLE = ['staff', 'sites', 'deployment', 'attendance', 'leave', 'shift-swaps', 'incidents', 'occurrence-book', 'visitors', 'gate-log', 'patrols', 'hourly-reports'] as const

const MAX_BODY_BYTES = 64 * 1024 * 1024

const KNOWN_SLUGS = new Set<string>(ALL_SLUGS)
const isSlug = (k: string) => KNOWN_SLUGS.has(k)

function stripCredentials(users: Rec[]): Rec[] {
  return users.map(u => {
    const out: Record<string, string | number> = {}
    for (const [k, v] of Object.entries(u)) {
      if (k === 'password' || k === 'passwordHash' || k === 'mustChangePassword') continue
      if (typeof v === 'string' || typeof v === 'number') out[k] = v
    }
    return out as Rec
  })
}

function publicSubset(data: Data): Data {
  const out: Data = {}
  for (const k of PUBLIC_KEYS) if (k in data) out[k] = data[k]
  return out
}

/** Tombstones: ids deleted from a module. Any later write containing them is dropped. Company-scoped. */
export type Tombstones = Partial<Record<string, string[]>>

function tombOf(data: Data, companyId: string, slug: string): string[] {
  const t = (data as unknown as { deleted?: Tombstones }).deleted
  if (!t) return []
  // accept legacy slug key and company-scoped key; scope is what matters
  const scoped = (t[tombstoneKey(companyId, slug)] as string[] | undefined) || []
  const legacy = companyId === DEFAULT_COMPANY_ID ? ((t[slug] as string[] | undefined) || []) : []
  return [...new Set([...scoped, ...legacy])]
}

function isTombstoned(data: Data, companyId: string, slug: string, id: string | number): boolean {
  return tombOf(data, companyId, slug).includes(String(id))
}

function rememberTombstones(next: Data, companyId: string, slug: string, ids: string[]) {
  const store = (next as unknown as { deleted?: Tombstones }).deleted || {}
  const key = tombstoneKey(companyId, slug)
  const merged = [...new Set([...(store[key] as string[] || []), ...ids])].slice(-500)
  ;(next as unknown as { deleted?: Tombstones }).deleted = { ...store, [key]: merged }
}

/** Every incoming row carries a string id? (arrays without ids fall back to wholesale replace) */
function allIds(rows: unknown[]): rows is Rec[] {
  return Array.isArray(rows) && rows.length > 0 &&
    (rows as unknown[]).every(r => r && typeof r === 'object' && typeof (r as { id?: unknown }).id === 'string')
}

/**
 * Merge an incoming full-array save by record id, so a browser writing one
 * module can never resurrect rows another user deleted in the meantime.
 *  - rows with known ids  → server copy updated (fields overridden by incoming)
 *  - rows with new ids    → appended
 *  - dropMissing=true     → rows still on the server but absent from the
 *                           incoming array are deleted (the caller removed
 *                           them) — the portal path, where deletes happen.
 *  - dropMissing=false    → rows absent from the incoming array are kept and
 *                           appended (guards never delete; stale copies must
 *                           not erase colleagues' records).
 */
function mergeRows(prev: Rec[], inc: Rec[], dropMissing: boolean): Rec[] {
  const byId = new Map(prev.map(r => [String(r.id), r]))
  const out: Rec[] = []
  for (const r of inc) {
    const id = String(r.id)
    const ex = byId.get(id)
    out.push({ ...(ex || {}), ...r } as Rec)
    if (ex) byId.delete(id)
  }
  if (!dropMissing) for (const r of byId.values()) out.push(r)
  return out
}

/** Re-apply stored credentials so the client can never read or clobber them. */
async function mergeUsers(incoming: unknown, existing: Rec[]): Promise<Rec[]> {
  const list = Array.isArray(incoming) ? (incoming as Rec[]) : []
  const byId = new Map(existing.map(u => [String(u.id), u]))
  const byEmail = new Map(existing.map(u => [String(u.email ?? '').toLowerCase(), u]))

  const out: Rec[] = []
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue
    const rec = { ...(raw as Record<string, unknown>) }
    const plaintext = typeof rec.password === 'string' ? rec.password.trim() : ''
    const existingRec = byId.get(String(rec.id)) || byEmail.get(String(rec.email ?? '').toLowerCase())
    delete rec.password

    // Carry the stored credential forward unchanged (hash or legacy plaintext,
    // which is migrated to a hash on next sign-in).
    const inherited = existingRec
      ? (typeof existingRec.passwordHash === 'string' && existingRec.passwordHash
          ? String(existingRec.passwordHash)
          : typeof existingRec.password === 'string' ? String(existingRec.password) : '')
      : ''

    if (plaintext) {
      // An admin setting or resetting a password forces a change on next sign-in.
      rec.passwordHash = await hashPassword(plaintext)
      rec.mustChangePassword = 'true'
    } else {
      if (inherited) rec.passwordHash = inherited
      if (existingRec?.mustChangePassword !== undefined) rec.mustChangePassword = existingRec.mustChangePassword
    }

    out.push(rec as Rec)
  }
  return out
}

export async function GET() {
  const [portal, guard] = await Promise.all([readPortalSession(), readGuardSession()])
  const data = await readData()
  // Tenant is server-resolved; never trust a client. Untagged legacy = port-sahara.
  const companyId = portal ? companyIdOf(portal) : guard ? companyIdOf(guard) : DEFAULT_COMPANY_ID

  if (!portal && !guard) {
    // Public website: only public keys, only the default company (no cross-tenant leak).
    return NextResponse.json(publicSubset(scopeDataToCompany(data, DEFAULT_COMPANY_ID)), { headers: { 'Cache-Control': 'no-store' } })
  }

  const scoped = scopeDataToCompany(data, companyId)

  if (guard && !portal) {
    const out: Data = {}
    if (Array.isArray(scoped.settings)) out.settings = scoped.settings
    for (const key of GUARD_READABLE) if (key in scoped) out[key] = scoped[key]
    return NextResponse.json(out, { headers: { 'Cache-Control': 'no-store' } })
  }

  const users = Array.isArray(scoped.users) ? scoped.users : []
  const companyUsers = Array.isArray((scoped as { company_users?: Rec[] }).company_users) ? (scoped as { company_users: Rec[] }).company_users : []
  return NextResponse.json(
    { ...scoped, users: stripCredentials(users), company_users: stripCredentials(companyUsers), platform_admins: [] },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}

export async function PUT(request: Request) {
  const csrf = originCheck(request)
  if (csrf) return csrf
  const [portal, guard] = await Promise.all([readPortalSession(), readGuardSession()])
  if (!portal && !guard) return new Response('Unauthorized', { status: 401 })
  if (portal?.mustChange) return new Response('Password change required', { status: 403 })

  const declared = Number(request.headers.get('content-length') || 0)
  if (declared > MAX_BODY_BYTES) return new Response('Payload too large', { status: 413 })

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return new Response('Bad request', { status: 400 })
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return new Response('Bad request', { status: 400 })
  }

  const incoming = body as Data
  const existing = await readData()
  // Resolve tenant server-side; never trust a client-supplied company id.
  const companyId = normalizeCompanyId(portal ? companyIdOf(portal) : guard ? companyIdOf(guard) : DEFAULT_COMPANY_ID)
  const existingScoped = scopeDataToCompany(existing, companyId)
  const isAdmin = portal?.role === 'Administrator'

  let next: Data
  if (guard && !portal) {
    // Guards may only touch operational records; everything else (users,
    // payroll, settings, other modules) is kept exactly as stored.
    next = { ...existing }
    for (const key of GUARD_WRITABLE) {
      if (!Array.isArray(incoming[key])) continue
      if (key === 'attendance') {
        // Guards open shifts (check-in) and close their own shift at check-out,
        // which auto-confirms it for payroll — no manual control-room confirm
        // is needed any more. The server keeps two protections:
        //  - a shift the control room confirmed or rejected is terminal — a
        //    guard's browser (even a stale copy) can never flip it back;
        //  - the merged result keeps rows the guard's client has not seen
        //    yet (e.g. the office added a manual entry meanwhile).
        const byId = new Map(scopeRowsToCompany(existing.attendance, companyId).map(r => [String(r.id), r]))
        // The guard app reports where the officer was. Recompute the fence
        // verdict here so a tampered browser cannot mark itself "Within site":
        // the client's `verified` string is never trusted, and a row without a
        // usable GPS fix is recorded as Unverified.
        const sites = scopeRowsToCompany(existing.sites, companyId)
        const verifyFence = (r: Rec): Rec => {
          const lat = Number(r.lat)
          const lng = Number(r.lng)
          if (!Number.isFinite(lat) || !Number.isFinite(lng) || String(r.lat ?? '').trim() === '' || String(r.lng ?? '').trim() === '') {
            return { ...r, verified: 'Unverified' }
          }
          const site = sites.find(s => String(s.name) === String(r.site)) || null
          const verdict = checkFence({ lat, lng }, site as Record<string, unknown> | null)
          if (verdict.status === 'unknown') return { ...r, verified: 'Unverified' }
          return {
            ...r,
            verified: verdict.status === 'inside' ? 'Within site' : 'Outside site',
            distanceM: Math.round(verdict.distance),
          }
        }
        const transformed = incoming[key].map((r: Rec) => {
          const ex = byId.get(String(r.id))
          const exState = String(ex?.state || '')
          if (ex && (exState === 'Confirmed' || exState === 'Rejected')) return ex
          // Shifts that closed under the old manual-confirm flow are folded
          // into the new auto-confirm (they would otherwise never reach
          // payroll, which only pays Confirmed rows).
          if (String(r.state || '') === 'Closed') return verifyFence({ ...r, state: 'Confirmed', confirmedBy: String(r.confirmedBy || 'Auto — guard check-out') })
          return verifyFence(r)
        }).filter(r => !isTombstoned(existing, companyId, key, r.id))
        const exList = scopeRowsToCompany(existing.attendance, companyId)
        next[key] = (allIds(transformed) && allIds(exList)) ? mergeRowsInCompany(exList, transformed, companyId, false) : tagIncomingWithCompany(transformed, companyId)
      } else {
        const exList = scopeRowsToCompany(next[key], companyId)
        const incList = tagIncomingWithCompany(incoming[key], companyId).filter(r => !isTombstoned(existing, companyId, key, r.id))
        next[key] = (allIds(incList) && allIds(exList))
          ? mergeRowsInCompany(exList, incList, companyId, false) // guards never delete — never let a stale copy erase a colleague's row
          : incList
      }
    }
  } else {
    // Only modules the client actually sent are replaced. The client now
    // saves per-module (the keys it changed), so a browser holding a stale
    // page snapshot can never silently revert records another user saved
    // in the meantime — this was silently erasing guards' check-ins.
    // Each key is then merged per record id, so a stale browser copy also
    // cannot resurrect rows another user deleted (deleted rows kept coming
    // back when an old tab saved its snapshot).
    next = { ...existing }
    for (const key of Object.keys(incoming)) {
      if (key === 'users' || key === 'company_users' || key === 'audit' || key === 'deleted') continue
      // Re-enforce role permissions server-side; don't rely on the UI.
      if (isSlug(key) && !can(portal?.role, key)) return new Response('Forbidden', { status: 403 })
      const inc = (incoming as unknown as Record<string, unknown>)[key]
      if (Array.isArray(inc) && allIds(inc) && allIds((next as Data)[key])) {
        // The portal deletes by omitting rows from the array it sends. Each
        // omitted (deleted) id is recorded as a company-scoped tombstone, so a
        // stale copy in any browser can never resurrect it — and never affects
        // another company's rows.
        const prevFull = ((next as Data)[key] || []) as Rec[]
        const prevList = scopeRowsToCompany(prevFull, companyId)
        const incTagged = tagIncomingWithCompany(inc, companyId)
        let merged = mergeRowsInCompany(prevFull, incTagged, companyId, true)
        merged = merged.filter(r => !isTombstoned(existing, companyId, key, r.id))
        const removedIds = prevList
          .map(r => String(r.id))
          .filter(id => !(inc as Rec[]).some(x => String(x.id) === id))
        next[key] = merged
        if (removedIds.length) rememberTombstones(next, companyId, key, removedIds)
        if (key === 'sites') next.sites = merged.filter(r => companyIdOf(r) === companyId).map(s => sanitizeSite(s)).concat(prevFull.filter(r => companyIdOf(r) !== companyId))
        continue
      }
      if (key === 'sites' && Array.isArray(incoming.sites)) {
        // Guard-app geofencing depends on site coordinates: normalise them
        // (unicode minus, pasted "lat, lng", stray text) and drop unusable
        // values so map links and geofence checks point at the right post.
        const otherSites = (((next as Data).sites || []) as Rec[]).filter(r => companyIdOf(r) !== companyId)
        next.sites = [...(incoming.sites as Rec[]).map(s => sanitizeSite(withCompanyId(s, companyId))), ...otherSites]
        continue
      }
      ;(next as Record<string, unknown>)[key] = Array.isArray(inc) ? tagIncomingWithCompany(inc, companyId) : inc
    }
    if ('users' in incoming || 'company_users' in incoming) {
      const incomingUsers = (incoming as unknown as { users?: unknown; company_users?: unknown }).users ?? (incoming as unknown as { company_users?: unknown }).company_users
      const existingUsers = Array.isArray(existing.users) ? existing.users : []
      const existingCompanyUsers = Array.isArray((existing as unknown as { company_users?: Rec[] }).company_users) ? (existing as unknown as { company_users: Rec[] }).company_users : []
      if (isAdmin) {
        const own = await mergeUsers(incomingUsers, scopeRowsToCompany([...existingUsers, ...existingCompanyUsers], companyId))
        const tagged = own.map(u => withCompanyId(u, companyId))
        next.users = [...existingUsers.filter(r => companyIdOf(r) !== companyId), ...tagged]
        next.company_users = [...existingCompanyUsers.filter(r => companyIdOf(r) !== companyId), ...tagged]
      } else {
        next.users = existingUsers
        next.company_users = existingCompanyUsers
      }
    }
    if ('audit' in incoming) {
      const incAudit = (incoming as unknown as Record<string, unknown>).audit
      const own = scopeRowsToCompany(incAudit, companyId).slice(0, 300)
      const other = (existing.audit || []).filter(r => companyIdOf(r) !== companyId)
      next.audit = [...own, ...other]
    }
  }

  try {
    await writeData(next)
  } catch {
    return new Response('Failed to save', { status: 500 })
  }
  return NextResponse.json({ ok: true })
}
