/**
 * Phase 4 scaffolding — PAYMENT PROVIDER abstraction (no provider chosen; NOT implemented).
 *
 * Honest scope: types + `PaymentProvider` interface + `none`/`manual` providers
 * + env config + HMAC-SHA256 webhook signature verification + tax +
 * manual-channel records. NO real payment provider, NO PCI, NO card storage,
 * NO subscription activation, NO customer self-activation, NO real charging.
 * Every online method is a `notImplemented` placeholder for a later adapter.
 * Subscription money uses INTEGER MINOR UNITS; subscription currency USD;
 * payout/settlement currency separate. Sandbox + production are separate.
 */

import { createHmac, timingSafeEqual } from 'node:crypto'

export const NOT_IMPLEMENTED = 'not_implemented' as const

/** Chosen provider NAME; `none` = no online provider yet; `manual` = manual verification only; `dpo-pay` = DPO Pay by Network (scaffold; not implemented without `CompanyToken`). */
export type PaymentProviderName = 'none' | 'manual' | 'dpo-pay' | 'paypal' | 'stripe' | 'unknown' | string
export const DEFAULT_PAYMENT_PROVIDER: PaymentProviderName = 'none'

/** Subscription billing currency (Phase 3). */
export const SUBSCRIPTION_CURRENCY = 'USD'
/** Separate from subscription billing + company payroll. */
export const DEFAULT_PAYOUT_CURRENCY = 'USD'

/** Manual channels (no online gateway required). */
export type ManualChannel = 'bank-transfer' | 'mobile-money' | 'manual-bank' | 'manual-mobile-money'
export const MANUAL_CHANNELS: ManualChannel[] = ['bank-transfer', 'mobile-money', 'manual-bank', 'manual-mobile-money']
export const DEFAULT_MANUAL_CHANNELS: ManualChannel[] = ['bank-transfer', 'mobile-money']

export type PaymentProviderConfig = {
  /** `PAYMENT_PROVIDER` / `PAYMENT_PROVIDER_NAME`. */
  name: PaymentProviderName
  /** `PAYMENT_SANDBOX`. sandbox keys + test mode; never production secrets in staging. */
  sandbox: boolean
  /** `PAYMENT_WEBHOOK_SECRET`; HMAC-SHA256; no secret -> reject. */
  webhookSecret: string
  /** provider secret key (`PAYMENT_SECRET_KEY`); NOT a `NEXT_PUBLIC_*`. */
  secretKey: string
  /** provider publishable key (`PAYMENT_PUBLISHABLE_KEY`); non-sensitive only. */
  publishableKey: string
  /** separate webhook signing secret name in env `PAYMENT_WEBHOOK_SIGNING_SECRET`. */
  webhookSigningSecret: string
  /** `PAYMENT_CURRENCY`. subscription currency. */
  subscriptionCurrency: string
  /** `PAYOUT_CURRENCY`. */
  payoutCurrency: string
  /** `PAYMENT_SETTLEMENT_CURRENCY`. */
  settlementCurrency: string
  /** `PAYOUT_BANK_NAME`,`PAYOUT_BANK_ACCOUNT`,`PAYOUT_BANK_ROUTING`. */
  payoutBankName: string; payoutBankAccount: string; payoutBankRouting: string
  /** `PAYOUT_MOBILE_MONEY`. */
  payoutMobileMoney: string
  /** `PAYMENT_MANUAL_INSTRUCTIONS`. */
  manualInstructions: string
  /** `PAYMENT_REFERENCE_PREFIX`. */
  referencePrefix: string
  /** `PAYMENT_MANUAL_CHANNELS`. */
  manualChannels: ManualChannel[]
  /** provider not yet chosen. */
  providerSelected: boolean
}

function envStr(e: NodeJS.ProcessEnv, ...keys: string[]): string {
  for (const k of keys) { const v = (e[k] ?? '').trim(); if (v) return v }
  return ''
}

export function paymentProviderConfig(e: NodeJS.ProcessEnv = process.env): PaymentProviderConfig {
  const name = (envStr(e, 'PAYMENT_PROVIDER', 'PAYMENT_PROVIDER_NAME') || DEFAULT_PAYMENT_PROVIDER).toLowerCase()
  const rawChannels = envStr(e, 'PAYMENT_MANUAL_CHANNELS')
  const manualChannels = rawChannels
    ? rawChannels.split(',').map(s => s.trim()).filter((s): s is ManualChannel => (MANUAL_CHANNELS as string[]).includes(s))
    : [...DEFAULT_MANUAL_CHANNELS]
  return {
    name,
    sandbox: (e.PAYMENT_SANDBOX ?? '').toLowerCase() !== 'false', // default sandbox ON until explicitly disabled
    webhookSecret: envStr(e, 'PAYMENT_WEBHOOK_SECRET'),
    webhookSigningSecret: envStr(e, 'PAYMENT_WEBHOOK_SIGNING_SECRET', 'PAYMENT_WEBHOOK_SECRET'),
    secretKey: envStr(e, 'PAYMENT_SECRET_KEY'),
    publishableKey: envStr(e, 'PAYMENT_PUBLISHABLE_KEY'),
    subscriptionCurrency: (envStr(e, 'PAYMENT_CURRENCY', 'SUBSCRIPTION_CURRENCY') || SUBSCRIPTION_CURRENCY).toUpperCase(),
    payoutCurrency: (envStr(e, 'PAYOUT_CURRENCY') || DEFAULT_PAYOUT_CURRENCY).toUpperCase(),
    settlementCurrency: (envStr(e, 'PAYMENT_SETTLEMENT_CURRENCY', 'PAYOUT_CURRENCY') || DEFAULT_PAYOUT_CURRENCY).toUpperCase(),
    payoutBankName: envStr(e, 'PAYOUT_BANK_NAME'),
    payoutBankAccount: envStr(e, 'PAYOUT_BANK_ACCOUNT'),
    payoutBankRouting: envStr(e, 'PAYOUT_BANK_ROUTING'),
    payoutMobileMoney: envStr(e, 'PAYOUT_MOBILE_MONEY'),
    manualInstructions: envStr(e, 'PAYMENT_MANUAL_INSTRUCTIONS'),
    referencePrefix: envStr(e, 'PAYMENT_REFERENCE_PREFIX', 'PAYMENT_REFERENCE') || 'SUB',
    manualChannels,
    providerSelected: name !== 'none' && name !== 'unknown' && name !== '',
  }
}

export const paymentSandbox = (e: NodeJS.ProcessEnv = process.env): boolean => paymentProviderConfig(e).sandbox

// ---------- webhook signature verification (provider-agnostic HMAC-SHA256) ----------

/**
 * Verify a signed webhook. `signature` may be `sha256=<hex>`, `v1=<hex>`, or raw hex.
 * raw body REQUIRED; no secret -> reject; timing-safe. NO activation here.
 */
export function verifyWebhookSignature(rawBody: string, signature: string | null | undefined, secret: string, scheme: 'sha256' | 'sha1' = 'sha256'): boolean {
  if (!secret) return false
  if (!rawBody) return false
  let sig = String(signature ?? '').trim()
  if (!sig) return false
  sig = sig.replace(/^(sha256|sha1|v1)=/i, '')
  // strip `t=...,v1=...` style
  const v1 = /(?:^|,)v1=([a-f0-9]+)/i.exec(sig)?.[1]
  if (v1) sig = v1
  let provided: Buffer
  try { provided = Buffer.from(sig, 'hex') } catch { return false }
  if (provided.length === 0) return false
  let expected: Buffer
  try { expected = createHmac(scheme, secret).update(rawBody, 'utf8').digest() } catch { return false }
  if (provided.length !== expected.length) return false
  try { return timingSafeEqual(provided, expected) } catch { return false }
}

// ---------- canonical payment event ----------

export type PaymentStatus = 'pending' | 'succeeded' | 'failed' | 'refunded' | 'chargeback' | 'reversed' | 'cancelled'

export type VerifiedPaymentEvent = {
  eventId: string
  type: string
  transactionId: string
  amountMinor: number
  currency: string
  status: PaymentStatus
  subscriptionId?: string
  companyId?: string
  /** Provider order/checkout id (PayPal `order_id`). */
  orderId?: string
  /** Provider capture id (PayPal capture id). */
  captureId?: string
  raw?: unknown
}

export type CreateCheckoutInput = {
  subscriptionId: string; companyId: string; amountMinor: number; currency: string;
  pricingVersion?: string; successUrl?: string; cancelUrl?: string; webhookUrl?: string; metadata?: Record<string, string>
}
export type CreateCheckoutResult =
  | { status: typeof NOT_IMPLEMENTED; reason: string }
  | { status: 'manual'; instructions: string; reference: string; manualChannels: ManualChannel[] }
  | {
      status: 'ok'
      checkoutUrl: string
      checkoutSessionId: string
      /** `rest_order` = server-created order, verified amount/custom id; `hosted_button` = fixed-price link, needs matching. */
      mode?: 'rest_order' | 'hosted_button'
      hostedButtonId?: string
      reference?: string
      /** True only for a server-created order that the server can verify/capture. */
      autoActivation?: boolean
    }

// ---------- provider interface ----------

export interface PaymentProvider {
  name: PaymentProviderName
  readonly sandbox: boolean
  /** NOT IMPLEMENTED for real providers yet; `manual` returns instructions; never activates. */
  createCheckout(input: CreateCheckoutInput): Promise<CreateCheckoutResult>
  /** NOT IMPLEMENTED; verify SIGNED webhook then return canonical event or null. Never activate here. */
  verifyWebhook(rawBody: string, headers: Record<string, string | undefined>): Promise<VerifiedPaymentEvent | null>
  /** NOT IMPLEMENTED; server re-fetch canonical transaction. */
  retrieveTransaction(transactionId: string): Promise<VerifiedPaymentEvent | null>
  /** NOT IMPLEMENTED. */
  refund(transactionId: string, amountMinor?: number): Promise<{ status: typeof NOT_IMPLEMENTED } | { status: 'ok' }>
}

export const noneProvider: PaymentProvider = {
  name: 'none', sandbox: true,
  async createCheckout() { return { status: NOT_IMPLEMENTED, reason: 'No payment provider selected yet.' } },
  async verifyWebhook() { return null },
  async retrieveTransaction() { return null },
  async refund() { return { status: NOT_IMPLEMENTED } },
}

export function manualProvider(cfg: PaymentProviderConfig = paymentProviderConfig()): PaymentProvider {
  const reference = (input?: CreateCheckoutInput) => `${cfg.referencePrefix}-${input?.companyId ?? ''}-${input?.subscriptionId ?? ''}`.replace(/[^A-Za-z0-9-]/g, '')
  return {
    name: 'manual', sandbox: cfg.sandbox,
    async createCheckout(input: CreateCheckoutInput): Promise<CreateCheckoutResult> {
      return { status: 'manual', instructions: cfg.manualInstructions || defaultManualInstructions(cfg, reference(input)), reference: reference(input), manualChannels: cfg.manualChannels }
    },
    async verifyWebhook() { return null }, // manual verification is admin-driven, not a webhook; never auto-activate
    async retrieveTransaction() { return null },
    async refund() { return { status: NOT_IMPLEMENTED } },
  }
}

export function defaultManualInstructions(cfg: PaymentProviderConfig, reference: string): string {
  return [
    'Manual payment (no online gateway). Pay the exact amount in USD.',
    cfg.payoutBankName ? `Bank: ${cfg.payoutBankName}` : 'Bank: (to be provided)',
    cfg.payoutBankAccount ? `Account: ${cfg.payoutBankAccount}` : 'Account: (to be provided)',
    cfg.payoutBankRouting ? `Routing: ${cfg.payoutBankRouting}` : '',
    cfg.payoutMobileMoney ? `Mobile money: ${cfg.payoutMobileMoney}` : '',
    `Reference: ${reference}`,
    'A platform administrator verifies your proof and records the payment. You cannot activate your own subscription.',
  ].filter(Boolean).join('\n')
}

export function selectPaymentProvider(cfg: PaymentProviderConfig = paymentProviderConfig()): PaymentProvider {
  if (cfg.name === 'manual') return manualProvider(cfg)
  if (cfg.name === 'none' || !cfg.providerSelected) return noneProvider
  // Real provider adapters are intentionally NOT implemented yet (placeholder).
  return { ...noneProvider, name: cfg.name, sandbox: cfg.sandbox }
}

// ---------- manual verified payment transaction (no customer activation; no payment taken by this code) ----------

export type PaymentTransaction = {
  id: string; subscriptionId: string; companyId: string
  provider: PaymentProviderName; providerTransactionId: string; providerEventId?: string
  idempotencyKey: string; amountMinor: number; currency: string
  status: PaymentStatus; type: 'subscription' | 'renewal' | 'website-addon' | 'manual' | 'refund'
  pricingVersion?: string; manualVerifiedBy?: string; evidenceReference?: string
  createdAt: string; settledAt?: string
}

/** Validate integer-minor-unit + currency + status BEFORE recording. */
export function assertPaymentValid(p: { amountMinor: number; currency: string; expectedAmountMinor?: number; expectedCurrency?: string }): void {
  if (!Number.isInteger(p.amountMinor) || p.amountMinor < 0) throw new Error('amountMinor must be non-negative integer minor units')
  if (p.expectedCurrency && p.currency.toUpperCase() !== p.expectedCurrency.toUpperCase()) throw new Error('currency mismatch')
  if (p.expectedAmountMinor != null && p.amountMinor !== p.expectedAmountMinor) throw new Error('amount mismatch')
}

/** Idempotency key; duplicate cannot create a second transaction/extension. */
export function paymentIdempotencyKey(provider: string, providerTransactionId: string, eventId?: string): string {
  return `${provider}:${providerTransactionId}:${eventId ?? ''}`.toLowerCase()
}

// ---------- tax (placeholder; not tax advice) ----------

export type TaxConfig = { rateMinor?: number; rateBps?: number; jurisdiction?: string; taxId?: string; scheme?: 'vat' | 'gst' | 'sales' | 'none' }
export function calculateTax(amountMinor: number, tax: TaxConfig = {}): { amountMinor: number; taxMinor: number; totalMinor: number } {
  const rateBps = tax.rateBps ?? (tax.scheme === 'none' ? 0 : 0) // placeholder; configure; NOT auto-tax
  const taxMinor = Math.round((amountMinor * rateBps) / 10_000)
  return { amountMinor, taxMinor, totalMinor: amountMinor + taxMinor }
}

// ---------- canActivateSubscription (server-side; Phase4 NOT wired to customer) ----------

export type ActivationBlockers = { paymentVerified: boolean; legalAccepted: boolean; noCustomerSelfActivation: true }

export function canActivateSubscription(a: { paymentVerified: boolean; legalAccepted: boolean; actor: 'platform_admin' | 'system' | 'customer' }): boolean {
  if (a.actor === 'customer') return false // no customer self-activation
  if (!a.paymentVerified || !a.legalAccepted) return false
  return a.actor === 'platform_admin' || a.actor === 'system'
}
