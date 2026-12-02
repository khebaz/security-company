import { NextResponse } from 'next/server'
import { originCheck } from '@/lib/apiGuard.server'
import { rateLimit, clientKey } from '@/lib/rateLimit'
import { paymentProviderConfig, selectPaymentProvider, NOT_IMPLEMENTED } from '@/lib/payment'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Phase 4 scaffolding checkout. NO real payment provider; NO charge; NO
 * subscription activation; NO source exposure. `none` → notImplemented;
 * `manual` → manual instructions + reference; any other provider name →
 * notImplemented (no adapter). Never activates.
 */
export async function POST(request: Request) {
  const csrf = originCheck(request)
  if (csrf) return new NextResponse(csrf.body, { status: csrf.status })
  if (!rateLimit(clientKey(request, 'payment-checkout'), 20, 60_000)) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
  }

  let body: Record<string, unknown> = {}
  try { body = await request.json() } catch { body = {} }

  const cfg = paymentProviderConfig()
  const provider = selectPaymentProvider(cfg)
  const amountMinor = Number(body.amountMinor)
  if (!Number.isInteger(amountMinor) || amountMinor < 0) return NextResponse.json({ error: 'amountMinor must be non-negative integer minor units' }, { status: 400 })

  const result = await provider.createCheckout({
    subscriptionId: String(body.subscriptionId ?? ''),
    companyId: String(body.companyId ?? ''),
    amountMinor,
    currency: String(body.currency ?? cfg.subscriptionCurrency).toUpperCase(),
    pricingVersion: String(body.pricingVersion ?? ''),
    successUrl: typeof body.successUrl === 'string' ? body.successUrl : undefined,
    cancelUrl: typeof body.cancelUrl === 'string' ? body.cancelUrl : undefined,
    webhookUrl: typeof body.webhookUrl === 'string' ? body.webhookUrl : undefined,
    metadata: {},
  })

  // No activation, no charge. HTTP 200 for manual; 501 for not-implemented.
  const status = result.status === NOT_IMPLEMENTED ? 501 : 200
  return NextResponse.json({ provider: provider.name, sandbox: provider.sandbox, ...result, activated: false, message: 'nothing charged; subscription not activated' }, { status })
}
