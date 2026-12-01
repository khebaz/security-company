import { NextResponse } from 'next/server'
import { readPortalSession } from '@/lib/session.server'
import { readData } from '@/lib/fileStore'
import { can } from '@/lib/access'
import { buildSiteMonitoring, DEFAULT_GRACE_MINUTES, DEFAULT_TZ, hourBucket } from '@/lib/hourly'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const portal = await readPortalSession()
  if (!portal) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!can(portal.role, 'site-monitoring')) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const url = new URL(request.url)
  const data = await readData()
  const settings = (data.settings?.[0] || {}) as Record<string, string | number>
  const timezone = String(url.searchParams.get('timezone') || settings.timezone || DEFAULT_TZ)
  const graceMinutes = Number(url.searchParams.get('graceMinutes') || settings.hourlyGraceMinutes || DEFAULT_GRACE_MINUTES)
  const hourStartUtc = url.searchParams.get('hourStartUtc') || hourBucket(new Date(), timezone).hourStartUtc

  const rows = buildSiteMonitoring(data, hourStartUtc, timezone, graceMinutes)
  return NextResponse.json({ hourStartUtc, timezone, graceMinutes, rows }, { headers: { 'Cache-Control': 'no-store' } })
}
