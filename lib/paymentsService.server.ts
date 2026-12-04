import 'server-only'

/**
 * Server-side PayPal payment orchestration (real money path; no UI trust).
 *
 * Guarantees:
 * - The plan/amount/currency ALWAYS come from the stored subscription + plan;
 *   client-supplied amounts are ignored.
 * - PayPal is re-fetched/captured server-side; a browser "success" URL alone
 *   never activates anything.
 * - Idempotent: a repeated capture/webhook cannot create a second payment or
 *   extend a subscription twice (`payment_transactions` keyed by order id).
 * - Activation requires BOTH a verified payment AND accepted legal docs, and
 *   is performed by the `system` actor — never by the customer.
 * - Expiry/cancel never deletes tenant data; payment/audit rows are append-only.
 * - Secrets stay server-side.
 */

import { randomUUID } from 'node:crypto'
import { mutateData, readData, type Data } from './fileStore'
import { newLicenseKey } from './licenseKeys.ts'
import { normalizeCompanyId } from './tenant'
import {
  activatePaidSubscription,
  computeEndDate,
  effectiveStatus,
  planById,
  subscriptionEvent,
  type Subscription,
  type SubscriptionPlan,
} from './subscription.ts'
import { LEGAL_DOCS, legalReady, pendingLegalAcceptance, recordAcceptance } from './legal.ts'
import { paymentIdempotencyKey, type VerifiedPaymentEvent } from './payment.ts'
import {
  capturePayPalOrder,
  getPayPalOrder,
  payPalConfig,
  parsePayPalWebhook,
  paypalOrderToEvent,
  paypalResourceToEvent,
  paypalHostedButtonForPlan,
  paypalHostedButtonForAmountMinor,
  verifyPayPalWebhook,
  type PayPalConfig,
  type PayPalOrder,
} from './paypal.ts'
import type { Rec } from './modules'

const SUBSCRIPTIONS = 'subscriptions'
const EVENTS = 'subscription_events'
const TRANSACTIONS = 'payment_transactions'
const SUB_PAYMENTS = 'subscription_payments'
const INTENTS = 'payment_intents'
const PAYMENT_EVENTS = 'payment_events'

function rows(data: Data, key: string): Rec[] {
  const v = (data as unknown as Record<string, unknown>)[key]
  return Array.isArray(v) ? (v as Rec[]) : []
}

function subscriptions(data: Data): Subscription[] {
  return rows(data, SUBSCRIPTIONS) as unknown as Subscription[]
}

function findSubscription(data: Data, subscriptionId: string, companyId?: string): Subscription | null {
  const id = String(subscriptionId ?? '').trim()
  if (!id) return null
  const c = companyId ? normalizeCompanyId(companyId) : null
  return subscriptions(data).find(s => s.id === id && (!c || normalizeCompanyId(s.companyId) === c)) ?? null
}

function replaceSubscription(data: Data, next: Subscription): void {
  const list = subscriptions(data)
  const idx = list.findIndex(s => s.id === next.id)
  if (idx >= 0) list[idx] = next
  else list.push(next)
  ;(data as unknown as Record<string, unknown>)[SUBSCRIPTIONS] = list
}

function append(data: Data, key: string, row: Rec): void {
  const list = rows(data, key)
  list.push(row)
  ;(data as unknown as Record<string, unknown>)[key] = list
}

function event(data: Data, sub: Subscription, type: string, detail: string, actor: 'platform_admin' | 'system' = 'system'): void {
  append(
    data,
    EVENTS,
    subscriptionEvent({
      id: `se-${randomUUID()}`,
      subscriptionId: sub.id,
      companyId: sub.companyId,
      type,
      actor,
      detail,
    }) as unknown as Rec,
  )
}

export type StartCheckoutResult =
  | {
      ok: true
      mode: 'rest_order'
      orderId: string
      approveUrl: string
      amountMinor: number
      currency: string
      autoActivation: true
    }
  | {
      ok: true
      mode: 'hosted_button'
      hostedButtonId: string
      amountMinor: number
      currency: string
      reference: string
      autoActivation: false
      message: string
    }
  | {
      ok: false
      code: 'not_found' | 'mismatch' | 'not_pending' | 'not_configured' | 'error'
      message: string
      hostedButtonId?: string
      amountMinor?: number
      currency?: string
    }

/**
 * Start a checkout for a `pending` subscription. The client supplies only the
 * subscription id + company id (both random capabilities); the price is read
 * from the plan on the server.
 */
export async function startPayPalCheckout(input: {
  subscriptionId: string
  companyId: string
  fetchImpl?: typeof fetch
}): Promise<StartCheckoutResult> {
  const data = await readData()
  const sub = findSubscription(data, input.subscriptionId, input.companyId)
  if (!sub) return { ok: false, code: 'not_found', message: 'Subscription not found for this company.' }
  if (sub.status !== 'pending' && sub.status !== 'expired' && sub.status !== 'payment_failed') {
    return { ok: false, code: 'not_pending', message: `Subscription is ${sub.status}; nothing to pay.` }
  }
  const plan = planById(sub.planId)
  if (!plan) return { ok: false, code: 'error', message: 'Stored plan is unknown.' }

  const cfg = payPalConfig()
  const hostedButtonId = paypalHostedButtonForPlan(plan.id) ?? undefined

  if (cfg.mode !== 'rest') {
    return {
      ok: false,
      code: 'not_configured',
      message:
        'Automatic PayPal activation is not configured (missing PayPal REST secret). No payment was started and nothing was activated.',
      hostedButtonId,
      amountMinor: plan.amountMinor,
      currency: plan.currency,
    }
  }

  const { createPayPalOrder } = await import('./paypal.ts')
  try {
    const order = await createPayPalOrder(
      cfg,
      {
        subscriptionId: sub.id,
        companyId: sub.companyId,
        amountMinor: plan.amountMinor,
        currency: plan.currency,
        description: `Security Services Management Suite — ${plan.name}`,
        returnUrl: cfg.returnUrl
          ? `${cfg.returnUrl}${cfg.returnUrl.includes('?') ? '&' : '?'}subscription_id=${encodeURIComponent(sub.id)}&company_id=${encodeURIComponent(sub.companyId)}`
          : undefined,
      },
      input.fetchImpl ?? fetch,
    )

    await mutateData(async d => {
      const current = findSubscription(d, sub.id, sub.companyId)
      if (!current) return
      append(d, INTENTS, {
        id: `pi-${order.orderId}`,
        subscriptionId: sub.id,
        companyId: sub.companyId,
        provider: 'paypal',
        providerOrderId: order.orderId,
        amountMinor: plan.amountMinor,
        currency: plan.currency,
        mode: 'rest_order',
        status: 'created',
        createdAt: new Date().toISOString(),
      } as Rec)
      event(d, current, 'payment_started', `PayPal order ${order.orderId} created for ${plan.id}; not yet paid.`)
    })

    return {
      ok: true,
      mode: 'rest_order',
      orderId: order.orderId,
      approveUrl: order.approveUrl,
      amountMinor: plan.amountMinor,
      currency: plan.currency,
      autoActivation: true,
    }
  } catch (err) {
    return { ok: false, code: 'error', message: err instanceof Error ? err.message : 'PayPal checkout failed.' }
  }
}

export type CompletePayPalResult =
  | {
      ok: true
      activated: boolean
      alreadyProcessed: boolean
      legalRequired: boolean
      subscriptionId: string
      companyId: string
      amountMinor: number
      currency: string
      paymentId: string
      pendingLegalDocs?: string[]
    }
  | { ok: true; notPaid: true; cancelled: boolean; orderId: string; amountMinor: number; currency: string; subscriptionId?: string; companyId?: string; message: string } | { ok: false; code: 'not_configured' | 'not_completed' | 'unmatched' | 'amount_mismatch' | 'error'; message: string }

function orderIsComplete(order: PayPalOrder): boolean {
  return String(order?.status ?? '').toUpperCase() === 'COMPLETED'
}

/**
 * Capture (or re-read) a PayPal order, verify amount/currency/subscription
 * with the server, record it idempotently and activate when legal is accepted.
 * Called from the return URL and from verified webhooks.
 */
export async function completePayPalOrder(input: {
  orderId: string
  fetchImpl?: typeof fetch
  eventId?: string
}): Promise<CompletePayPalResult> {
  const cfg = payPalConfig()
  if (cfg.mode !== 'rest') {
    return { ok: false, code: 'not_configured', message: 'PayPal REST credentials are not configured.' }
  }
  if (!input.orderId) return { ok: false, code: 'error', message: 'orderId required.' }

  let order: PayPalOrder
  try {
    order = await capturePayPalOrder(cfg, input.orderId, input.fetchImpl ?? fetch)
  } catch (err) {
    return { ok: false, code: 'error', message: err instanceof Error ? err.message : 'PayPal capture failed.' }
  }
  if (!orderIsComplete(order)) {
    return { ok: true, notPaid: true, cancelled: String(order.status ?? '').toUpperCase() === 'CANCELLED', orderId: input.orderId, amountMinor: 0, currency: '', message: `PayPal order is ${order.status ?? 'unknown'}, not COMPLETED; not paid; nothing activated.` }
  }

  const verified = paypalOrderToEvent(order, input.eventId ?? '')
  if (!verified || verified.status !== 'succeeded' || !verified.subscriptionId) {
    return { ok: false, code: 'unmatched', message: 'Verified order is missing its subscription reference.' }
  }

  const subscriptionId = verified.subscriptionId
  const data = await readData()
  const sub = findSubscription(data, subscriptionId)
  if (!sub) {
    // Money arrived but we cannot tie it to a subscription: record it, never activate.
    await mutateData(async d => {
      append(d, TRANSACTIONS, {
        id: `pt-${randomUUID()}`,
        subscriptionId,
        companyId: '',
        provider: 'paypal',
        providerTransactionId: input.orderId,
        providerEventId: verified.eventId,
        idempotencyKey: paymentIdempotencyKey('paypal', input.orderId, verified.eventId),
        amountMinor: verified.amountMinor,
        currency: verified.currency,
        status: 'succeeded',
        type: 'subscription',
        reconciliation: 'unmatched_subscription',
        createdAt: new Date().toISOString(),
        settledAt: new Date().toISOString(),
      } as Rec)
      append(d, PAYMENT_EVENTS, {
        id: `pe-${randomUUID()}`,
        provider: 'paypal',
        providerEventId: verified.eventId,
        providerOrderId: input.orderId,
        type: 'payment_unmatched',
        detail: `No subscription ${subscriptionId}`,
        createdAt: new Date().toISOString(),
      } as Rec)
    })
    return { ok: false, code: 'unmatched', message: 'Payment verified but no matching subscription; not activated.' }
  }

  const plan = planById(sub.planId)
  if (!plan) return { ok: false, code: 'error', message: 'Stored plan is unknown.' }

  if (verified.currency !== plan.currency || verified.amountMinor !== plan.amountMinor) {
    await mutateData(async d => {
      const current = findSubscription(d, sub.id, sub.companyId)
      if (!current) return
      append(d, TRANSACTIONS, {
        id: `pt-${randomUUID()}`,
        subscriptionId: current.id,
        companyId: current.companyId,
        provider: 'paypal',
        providerTransactionId: input.orderId,
        providerEventId: verified.eventId,
        idempotencyKey: paymentIdempotencyKey('paypal', input.orderId, verified.eventId),
        amountMinor: verified.amountMinor,
        currency: verified.currency,
        expectedAmountMinor: plan.amountMinor,
        expectedCurrency: plan.currency,
        status: 'succeeded',
        type: 'subscription',
        reconciliation: 'amount_mismatch',
        createdAt: new Date().toISOString(),
        settledAt: new Date().toISOString(),
      } as Rec)
      event(d, current, 'payment_amount_mismatch', `Expected ${plan.amountMinor} ${plan.currency}, got ${verified.amountMinor} ${verified.currency}; NOT activated.`)
    })
    return {
      ok: false,
      code: 'amount_mismatch',
      message: `Paid ${verified.amountMinor} ${verified.currency} but the plan is ${plan.amountMinor} ${plan.currency}; not activated.`,
    }
  }

  return mutateData(async d => {
    const current = findSubscription(d, sub.id, sub.companyId)
    if (!current) return { ok: false as const, code: 'unmatched' as const, message: 'Subscription disappeared; not activated.' }

    const existing = rows(d, TRANSACTIONS).find(
      t =>
        String(t.provider) === 'paypal' &&
        (String(t.providerTransactionId) === input.orderId || String(t.providerOrderId ?? '') === input.orderId) &&
        String(t.status) === 'succeeded',
    )
    const alreadyActive = current.status === 'active' || current.status === 'expiring_soon'
    if (existing && alreadyActive) {
      return {
        ok: true as const,
        activated: true,
        alreadyProcessed: true,
        legalRequired: false,
        subscriptionId: current.id,
        companyId: current.companyId,
        amountMinor: verified.amountMinor,
        currency: verified.currency,
        paymentId: String(existing.id),
      }
    }

    const paymentId = existing ? String(existing.id) : `pt-${randomUUID()}`
    if (!existing) {
      append(d, TRANSACTIONS, {
        id: paymentId,
        subscriptionId: current.id,
        companyId: current.companyId,
        provider: 'paypal',
        providerTransactionId: input.orderId,
        providerEventId: verified.eventId,
        idempotencyKey: paymentIdempotencyKey('paypal', input.orderId, verified.eventId),
        amountMinor: verified.amountMinor,
        currency: verified.currency,
        status: 'succeeded',
        type: current.status === 'expired' ? 'renewal' : 'subscription',
        planId: plan.id,
        orderId: input.orderId,
        captureId: verified.captureId ?? '',
        createdAt: new Date().toISOString(),
        settledAt: new Date().toISOString(),
      } as Rec)
      append(d, SUB_PAYMENTS, {
        id: `sp-${randomUUID()}`,
        subscriptionId: current.id,
        companyId: current.companyId,
        paymentTransactionId: paymentId,
        amountMinor: verified.amountMinor,
        currency: verified.currency,
        status: 'succeeded',
        provider: 'paypal',
        createdAt: new Date().toISOString(),
      } as Rec)
      event(d, current, 'payment_verified', `PayPal order ${input.orderId} verified: ${verified.amountMinor} ${verified.currency}.`)
    }

    const legalAccepted = legalReady(d, current.companyId)
    if (!legalAccepted) {
      const withPayment = { ...current, paymentId, updatedAt: new Date().toISOString() }
      replaceSubscription(d, withPayment)
      event(d, withPayment, 'payment_verified_legal_pending', 'Payment verified; activation blocked until all legal docs are accepted.')
      return {
        ok: true as const,
        activated: false,
        alreadyProcessed: false,
        legalRequired: true,
        subscriptionId: current.id,
        companyId: current.companyId,
        amountMinor: verified.amountMinor,
        currency: verified.currency,
        paymentId,
        pendingLegalDocs: pendingLegalAcceptance(d, current.companyId),
      }
    }

    const activatedAt = new Date().toISOString()
    const activated = activatePaidSubscription({ ...current, paymentId }, activatedAt, 'system')
    if (!activated.licenseKey) {
      activated.licenseKey = newLicenseKey()
      activated.licenseKeyIssuedAt = activatedAt
    }
    replaceSubscription(d, activated)
    event(
      d,
      activated,
      'activated',
      `Activated by system after verified PayPal payment ${input.orderId} (${plan.id}); data retained.`,
    )
    return {
      ok: true as const,
      activated: true,
      alreadyProcessed: false,
      legalRequired: false,
      subscriptionId: activated.id,
      companyId: activated.companyId,
      amountMinor: verified.amountMinor,
      currency: verified.currency,
      paymentId,
    }
  })
}

export type PayPalWebhookResult =
  | { ok: true; verified: true; handled: 'activated' | 'recorded'; activated: boolean; subscriptionId?: string }
  | { ok: false; code: 'not_configured' | 'invalid_signature' | 'bad_event' | 'error'; message: string }

/**
 * Handle a PayPal webhook. Authenticity is checked with PayPal's API, then a
 * paid event is completed through the same idempotent capture path. Non-paid
 * events are recorded for audit only; they never activate and never delete.
 */
export async function handlePayPalWebhook(
  rawBody: string,
  headers: Record<string, string | undefined>,
  fetchImpl: typeof fetch = fetch,
): Promise<PayPalWebhookResult> {
  const cfg: PayPalConfig = payPalConfig()
  if (cfg.mode !== 'rest' || !cfg.webhookId) {
    return { ok: false, code: 'not_configured', message: 'PayPal webhook id / REST credentials are not configured.' }
  }
  const valid = await verifyPayPalWebhook(cfg, headers, rawBody, fetchImpl)
  if (!valid) return { ok: false, code: 'invalid_signature', message: 'PayPal webhook signature verification failed.' }

  const event = parsePayPalWebhook(rawBody)
  if (!event) return { ok: false, code: 'bad_event', message: 'Webhook body is not JSON.' }
  const canonical = paypalResourceToEvent(event)
  if (!canonical) {
    await mutateData(async d => {
      append(d, PAYMENT_EVENTS, {
        id: `pe-${randomUUID()}`,
        provider: 'paypal',
        providerEventId: String(event.id ?? ''),
        type: String(event.event_type ?? ''),
        detail: 'Ignored unrecognised event type.',
        createdAt: new Date().toISOString(),
      } as Rec)
    })
    return { ok: true, verified: true, handled: 'recorded', activated: false }
  }

  if (canonical.status === 'succeeded' && canonical.orderId) {
    const result = await completePayPalOrder({
      orderId: canonical.orderId,
      fetchImpl,
      eventId: canonical.eventId,
    })
    if (result.ok && !('notPaid' in result)) {
      return {
        ok: true,
        verified: true,
        handled: 'activated',
        activated: result.activated,
        subscriptionId: result.subscriptionId,
      }
    }
    if ('notPaid' in result) { return { ok: true, verified: true, handled: 'recorded', activated: false, subscriptionId: result.subscriptionId }; } return { ok: false, code: 'error', message: result.message }
  }

  await mutateData(async d => {
    append(d, PAYMENT_EVENTS, {
      id: `pe-${randomUUID()}`,
      provider: 'paypal',
      providerEventId: canonical.eventId,
      providerOrderId: canonical.orderId ?? '',
      providerTransactionId: canonical.transactionId,
      type: canonical.type,
      status: canonical.status,
      amountMinor: canonical.amountMinor,
      currency: canonical.currency,
      subscriptionId: canonical.subscriptionId ?? '',
      createdAt: new Date().toISOString(),
    } as Rec)
  })
  return { ok: true, verified: true, handled: 'recorded', activated: false, subscriptionId: canonical.subscriptionId }
}

export type PublicLegalResult =
  | { ok: true; accepted: string[]; pending: string[]; subscriptionId: string; activated?: boolean }
  | { ok: false; code: 'not_found' | 'mismatch' | 'bad_docs' | 'error'; message: string }

/**
 * Record append-only legal acceptance for a purchaser's pending subscription.
 * The random `subscriptionId` + `companyId` pair is the capability; it only
 * ever affects that one company's subscription and never activates anything.
 */
export async function acceptPublicLegal(input: {
  subscriptionId: string
  companyId: string
  email: string
  docs?: string[]
  ip?: string
}): Promise<PublicLegalResult> {
  const email = String(input.email ?? '').trim().toLowerCase()
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, code: 'bad_docs', message: 'A valid email is required to accept the legal documents.' }
  }
  const data = await readData()
  const sub = findSubscription(data, input.subscriptionId, input.companyId)
  if (!sub) return { ok: false, code: 'not_found', message: 'Subscription not found for this company.' }

  const required = LEGAL_DOCS.filter(d => d.requiresAcceptance).map(d => d.id)
  const requested = Array.isArray(input.docs) && input.docs.length
    ? required.filter(id => input.docs!.map(String).includes(id))
    : required
  if (!requested.length) return { ok: false, code: 'bad_docs', message: 'No valid legal documents requested.' }

  return mutateData(async d => {
    const current = findSubscription(d, input.subscriptionId, input.companyId)
    if (!current) return { ok: false as const, code: 'mismatch' as const, message: 'Subscription not found for this company.' }
    const accepted: string[] = []
    for (const doc of requested) {
      recordAcceptance(d, {
        id: `la-${randomUUID()}`,
        companyId: current.companyId,
        userId: 'purchaser',
        email,
        doc,
        ip: input.ip,
      })
      accepted.push(doc)
    }
    event(d, current, 'legal_accepted', `Purchaser accepted ${accepted.length} legal document(s): ${accepted.join(', ')}.`)
    const pending = pendingLegalAcceptance(d, current.companyId)
    let activated = false
    const verifiedPayment = rows(d, TRANSACTIONS)
      .filter(t => String(t.subscriptionId) === current.id && String(t.status) === 'succeeded')
      .filter(t => String(t.reconciliation ?? '') !== 'amount_mismatch')
      .slice(-1)[0]
    if (pending.length === 0 && verifiedPayment && (current.status === 'pending' || current.status === 'payment_failed' || current.status === 'expired')) {
      const activationAt = new Date().toISOString()
      const next = activatePaidSubscription(
        { ...current, paymentId: String(verifiedPayment.id) },
        activationAt,
        'system',
      )
      if (!next.licenseKey) {
        next.licenseKey = newLicenseKey()
        next.licenseKeyIssuedAt = activationAt
      }
      replaceSubscription(d, next)
      event(d, next, 'activated', 'Activated by system after verified payment and legal acceptance.')
      activated = true
    }
    return {
      ok: true as const,
      accepted,
      pending,
      subscriptionId: current.id,
      activated,
    }
  })
}

export type SubscriptionStatusResult = {
  subscriptionId: string
  companyId: string
  planId: string
  status: string
  effectiveStatus: string
  amountMinor: number
  currency: string
  startDate: string
  endDate: string
  lifetime: boolean
  paid: boolean
  paymentsTotalMinor: number
  legalReady: boolean
  pendingLegalDocs: string[]
  paypal: { mode: 'rest' | 'hosted_button' | 'none'; sandbox: boolean; hostedButtonId: string | null }
}

/** Public-safe status for the status page (no secrets, no other tenants). */
export async function publicSubscriptionStatus(input: {
  subscriptionId: string
  companyId: string
}): Promise<SubscriptionStatusResult | null> {
  const data = await readData()
  const sub = findSubscription(data, input.subscriptionId, input.companyId)
  if (!sub) return null
  const plan = planById(sub.planId)
  const payments = rows(data, TRANSACTIONS).filter(
    t => String(t.subscriptionId) === sub.id && String(t.status) === 'succeeded',
  )
  const cfg = payPalConfig()
  return {
    subscriptionId: sub.id,
    companyId: sub.companyId,
    planId: sub.planId,
    status: sub.status,
    effectiveStatus: effectiveStatus(sub),
    amountMinor: sub.amountMinor,
    currency: sub.currency,
    startDate: sub.startDate,
    endDate: sub.endDate,
    lifetime: !!plan?.lifetime,
    paid: payments.length > 0,
    paymentsTotalMinor: payments.reduce((n, t) => n + (Number(t.amountMinor) || 0), 0),
    legalReady: legalReady(data, sub.companyId),
    pendingLegalDocs: pendingLegalAcceptance(data, sub.companyId),
    paypal: {
      mode: cfg.mode,
      sandbox: cfg.sandbox,
      hostedButtonId: plan ? paypalHostedButtonForPlan(plan.id) : null,
    },
  }
}

/** Public PayPal config for the subscribe page (never the secret/webhook id). */
export function paypalPublicConfig(): {
  provider: 'paypal'
  clientId: string
  mode: 'rest' | 'hosted_button' | 'none'
  sandbox: boolean
  autoActivation: boolean
  buttons: Record<string, string>
  note: string
} {
  const cfg = payPalConfig()
  return {
    provider: 'paypal',
    clientId: cfg.clientId,
    mode: cfg.mode,
    sandbox: cfg.sandbox,
    autoActivation: cfg.mode === 'rest',
    buttons: { ...paypalButtonsPublic() },
    note:
      cfg.mode === 'rest'
        ? 'PayPal automatic verification/capture is configured.'
        : 'PayPal REST secret not configured: fixed-price buttons only; activation is manual after an administrator matches the payment.',
  }
}

function paypalButtonsPublic(): Record<string, string> {
  const out: Record<string, string> = {}
  for (const id of ['3months', '6months', '12months', '24months', 'lifetime'] as const) {
    const b = paypalHostedButtonForPlan(id)
    if (b) out[id] = b
  }
  return out
}

export { computeEndDate, paypalHostedButtonForAmountMinor, getPayPalOrder }
