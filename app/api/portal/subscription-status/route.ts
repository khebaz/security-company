import { NextResponse } from 'next/server'
import { readData } from '@/lib/fileStore'
import { originCheck } from '@/lib/apiGuard.server'
import { clientKey, rateLimit } from '@/lib/rateLimit'
import { companyIdOf } from '@/lib/tenant'
import { findCompanyUser } from '@/lib/companyUsers'
import { effectiveStatus, licenceAllowsLogin, subscriptionForCompany } from '@/lib/subscription.ts'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Pre-login check used ONLY to show an "Upgrade" button when a known account's
 * subscription has ended. Returns no personal data, no password check and no
 * session — it cannot be used to authenticate or change anything.
 */
export async function POST(request: Request) {
  const csrf = originCheck(request)
  if (csrf) return new NextResponse(csrf.body, { status: csrf.status })
  if (!rateLimit(clientKey(request, 'subscription-status'), 30, 5 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many checks. Try again shortly.' }, { status: 429 })
  }

  let body: { email?: string; company?: string } = {}
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Bad request' }, { status: 400 }) }
  const email = String(body.email ?? '').trim().toLowerCase()
  if (!email) return NextResponse.json({ found: false, expired: false })

  const data = await readData()
  const user = findCompanyUser(data, email, String(body.company ?? '').trim() || undefined)
  if (!user) return NextResponse.json({ found: false, expired: false })
  const sub = subscriptionForCompany(data.subscriptions, companyIdOf(user))
  return NextResponse.json({
    found: true,
    expired: !licenceAllowsLogin(sub),
    status: sub ? effectiveStatus(sub) : 'none',
    planId: sub?.planId ?? null,
    endDate: sub?.endDate ?? null,
  })
}
