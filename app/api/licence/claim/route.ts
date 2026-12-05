import { NextResponse } from 'next/server'
import { readData } from '@/lib/fileStore'
import { originCheck } from '@/lib/apiGuard.server'
import { clientKey, rateLimit } from '@/lib/rateLimit'
import { claimByKey } from '@/lib/companySetup.ts'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Public, pre-login step: check a licence key issued by the platform team.
 * No session, no data changes. A key for a non-active subscription cannot be
 * used to create accounts, and a company that is already set up is sent to
 * normal sign-in instead.
 */
export async function POST(request: Request) {
  const csrf = originCheck(request)
  if (csrf) return new NextResponse(csrf.body, { status: csrf.status })
  if (!rateLimit(clientKey(request, 'licence-claim'), 12, 5 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many attempts. Try again shortly.' }, { status: 429 })
  }

  let body: { key?: string } = {}
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Bad request' }, { status: 400 }) }
  const data = await readData()
  const claim = claimByKey(data, body.key)
  if (!claim) {
    return NextResponse.json({ error: 'That key is not valid. Contact the platform team.' })
  }
  if (claim.expired) {
    return NextResponse.json({
      ok: false,
      subscriptionExpired: true,
      companyName: claim.companyName,
      planName: claim.planName,
      endDate: claim.subscription.endDate,
      error: 'This licence has expired. Upgrade the subscription to continue.',
    })
  }
  return NextResponse.json({
    ok: true,
    companyName: claim.companyName,
    planName: claim.planName,
    endDate: claim.subscription.endDate,
    alreadySetup: claim.alreadySetup,
  })
}
