/** Read-only subscription admin summary (Phase 4 scaffolding; no mutation; no payment). */
import type { Rec } from './modules'
import type { Data } from './seed'
import { companyIdOf, normalizeCompanyId } from './tenant.ts'
import { effectiveStatus, type Subscription, type SubscriptionPlan, type SubscriptionStatus, SUBSCRIPTION_PLANS } from './subscription.ts'

export type SubscriptionAdminRow = {
  id: string; companyId: string; planId: string; status: SubscriptionStatus; effectiveStatus: SubscriptionStatus
  amountMinor: number; currency: string; startDate: string; endDate: string
  websiteEnabled: boolean; suiteOnly: boolean; dataRetained: boolean; daysRemaining: number | null
}

export type SubscriptionAdminSummary = {
  totalSubscriptions: number
  byStatus: Record<string, number>
  active: number; pending: number; expiringSoon: number; grace: number; expired: number; cancelled: number; suspended: number; paymentFailed: number; renewed: number
  websiteEnabledCount: number; suiteOnlyCount: number
  totalRevenueMinor: number // NOT payment-verified revenue; sum of pending/active subscription amounts only
  totalRevenueCurrency: 'USD'
  totalCompanies: number; activeCompanies: number
  upcomingRenewals: SubscriptionAdminRow[] // expiring_soon/grace sorted
  recentSubscriptionEvents: Rec[]
  recentPaymentTransactions: Rec[] // NOT implying real payments; empty unless recorded
  recentSubscriptionPayments: Rec[]
  subscriptionPlans: SubscriptionPlan[]
  /** NOT payment-verified; NOT bank settlement; no PCI. */
  notes: string[]
}

function subs(data: Data): Subscription[] { const v = (data as unknown as { subscriptions?: Subscription[] }).subscriptions; return Array.isArray(v) ? v : [] }
function list(data: Data, key: string): Rec[] { const v = (data as unknown as Record<string, unknown>)[key]; return Array.isArray(v) ? (v as Rec[]) : [] }

export function subscriptionAdminRows(data: Data, companyId?: string, nowIso: string = new Date().toISOString()): SubscriptionAdminRow[] {
  const c = companyId ? normalizeCompanyId(companyId) : null
  const end = (s: Subscription) => Date.parse(s.endDate || '')
  const now = Date.parse(nowIso)
  return subs(data)
    .filter(s => !c || companyIdOf(s) === c)
    .map(s => {
      const daysRemaining = Number.isFinite(end(s)) && Number.isFinite(now) ? Math.ceil((end(s) - now) / 86_400_000) : null
      return { id: s.id, companyId: s.companyId, planId: s.planId, status: s.status, effectiveStatus: effectiveStatus(s, nowIso), amountMinor: s.amountMinor, currency: s.currency, startDate: s.startDate, endDate: s.endDate, websiteEnabled: !!s.websiteEnabled, suiteOnly: !!s.suiteOnly, dataRetained: s.dataRetained !== false, daysRemaining }
    })
}

export function subscriptionAdminSummary(data: Data, nowIso: string = new Date().toISOString()): SubscriptionAdminSummary {
  const rows = subscriptionAdminRows(data, undefined, nowIso)
  const byStatus: Record<string, number> = {}
  for (const r of rows) byStatus[r.effectiveStatus] = (byStatus[r.effectiveStatus] || 0) + 1
  const count = (k: SubscriptionStatus) => byStatus[k] || 0
  const companies = list(data, 'companies')
  const companyIdsWithActive = new Set(rows.filter(r => r.effectiveStatus === 'active' || r.effectiveStatus === 'expiring_soon' || r.effectiveStatus === 'grace').map(r => r.companyId))
  return {
    totalSubscriptions: rows.length,
    byStatus,
    active: count('active'), pending: count('pending'), expiringSoon: count('expiring_soon'), grace: count('grace'),
    expired: count('expired'), cancelled: count('cancelled'), suspended: count('suspended'), paymentFailed: count('payment_failed'), renewed: count('renewed'),
    websiteEnabledCount: rows.filter(r => r.websiteEnabled).length, suiteOnlyCount: rows.filter(r => r.suiteOnly).length,
    totalRevenueMinor: rows.filter(r => r.effectiveStatus !== 'cancelled' && r.effectiveStatus !== 'suspended' && r.effectiveStatus !== 'payment_failed').reduce((n, r) => n + (Number(r.amountMinor) || 0), 0),
    totalRevenueCurrency: 'USD',
    totalCompanies: companies.length, activeCompanies: companyIdsWithActive.size,
    upcomingRenewals: rows.filter(r => r.effectiveStatus === 'expiring_soon' || r.effectiveStatus === 'grace').sort((a, b) => String(a.endDate).localeCompare(String(b.endDate))),
    recentSubscriptionEvents: list(data, 'subscription_events').slice(-20).reverse(),
    recentPaymentTransactions: list(data, 'payment_transactions').slice(-20).reverse(),
    recentSubscriptionPayments: list(data, 'subscription_payments').slice(-20).reverse(),
    subscriptionPlans: SUBSCRIPTION_PLANS,
    notes: [
      'Read-only; no mutation; no payment taken.',
      'totalRevenueMinor is NOT payment-verified revenue / NOT bank settlement; NOT PCI; pending/active subscription amounts only.',
      'subscription_payments + payment_transactions empty unless recorded; NOT implying real payments.',
      'NOT platform-admin authenticated + 2FA yet.',
    ],
  }
}
