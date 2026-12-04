import { NextResponse } from 'next/server'
import { cookieOptions, PLATFORM_COOKIE } from '@/lib/session.server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function signOut(request: Request) {
  // Relative Location avoids leaking the internal bind host behind a tunnel.
  const res = new NextResponse(null, { status: 303, headers: { location: '/platform/login' } })
  res.cookies.set(PLATFORM_COOKIE, '', { ...cookieOptions(request), maxAge: 0 })
  return res
}

export async function POST(request: Request) {
  return signOut(request)
}

export async function GET(request: Request) {
  return signOut(request)
}
