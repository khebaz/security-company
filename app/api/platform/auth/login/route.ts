import { NextResponse } from 'next/server'
import { readData } from '@/lib/fileStore'
import { isPasswordHash, verifyPassword } from '@/lib/password'
import {
  cookieOptions,
  createPlatformSessionToken,
  PLATFORM_COOKIE,
  timingSafeEqualStrings,
} from '@/lib/session.server'
import { originCheck } from '@/lib/apiGuard.server'
import { rateLimit, clientKey } from '@/lib/rateLimit'
import { findCompanyUser, findPlatformAdmin } from '@/lib/companyUsers'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const GENERIC = 'Incorrect email or password.'

/**
 * Platform-owner sign-in. This is intentionally separate from `/api/auth/login`:
 * it only issues a platform session for an email explicitly listed in
 * `platform_admins`. A company Administrator cannot use this to gain
 * subscription-control access, and a platform admin session cannot open the
 * company portal.
 *
 * Bootstrap: if a platform admin row has no `passwordHash` yet, the password is
 * verified against that email's company user (so the owner can sign in with the
 * existing credential). Set a dedicated hash later to decouple the two.
 */
export async function POST(request: Request) {
  const csrf = originCheck(request)
  if (csrf) return new NextResponse(csrf.body, { status: csrf.status })
  if (!rateLimit(clientKey(request, 'platform-login'), 8, 15 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many sign-in attempts. Please wait a few minutes and try again.' }, { status: 429 })
  }

  let email = ''
  let password = ''
  try {
    const body = await request.json()
    email = String(body?.email ?? '').trim().toLowerCase()
    password = String(body?.password ?? '')
  } catch {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  }
  if (!email || !password) return NextResponse.json({ error: GENERIC }, { status: 401 })

  const data = await readData()
  const admin = findPlatformAdmin(data, email)
  if (!admin || String(admin.status || 'Active') !== 'Active') {
    return NextResponse.json({ error: GENERIC }, { status: 401 })
  }

  const ownHash = String(admin.passwordHash ?? '')
  const companyUser = ownHash ? null : findCompanyUser(data, email)
  const stored = ownHash || String(companyUser?.passwordHash ?? companyUser?.password ?? '')
  if (!stored) return NextResponse.json({ error: GENERIC }, { status: 401 })

  const ok = isPasswordHash(stored)
    ? await verifyPassword(password, stored)
    : timingSafeEqualStrings(password, stored)
  if (!ok) return NextResponse.json({ error: GENERIC }, { status: 401 })

  const name = String(admin.name || companyUser?.name || email)
  const role = String(admin.role || 'platform_admin')
  const token = await createPlatformSessionToken({
    kind: 'platform',
    email,
    name,
    role,
    sv: Number(admin.sessionVersion || 0),
  })

  const res = NextResponse.json({ email, name, role })
  res.cookies.set(PLATFORM_COOKIE, token, cookieOptions(request))
  return res
}
