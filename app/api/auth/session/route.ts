import { NextResponse } from 'next/server'
import { readPortalSession, readGuardSession } from '@/lib/session.server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  const [portal, guard] = await Promise.all([readPortalSession(), readGuardSession()])
  const safePortal = portal ? { name: portal.name, email: portal.email, role: portal.role, mustChange: !!portal.mustChange } : null
  const safeGuard = guard ? { id: guard.id, name: guard.name, empNo: guard.empNo, site: guard.site, role: guard.role } : null
  return NextResponse.json({ portal: safePortal, guard: safeGuard }, { headers: { 'Cache-Control': 'no-store' } })
}
