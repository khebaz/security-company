import { NextResponse } from 'next/server'
import { originCheck } from '@/lib/apiGuard.server'
import { closeHourlyHour } from '@/lib/hourlyRepo'
import { DEFAULT_GRACE_MINUTES, DEFAULT_TZ, hourBucket } from '@/lib/hourly'
import { DEFAULT_COMPANY_ID, normalizeCompanyId } from '@/lib/tenant'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const csrf = originCheck(request)
  if (csrf) return new NextResponse(csrf.body, { status: csrf.status })

  const secret = process.env.CRON_SECRET || ''
  const auth = request.headers.get('authorization') || ''
  if (!secret || auth !== `Bearer ${secret}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  let hourStartUtc = ''
  let timezone = DEFAULT_TZ
  let graceMinutes = DEFAULT_GRACE_MINUTES
  let companyId = DEFAULT_COMPANY_ID
  try {
    const body = await request.json().catch(() => ({}))
    hourStartUtc = String(body?.hourStartUtc || '').trim()
    timezone = String(body?.timezone || DEFAULT_TZ).trim() || DEFAULT_TZ
    const g = Number(body?.graceMinutes)
    if (Number.isFinite(g) && g >= 0) graceMinutes = g
    // Per-tenant cron; never cross-process another company. Default = first tenant.
    companyId = normalizeCompanyId(body?.companyId || body?.company_id || DEFAULT_COMPANY_ID)
  } catch {}

  if (!hourStartUtc) {
    const now = new Date(Date.now() - 3600_000)
    hourStartUtc = hourBucket(now, timezone).hourStartUtc
  }

  const result = await closeHourlyHour(hourStartUtc, timezone, graceMinutes, companyId)
  return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } })
}
