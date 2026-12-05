import { NextResponse } from 'next/server'
import { randomUUID } from 'node:crypto'
import { readData, writeData } from '@/lib/fileStore'
import { readPortalSession } from '@/lib/session.server'
import { originCheck } from '@/lib/apiGuard.server'
import { clientKey, rateLimit } from '@/lib/rateLimit'
import { companyIdOf } from '@/lib/tenant'
import { effectiveStatus, licenceAllowsLogin, planById, subscriptionEvent, subscriptionForCompany } from '@/lib/subscription.ts'
import { licenseKeyMatches, maskLicenseKey } from '@/lib/licenseKeys.ts'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Tenant-side licence key verification.
 *
 * The key is a SUPPORT/VERIFICATION token, not an activation credential:
 * a correct key never changes subscription status, dates or access. The
 * company is always resolved from the signed-in session, so one tenant's
 * key can never be used from another tenant. All attempts are append-only.
 */

async function requireSession() {
  const session = await readPortalSession()
  if (!session) return NextResponse.json({ error: 'Portal sign-in required.' }, { status: 401 })
  if (session.mustChange) return NextResponse.json({ error: 'Password change required.' }, { status: 403 })
  return null
}

export async function GET() {
  const denied = await requireSession()
  if (denied) return denied
  const session = (await readPortalSession())!
  const data = await readData()
  const sub = subscriptionForCompany(data.subscriptions, companyIdOf(session))
  const plan = sub ? planById(sub.planId) : null
  return NextResponse.json({
    hasKey: !!sub?.licenseKey,
    masked: maskLicenseKey(sub?.licenseKey),
    issuedAt: sub?.licenseKeyIssuedAt ?? null,
    planName: plan?.name ?? null,
    status: sub ? effectiveStatus(sub) : 'none',
    endDate: sub?.endDate ?? null,
    valid: licenceAllowsLogin(sub),
    expired: !!sub && !licenceAllowsLogin(sub),
  })
}

export async function POST(request: Request) {
  const csrf = originCheck(request)
  if (csrf) return new NextResponse(csrf.body, { status: csrf.status })
  const denied = await requireSession()
  if (denied) return denied
  if (!rateLimit(clientKey(request, 'licence-verify'), 12, 5 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many attempts. Try again shortly.' }, { status: 429 })
  }

  const session = (await readPortalSession())!
  let body: { key?: string } = {}
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Bad request' }, { status: 400 }) }
  const key = String(body.key ?? '').trim()
  if (!key || key.length > 80) {
    return NextResponse.json({ ok: false, error: 'Enter the licence key supplied by the platform team.' }, { status: 400 })
  }

  const data = await readData()
  const sub = subscriptionForCompany(data.subscriptions, companyIdOf(session))
  const ok = !!sub && licenseKeyMatches(key, sub.licenseKey)
  const now = new Date().toISOString()

  if (sub) {
    ;(data.subscription_events ??= []).push(subscriptionEvent({
      id: `evt-${randomUUID()}`,
      subscriptionId: sub.id,
      companyId: sub.companyId,
      type: ok ? 'license_verified' : 'license_verify_failed',
      actor: 'company_admin',
      detail: ok ? 'Licence key verified in the company portal.' : 'Incorrect licence key entered in the company portal.',
      at: now,
    }))
    try { await writeData(data) } catch { /* audit write failure must not leak key validity differently */ }
  }

  if (!ok) {
    return NextResponse.json({ ok: false, error: 'That key does not match this company. Check it with the platform team.' })
  }
  if (!licenceAllowsLogin(sub, now)) {
    return NextResponse.json({ ok: false, subscriptionExpired: true, error: 'The key matches, but this licence has expired. Upgrade the subscription.' })
  }
  const plan = planById(sub!.planId)
  return NextResponse.json({
    ok: true,
    planName: plan?.name ?? sub!.planId,
    status: effectiveStatus(sub!),
    endDate: sub!.endDate,
  })
}
