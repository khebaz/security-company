/**
 * Platform-owner overview across ALL companies.
 *
 * This is deliberately separate from the per-company portal: a company
 * Administrator never sees this data, and Port Sahara appears here like any
 * other tenant (it is not special-cased).
 */
import type { Rec } from './modules'
import type { Data } from './seed'
import { normalizeCompanyId } from './tenant.ts'
import { effectiveStatus, planById, type Subscription } from './subscription.ts'
import { legalReady } from './legal.ts'

export type PlatformCompanyRow = {
  companyId: string
  companyName: string
  companyActive: boolean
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

export type PlatformOverview = {
  rows: PlatformCompanyRow[]
  summary: PlatformOverviewSummary
  recentPayments: Rec[]
  recentEvents: Rec[]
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
    companyActive: String(active || 'Active') === 'Active',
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
