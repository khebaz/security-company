import { NextResponse } from 'next/server'
import { readPortalSession } from '@/lib/session.server'
import { readData } from '@/lib/fileStore'
import { can } from '@/lib/access'
import { subscriptionAdminSummary, subscriptionAdminRows } from '@/lib/subscriptionAdmin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Read-only subscription admin. NOT platform-admin authenticated + 2FA yet. */
export async function GET(request: Request) {
  const portal = await readPortalSession()
  if (!portal) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!can(portal.role, 'subscription-admin')) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const data = await readData()
  const summary = subscriptionAdminSummary(data)
  const companyId = new URL(request.url).searchParams.get('companyId') || undefined
  const rows = subscriptionAdminRows(data, companyId)
  return NextResponse.json({ summary, rows }, { headers: { 'Cache-Control': 'no-store' } })
}
