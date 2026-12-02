import { NextResponse } from 'next/server'
import { originCheck } from '@/lib/apiGuard.server'
import { rateLimit, clientKey } from '@/lib/rateLimit'
import { verifyWebhookSignature, paymentProviderConfig, selectPaymentProvider, NOT_IMPLEMENTED } from '@/lib/payment'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Phase 4 scaffolding webhook. Signed verification ONLY.
 *
 * NOT IMPLEMENTED for any real provider. It NEVER activates a subscription,
 * never records a real payment, never extends anything. Without
 * `PAYMENT_WEBHOOK_SECRET` or a valid signature it rejects. Manual payments
 * are verified by a platform admin separately, not via this webhook.
 */
export async function POST(request: Request) {
  const csrf = originCheck(request)
  if (csrf) return new NextResponse(csrf.body, { status: csrf.status })
  if (!rateLimit(clientKey(request, 'payment-webhook'), 60, 60_000)) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
  }

  const cfg = paymentProviderConfig()
  // raw body REQUIRED for signature verification
  const rawBody = await request.text()
  const signature =
    request.headers.get('payment-signature') ||
    request.headers.get('x-payment-signature') ||
    request.headers.get('x-signature') ||
    request.headers.get('stripe-signature') ||
    null

  if (!cfg.webhookSecret) return NextResponse.json({ error: 'webhook secret not configured' }, { status: 503 })
  if (!verifyWebhookSignature(rawBody, signature, cfg.webhookSecret)) {
    return NextResponse.json({ error: 'invalid signature' }, { status: 401 })
  }

  // No payment provider selected; no verification adapter; DO NOT ACTIVATE.
  if (!cfg.providerSelected || cfg.name === 'none' || cfg.name === 'manual') {
    return NextResponse.json({ ok: false, status: NOT_IMPLEMENTED, message: 'no online payment provider configured; manual verification is admin-only; nothing activated' }, { status: 501 })
  }

  const provider = selectPaymentProvider(cfg)
  const event = await provider.verifyWebhook(rawBody, Object.fromEntries(request.headers.entries()))
  // Real adapter not implemented: still DO NOT ACTIVATE. Phase 4 later would
  // atomically record payment_transactions + subscription_events + audit here.
  return NextResponse.json({ ok: false, status: NOT_IMPLEMENTED, event: event ?? null, message: 'provider adapter not implemented; nothing activated' }, { status: 501 })
}
