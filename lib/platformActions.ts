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
import { normalizeCompanyId } from './tenant.ts'
import {
  activateSubscription,
  cancelSubscription,
  createPendingSubscription,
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
  | 'activate' | 'pause' | 'resume' | 'suspend' | 'cancel'
  | 'extend' | 'website' | 'notify' | 'broadcast'

export type PlatformActionInput = {
  action?: string
  companyId?: string
  planId?: string
  days?: number
  subject?: string
  body?: string
  enabled?: boolean
}

export type PlatformActionResult = {
  ok: true
  action: PlatformAction
  companyId: string
  message: string
  planId?: string
  status?: string
  endDate?: string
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

  if (action === 'activate') {
    const plan = planById(String(input.planId ?? '') as TierId)
    if (!plan) throw new Error('Choose a valid plan.')
    const fresh = createPendingSubscription({
      id: sub?.id ?? `sub-${randomUUID()}`,
      companyId,
      planId: plan.id,
      startIso: nowIso,
    })
    const next: Subscription = {
      ...fresh,
      status: activateSubscription(fresh, nowIso).status,
      createdAt: sub?.createdAt ?? nowIso,
      updatedAt: nowIso,
      paymentId: null,
      pausedAt: undefined,
      suspendedAt: undefined,
      cancelledAt: undefined,
    }
    saveSubscription(data, next)
    pushEvent(data, next, 'activated', `Manual platform activation: ${plan.name} (${plan.amountMinor / 100} ${plan.currency})`, nowIso)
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
  }
}

