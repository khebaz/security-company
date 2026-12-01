import { NextResponse } from 'next/server'
import { PORTAL_COOKIE, GUARD_COOKIE } from '@/lib/session.server'
import { originCheck } from '@/lib/apiGuard.server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const csrf = originCheck(request)
  if (csrf) return new NextResponse(csrf.body, { status: csrf.status })
  const res = NextResponse.json({ ok: true })
  res.cookies.delete(PORTAL_COOKIE)
  res.cookies.delete(GUARD_COOKIE)
  return res
}
