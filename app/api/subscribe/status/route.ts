import { NextResponse } from 'next/server'
import { rateLimit, clientKey } from '@/lib/rateLimit'
import { publicSubscriptionStatus } from '@/lib/paymentsService.server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Public-safe subscription status. Requires the random `subscriptionId` +
 * `companyId` capability pair. Returns no secrets and no other tenants' data.
 */
export async function GET(request: Request) {
  if (!rateLimit(clientKey(request, 'subscribe-status'), 120, 60_000)) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
  }
  const url = new URL(request.url)
  const subscriptionId = (url.searchParams.get('subscriptionId') || '').trim()
  const companyId = (url.searchParams.get('companyId') || '').trim()
  if (!subscriptionId || !companyId) {
    return NextResponse.json({ error: 'subscriptionId and companyId required' }, { status: 400 })
  }
  const status = await publicSubscriptionStatus({ subscriptionId, companyId })
  if (!status) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json({ ok: true, status }, { headers: { 'Cache-Control': 'no-store' } })
}
