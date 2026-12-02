/**
 * Phase 4 — PayPal fallback scaffolding (no adapter; NOT implemented; NOT charging; NOT activating).
 *
 * User may use PayPal if DPO Pay is problematic and will provide a link.
 * `PaymentProviderName='paypal'`; `PAYMENT_PROVIDER=paypal`.
 * `PAYMENT_PAYPAL_LINK` / `PAYPAL_LINK` / `PAYMENT_PAYPAL_CHECKOUT_URL` = provided link.
 *
 * NOT verified against PayPal docs here; NOT a real PayPal adapter; no `Client-Id`/`Secret`; no source; no PCI.
 * PayPal webhook signature verification (PAYPAL-TRANSMISSION-ID/-TIME/-SIG/-CERT-URL/-AUTH-ALGO + PAYPAL-WEBHOOK-ID)
 * is NOT implemented; my HMAC `PAYMENT_WEBHOOK_SECRET` scaffold does NOT apply. `verifyWebhook` → null. No activation.
 */

import { NOT_IMPLEMENTED, type CreateCheckoutInput, type CreateCheckoutResult, type PaymentProvider, type PaymentStatus, type VerifiedPaymentEvent, paymentProviderConfig, type PaymentProviderConfig } from './payment.ts'

export const PAYPAL_NAME = 'paypal' as const

export type PayPalConfig = {
  name: typeof PAYPAL_NAME
  sandbox: boolean
  /** provided link; NOT invented; NOT a paid checkout guarantee. */
  checkoutUrl: string
  /** optional; NOT a real PayPal `Client-Id`; never invented; not `NEXT_PUBLIC_*`. */
  clientId: string
  webhookSecret: string
  paypalWebhookId: string
  subscriptionCurrency: string
}

export function payPalConfig(e: NodeJS.ProcessEnv = process.env, base: PaymentProviderConfig = paymentProviderConfig(e)): PayPalConfig {
  const link = (e.PAYMENT_PAYPAL_LINK ?? e.PAYPAL_LINK ?? e.PAYMENT_PAYPAL_CHECKOUT_URL ?? '').trim()
  return {
    name: PAYPAL_NAME, sandbox: base.sandbox, checkoutUrl: link, clientId: (e.PAYMENT_PAYPAL_CLIENT_ID ?? e.PAYPAL_CLIENT_ID ?? '').trim(),
    webhookSecret: base.webhookSecret, paypalWebhookId: (e.PAYMENT_PAYPAL_WEBHOOK_ID ?? e.PAYPAL_WEBHOOK_ID ?? '').trim(), subscriptionCurrency: base.subscriptionCurrency,
  }
}

export function paypalProvider(cfg: PayPalConfig = payPalConfig()): PaymentProvider {
  return {
    name: PAYPAL_NAME, sandbox: cfg.sandbox,
    async createCheckout(input: CreateCheckoutInput): Promise<CreateCheckoutResult> {
      if (!Number.isInteger(input.amountMinor) || input.amountMinor < 0) return { status: NOT_IMPLEMENTED, reason: 'amountMinor must be non-negative integer minor units' }
      // Only return a provided link; NOT a verified paid checkout; NOT activating; nothing charged.
      if (cfg.checkoutUrl) return { status: 'ok', checkoutUrl: cfg.checkoutUrl, checkoutSessionId: `paypal-${input.subscriptionId || input.companyId || ''}`.replace(/[^A-Za-z0-9-]/g, '') }
      return { status: NOT_IMPLEMENTED, reason: 'PayPal link not provided yet; no adapter; nothing charged; not activated.' }
    },
    async verifyWebhook(): Promise<VerifiedPaymentEvent | null> { return null }, // PayPal signature NOT implemented; no activation
    async retrieveTransaction(): Promise<VerifiedPaymentEvent | null> { return null },
    async refund(): Promise<{ status: typeof NOT_IMPLEMENTED } | { status: 'ok' }> { return { status: NOT_IMPLEMENTED } },
  }
}

export const paypalStatus = (): PaymentStatus => 'pending'
export { NOT_IMPLEMENTED }
