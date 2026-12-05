/**
 * Platform-owner actions on tenant subscriptions.
 *
 * These are server-only mutations: the API route authenticates a `ps_platform`
 * session before calling this module. A company Administrator can never invoke
 * them, and no customer can activate/extend/suspend their own subscription.
 * Every change appends an immutable `subscription_events` row.
 */
import { randomUUID } from 'node:crypto'
import type { Data } from './seed'
import type { Rec } from './modules'
import { newLicenseKey } from './licenseKeys.ts'
import { companyIdOf, normalizeCompanyId } from './tenant.ts'
import {
  activateSubscription,
  cancelSubscription,
  createPendingSubscription,
  daysRemaining,
  extendSubscription,
  planById,
  setWebsiteEnabled,
  subscriptionEvent,
  subscriptionForCompany,
  suspendSubscription,
  type Subscription,
  type SubscriptionEvent,
  type TierId,
} from './subscription.ts'

export const PLATFORM_NOTIFICATIONS_KEY = 'platform_notifications'

export type PlatformAction =
  | 'activate' | 'mark_paid' | 'deactivate' | 'activate_company'
  | 'pause' | 'resume' | 'suspend' | 'cancel'
  | 'extend' | 'website' | 'rotate_key'
  | 'notify' | 'notify_template' | 'broadcast'

export type PlatformActionInput = {
  action?: string
  companyId?: string
  planId?: string
  days?: number
  subject?: string
  body?: string
  enabled?: boolean
  /** Server-built subscription notice: renewal | payment | expiry | suspension | activation */
  template?: string
}

export type PlatformActionResult = {
  ok: true
  action: PlatformAction
  companyId: string
  message: string
  planId?: string
  status?: string
  endDate?: string
  licenseKey?: string
}

const MAX_SUBJECT = 160
const MAX_BODY = 4000

function list(data: Data, key: string): Rec[] {
  const v = (data as unknown as Record<string, unknown>)[key]
  if (Array.isArray(v)) return v as Rec[]
  const created: Rec[] = []
  ;(data as unknown as Record<string, Rec[]>)[key] = created
  return created
}

function pushEvent(
  data: Data,
  sub: Subscription,
  type: string,
  detail: string,
  nowIso: string,
) {
  list(data, 'subscription_events').push(
    subscriptionEvent({
      id: `evt-${randomUUID()}`,
      subscriptionId: sub.id,
      companyId: sub.companyId,
      type,
      actor: 'platform_admin' as SubscriptionEvent['actor'],
      detail,
      at: nowIso,
    }),
  )
}

function companyName(data: Data, companyId: string): string {
  const c = list(data, 'companies').find(
    row => normalizeCompanyId(String(row.companyId ?? row.id ?? '')) === companyId,
  )
  return String(c?.name ?? companyId)
}

function latest(data: Data, companyId: string): Subscription | null {
  return subscriptionForCompany((data as unknown as { subscriptions?: Subscription[] }).subscriptions, companyId)
}

function saveSubscription(data: Data, next: Subscription) {
  const arr = (data as unknown as { subscriptions: Subscription[] }).subscriptions
  if (!Array.isArray(arr)) {
    ;(data as unknown as { subscriptions: Subscription[] }).subscriptions = [next]
    return
  }
  const i = arr.findIndex(s => s.id === next.id)
  if (i === -1) arr.push(next)
  else arr[i] = next
}

function cleanSubject(v: unknown): string {
  return String(v ?? '').trim().slice(0, MAX_SUBJECT)
}

function cleanBody(v: unknown): string {
  return String(v ?? '').trim().slice(0, MAX_BODY)
}

function notifyCompany(
  data: Data,
  companyId: string,
  subject: string,
  body: string,
  actor: string,
  nowIso: string,
) {
  list(data, PLATFORM_NOTIFICATIONS_KEY).push({
    id: `ntf-${randomUUID()}`,
    companyId,
    subject,
    body,
    channel: 'portal',
    status: 'sent',
    createdBy: actor,
    createdAt: nowIso,
    readBy: 0,
  })
}

/** Attach a fresh licence key when a subscription first becomes active. */
function issueKey(sub: Subscription, nowIso: string): Subscription {
  if (sub.licenseKey) return sub
  return { ...sub, licenseKey: newLicenseKey(), licenseKeyIssuedAt: nowIso }
}

/**
 * Deactivating a company revokes its users' sessions and marks the tenant
 * inactive. Reactivating restores ONLY the users this action deactivated and
 * rotates their session versions, so old cookies cannot survive either way.
 * No tenant data is ever deleted.
 */
function setCompanyActive(data: Data, companyId: string, active: boolean, nowIso: string): number {
  let touched = 0
  for (const c of list(data, 'companies')) {
    if (normalizeCompanyId(String(c.companyId ?? c.id ?? '')) !== companyId) continue
    c.status = active ? 'Active' : 'Inactive'
    c.platformStatusAt = nowIso
    touched++
  }
  for (const key of ['company_users', 'users']) {
    for (const u of list(data, key)) {
      if (normalizeCompanyId(companyIdOf(u)) !== companyId) continue
      if (active) {
        if (u.deactivatedByPlatform !== 'true') continue
        u.status = 'Active'
        delete u.deactivatedByPlatform
      } else {
        u.status = 'Inactive'
        u.deactivatedByPlatform = 'true'
      }
      u.sessionVersion = Number(u.sessionVersion || 0) + 1
      touched++
    }
  }
  return touched
}

type NoticeTemplate = 'renewal' | 'payment' | 'expiry' | 'suspension' | 'activation'
const NOTICE_LABELS: Record<NoticeTemplate, string> = {
  renewal: 'Renewal reminder',
  payment: 'Payment reminder',
  expiry: 'Expiry notice',
  suspension: 'Suspension notice',
  activation: 'Activation notice',
}

/** Build a subscription notice entirely on the server from stored data. */
function buildNotice(
  template: NoticeTemplate,
  data: Data,
  companyId: string,
  sub: Subscription | null,
): { subject: string; body: string } {
  const name = companyName(data, companyId)
  const plan = sub ? planById(sub.planId) : null
  const planName = plan?.name ?? 'your subscription'
  const amount = sub ? `${(sub.amountMinor / 100).toFixed(2)} ${sub.currency}` : ''
  const end = sub && Number.isFinite(Date.parse(sub.endDate))
    ? new Date(sub.endDate).toISOString().slice(0, 10) : '—'
  const left = sub ? daysRemaining(sub) : null
  const base = String(process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/+$/, '')
  const link = base ? `${base}/subscribe` : '/subscribe'

  switch (template) {
    case 'renewal':
      return {
        subject: `Renewal reminder — ${planName}`,
        body: `Hello ${name}, your ${planName} subscription is currently active and ends on ${end}${left != null ? ` (${left} days remaining)` : ''}. To keep uninterrupted access, renew at ${link} before the end date. Your data is always retained.`,
      }
    case 'payment':
      return {
        subject: `Payment required — ${planName}`,
        body: `Hello ${name}, your ${planName} subscription is awaiting a verified payment of ${amount}. Access stays inactive until payment is confirmed. Complete checkout at ${link}. If you have already paid, contact the platform team to reconcile it.`,
      }
    case 'expiry':
      return {
        subject: `Your suite access expires soon${left != null ? ` (${left} days)` : ''}`,
        body: `Hello ${name}, your ${planName} subscription ends on ${end}. Renew at ${link} to avoid interruption. No company data is deleted when access expires.`,
      }
    case 'suspension':
      return {
        subject: 'Suite access suspended',
        body: `Hello ${name}, platform administration has suspended access to the Security Services Management Suite. Your data is retained and will be restored when access is resumed. Please contact the platform team for details.`,
      }
    case 'activation':
      return {
        subject: `Suite access activated — ${planName}`,
        body: `Hello ${name}, your ${planName} subscription is now active${sub ? ` until ${end}` : ''}. ${sub?.licenseKey ? `Your licence key is ${sub.licenseKey}. ` : ''}All suite features are available. Thank you for using the Security Services Management Suite.`,
      }
  }
}

/**
 * Apply one platform action. Throws a human-readable Error for bad input; the
 * API route turns that into a 400. Mutates `data` in place so it can run inside
 * `mutateData` (file lock or Postgres row lock).
 */
export function applyPlatformAction(
  data: Data,
  input: PlatformActionInput,
  actor: string,
  nowIso: string = new Date().toISOString(),
): PlatformActionResult {
  const action = String(input.action ?? '') as PlatformAction
  const companyId = normalizeCompanyId(String(input.companyId ?? ''))
  const actorEmail = String(actor || 'platform_admin')

  if (action === 'broadcast') {
    const subject = cleanSubject(input.subject)
    const body = cleanBody(input.body)
    if (!subject || !body) throw new Error('A subject and message are required.')
    const companies = list(data, 'companies')
    const ids = new Set<string>()
    for (const c of companies) {
      const cid = normalizeCompanyId(String(c.companyId ?? c.id ?? ''))
      if (cid) ids.add(cid)
    }
    for (const cid of ids) notifyCompany(data, cid, subject, body, actorEmail, nowIso)
    return {
      ok: true,
      action,
      companyId: '*',
      message: `Notification sent to ${ids.size} compan${ids.size === 1 ? 'y' : 'ies'}.`,
    }
  }

  if (!companyId) throw new Error('A company is required.')

  if (action === 'notify') {
    const subject = cleanSubject(input.subject)
    const body = cleanBody(input.body)
    if (!subject || !body) throw new Error('A subject and message are required.')
    notifyCompany(data, companyId, subject, body, actorEmail, nowIso)
    return {
      ok: true,
      action,
      companyId,
      message: `Notification sent to ${companyName(data, companyId)}.`,
    }
  }

  let sub = latest(data, companyId)

  if (action === 'notify_template') {
    const template = String(input.template ?? '') as NoticeTemplate
    if (!(template in NOTICE_LABELS)) throw new Error('Choose a valid subscription notice.')
    if (template !== 'payment' && !sub) throw new Error('This company has no subscription to notify about.')
    const notice = buildNotice(template, data, companyId, sub)
    notifyCompany(data, companyId, notice.subject, notice.body, actorEmail, nowIso)
    return {
      ok: true,
      action,
      companyId,
      message: `${NOTICE_LABELS[template]} sent to ${companyName(data, companyId)}.`,
    }
  }

  if (action === 'activate') {
    const plan = planById(String(input.planId ?? '') as TierId)
    if (!plan) throw new Error('Choose a valid plan.')
    const fresh = createPendingSubscription({
      id: sub?.id ?? `sub-${randomUUID()}`,
      companyId,
      planId: plan.id,
      startIso: nowIso,
    })
    const next: Subscription = issueKey({
      ...fresh,
      status: activateSubscription(fresh, nowIso).status,
      createdAt: sub?.createdAt ?? nowIso,
      updatedAt: nowIso,
      paymentId: null,
      pausedAt: undefined,
      suspendedAt: undefined,
      cancelledAt: undefined,
      deactivatedByPlatform: undefined,
    }, nowIso)
    saveSubscription(data, next)
    pushEvent(data, next, 'activated', `Manual platform activation: ${plan.name} (${plan.amountMinor / 100} ${plan.currency})`, nowIso)
    sub = next
  } else if (action === 'mark_paid') {
    if (!sub) throw new Error('This company has no subscription to activate.')
    if (sub.status !== 'pending' && sub.status !== 'payment_failed') {
      throw new Error('Only an unpaid subscription can be confirmed paid here.')
    }
    // Confirming payment starts the licence period NOW, so the paid term is
    // counted from activation rather than from the original pending request.
    const fresh = createPendingSubscription({
      id: sub.id,
      companyId: sub.companyId,
      planId: sub.planId,
      startIso: nowIso,
      suiteOnly: sub.suiteOnly,
      websiteEnabled: sub.websiteEnabled,
      extensionDays: sub.extensionDays,
    })
    const next = issueKey({
      ...sub,
      ...fresh,
      licenseKey: sub.licenseKey,
      licenseKeyIssuedAt: sub.licenseKeyIssuedAt,
      setupCompletedAt: sub.setupCompletedAt,
      status: activateSubscription(fresh, nowIso).status,
      createdAt: sub.createdAt,
      updatedAt: nowIso,
      cancelledAt: undefined,
      pausedAt: undefined,
      suspendedAt: undefined,
      deactivatedByPlatform: undefined,
    }, nowIso)
    saveSubscription(data, next)
    pushEvent(data, next, 'activated', 'Marked paid and activated by platform admin; licence period starts from this activation.', nowIso)
    sub = next
  } else if (action === 'deactivate') {
    setCompanyActive(data, companyId, false, nowIso)
    if (sub && sub.status !== 'cancelled') {
      const next: Subscription = {
        ...sub, status: 'suspended', suspendedAt: nowIso, updatedAt: nowIso,
        dataRetained: true, deactivatedByPlatform: true,
      }
      saveSubscription(data, next)
      pushEvent(data, next, 'deactivated', 'Company deactivated by platform admin; users signed out, subscription on hold, data retained.', nowIso)
      sub = next
    } else {
      list(data, 'subscription_events').push(subscriptionEvent({
        id: `evt-${randomUUID()}`, subscriptionId: 'company', companyId,
        type: 'deactivated', actor: 'platform_admin', at: nowIso,
        detail: 'Company deactivated by platform admin; users signed out, data retained.',
      }))
    }
    return { ok: true, action, companyId, message: `${companyName(data, companyId)} deactivated. Users signed out; data retained.` }
  } else if (action === 'activate_company') {
    setCompanyActive(data, companyId, true, nowIso)
    if (sub?.deactivatedByPlatform && sub.status === 'suspended') {
      const next: Subscription = {
        ...sub, status: 'active', suspendedAt: undefined,
        deactivatedByPlatform: undefined, updatedAt: nowIso,
      }
      saveSubscription(data, next)
      pushEvent(data, next, 'reactivated', 'Company reactivated by platform admin; access restored.', nowIso)
      sub = next
    } else {
      list(data, 'subscription_events').push(subscriptionEvent({
        id: `evt-${randomUUID()}`, subscriptionId: 'company', companyId,
        type: 'reactivated', actor: 'platform_admin', at: nowIso,
        detail: 'Company reactivated by platform admin.',
      }))
    }
    return { ok: true, action, companyId, message: `${companyName(data, companyId)} reactivated.` }
  } else if (action === 'rotate_key') {
    if (!sub) throw new Error('This company has no subscription key to rotate.')
    const next: Subscription = {
      ...sub, licenseKey: newLicenseKey(), licenseKeyIssuedAt: nowIso, updatedAt: nowIso,
    }
    saveSubscription(data, next)
    pushEvent(data, next, 'license_key_rotated', 'Licence key rotated by platform admin; previous key invalid.', nowIso)
    sub = next
  } else if (!sub) {
    throw new Error('This company has no subscription yet. Activate a plan first.')
  } else if (action === 'pause') {
    if (sub.status === 'cancelled') throw new Error('A cancelled subscription cannot be paused.')
    const next: Subscription = {
      ...sub,
      status: 'paused',
      pausedAt: sub.pausedAt ?? nowIso,
      updatedAt: nowIso,
    }
    saveSubscription(data, next)
    pushEvent(data, next, 'paused', 'Access paused by platform admin; tenant data retained.', nowIso)
    sub = next
  } else if (action === 'resume') {
    if (sub.status !== 'paused' && sub.status !== 'suspended') {
      throw new Error('Only a paused or suspended subscription can be resumed.')
    }
    let endDate = sub.endDate
    const pausedAt = Date.parse(sub.pausedAt ?? '')
    if (sub.status === 'paused' && Number.isFinite(pausedAt)) {
      const end = Date.parse(sub.endDate)
      if (Number.isFinite(end)) endDate = new Date(end + Math.max(0, Date.parse(nowIso) - pausedAt)).toISOString()
    }
    const next: Subscription = {
      ...sub,
      status: 'active',
      endDate,
      pausedAt: undefined,
      suspendedAt: undefined,
      updatedAt: nowIso,
    }
    saveSubscription(data, next)
    pushEvent(data, next, 'resumed', 'Access resumed by platform admin.', nowIso)
    sub = next
  } else if (action === 'suspend') {
    if (sub.status === 'cancelled') throw new Error('A cancelled subscription cannot be suspended.')
    const next: Subscription = {
      ...suspendSubscription(sub, nowIso),
      suspendedAt: nowIso,
    }
    saveSubscription(data, next)
    pushEvent(data, next, 'suspended', 'Subscription suspended by platform admin; tenant data retained.', nowIso)
    sub = next
  } else if (action === 'cancel') {
    const next = cancelSubscription(sub, nowIso)
    saveSubscription(data, next)
    pushEvent(data, next, 'cancelled', 'Subscription cancelled by platform admin; tenant data retained.', nowIso)
    sub = next
  } else if (action === 'extend') {
    const days = Math.floor(Number(input.days))
    if (!Number.isFinite(days) || days <= 0 || days > 3650) throw new Error('Enter between 1 and 3650 days.')
    const next = extendSubscription(sub, days, nowIso)
    saveSubscription(data, next)
    pushEvent(data, next, 'extended', `Extended by ${days} day${days === 1 ? '' : 's'} by platform admin.`, nowIso)
    sub = next
  } else if (action === 'website') {
    const enabled = input.enabled !== false
    const next = setWebsiteEnabled(sub, enabled, nowIso)
    saveSubscription(data, next)
    pushEvent(data, next, enabled ? 'website_enabled' : 'website_disabled', `Website add-on ${enabled ? 'enabled' : 'disabled'} by platform admin.`, nowIso)
    sub = next
  } else {
    throw new Error('Unknown platform action.')
  }

  const labels: Record<string, string> = {
    activate: 'Subscription activated',
    mark_paid: 'Payment confirmed, subscription activated',
    rotate_key: 'Licence key rotated',
    pause: 'Subscription paused',
    resume: 'Subscription resumed',
    suspend: 'Subscription suspended',
    cancel: 'Subscription cancelled',
    extend: 'Subscription extended',
    website: 'Website add-on updated',
  }

  return {
    ok: true,
    action,
    companyId,
    message: `${labels[action] ?? 'Updated'} for ${companyName(data, companyId)}.`,
    planId: sub.planId,
    status: sub.status,
    endDate: sub.endDate,
    licenseKey: sub.licenseKey,
  }
}

