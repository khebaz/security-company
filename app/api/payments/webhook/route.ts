import { NextResponse } from 'next/server'
import { originCheck } from '@/lib/apiGuard.server'
import { rateLimit, clientKey } from '@/lib/rateLimit'
import { verifyWebhookSignature, paymentProviderConfig, selectPaymentProvider, NOT_IMPLEMENTED } from '@/lib/payment'
import { dpoPayConfig, dpoPayProvider, DPO_OK_XML, DPO_PAY_NAME } from '@/lib/dpoPay'
import { PAYPAL_NAME } from '@/lib/paypal'
import { handlePayPalWebhook } from '@/lib/paymentsService.server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Payment webhook.
 *
 * **PayPal (`paypal`):** authenticity is verified with PayPal's
 * `verify-webhook-signature` API (webhook id + REST secret). A paid event is
 * then captured/re-fetched server-side, amount + currency + `custom_id` are
 * checked against the stored plan, and only then is the subscription
 * activated (idempotently). Non-paid events are recorded for audit only.
 * This endpoint never trusts the request body for money and never deletes data.
 *
 * **DPO Pay (`dpo-pay`):** `pushPayments` XML acknowledged with `OK`; still a
 * scaffold (no `CompanyToken` -> no verification, no activation).
 */
export async function POST(request: Request) {
  const csrf = originCheck(request)
  if (csrf) return new NextResponse(csrf.body, { status: csrf.status })
  if (!rateLimit(clientKey(request, 'payment-webhook'), 300, 60_000)) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
  }

  const cfg = paymentProviderConfig()
  const rawBody = await request.text()
  const headers = Object.fromEntries(request.headers.entries())
  const signature = headers['payment-signature'] || headers['x-payment-signature'] || headers['x-signature'] || headers['stripe-signature'] || null

  // ---------- PayPal (real verification + idempotent activation) ----------
  if (cfg.name === PAYPAL_NAME) {
    const result = await handlePayPalWebhook(rawBody, headers)
    if (result.ok) {
      return NextResponse.json({
        ok: true,
        verified: true,
        handled: result.handled,
        activated: result.activated,
        subscriptionId: result.subscriptionId ?? null,
      })
    }
    if (result.code === 'not_configured') return NextResponse.json({ error: result.message }, { status: 503 })
    if (result.code === 'invalid_signature') return NextResponse.json({ error: result.message }, { status: 401 })
    // A verified event we could not complete (e.g. amount mismatch) is logged but
    // acknowledged so PayPal does not retry forever; nothing was activated.
    return NextResponse.json({ ok: false, verified: true, activated: false, error: result.message }, { status: 200 })
  }

  // ---------- DPO Pay (scaffold) ----------
  if (cfg.name === DPO_PAY_NAME) {
    if (cfg.webhookSecret && signature && !verifyWebhookSignature(rawBody, signature, cfg.webhookSecret)) {
      return NextResponse.json({ error: 'invalid signature' }, { status: 401 })
    }
    const provider = dpoPayProvider(dpoPayConfig(process.env, cfg))
    const event = await provider.verifyWebhook(rawBody, headers)
    return new NextResponse(DPO_OK_XML, {
      status: 200,
      headers: { 'Content-Type': 'application/xml; charset=utf-8', 'X-Payment-Verified': event ? 'true' : 'false', 'X-Activated': 'false' },
    })
  }

  // ---------- generic signed scaffold (no real provider) ----------
  if (!cfg.webhookSecret) return NextResponse.json({ error: 'webhook secret not configured' }, { status: 503 })
  if (!verifyWebhookSignature(rawBody, signature, cfg.webhookSecret)) return NextResponse.json({ error: 'invalid signature' }, { status: 401 })

  if (!cfg.providerSelected || cfg.name === 'none' || cfg.name === 'manual') {
    return NextResponse.json({ ok: false, status: NOT_IMPLEMENTED, message: 'no online payment provider configured; nothing activated' }, { status: 501 })
  }
  const provider = selectPaymentProvider(cfg)
  const event = await provider.verifyWebhook(rawBody, headers)
  return NextResponse.json({ ok: false, status: NOT_IMPLEMENTED, event: event ?? null, message: 'provider adapter not implemented; nothing activated' }, { status: 501 })
}
