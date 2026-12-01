import { NextResponse } from 'next/server'
import { readGuardSession, readPortalSession } from '@/lib/session.server'
import { originCheck } from '@/lib/apiGuard.server'
import { rateLimit, clientKey } from '@/lib/rateLimit'
import { readData } from '@/lib/fileStore'
import { appendHourlyReport } from '@/lib/hourlyRepo'
import { can } from '@/lib/access'
import { companyIdOf, DEFAULT_COMPANY_ID, scopeRowsToCompany } from '@/lib/tenant'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const str = (v: unknown, max = 500) => String(v ?? '').trim().slice(0, max)

export async function GET() {
  const portal = await readPortalSession()
  if (!portal) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!can(portal.role, 'site-monitoring')) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const data = await readData()
  const companyId = portal ? companyIdOf(portal) : DEFAULT_COMPANY_ID
  return NextResponse.json({ hourlyReports: scopeRowsToCompany(data['hourly-reports'], companyId) }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(request: Request) {
  const csrf = originCheck(request)
  if (csrf) return new NextResponse(csrf.body, { status: csrf.status })
  if (!rateLimit(clientKey(request, 'hourly-report'), 12, 60 * 1000)) {
    return NextResponse.json({ error: 'Too many hourly attempts. Please wait a moment.' }, { status: 429 })
  }

  const [portal, guard] = await Promise.all([readPortalSession(), readGuardSession()])
  if (!portal && !guard) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  let body: Record<string, unknown>
  try {
    body = await request.json()
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('bad')
  } catch {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  }

  // Guard session is authoritative. A portal user correcting a report must be
  // an explicit supervisor flow; guards cannot forge another guard's identity.
  let guardId = ''
  let guardName = ''
  let empNo = ''
  let companyId = DEFAULT_COMPANY_ID
  if (guard && !portal) {
    guardId = guard.id
    guardName = guard.name
    empNo = guard.empNo
    companyId = companyIdOf(guard)
    // If a guard passes another name, ignore it. Server session wins.
  } else if (portal) {
    if (!can(portal.role, 'site-monitoring')) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    guardId = str(body.guardId, 80)
    guardName = str(body.guardName, 200)
    empNo = str(body.empNo, 80)
    companyId = companyIdOf(portal)
  }

  if (!guardId && !guardName) return NextResponse.json({ error: 'Unknown guard.' }, { status: 400 })

  const result = await appendHourlyReport({
    guardId, guardName, empNo,
    siteName: str(body.siteName, 200) || (guard?.site || ''),
    post: str(body.post, 200),
    offlineClientId: str(body.offlineClientId, 120),
    appVersion: str(body.appVersion, 80),
    submittedAtClient: str(body.submittedAtClient, 80),
    note: str(body.note, 1000),
    gpsLat: Number(body.gpsLat),
    gpsLng: Number(body.gpsLng),
    gpsAccuracyM: Number(body.gpsAccuracyM),
    proofType: str(body.proofType, 40),
    source: guard ? 'guard-tap' : 'supervisor',
  }, companyId)

  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 })
  return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } })
}
