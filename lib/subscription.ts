/**
 * Phase 3 — subscription engine (pure, testable, NO payments).
 *
 * Subscription billing is SEPARATE from company payroll. Money uses integer
 * minor units. Subscription dates are SERVER-CONTROLLED. No customer can
 * activate/extend/cancel their own subscription; no payment is taken here
 * (Phase 4). Expiring never deletes tenant data. All changes are recorded in
 * append-only `subscription_events`.
 */

import type { Rec } from './modules'
import { companyIdOf, DEFAULT_COMPANY_ID, normalizeCompanyId } from './tenant.ts'

export const USD = 'USD'
/** Integer minor units (cents). */
export type Minor = number

export const SUBSCRIPTION_PLANS_KEY = 'subscription_plans'
export const SUBSCRIPTIONS_KEY = 'subscriptions'
export const SUBSCRIPTION_EVENTS_KEY = 'subscription_events'
export const SUBSCRIPTION_PAYMENTS_KEY = 'subscription_payments'
export const PAYMENT_TRANSACTIONS_KEY = 'payment_transactions'

export type TierId = '3months' | '6months' | '12months' | '24months' | 'lifetime'

export type SubscriptionStatus =
  | 'pending' | 'active' | 'expiring_soon' | 'grace' | 'expired'
  | 'renewed' | 'cancelled' | 'suspended' | 'paused' | 'payment_failed'

export type SubscriptionPlan = {
  id: TierId
  name: string
  /** `0` for the one-off lifetime plan (no recurrence). */
  durationMonths: 3 | 6 | 12 | 24 | 0
  /** One-off payment, no expiry (stored with a far-future end date). */
  lifetime: boolean
  amountMinor: Minor
  currency: 'USD'
  features: string[]
  suiteOnly: boolean
  websiteAddon: boolean // website add-on fee TBD; NOT priced here
  description: string
}

/** Far-future end date for a lifetime plan (never expires in practice). */
export const LIFETIME_END_ISO = '9999-12-31T23:59:59.999Z'

/** Suite-only features unlocked by every tier; identical across durations. */
export const SUITE_FEATURES = [
  'guard-portal', 'site-monitoring', 'hourly-on-post', 'gate', 'leave',
  'shift-swaps', 'occurrence-book', 'incidents', 'patrols', 'deployment',
  'rosters', 'attendance', 'staff', 'clients', 'contracts', 'sites',
  'payroll', 'invoices', 'expenses', 'quotes', 'calls', 'reports',
  'settings', 'users', 'audit-logs',
] as const

/** Website add-on entitlement; PRICE NOT SET (deferred). */
export const WEBSITE_FEATURES = ['website', 'website-management', 'company-website', 'custom-domain', 'inquiry-form', 'careers'] as const

export const DEFAULT_GRACE_DAYS = 7
export const REMINDER_DAYS = [30, 14, 7, 1] as const
export const SUBSCRIPTION_PLANS: SubscriptionPlan[] = [
  { id: '3months', name: '3 Months', durationMonths: 3, lifetime: false, amountMinor: 10500, currency: USD, features: [...SUITE_FEATURES], suiteOnly: true, websiteAddon: false, description: '3-month access to the full Security Services Management Suite.' },
  { id: '6months', name: '6 Months', durationMonths: 6, lifetime: false, amountMinor: 21000, currency: USD, features: [...SUITE_FEATURES], suiteOnly: true, websiteAddon: false, description: '6-month access to the full Security Services Management Suite.' },
  { id: '12months', name: '12 Months', durationMonths: 12, lifetime: false, amountMinor: 42000, currency: USD, features: [...SUITE_FEATURES], suiteOnly: true, websiteAddon: false, description: '12-month access to the full Security Services Management Suite.' },
  { id: '24months', name: '24 Months', durationMonths: 24, lifetime: false, amountMinor: 84000, currency: USD, features: [...SUITE_FEATURES], suiteOnly: true, websiteAddon: false, description: '24-month access to the full Security Services Management Suite.' },
  { id: 'lifetime', name: 'Lifetime', durationMonths: 0, lifetime: true, amountMinor: 100000, currency: USD, features: [...SUITE_FEATURES], suiteOnly: true, websiteAddon: false, description: 'One-off payment. Lifetime access to the full Security Services Management Suite; never expires.' },
]

export type Subscription = {
  id: string
  companyId: string
  planId: TierId
  status: SubscriptionStatus
  currency: 'USD'
  amountMinor: Minor
  /** server-controlled, UTC ISO; never client-supplied */
  startDate: string
  endDate: string
  /** extra days added by an auditable server-side `extend`. */
  extensionDays: number
  graceDays: number
  suiteOnly: boolean
  websiteEnabled: boolean
  features: string[]
  /** never auto-delete on expiry; renewal resumes */
  dataRetained: boolean
  createdAt: string
  updatedAt: string
  renewedAt?: string
  cancelledAt?: string
  /** Set while a platform admin has paid access on hold (resume shifts the end date by the pause). */
  pausedAt?: string
  suspendedAt?: string
  /** audit links (Phase 4 fills payment ids; no payment here) */
  paymentId?: string | null
  /** Server-generated tenant licence key; issued on activation, never client-supplied. */
  licenseKey?: string
  licenseKeyIssuedAt?: string
  /** Set when platform deactivation put this subscription on hold. */
  deactivatedByPlatform?: boolean
  /** Set when the licence-key holder completed first-time company login setup. */
  setupCompletedAt?: string
}

export type SubscriptionEvent = {
  id: string
  subscriptionId: string
  companyId: string
  type: string // pending|activated|expiring_soon|grace|expired|renewed|cancelled|suspended|extended|plan_changed|website_enabled|website_disabled|payment_* (Phase4)
  at: string
  actor: 'platform_admin' | 'system' | 'company_admin' // NOTE: customer cannot self-activate; only platform_admin/system activate
  detail: string
}

// ---------- time ----------

export function parseIso(v: unknown): number | null {
  const t = Date.parse(String(v ?? ''))
  return Number.isFinite(t) ? t : null
}

/** Add whole months in UTC, clamping day-of-month. */
export function addMonthsUtc(iso: string, months: number): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const y = d.getUTCFullYear(); const m = d.getUTCMonth() + months; const day = d.getUTCDate()
  const dim = daysInMonthUtc(y, m)
  const out = new Date(Date.UTC(y, m, Math.min(day, dim), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds()))
  return out.toISOString()
}

export function daysInMonthUtc(y: number, m: number): number {
  return new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
}

export function addDaysUtc(iso: string, days: number): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return new Date(d.getTime() + days * 86_400_000).toISOString()
}

/** Days until endDate (can be negative). Server time. */
export function daysRemaining(sub: Subscription, nowIso: string = new Date().toISOString()): number | null {
  const end = parseIso(sub.endDate); const now = parseIso(nowIso)
  if (end == null || now == null) return null
  return Math.ceil((end - now) / 86_400_000)
}

// ---------- pricing ----------

export function planById(id: unknown, plans: SubscriptionPlan[] = SUBSCRIPTION_PLANS): SubscriptionPlan | null {
  return plans.find(p => p.id === id) || null
}

export function formatMinor(minor: Minor, currency = USD): string {
  const v = (Number(minor) || 0) / 100
  const s = v.toFixed(2)
  return currency === USD ? `$${s}` : `${currency} ${s}`
}

export function monthlyEquivalentMinor(plan: SubscriptionPlan): number {
  if (plan.lifetime || plan.durationMonths <= 0) return 0
  return Math.round(plan.amountMinor / plan.durationMonths)
}

/** Validate integer-minor-unit amount; reject floats/NaN. */
export function assertMinor(v: unknown): Minor {
  const n = Number(v)
  if (!Number.isInteger(n) || n < 0) throw new Error('amount must be a non-negative integer in minor units')
  return n
}

// ---------- lifecycle ----------

export function computeEndDate(startIso: string, plan: SubscriptionPlan, extensionDays = 0): string {
  if (plan.lifetime) return LIFETIME_END_ISO
  return addDaysUtc(addMonthsUtc(startIso, plan.durationMonths), extensionDays)
}

/** Build a server-side `pending` subscription. NOT active; NOT client-supplied. */
export function createPendingSubscription(opts: {
  id: string; companyId: string; planId: TierId; startIso: string;
  suiteOnly?: boolean; websiteEnabled?: boolean; extensionDays?: number;
  plans?: SubscriptionPlan[]
}): Subscription {
  const plan = planById(opts.planId, opts.plans)
  if (!plan) throw new Error('unknown subscription plan')
  const C = normalizeCompanyId(opts.companyId)
  const start = new Date(opts.startIso); if (Number.isNaN(start.getTime())) throw new Error('invalid start date')
  const startIso = start.toISOString()
  const extensionDays = Math.max(0, Math.floor(opts.extensionDays ?? 0))
  const websiteEnabled = !!opts.websiteEnabled
  const suiteOnly = opts.suiteOnly ?? !websiteEnabled
  const features = websiteEnabled ? [...plan.features, ...WEBSITE_FEATURES] : [...plan.features]
  const now = new Date().toISOString()
  return {
    id: opts.id, companyId: C, planId: plan.id, status: 'pending',
    currency: USD, amountMinor: plan.amountMinor,
    startDate: startIso, endDate: computeEndDate(startIso, plan, extensionDays),
    extensionDays, graceDays: DEFAULT_GRACE_DAYS, suiteOnly: suiteOnly && !websiteEnabled, websiteEnabled,
    features, dataRetained: true, createdAt: now, updatedAt: now, paymentId: null,
  }
}

/** Server-side activation. ONLY callable by platform admin / system (never customer self-activation). NOT a payment. */
export function activateSubscription(sub: Subscription, nowIso: string = new Date().toISOString(), actor: SubscriptionEvent['actor'] = 'platform_admin'): Subscription {
  if (sub.status === 'cancelled' || sub.status === 'suspended') return sub // explicit
  return { ...sub, status: 'active', startDate: sub.startDate, endDate: sub.endDate, updatedAt: nowIso }
}

/**
 * Server-side activation of a VERIFIED PAID subscription. Dates are reset from
 * the payment time (or extended from the current end when still in access),
 * so a payment made long after the `pending` request does not lose months.
 * Lifetime plans get the far-future end date. Never deletes tenant data.
 */
export function activatePaidSubscription(
  sub: Subscription,
  nowIso: string = new Date().toISOString(),
  actor: SubscriptionEvent['actor'] = 'system',
): Subscription {
  const plan = planById(sub.planId)
  if (!plan) return sub
  const base = hasAccess(sub, nowIso) ? sub.endDate : nowIso
  const endDate = computeEndDate(base, plan, sub.extensionDays)
  return { ...sub, status: 'active', startDate: base, endDate, updatedAt: nowIso, dataRetained: true }
}

/** Effective status given current server time. Does not mutate. */
export function effectiveStatus(sub: Subscription, nowIso: string = new Date().toISOString()): SubscriptionStatus {
  if (sub.status === 'cancelled' || sub.status === 'suspended' || sub.status === 'paused' || sub.status === 'payment_failed' || sub.status === 'pending') return sub.status
  const now = parseIso(nowIso); const end = parseIso(sub.endDate)
  if (now == null || end == null) return sub.status
  if (sub.status === 'expired' || sub.status === 'renewed') {
    // 'renewed' that hasn't started yet stays; recompute if active window passed.
  }
  const graceEnd = parseIso(addDaysUtc(sub.endDate, sub.graceDays))!
  if (now > graceEnd) return 'expired'
  if (now > end) return 'grace'
  const days = Math.ceil((end - now) / 86_400_000)
  if (days <= 1) return 'expiring_soon' // reminder window; still ACTIVE access
  return 'active'
}

/** Access allowed when active/expiring/grace; not when expired/cancelled/suspended/pending/payment_failed. */
export function hasAccess(sub: Subscription | null | undefined, nowIso: string = new Date().toISOString()): boolean {
  if (!sub) return false
  const st = effectiveStatus(sub, nowIso)
  return st === 'active' || st === 'expiring_soon' || st === 'grace' || st === 'renewed'
}

/**
 * Login entitlement. Stricter than `hasAccess`: the paid grace window keeps
 * tenant DATA readable for support/renewal, but portal sign-in stops at the
 * subscription end date. An expired key/subscription cannot authenticate.
 */
export function licenceAllowsLogin(sub: Subscription | null | undefined, nowIso: string = new Date().toISOString()): boolean {
  if (!sub) return false
  const st = effectiveStatus(sub, nowIso)
  return st === 'active' || st === 'expiring_soon' || st === 'renewed'
}

export function hasFeature(sub: Subscription | null | undefined, feature: string, nowIso: string = new Date().toISOString()): boolean {
  return hasAccess(sub, nowIso) && !!sub && sub.features.includes(feature)
}

export function websiteEnabled(sub: Subscription | null | undefined, nowIso: string = new Date().toISOString()): boolean {
  return hasAccess(sub, nowIso) && !!sub && sub.websiteEnabled
}

/** Append-only event. Never edit/delete. */
export function subscriptionEvent(opts: { id: string; subscriptionId: string; companyId: string; type: string; actor: SubscriptionEvent['actor']; detail?: string; at?: string }): SubscriptionEvent {
  return { id: opts.id, subscriptionId: opts.subscriptionId, companyId: normalizeCompanyId(opts.companyId), type: opts.type, at: opts.at ?? new Date().toISOString(), actor: opts.actor, detail: opts.detail ?? '' }
}

// ---------- mutations (server-side; NOT customer-accessible) ----------

export function renewSubscription(sub: Subscription, nowIso: string = new Date().toISOString()): Subscription {
  const plan = planById(sub.planId); if (!plan) return sub
  const start = sub.endDate && parseIso(sub.endDate)! > (parseIso(nowIso) ?? 0) ? sub.endDate : nowIso
  return { ...sub, status: 'renewed', startDate: new Date(start).toISOString(), endDate: computeEndDate(new Date(start).toISOString(), plan, sub.extensionDays), updatedAt: nowIso, renewedAt: nowIso, cancelledAt: undefined }
}

/** Server-side extension; auditable. Cannot be called by a customer; no payment. */
export function extendSubscription(sub: Subscription, days: number, nowIso: string = new Date().toISOString()): Subscription {
  const add = Math.floor(Number(days))
  if (!Number.isFinite(add) || add <= 0) return sub
  const base = parseIso(sub.endDate)! > (parseIso(nowIso) ?? 0) ? sub.endDate : nowIso
  return { ...sub, endDate: addDaysUtc(base, add), extensionDays: sub.extensionDays + add, updatedAt: nowIso, status: hasAccess(sub, nowIso) ? sub.status : 'active' }
}

export function cancelSubscription(sub: Subscription, nowIso: string = new Date().toISOString()): Subscription {
  return { ...sub, status: 'cancelled', cancelledAt: nowIso, updatedAt: nowIso, dataRetained: true } // data NOT deleted
}

export function suspendSubscription(sub: Subscription, nowIso: string = new Date().toISOString()): Subscription {
  return { ...sub, status: 'suspended', updatedAt: nowIso, dataRetained: true }
}

export function setWebsiteEnabled(sub: Subscription, enabled: boolean, nowIso: string = new Date().toISOString()): Subscription {
  const plan = planById(sub.planId)
  const base = plan ? plan.features : sub.features.filter(f => !(WEBSITE_FEATURES as readonly string[]).includes(f))
  const features = enabled ? [...base, ...WEBSITE_FEATURES] : [...base]
  return { ...sub, websiteEnabled: enabled, suiteOnly: !enabled, features, updatedAt: nowIso }
}

export function remindersDue(sub: Subscription, nowIso: string = new Date().toISOString()): number[] {
  const days = daysRemaining(sub, nowIso)
  if (days == null || days < 0) return []
  return REMINDER_DAYS.filter(d => days === d)
}

// ---------- store access ----------

export function subscriptionForCompany(subs: unknown, companyId: string): Subscription | null {
  if (!Array.isArray(subs)) return null
  const c = normalizeCompanyId(companyId)
  // prefer active/pending; latest
  const list = (subs as Subscription[]).filter(s => normalizeCompanyId(s.companyId) === c)
  if (!list.length) return null
  list.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
  return list[0]
}

export function seedSubscriptionData(plans: SubscriptionPlan[] = SUBSCRIPTION_PLANS): {
  subscription_plans: (SubscriptionPlan & Rec)[]
  subscriptions: Subscription[]
  subscription_events: SubscriptionEvent[]
  subscription_payments: Rec[]
  payment_transactions: Rec[]
} {
  return {
    subscription_plans: plans.map(p => ({ ...p, id: p.id }) as SubscriptionPlan & Rec),
    subscriptions: [],
    subscription_events: [],
    subscription_payments: [],
    payment_transactions: [],
  }
}

export { DEFAULT_COMPANY_ID, companyIdOf }
