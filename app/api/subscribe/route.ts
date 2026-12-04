import { NextResponse } from 'next/server'
import { originCheck } from '@/lib/apiGuard.server'
import { rateLimit, clientKey } from '@/lib/rateLimit'
import { readData, writeData } from '@/lib/fileStore'
import { randomUUID } from 'node:crypto'
import { createPendingSubscription, subscriptionEvent, planById, type TierId, type Subscription } from '@/lib/subscription'
import { LEGAL_DOCS } from '@/lib/legal'
import { paypalPublicConfig } from '@/lib/paymentsService.server'
import type { Rec } from '@/lib/modules'
import type { Data } from '@/lib/seed'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function slugify(v: string): string {
  return v.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
}

/**
 * `/subscribe` — create a server-side `pending` subscription ONLY.
 *
 * The price is taken from the stored plan (never from the client). This does
 * NOT activate, does NOT mark paid, and does NOT create a paid account. Later:
 * verified PayPal payment (server-side capture/webhook) + accepted legal docs
 * -> `system` activates. `pending` is the only status written here.
 */
export async function POST(request: Request) {
  const csrf = originCheck(request)
  if (csrf) return new NextResponse(csrf.body, { status: csrf.status })
  if (!rateLimit(clientKey(request, 'subscribe'), 10, 60 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
  }

  let body: Record<string, unknown> = {}
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Bad request' }, { status: 400 }) }

  const planId = String(body.planId ?? body.tier ?? '').trim()
  const plan = planById(planId)
  if (!plan) return NextResponse.json({ error: 'unknown subscription plan' }, { status: 400 })

  const rawCompany = String(body.companySlug ?? body.company ?? body.name ?? '').trim()
  const companyName = String(body.companyName ?? rawCompany).trim() || rawCompany
  const slug = slugify(rawCompany)
  if (!slug) return NextResponse.json({ error: 'company required' }, { status: 400 })

  const data = await readData()
  const existingCompany = ((data.companies as Rec[] | undefined) || []).find(c => String(c.slug ?? '').trim().toLowerCase() === slug || String(c.name ?? '').trim().toLowerCase() === companyName.trim().toLowerCase()); const companyId = existingCompany ? String(existingCompany.companyId ?? existingCompany.id) : `company-${randomUUID()}`.slice(0, 24)
  const subscriptionId = `sub-${randomUUID()}`
  const startIso = new Date().toISOString() // server-controlled; never client
  const websiteEnabled = body.websiteEnabled === true || body.websiteEnabled === 'true' // add-on price TBD
  const suiteOnly = body.suiteOnly === false ? false : !websiteEnabled

  const sub: Subscription = createPendingSubscription({
    id: subscriptionId, companyId, planId: plan.id as TierId, startIso,
    suiteOnly, websiteEnabled,
  })

  // Register a PENDING company so tenant scoping/listing is consistent. Not active, no users, no access.
  const existingSlugs = new Set(((data.companies as Rec[] | undefined) || []).map(c => String(c.slug)))
  let finalSlug = slug; const existingBySlug = ((data.companies as Rec[] | undefined) || []).find(c => String(c.slug ?? '').trim().toLowerCase() === slug); if (existingBySlug) finalSlug = String(existingBySlug.slug ?? slug);
  if (existingSlugs.has(finalSlug)) finalSlug = `${slug}-${companyId.slice(-6)}`

  const event = subscriptionEvent({
    id: `se-${randomUUID()}`,
    subscriptionId,
    companyId,
    type: 'pending',
    actor: 'system',
    detail: `requested ${plan.id} (${plan.amountMinor} ${plan.currency}); no payment; not active`,
  })

  const next = {
    ...data,
    companies: [
      ...((data.companies as Rec[] | undefined) || []).filter(c => String(c.companyId ?? c.id ?? '') !== companyId),
      {
        id: companyId, companyId, slug: finalSlug, name: companyName,
        status: 'Pending payment', createdAt: startIso, subscriptionId, planId: plan.id,
      } as Rec,
    ],
    subscriptions: [...(data.subscriptions || []), sub as unknown as Rec],
    subscription_events: [...((data.subscription_events as Rec[] | undefined) || []), event as unknown as Rec],
  } as Data
  try { await writeData(next) } catch { return NextResponse.json({ error: 'Failed to save' }, { status: 500 }) }

  const paypal = paypalPublicConfig()
  const requiredLegal = LEGAL_DOCS.filter(d => d.requiresAcceptance).map(d => ({ id: d.id, title: d.title, version: d.version }))

  return NextResponse.json({
    ok: true,
    status: 'pending',
    activated: false,
    paid: false,
    paymentVerified: false,
    subscription: sub,
    plan: {
      id: plan.id, name: plan.name, amountMinor: plan.amountMinor, currency: plan.currency,
      lifetime: plan.lifetime, durationMonths: plan.durationMonths,
    },
    companyId,
    companySlug: finalSlug,
    subscriptionId,
    reference: `SUB-${companyId.slice(-6).toUpperCase()}-${plan.id.toUpperCase()}`,
    paypal: {
      ...paypal,
      hostedButtonId: paypal.buttons[plan.id] ?? null,
      amountMinor: plan.amountMinor,
      currency: plan.currency,
    },
    legal: { requiredDocs: requiredLegal, acceptEndpoint: 'POST /api/legal/accept-public' },
    hooks: {
      legalAccept: 'POST /api/legal/accept-public',
      checkout: 'POST /api/payments/checkout',
      paymentWebhook: 'POST /api/payments/webhook',
      status: 'GET /api/subscribe/status',
      companyLogin: `GET /portal/${encodeURIComponent(finalSlug)}/login`,
      legalDocs: '/legal/subscription-terms',
      subscriptionAdmin: '/portal/subscription-admin',
    },
    message:
      'Pending subscription created. NOT active and NOT paid. Pay via PayPal, then the server verifies the payment and activates only after legal acceptance.',
  })
}
