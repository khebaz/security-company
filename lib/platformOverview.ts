/**
 * Platform-owner overview across ALL companies.
 *
 * This is deliberately separate from the per-company portal: a company
 * Administrator never sees this data, and Port Sahara appears here like any
 * other tenant (it is not special-cased).
 */
import type { Rec } from './modules'
import type { Data } from './seed'
import { normalizeCompanyId, companyIdOf } from './tenant.ts'
import { effectiveStatus, planById, type Subscription } from './subscription.ts'
import { legalReady } from './legal.ts'

export type PlatformCompanyRow = {
  companyId: string
  companyName: string
  companyActive: boolean
  companyDeactivated: boolean
  companyStatus: string
  licenseKey: string | null
  licenseKeyIssuedAt: string | null
  setupCompletedAt: string | null
  subscriptionId: string | null
  planId: string | null
  planName: string
  status: string
  amountMinor: number
  currency: string
  startDate: string
  endDate: string
  daysRemaining: number | null
  lifetime: boolean
  websiteEnabled: boolean
  suiteOnly: boolean
  dataRetained: boolean
  legalReady: boolean
}

export type PlatformOverviewSummary = {
  companies: number
  subscribed: number
  none: number
  active: number
  pending: number
  expiringSoon: number
  grace: number
  expired: number
  cancelled: number
  suspended: number
  paymentFailed: number
  lifetime: number
  verifiedRevenueMinor: number
  verifiedPayments: number
  flaggedPayments: number
}

export type PlatformNotification = {
  id: string
  companyId: string
  companyName: string
  subject: string
  body: string
  createdAt: string
  createdBy: string
  status: string
}

export type PlatformActivityItem = {
  id: string
  kind: 'subscription' | 'payment' | 'notification'
  title: string
  detail: string
  companyId: string
  companyName: string
  at: string
  tone: 'good' | 'warn' | 'bad' | 'info' | 'muted'
}

export type PlatformCompanyStats = {
  users: number
  staff: number
  clients: number
  sites: number
  incidents: number
}

export type PlatformOverview = {
  rows: PlatformCompanyRow[]
  summary: PlatformOverviewSummary
  recentPayments: Rec[]
  recentEvents: Rec[]
  recentNotifications: PlatformNotification[]
  activity: PlatformActivityItem[]
  stats: Record<string, PlatformCompanyStats>
  /** Per-company audit trail, payment rows and all subscription versions. */
  eventsByCompany: Record<string, Rec[]>
  paymentsByCompany: Record<string, Rec[]>
  subscriptionsByCompany: Record<string, Subscription[]>
}

function list(data: Data, key: string): Rec[] {
  const v = (data as unknown as Record<string, unknown>)[key]
  return Array.isArray(v) ? (v as Rec[]) : []
}

function subs(data: Data): Subscription[] {
  const v = (data as unknown as { subscriptions?: Subscription[] }).subscriptions
  return Array.isArray(v) ? v : []
}

function subscriptionRank(s: Subscription): number {
  return Date.parse(s.endDate || '') || Date.parse(s.startDate || '') || 0
}

function latestByCompany(all: Subscription[]): Map<string, Subscription> {
  const out = new Map<string, Subscription>()
  for (const s of all) {
    const cid = normalizeCompanyId(s.companyId)
    if (!cid) continue
    const prev = out.get(cid)
    if (!prev || subscriptionRank(s) >= subscriptionRank(prev)) out.set(cid, s)
  }
  return out
}

export function platformOverview(data: Data, nowIso: string = new Date().toISOString()): PlatformOverview {
  const companies = list(data, 'companies')
  const allSubs = subs(data)
  const latest = latestByCompany(allSubs)
  const now = Date.parse(nowIso)

  const seen = new Set<string>()
  const rows: PlatformCompanyRow[] = []

  for (const c of companies) {
    const cid = normalizeCompanyId(String(c.companyId ?? c.company_id ?? c.id ?? ''))
    if (!cid || seen.has(cid)) continue
    seen.add(cid)
    rows.push(toRow(cid, String(c.name ?? cid), String(c.status ?? c.active ?? 'Active'), latest.get(cid), data, nowIso, now))
  }

  // A subscription can exist for a company that has not been added to
  // `companies` yet (e.g. a public purchase). Show it rather than hide revenue.
  for (const [cid, s] of latest) {
    if (seen.has(cid)) continue
    seen.add(cid)
    rows.push(toRow(cid, cid, 'Active', s, data, nowIso, now))
  }

  rows.sort((a, b) => a.companyName.localeCompare(b.companyName))

  const count = (k: string) => rows.filter(r => r.status === k).length
  const payments = list(data, 'payment_transactions')
  const verified = payments.filter(
    t =>
      String(t.status) === 'succeeded' &&
      String(t.reconciliation ?? '') !== 'amount_mismatch' &&
      String(t.reconciliation ?? '') !== 'unmatched_subscription',
  )
  const flagged = payments.filter(t => {
    const r = String(t.reconciliation ?? '')
    return r === 'amount_mismatch' || r === 'unmatched_subscription'
  })

  const nameOf = new Map(rows.map(r => [r.companyId, r.companyName]))
  const notifications = list(data, 'platform_notifications')
    .map(n => {
      const cid = normalizeCompanyId(String(n.companyId ?? ''))
      return {
        id: String(n.id ?? ''),
        companyId: cid,
        companyName: nameOf.get(cid) ?? cid,
        subject: String(n.subject ?? ''),
        body: String(n.body ?? ''),
        createdAt: String(n.createdAt ?? ''),
        createdBy: String(n.createdBy ?? 'platform_admin'),
        status: String(n.status ?? 'sent'),
      }
    })
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 30)

  const stats: Record<string, PlatformCompanyStats> = {}
  const eventsByCompany: Record<string, Rec[]> = {}
  const paymentsByCompany: Record<string, Rec[]> = {}
  const subscriptionsByCompany: Record<string, Subscription[]> = {}
  for (const row of rows) {
    const own = (key: string) =>
      list(data, key).filter(r => normalizeCompanyId(companyIdOf(r)) === row.companyId).length
    stats[row.companyId] = {
      users: own('company_users') + own('users'),
      staff: own('staff'),
      clients: own('clients'),
      sites: own('sites'),
      incidents: own('incidents'),
    }
    const byId = (cid: string) => cid === row.companyId
    eventsByCompany[row.companyId] = list(data, 'subscription_events')
      .filter(e => byId(normalizeCompanyId(String(e.companyId ?? ''))))
      .sort((a, b) => Date.parse(String(b.at ?? '')) - Date.parse(String(a.at ?? '')))
      .slice(0, 25)
    paymentsByCompany[row.companyId] = list(data, 'payment_transactions')
      .filter(p => byId(normalizeCompanyId(String(p.companyId ?? ''))))
      .sort((a, b) => Date.parse(String(b.createdAt ?? '')) - Date.parse(String(a.createdAt ?? '')))
      .slice(0, 25)
    subscriptionsByCompany[row.companyId] = allSubs
      .filter(s => byId(normalizeCompanyId(s.companyId)))
      .sort((a, b) => Date.parse(b.createdAt ?? '') - Date.parse(a.createdAt ?? ''))
  }

  const activity: PlatformActivityItem[] = [
    ...list(data, 'subscription_events').map(e => {
      const cid = normalizeCompanyId(String(e.companyId ?? ''))
      const type = String(e.type ?? 'event')
      return {
        id: String(e.id ?? ''),
        kind: 'subscription' as const,
        title: type.replace(/_/g, ' '),
        detail: String(e.detail ?? ''),
        companyId: cid,
        companyName: nameOf.get(cid) ?? cid,
        at: String(e.at ?? e.createdAt ?? ''),
        tone: type === 'activated' || type === 'resumed' || type === 'renewed'
          ? 'good' as const
          : type === 'cancelled' || type === 'suspended' || type === 'paused'
            ? 'warn' as const
            : 'info' as const,
      }
    }),
    ...payments.map(p => {
      const cid = normalizeCompanyId(String(p.companyId ?? ''))
      const status = String(p.status ?? 'recorded')
      return {
        id: String(p.id ?? ''),
        kind: 'payment' as const,
        title: `Payment ${status}`,
        detail: `${String(p.provider ?? 'provider')} · ${(Number(p.amountMinor) || 0) / 100} ${String(p.currency ?? 'USD')}`,
        companyId: cid,
        companyName: nameOf.get(cid) ?? cid,
        at: String(p.createdAt ?? p.settledAt ?? ''),
        tone: status === 'succeeded' ? 'good' as const : 'bad' as const,
      }
    }),
    ...notifications.map(n => ({
      id: n.id,
      kind: 'notification' as const,
      title: n.subject,
      detail: n.body,
      companyId: n.companyId,
      companyName: n.companyName,
      at: n.createdAt,
      tone: 'info' as const,
    })),
  ]
    .filter(item => Number.isFinite(Date.parse(item.at)))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, 60)

  return {
    rows,
    summary: {
      companies: rows.length,
      subscribed: rows.filter(r => !!r.subscriptionId).length,
      none: count('none'),
      active: count('active'),
      pending: count('pending'),
      expiringSoon: count('expiring_soon'),
      grace: count('grace'),
      expired: count('expired'),
      cancelled: count('cancelled'),
      suspended: count('suspended'),
      paymentFailed: count('payment_failed'),
      lifetime: rows.filter(r => r.lifetime).length,
      verifiedRevenueMinor: verified.reduce((n, t) => n + (Number(t.amountMinor) || 0), 0),
      verifiedPayments: verified.length,
      flaggedPayments: flagged.length,
    },
    recentPayments: payments.slice(-20).reverse(),
    recentEvents: list(data, 'subscription_events').slice(-20).reverse(),
    recentNotifications: notifications,
    activity,
    stats,
    eventsByCompany,
    paymentsByCompany,
    subscriptionsByCompany,
  }
}

function toRow(
  cid: string,
  name: string,
  active: string,
  sub: Subscription | undefined,
  data: Data,
  nowIso: string,
  now: number,
): PlatformCompanyRow {
  const plan = sub ? planById(sub.planId) : undefined
  const end = sub ? Date.parse(sub.endDate || '') : NaN
  const daysRemaining =
    sub && !plan?.lifetime && Number.isFinite(end) && Number.isFinite(now)
      ? Math.ceil((end - now) / 86_400_000)
      : null
  return {
    companyId: cid,
    companyName: name,
    companyStatus: String(active || 'Active'),
    // "Pending payment" is NOT a deactivated company; only an explicit
    // platform deactivation (status "Inactive") should offer Reactivate.
    companyDeactivated: String(active || 'Active') === 'Inactive',
    companyActive: String(active || 'Active') !== 'Inactive',
    licenseKey: sub?.licenseKey ?? null,
    licenseKeyIssuedAt: sub?.licenseKeyIssuedAt ?? null,
    setupCompletedAt: sub?.setupCompletedAt ?? null,
    subscriptionId: sub?.id ?? null,
    planId: sub?.planId ?? null,
    planName: plan?.name ?? 'No subscription',
    status: sub ? effectiveStatus(sub, nowIso) : 'none',
    amountMinor: sub?.amountMinor ?? 0,
    currency: sub?.currency ?? 'USD',
    startDate: sub?.startDate ?? '',
    endDate: sub?.endDate ?? '',
    daysRemaining,
    lifetime: !!plan?.lifetime,
    websiteEnabled: !!sub?.websiteEnabled,
    suiteOnly: !!sub?.suiteOnly,
    dataRetained: sub ? sub.dataRetained !== false : true,
    legalReady: legalReady(data, cid),
  }
}
