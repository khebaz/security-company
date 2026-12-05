/**
 * PayPal adapter (real REST integration; hosted-button fallback).
 *
 * ## Two checkout modes
 * 1. **`rest` (automatic, money-safe):** server creates a PayPal Orders v2
 *    order with `custom_id = subscriptionId` and the exact server-derived
 *    amount, then sends the buyer to PayPal's `approve`/`payer-action` link.
 *    On return/webhook the server captures and re-fetches the order, checks
 *    `status=COMPLETED`, `custom_id`, amount and currency, then activates.
 *    Requires `PAYPAL_CLIENT_ID` + `PAYPAL_CLIENT_SECRET`.
 * 2. **`hosted_button` (fixed-price links):** the five PayPal hosted buttons
 *    supplied by the owner. These are fixed-price links and do **not** carry a
 *    `custom_id`, so a payment cannot be automatically tied to one
 *    subscription. They are accepted for payment, but activation stays manual
 *    until an administrator matches the payment to a subscription.
 *
 * ## Safety
 * - No card data ever touches this server (PayPal-hosted checkout; no PCI).
 * - Amounts are integer minor units in code; converted to decimal strings only
 *   at the PayPal API boundary (never floating point arithmetic).
 * - Webhook authenticity uses PayPal's `verify-webhook-signature` API (needs
 *   the webhook id + REST credentials). An HMAC shared secret does **not**
 *   apply to PayPal. Nothing activates without a verified server re-fetch.
 * - Secrets are read from non-public env vars only (never `NEXT_PUBLIC_*`).
 *
 * `PAYPAL_CLIENT_ID` in the browser is PayPal's public SDK client id, not a
 * secret. `PAYPAL_CLIENT_SECRET` is server-only.
 */

import {
  NOT_IMPLEMENTED,
  type CreateCheckoutInput,
  type CreateCheckoutResult,
  type PaymentProvider,
  type PaymentStatus,
  type VerifiedPaymentEvent,
  paymentProviderConfig,
  type PaymentProviderConfig,
} from './payment.ts'

export const PAYPAL_NAME = 'paypal' as const

/**
 * Public PayPal SDK client id (safe to ship to browsers; it is not a secret).
 * Overridable with `PAYMENT_PAYPAL_CLIENT_ID` / `PAYPAL_CLIENT_ID`.
 */
export const DEFAULT_PAYPAL_PUBLIC_CLIENT_ID =
  'BAAZKoDSdYxgGcEqTAAni2jchK5MhMJctI2HHdzXuZf7VkcqhpmDR1VeSsSLqaeKN0qHgcP0knEhtOU7yY'

/** Confirmed hosted button ids (owner-provided, 2026-12). */
export const PAYPAL_HOSTED_BUTTONS: Record<string, string> = {
  // IDs confirmed against the owner's PayPal Payment Links list (2026-12-05).
  '3months': '8XQXCWEJUY2L2', // $105 / 3 Months
  '6months': '6LA7N4L2N83CY', // $210 / 6 Months
  '12months': '8FW4QJVRK838E', // $420 / 12 Months
  '24months': 'DHAX4UAWBA3ZE', // $840 / 24 Months
  lifetime: 'FRVTDV5QRWTJY', // $1,000 / Life Time (one-off)
}

/** Price each hosted button is configured for (integer minor units). */
export const PAYPAL_HOSTED_BUTTON_PRICES_MINOR: Record<string, number> = {
  '3months': 10500,
  '6months': 21000,
  '12months': 42000,
  '24months': 84000,
  lifetime: 100000,
}

const BUTTON_BY_AMOUNT: Record<number, { planId: string; buttonId: string }> = Object.fromEntries(
  Object.entries(PAYPAL_HOSTED_BUTTONS).map(([planId, buttonId]) => [
    PAYPAL_HOSTED_BUTTON_PRICES_MINOR[planId],
    { planId, buttonId },
  ]),
)

const BUTTON_TO_PLAN: Record<string, string> = Object.fromEntries(
  Object.entries(PAYPAL_HOSTED_BUTTONS).map(([planId, buttonId]) => [buttonId, planId]),
)

export function paypalHostedButtonForPlan(planId: string): string | null {
  return PAYPAL_HOSTED_BUTTONS[planId] ?? null
}

export function paypalPlanForHostedButton(buttonId: string): string | null {
  return BUTTON_TO_PLAN[buttonId] ?? null
}

export function paypalHostedButtonForAmountMinor(amountMinor: number): { planId: string; buttonId: string } | null {
  return BUTTON_BY_AMOUNT[amountMinor] ?? null
}

export function paypalHostedButtonUrl(buttonId: string): string {
  return `https://www.paypal.com/ncp/payment/${encodeURIComponent(buttonId)}`
}

export type PayPalMode = 'rest' | 'hosted_button' | 'none'
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export type PayPalConfig = {
  name: typeof PAYPAL_NAME
  sandbox: boolean
  /** public SDK client id (not a secret). */
  clientId: string
  /** server-only REST secret; required for automatic verification/activation. */
  clientSecret: string
  /** PayPal webhook id from the dashboard; required for webhook verification. */
  webhookId: string
  apiBase: string
  returnUrl: string
  cancelUrl: string
  subscriptionCurrency: string
  mode: PayPalMode
}

function envStr(e: NodeJS.ProcessEnv, ...keys: string[]): string {
  for (const k of keys) {
    const v = (e[k] ?? '').trim()
    if (v) return v
  }
  return ''
}

function stripSlash(v: string): string {
  return v.replace(/\/+$/, '')
}

export function payPalConfig(
  e: NodeJS.ProcessEnv = process.env,
  base: PaymentProviderConfig = paymentProviderConfig(e),
): PayPalConfig {
  const sandbox = base.sandbox
  const clientId = envStr(e, 'PAYMENT_PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_ID') || DEFAULT_PAYPAL_PUBLIC_CLIENT_ID
  const clientSecret = envStr(e, 'PAYMENT_PAYPAL_CLIENT_SECRET', 'PAYPAL_CLIENT_SECRET')
  const webhookId = envStr(e, 'PAYMENT_PAYPAL_WEBHOOK_ID', 'PAYPAL_WEBHOOK_ID')
  const apiBase = stripSlash(
    envStr(e, 'PAYMENT_PAYPAL_API_BASE', 'PAYPAL_API_BASE') ||
      (sandbox ? 'https://api-m.sandbox.paypal.com' : 'https://api-m.paypal.com'),
  )
  const appUrl = stripSlash(envStr(e, 'APP_URL', 'NEXT_PUBLIC_APP_URL'))
  const returnUrl = envStr(e, 'PAYMENT_PAYPAL_RETURN_URL', 'PAYPAL_RETURN_URL') || `${appUrl}/api/payments/paypal/return`
  const cancelUrl = envStr(e, 'PAYMENT_PAYPAL_CANCEL_URL', 'PAYPAL_CANCEL_URL') || `${appUrl}/subscribe/status?state=cancelled`
  const mode: PayPalMode = clientId && clientSecret ? 'rest' : clientId ? 'hosted_button' : 'none'
  return {
    name: PAYPAL_NAME,
    sandbox,
    clientId,
    clientSecret,
    webhookId,
    apiBase,
    returnUrl,
    cancelUrl,
    subscriptionCurrency: base.subscriptionCurrency,
    mode,
  }
}

// ---------- money conversion (integer minor units <-> PayPal decimal string) ----------

/** `"29.00"` → `2900`; `"500"` → `50000`; malformed/negative → null. */
export function paypalAmountToMinor(value: unknown): number | null {
  const s = String(value ?? '').trim()
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(s)
  if (!m) return null
  const whole = Number(m[1])
  const frac = Number((m[2] ?? '').padEnd(2, '0'))
  if (!Number.isSafeInteger(whole)) return null
  const minor = whole * 100 + frac
  return Number.isSafeInteger(minor) ? minor : null
}

/** `2900` → `"29.00"`; throws on non-integer/negative. */
export function minorToPaypalAmount(minor: number): string {
  if (!Number.isInteger(minor) || minor < 0) {
    throw new Error('amountMinor must be a non-negative integer in minor units')
  }
  return `${Math.floor(minor / 100)}.${String(minor % 100).padStart(2, '0')}`
}

// ---------- low-level REST ----------

export class PayPalError extends Error {
  status: number
  code: string
  constructor(message: string, status = 0, code = '') {
    super(message)
    this.name = 'PayPalError'
    this.status = status
    this.code = code
  }
}

async function readBody(res: Response): Promise<unknown> {
  const text = await res.text().catch(() => '')
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

function errorFrom(res: Response, body: unknown): PayPalError {
  const b = body as Record<string, unknown> | null
  const name = String(b?.name ?? b?.error ?? '')
  const message = String(b?.message ?? b?.error_description ?? res.statusText ?? 'PayPal request failed')
  return new PayPalError(message || 'PayPal request failed', res.status, name)
}

export async function getPayPalAccessToken(cfg: PayPalConfig, fetchImpl: FetchLike = fetch): Promise<string> {
  if (!cfg.clientId || !cfg.clientSecret) throw new PayPalError('PayPal REST credentials are not configured', 0, 'NOT_CONFIGURED')
  const res = await fetchImpl(`${cfg.apiBase}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: 'grant_type=client_credentials',
    cache: 'no-store',
  })
  const body = await readBody(res)
  if (!res.ok) throw errorFrom(res, body)
  const token = String((body as Record<string, unknown> | null)?.access_token ?? '')
  if (!token) throw new PayPalError('PayPal did not return an access token', 0, 'NO_TOKEN')
  return token
}

async function paypalRequest(
  cfg: PayPalConfig,
  path: string,
  init: RequestInit,
  fetchImpl: FetchLike,
): Promise<{ res: Response; body: unknown }> {
  const token = await getPayPalAccessToken(cfg, fetchImpl)
  const res = await fetchImpl(`${cfg.apiBase}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    },
    cache: 'no-store',
  })
  const body = await readBody(res)
  return { res, body }
}

function truncate(v: string, max: number): string {
  return v.length > max ? v.slice(0, max) : v
}

export type PayPalCreateOrderInput = {
  subscriptionId: string
  companyId: string
  amountMinor: number
  currency: string
  description?: string
  /** Overrides `cfg.returnUrl` (used to carry the subscription capability back). */
  returnUrl?: string
}

export type PayPalOrder = {
  id: string
  status?: string
  purchase_units?: Array<{
    reference_id?: string
    custom_id?: string
    invoice_id?: string
    description?: string
    amount?: { currency_code?: string; value?: string }
    payments?: { captures?: Array<{ id?: string; status?: string; amount?: { currency_code?: string; value?: string } }> }
  }>
  links?: Array<{ href?: string; rel?: string; method?: string }>
}

/** Server-created PayPal order (exact amount + `custom_id = subscriptionId`). */
export async function createPayPalOrder(
  cfg: PayPalConfig,
  input: PayPalCreateOrderInput,
  fetchImpl: FetchLike = fetch,
): Promise<{ orderId: string; approveUrl: string; status: string }> {
  if (cfg.mode !== 'rest') throw new PayPalError('PayPal REST credentials are not configured', 0, 'NOT_CONFIGURED')
  const currency = String(input.currency ?? '').toUpperCase()
  if (!currency) throw new PayPalError('currency required', 0, 'BAD_INPUT')
  const payload = {
    intent: 'CAPTURE',
    purchase_units: [
      {
        reference_id: truncate(input.subscriptionId, 60),
        custom_id: truncate(input.subscriptionId, 127),
        invoice_id: truncate(input.subscriptionId.replace(/[^A-Za-z0-9-]/g, ''), 127),
        description: truncate(input.description ?? 'Security Services Management Suite', 127),
        amount: {
          currency_code: currency,
          value: minorToPaypalAmount(input.amountMinor),
        },
      },
    ],
    application_context: {
      brand_name: 'Security Services Management Suite',
      landing_page: 'LOGIN',
      shipping_preference: 'NO_SHIPPING',
      user_action: 'PAY_NOW',
      ...(cfg.returnUrl ? { return_url: input.returnUrl || cfg.returnUrl } : {}),
      ...(cfg.cancelUrl ? { cancel_url: cfg.cancelUrl } : {}),
    },
  }
  const { res, body } = await paypalRequest(
    cfg,
    '/v2/checkout/orders',
    {
      method: 'POST',
      body: JSON.stringify(payload),
      headers: { 'PayPal-Request-Id': truncate(`checkout-${input.subscriptionId}`, 100) },
    },
    fetchImpl,
  )
  if (!res.ok) throw errorFrom(res, body)
  const order = body as PayPalOrder
  const links = Array.isArray(order?.links) ? order.links : []
  const approve = links.find(l => l.rel === 'payer-action') || links.find(l => l.rel === 'approve')
  if (!order?.id || !approve?.href) {
    throw new PayPalError('PayPal order did not return an approval link', 0, 'NO_APPROVE_LINK')
  }
  return { orderId: order.id, approveUrl: approve.href, status: String(order.status ?? 'CREATED') }
}

export async function getPayPalOrder(
  cfg: PayPalConfig,
  orderId: string,
  fetchImpl: FetchLike = fetch,
): Promise<PayPalOrder> {
  const { res, body } = await paypalRequest(cfg, `/v2/checkout/orders/${encodeURIComponent(orderId)}`, { method: 'GET' }, fetchImpl)
  if (!res.ok) throw errorFrom(res, body)
  return body as PayPalOrder
}

/**
 * Capture an approved order. Idempotent: if PayPal says the order is already
 * captured (`422 ORDER_ALREADY_CAPTURED`), the completed order is returned.
 */
export async function capturePayPalOrder(
  cfg: PayPalConfig,
  orderId: string,
  fetchImpl: FetchLike = fetch,
): Promise<PayPalOrder> {
  const { res, body } = await paypalRequest(
    cfg,
    `/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`,
    {
      method: 'POST',
      body: '{}',
      headers: { 'PayPal-Request-Id': truncate(`capture-${orderId}`, 100) },
    },
    fetchImpl,
  )
  if (res.ok) return body as PayPalOrder
  // Already captured / already completed -> fetch authoritative state.
  if (res.status === 422 || res.status === 409) {
    const order = await getPayPalOrder(cfg, orderId, fetchImpl)
    if (String(order.status ?? '').toUpperCase() === 'COMPLETED') return order
  }
  throw errorFrom(res, body)
}

/** PayPal webhook signature verification (real API call; not HMAC). */
export async function verifyPayPalWebhook(
  cfg: PayPalConfig,
  headers: Record<string, string | undefined>,
  rawBody: string,
  fetchImpl: FetchLike = fetch,
): Promise<boolean> {
  if (cfg.mode !== 'rest' || !cfg.webhookId) return false
  const h = (name: string) => String(headers[name] ?? headers[name.toLowerCase()] ?? '').trim()
  const transmissionId = h('paypal-transmission-id')
  const transmissionTime = h('paypal-transmission-time')
  const transmissionSig = h('paypal-transmission-sig')
  const certUrl = h('paypal-cert-url')
  const authAlgo = h('paypal-auth-algo')
  if (!transmissionId || !transmissionTime || !transmissionSig || !certUrl || !authAlgo) return false

  let event: unknown
  try {
    event = JSON.parse(rawBody)
  } catch {
    return false
  }
  const { res, body } = await paypalRequest(
    cfg,
    '/v1/notifications/verify-webhook-signature',
    {
      method: 'POST',
      body: JSON.stringify({
        auth_algo: authAlgo,
        cert_url: certUrl,
        transmission_id: transmissionId,
        transmission_sig: transmissionSig,
        transmission_time: transmissionTime,
        webhook_id: cfg.webhookId,
        webhook_event: event,
      }),
    },
    fetchImpl,
  )
  if (!res.ok) return false
  return String((body as Record<string, unknown> | null)?.verification_status ?? '').toUpperCase() === 'SUCCESS'
}

// ---------- canonical mapping ----------

export type PayPalWebhookEvent = {
  id?: string
  event_type?: string
  resource_type?: string
  resource?: Record<string, unknown>
}

const WEBHOOK_STATUS: Record<string, PaymentStatus> = {
  'PAYMENT.CAPTURE.COMPLETED': 'succeeded',
  'CHECKOUT.ORDER.COMPLETED': 'succeeded',
  'PAYMENT.CAPTURE.PENDING': 'pending',
  'CHECKOUT.ORDER.APPROVED': 'pending',
  'PAYMENT.CAPTURE.DENIED': 'failed',
  'PAYMENT.CAPTURE.DECLINED': 'failed',
  'PAYMENT.CAPTURE.REFUNDED': 'refunded',
  'PAYMENT.CAPTURE.REVERSED': 'reversed',
  'PAYMENT.CAPTURE.CHARGEBACK': 'chargeback',
}

export function paypalWebhookStatus(eventType: string): PaymentStatus | null {
  return WEBHOOK_STATUS[String(eventType ?? '').toUpperCase()] ?? null
}

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' ? (v as Record<string, unknown>) : {}
}

function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : []
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : ''
}

/** Map a raw PayPal event resource to our canonical event (amount may be null if malformed). */
export function paypalResourceToEvent(event: PayPalWebhookEvent): VerifiedPaymentEvent | null {
  const type = String(event?.event_type ?? '').toUpperCase()
  const status = paypalWebhookStatus(type)
  if (!status) return null
  const resource = asRecord(event.resource)
  const purchaseUnits = asArray(resource.purchase_units).map(asRecord)
  const pu = purchaseUnits[0] ?? {}
  const captures = asArray(asRecord(pu.payments).captures).map(asRecord)
  const capture = captures[0] ?? {}
  const supplementary = asRecord(resource.supplementary_data)
  const related = asRecord(supplementary.related_ids)

  const amount = asRecord(capture.amount ?? resource.amount ?? pu.amount)
  const amountMinor = paypalAmountToMinor(amount.value)
  if (amountMinor == null) return null

  const orderId = str(related.order_id) || (type.startsWith('CHECKOUT.') ? str(resource.id) : '')
  const captureId = str(capture.id) || (type.startsWith('PAYMENT.') ? str(resource.id) : '')
  const subscriptionId = str(resource.custom_id) || str(pu.custom_id) || str(pu.reference_id)

  return {
    eventId: String(event.id ?? ''),
    type,
    transactionId: orderId || captureId || str(resource.id),
    amountMinor,
    currency: String(amount.currency_code ?? '').toUpperCase(),
    status,
    subscriptionId: subscriptionId || undefined,
    orderId: orderId || undefined,
    captureId: captureId || undefined,
    raw: event,
  }
}

/** Map a fetched/captured order to our canonical succeeded event. */
export function paypalOrderToEvent(order: PayPalOrder, eventId = ''): VerifiedPaymentEvent | null {
  const pu = Array.isArray(order?.purchase_units) ? order.purchase_units[0] : undefined
  if (!pu) return null
  const captures = Array.isArray(pu.payments?.captures) ? pu.payments?.captures ?? [] : []
  const capture = captures[0]
  const amount = capture?.amount ?? pu.amount
  const amountMinor = paypalAmountToMinor(amount?.value)
  if (amountMinor == null) return null
  const completed = String(order.status ?? '').toUpperCase() === 'COMPLETED'
  return {
    eventId: eventId || `order:${order.id}`,
    type: completed ? 'CHECKOUT.ORDER.COMPLETED' : 'CHECKOUT.ORDER.APPROVED',
    transactionId: order.id,
    amountMinor,
    currency: String(amount?.currency_code ?? '').toUpperCase(),
    status: completed ? 'succeeded' : 'pending',
    subscriptionId: pu.custom_id || pu.reference_id || undefined,
    orderId: order.id,
    captureId: capture?.id,
    raw: order,
  }
}

/** Parse a raw webhook body; null if not JSON. */
export function parsePayPalWebhook(rawBody: string): PayPalWebhookEvent | null {
  try {
    const parsed = JSON.parse(rawBody) as unknown
    const r = asRecord(parsed)
    if (!r || typeof r !== 'object') return null
    return parsed as PayPalWebhookEvent
  } catch {
    return null
  }
}

// ---------- PaymentProvider implementation ----------

export function paypalProvider(cfg: PayPalConfig = payPalConfig(), fetchImpl: FetchLike = fetch): PaymentProvider {
  return {
    name: PAYPAL_NAME,
    sandbox: cfg.sandbox,
    async createCheckout(input: CreateCheckoutInput): Promise<CreateCheckoutResult> {
      if (!Number.isInteger(input.amountMinor) || input.amountMinor < 0) {
        return { status: NOT_IMPLEMENTED, reason: 'amountMinor must be a non-negative integer in minor units' }
      }
      const currency = String(input.currency ?? '').toUpperCase()
      if (!currency) return { status: NOT_IMPLEMENTED, reason: 'currency required' }
      try {
        if (cfg.mode === 'rest') {
          const order = await createPayPalOrder(
            cfg,
            {
              subscriptionId: input.subscriptionId,
              companyId: input.companyId,
              amountMinor: input.amountMinor,
              currency,
            },
            fetchImpl,
          )
          return {
            status: 'ok',
            checkoutUrl: order.approveUrl,
            checkoutSessionId: order.orderId,
            mode: 'rest_order',
            autoActivation: true,
          }
        }
        const hosted = paypalHostedButtonForAmountMinor(input.amountMinor)
        if (!hosted) {
          return {
            status: NOT_IMPLEMENTED,
            reason: 'PayPal hosted button price not configured for this amount; REST credentials required.',
          }
        }
        return {
          status: 'ok',
          checkoutUrl: paypalHostedButtonUrl(hosted.buttonId),
          checkoutSessionId: `hosted-${hosted.buttonId}`,
          mode: 'hosted_button',
          hostedButtonId: hosted.buttonId,
          reference: input.subscriptionId,
          autoActivation: false,
        }
      } catch (err) {
        return { status: NOT_IMPLEMENTED, reason: err instanceof Error ? err.message : 'PayPal checkout failed' }
      }
    },

    async verifyWebhook(rawBody: string, headers: Record<string, string | undefined>): Promise<VerifiedPaymentEvent | null> {
      if (cfg.mode !== 'rest') return null
      const ok = await verifyPayPalWebhook(cfg, headers, rawBody, fetchImpl)
      if (!ok) return null
      const event = parsePayPalWebhook(rawBody)
      if (!event) return null
      const canonical = paypalResourceToEvent(event)
      if (!canonical) return null
      // For a completed payment, re-fetch the order from PayPal and use the
      // authoritative amount/status. Never trust webhook body for money.
      if (canonical.status === 'succeeded' && canonical.orderId) {
        try {
          const order = await getPayPalOrder(cfg, canonical.orderId, fetchImpl)
          const verified = paypalOrderToEvent({ ...order, id: order.id || canonical.orderId }, canonical.eventId)
          if (verified) {
            if (!verified.subscriptionId) verified.subscriptionId = canonical.subscriptionId
            return verified
          }
        } catch {
          return null
        }
      }
      return canonical
    },

    async retrieveTransaction(transactionId: string): Promise<VerifiedPaymentEvent | null> {
      if (cfg.mode !== 'rest' || !transactionId) return null
      try {
        const order = await getPayPalOrder(cfg, transactionId, fetchImpl)
        const event = paypalOrderToEvent(order)
        return event && event.status === 'succeeded' ? event : null
      } catch {
        return null
      }
    },

    async refund(transactionId: string): Promise<{ status: typeof NOT_IMPLEMENTED } | { status: 'ok' }> {
      if (cfg.mode !== 'rest' || !transactionId) return { status: NOT_IMPLEMENTED }
      try {
        const { res } = await paypalRequest(
          cfg,
          `/v2/payments/captures/${encodeURIComponent(transactionId)}/refund`,
          {
            method: 'POST',
            body: '{}',
            headers: { 'PayPal-Request-Id': truncate(`refund-${transactionId}`, 100) },
          },
          fetchImpl,
        )
        return res.ok ? { status: 'ok' } : { status: NOT_IMPLEMENTED }
      } catch {
        return { status: NOT_IMPLEMENTED }
      }
    },
  }
}

export const paypalStatus = (): PaymentStatus => 'pending'
export { NOT_IMPLEMENTED }
