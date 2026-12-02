import { NextResponse } from 'next/server'
import { originCheck } from '@/lib/apiGuard.server'
import { rateLimit, clientKey } from '@/lib/rateLimit'
import { verifyWebhookSignature, paymentProviderConfig, selectPaymentProvider, NOT_IMPLEMENTED } from '@/lib/payment'
import { dpoPayConfig, dpoPayProvider, DPO_OK_XML, DPO_PAY_NAME } from '@/lib/dpoPay'
import { PAYPAL_NAME } from '@/lib/paypal'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Phase 4 payment webhook scaffolding.
 *
 * **DPO Pay (`dpo-pay`):** receives `pushPayments` XML `API3G`. NOT documented
 * as HMAC-signed; we re-verify server-side with `verifyToken` (`CompanyToken` +
 * `TransactionToken`/`CompanyRef`, `Result=000` paid, amount/currency match
 * must be checked by caller). Returns `<API3G><Response>OK</Response></API3G>`
 * HTTP 200. **NO payment provider without `CompanyToken`. NOT charging. NOT
 * activating a subscription. NOT recording real `payment_transactions` yet.**
 *
 * **Generic provider:** optional `PAYMENT_WEBHOOK_SECRET` + HMAC-SHA256
 * signature scaffold; raw body; no-op `notImplemented`. **Never activates.**
 */
export async function POST(request: Request) {
  const csrf = originCheck(request)
  if (csrf) return new NextResponse(csrf.body, { status: csrf.status })
  if (!rateLimit(clientKey(request, 'payment-webhook'), 60, 60_000)) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
  }

  const cfg = paymentProviderConfig()
  const rawBody = await request.text()
  const headers = Object.fromEntries(request.headers.entries())
  const signature = headers['payment-signature'] || headers['x-payment-signature'] || headers['x-signature'] || headers['stripe-signature'] || null

  // ---------- DPO Pay ----------
  if (cfg.name === DPO_PAY_NAME) {
    // Optional shared secret IF DPO is configured to send one; NOT required by docs (verifyToken is the safe check).
    if (cfg.webhookSecret && signature && !verifyWebhookSignature(rawBody, signature, cfg.webhookSecret)) {
      return NextResponse.json({ error: 'invalid signature' }, { status: 401 })
    }
    const provider = dpoPayProvider(dpoPayConfig(process.env, cfg))
    // `verifyWebhook` re-checks with DPO `verifyToken`; returns null if no CompanyToken / not paid / can't verify. NOT activating.
    const event = await provider.verifyWebhook(rawBody, headers)
    // (Phase 4 later would atomically record payment + subscription + audit; NOT now.)
    // DPO requires `OK` to acknowledge pushPayments; HTTP 200. NOT implying paid/activated.
    return new NextResponse(DPO_OK_XML, { status: 200, headers: { 'Content-Type': 'application/xml; charset=utf-8', 'X-Payment-Verified': event ? 'true' : 'false', 'X-Activated': 'false' } })
  }

  // ---------- PayPal fallback (NOT implemented; PayPal signature NOT verified; NOT activating; no charging) ----------
  if (cfg.name === PAYPAL_NAME) {
    // PayPal webhooks use PAYPAL-TRANSMISSION-* + PAYPAL-WEBHOOK-ID; my HMAC scaffold does NOT apply; adapter not implemented.
    return NextResponse.json({ ok: false, status: NOT_IMPLEMENTED, message: 'PayPal webhook not implemented; nothing activated; provided link is checkout only; no charge recorded' }, { status: 501 })
  }

  // ---------- generic signed scaffold (no real provider) ----------
  if (!cfg.webhookSecret) return NextResponse.json({ error: 'webhook secret not configured' }, { status: 503 })
  if (!verifyWebhookSignature(rawBody, signature, cfg.webhookSecret)) return NextResponse.json({ error: 'invalid signature' }, { status: 401 })

  if (!cfg.providerSelected || cfg.name === 'none' || cfg.name === 'manual') {
    return NextResponse.json({ ok: false, status: NOT_IMPLEMENTED, message: 'no online payment provider configured; manual verification is admin-only; nothing activated' }, { status: 501 })
  }
  const provider = selectPaymentProvider(cfg)
  const event = await provider.verifyWebhook(rawBody, headers)
  return NextResponse.json({ ok: false, status: NOT_IMPLEMENTED, event: event ?? null, message: 'provider adapter not implemented; nothing activated' }, { status: 501 })
}
