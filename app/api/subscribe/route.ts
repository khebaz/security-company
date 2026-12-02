import { NextResponse } from 'next/server'
import { originCheck } from '@/lib/apiGuard.server'
import { rateLimit, clientKey } from '@/lib/rateLimit'
import { readData, writeData } from '@/lib/fileStore'
import { randomUUID } from 'node:crypto'
import { createPendingSubscription, subscriptionEvent, planById, type TierId, type Subscription } from '@/lib/subscription'
import type { Rec } from '@/lib/modules'
import type { Data } from '@/lib/seed'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * `/subscribe` scaffolding. Creates a server-side `pending` subscription ONLY.
 *
 * NOT payment; NOT activation; NOT customer-activatable; NOT creating a paid
 * company; NOT exposing source. `pending` → later Phase 4 verified payment +
 * legal acceptance → `activateSubscription` server-side (platform_admin/
 * system), NOT here. No provider. No website add-on price. No product/domain.
 * Server-controlled dates (start = server now). Pricing from `subscription_plans`.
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

  const companySlug = String(body.companySlug ?? body.company ?? body.name ?? '').trim()
  if (!companySlug) return NextResponse.json({ error: 'company required' }, { status: 400 })

  const data = await readData()
  const companyId = `company-${randomUUID()}`.slice(0, 24)
  const subscriptionId = `sub-${randomUUID()}`
  const startIso = new Date().toISOString() // server-controlled; never client
  const websiteEnabled = body.websiteEnabled === true || body.websiteEnabled === 'true' // no add-on price; not activated
  const suiteOnly = body.suiteOnly === false ? false : !websiteEnabled

  const sub: Subscription = createPendingSubscription({
    id: subscriptionId, companyId, planId: plan.id as TierId, startIso,
    suiteOnly, websiteEnabled,
  })

  const event = subscriptionEvent({ id: `se-${randomUUID()}`, subscriptionId, companyId, type: 'pending', actor: 'system', detail: `requested ${plan.id}; no payment; not active` })

  const next = {
    ...data,
    subscriptions: [...(data.subscriptions || []), sub as unknown as Rec],
    subscription_events: [...((data.subscription_events as Rec[] | undefined) || []), event as unknown as Rec],
  } as Data
  try { await writeData(next) } catch { return NextResponse.json({ error: 'Failed to save' }, { status: 500 }) }

  return NextResponse.json({
    ok: true,
    status: 'pending',
    activated: false,
    paid: false,
    paymentVerified: false,
    subscription: sub,
    companyId,
    subscriptionId,
    // wire existing scaffolded hooks/routes (none activate here):
    hooks: {
      legalAccept: 'POST /api/legal/accept',
      checkout: 'POST /api/payments/checkout', // NOT_IMPLEMENTED / manual; nothing charged
      paymentWebhook: 'POST /api/payments/webhook', // signed scaffold; nothing activated
      companyLogin: `GET /portal/${encodeURIComponent(companySlug)}/login`,
      legalDocs: '/legal/subscription-terms',
      subscriptionAdmin: '/portal/subscription-admin',
    },
    message: 'pending subscription created; NOT active; NOT paid; NO source; activation requires verified payment + accepted legal + server-side platform_admin/system later.',
  })
}
