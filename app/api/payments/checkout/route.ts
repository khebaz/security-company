import { NextResponse } from 'next/server'
import { originCheck } from '@/lib/apiGuard.server'
import { rateLimit, clientKey } from '@/lib/rateLimit'
import { paymentProviderConfig, NOT_IMPLEMENTED } from '@/lib/payment'
import { dpoPayConfig, dpoPayProvider, DPO_PAY_NAME } from '@/lib/dpoPay'
import { paypalProvider, payPalConfig, PAYPAL_NAME } from '@/lib/paypal'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Phase 4 checkout scaffolding.
 *
 * **DPO Pay (`dpo-pay`):** calls `createToken` → `TransToken` → hosted
 * `https://secure.3gdirectpay.com/pay.asp?ID={TransToken}`. NOT charging yet;
 * NOT activating; NOTHING happens if `CompanyToken` (PAYMENT_SECRET_KEY) is
 * missing; `notImplemented`. Set `RedirectURL`+`BackURL` HTTPS + `BackURL`
 * webhook. `/api/payments/webhook` handles `pushPayments`. NOT source. No PCI.
 *
 * `none` → notImplemented; `manual` → manual; other → notImplemented. Nothing
 * charged; `activated:false`.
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
  const amountMinor = Number(body.amountMinor)
  if (!Number.isInteger(amountMinor) || amountMinor < 0) return NextResponse.json({ error: 'amountMinor must be non-negative integer minor units' }, { status: 400 })

  const common = {
    subscriptionId: String(body.subscriptionId ?? ''), companyId: String(body.companyId ?? ''), amountMinor,
    currency: String(body.currency ?? cfg.subscriptionCurrency).toUpperCase(), pricingVersion: String(body.pricingVersion ?? ''),
    successUrl: typeof body.successUrl === 'string' ? body.successUrl : undefined, cancelUrl: typeof body.cancelUrl === 'string' ? body.cancelUrl : undefined,
    webhookUrl: typeof body.webhookUrl === 'string' ? body.webhookUrl : undefined, metadata: {},
  }

  // ---------- DPO Pay ----------
  if (cfg.name === DPO_PAY_NAME) {
    const provider = dpoPayProvider(dpoPayConfig(process.env, cfg))
    const result = await provider.createCheckout(common)
    const status = result.status === NOT_IMPLEMENTED ? 501 : 200
    return NextResponse.json({ provider: DPO_PAY_NAME, sandbox: provider.sandbox, ...result, activated: false, message: 'DPO Pay scaffolding; nothing charged; subscription not activated' }, { status })
  }

  // ---------- PayPal fallback (provided link; not implemented; no charge; no activation) ----------
  if (cfg.name === PAYPAL_NAME) {
    const provider = paypalProvider(payPalConfig(process.env, cfg))
    const result = await provider.createCheckout(common)
    const status = result.status === NOT_IMPLEMENTED ? 501 : 200
    return NextResponse.json({ provider: PAYPAL_NAME, sandbox: provider.sandbox, ...result, activated: false, message: 'PayPal scaffolding; provided link only; nothing charged; subscription not activated' }, { status })
  }

  // ---------- none / manual / other ----------
  const providerName = cfg.name
  let result: { status: string; [k: string]: unknown }
  if (providerName === 'manual') {
    result = { status: 'manual', instructions: 'Manual payment; platform admin verifies; nothing charged; not activated.', reference: `SUB-${common.companyId}-${common.subscriptionId}` }
  } else if (providerName === 'none' || !cfg.providerSelected) {
    result = { status: NOT_IMPLEMENTED, reason: 'No payment provider selected.' }
  } else {
    result = { status: NOT_IMPLEMENTED, reason: `provider ${providerName} not implemented.` }
  }
  return NextResponse.json({ provider: providerName, sandbox: cfg.sandbox, ...result, activated: false, message: 'nothing charged; subscription not activated' }, { status: result.status === NOT_IMPLEMENTED ? 501 : 200 })
}
