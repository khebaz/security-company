import { NextResponse } from 'next/server'
import { originCheck } from '@/lib/apiGuard.server'
import { rateLimit, clientKey } from '@/lib/rateLimit'
import { acceptPublicLegal } from '@/lib/paymentsService.server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Public (pre-login) legal acceptance for a purchaser's pending subscription.
 *
 * The random `subscriptionId` + `companyId` pair returned by `/api/subscribe`
 * is the capability. This records append-only acceptances only; it never
 * activates a subscription and never marks anything paid. Activation still
 * requires a server-verified payment.
 */
export async function POST(request: Request) {
  const csrf = originCheck(request)
  if (csrf) return new NextResponse(csrf.body, { status: csrf.status })
  if (!rateLimit(clientKey(request, 'legal-accept-public'), 30, 60_000)) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
  }

  let body: Record<string, unknown> = {}
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Bad request' }, { status: 400 }) }

  const subscriptionId = String(body.subscriptionId ?? '').trim()
  const companyId = String(body.companyId ?? '').trim()
  const email = String(body.email ?? '').trim()
  if (!subscriptionId || !companyId) return NextResponse.json({ error: 'subscriptionId and companyId required' }, { status: 400 })
  if (!email) return NextResponse.json({ error: 'email required' }, { status: 400 })

  const docs = Array.isArray(body.docs) ? body.docs.map(String) : undefined
  const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0]?.trim() || undefined

  const result = await acceptPublicLegal({ subscriptionId, companyId, email, docs, ip })
  if (!result.ok) {
    const status = result.code === 'not_found' || result.code === 'mismatch' ? 404 : 400
    return NextResponse.json({ error: result.message }, { status })
  }
  return NextResponse.json({ ok: true, accepted: result.accepted, pending: result.pending, activated: result.activated === true })
}
