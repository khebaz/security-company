import { NextResponse } from 'next/server'
import { originCheck } from '@/lib/apiGuard.server'
import { rateLimit, clientKey } from '@/lib/rateLimit'
import { paymentProviderConfig, NOT_IMPLEMENTED } from '@/lib/payment'
import { dpoPayConfig, dpoPayProvider, DPO_PAY_NAME } from '@/lib/dpoPay'
import { paypalProvider, payPalConfig, PAYPAL_NAME } from '@/lib/paypal'
import { startPayPalCheckout } from '@/lib/paymentsService.server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Start a payment checkout.
 *
 * **PayPal:** the client only supplies the random `subscriptionId` +
 * `companyId`; the server reads the plan price and creates the PayPal order.
 * The response includes the PayPal approval URL. A client-supplied
 * `amountMinor` is never trusted (it is rejected if inconsistent). Nothing is
 * activated here.
 *
 * **DPO Pay:** unchanged scaffold (no `CompanyToken` -> notImplemented).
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
  const subscriptionId = String(body.subscriptionId ?? '').trim()
  const companyId = String(body.companyId ?? '').trim()

  // ---------- PayPal (real server-created order; exact subscription) ----------
  if (cfg.name === PAYPAL_NAME) {
    if (!subscriptionId || !companyId) {
      return NextResponse.json(
        { error: 'subscriptionId and companyId are required; the price is read from the stored plan.' },
        { status: 400 },
      )
    }
    const result = await startPayPalCheckout({ subscriptionId, companyId })
    if (result.ok) {
      return NextResponse.json({
        provider: PAYPAL_NAME,
        activated: false,
        paid: false,
        ...result,
      })
    }
    if (result.code === 'not_found' || result.code === 'mismatch') {
      return NextResponse.json({ provider: PAYPAL_NAME, ...result }, { status: 404 })
    }
    if (result.code === 'not_pending') {
      return NextResponse.json({ provider: PAYPAL_NAME, ...result }, { status: 409 })
    }
    if (result.code === 'not_configured') {
      // No secret: fixed-price hosted button is still payable, but activation is manual.
      return NextResponse.json({
        provider: PAYPAL_NAME,
        sandbox: payPalConfig().sandbox,
        activated: false,
        paid: false,
        canAutoActivate: false,
        ...result,
      })
    }
    return NextResponse.json({ provider: PAYPAL_NAME, ...result }, { status: 500 })
  }

  // ---------- DPO Pay (scaffold; no CompanyToken) ----------
  const amountMinor = Number(body.amountMinor)
  if (!Number.isInteger(amountMinor) || amountMinor < 0) {
    return NextResponse.json({ error: 'amountMinor must be a non-negative integer in minor units' }, { status: 400 })
  }
  const common = {
    subscriptionId, companyId, amountMinor,
    currency: String(body.currency ?? cfg.subscriptionCurrency).toUpperCase(),
    pricingVersion: String(body.pricingVersion ?? ''),
    successUrl: typeof body.successUrl === 'string' ? body.successUrl : undefined,
    cancelUrl: typeof body.cancelUrl === 'string' ? body.cancelUrl : undefined,
    webhookUrl: typeof body.webhookUrl === 'string' ? body.webhookUrl : undefined,
    metadata: {},
  }

  if (cfg.name === DPO_PAY_NAME) {
    const provider = dpoPayProvider(dpoPayConfig(process.env, cfg))
    const result = await provider.createCheckout(common)
    const status = result.status === NOT_IMPLEMENTED ? 501 : 200
    return NextResponse.json({ provider: DPO_PAY_NAME, sandbox: provider.sandbox, ...result, activated: false }, { status })
  }

  // ---------- none / manual / other ----------
  const providerName = cfg.name
  let result: { status: string; [k: string]: unknown }
  if (providerName === 'manual') {
    result = { status: 'manual', instructions: 'Manual payment; platform admin verifies; nothing charged; not activated.', reference: `SUB-${companyId}-${subscriptionId}` }
  } else if (providerName === 'none' || !cfg.providerSelected) {
    result = { status: NOT_IMPLEMENTED, reason: 'No payment provider selected.' }
  } else {
    result = { status: NOT_IMPLEMENTED, reason: `provider ${providerName} not implemented.` }
  }
  return NextResponse.json({ provider: providerName, sandbox: cfg.sandbox, ...result, activated: false }, { status: result.status === NOT_IMPLEMENTED ? 501 : 200 })
}
