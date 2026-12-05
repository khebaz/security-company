import { NextResponse } from 'next/server'
import { readData, writeData } from '@/lib/fileStore'
import { verifyPassword, hashPassword, isPasswordHash, needsRehash } from '@/lib/password'
import { createSessionToken, cookieOptions, PORTAL_COOKIE, timingSafeEqualStrings } from '@/lib/session.server'
import { originCheck } from '@/lib/apiGuard.server'
import { rateLimit, clientKey } from '@/lib/rateLimit'
import { verifyTotp } from '@/lib/totp'
import { companyIdOf } from '@/lib/tenant'
import { findCompanyUser, isActiveCompanyUser } from '@/lib/companyUsers'
import { licenceAllowsLogin, subscriptionForCompany } from '@/lib/subscription.ts'
import type { Rec } from '@/lib/modules'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const GENERIC = 'Incorrect email or password.'

function auditEntry(user: string, action: string, detail: string) {
  return { id: Math.random().toString(36).slice(2, 10), time: new Date().toISOString(), user, action, module: 'Authentication', detail }
}

export async function POST(request: Request) {
  const csrf = originCheck(request)
  if (csrf) return new NextResponse(csrf.body, { status: csrf.status })
  if (!rateLimit(clientKey(request, 'login'), 10, 15 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many sign-in attempts. Please wait a few minutes and try again.' }, { status: 429 })
  }

  let email = ''
  let password = ''
  let totp = ''
  let company = ''
  try {
    const body = await request.json()
    email = String(body?.email ?? '').trim().toLowerCase()
    password = String(body?.password ?? '')
    totp = String(body?.totp ?? '').replace(/\s+/g, '')
    // Optional company slug/id for multi-tenant login. Never trust it for auth; only scope which account to match.
    company = String(body?.company ?? body?.companyId ?? '').trim()
  } catch {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  }
  if (!email || !password) return NextResponse.json({ error: GENERIC }, { status: 401 })

  const data = await readData()
  const users = Array.isArray(data.users) ? (data.users as Rec[]) : []
  // Company-scoped user lookup; `company_users` + legacy `users`; no cross-tenant match.
  const user = findCompanyUser(data, email, company || undefined)
  if (!user) return NextResponse.json({ error: GENERIC }, { status: 401 })
  const index = users.findIndex(u => String(u.id) === String(user.id) && companyIdOf(u) === companyIdOf(user))
  const stored = String(user.passwordHash ?? user.password ?? '')
  if (!stored) return NextResponse.json({ error: GENERIC }, { status: 401 })

  let ok = false
  const legacyPlaintext = !isPasswordHash(stored)
  if (legacyPlaintext) ok = timingSafeEqualStrings(password, stored)
  else ok = await verifyPassword(password, stored)

  if (!ok) return NextResponse.json({ error: GENERIC }, { status: 401 })
  if (!isActiveCompanyUser(user)) {
    return NextResponse.json({ error: 'This account is suspended. Please contact an administrator.' }, { status: 403 })
  }

  if (user.totpEnabled === 'true' && String(user.totpSecret || '')) {
    if (!totp) return NextResponse.json({ error: 'Two-factor code required.', totpRequired: true }, { status: 401 })
    if (!verifyTotp(String(user.totpSecret), totp)) return NextResponse.json({ error: 'Invalid two-factor code.', totpRequired: true }, { status: 401 })
  }

  // Paid access is tied to the company's subscription licence period. Once
  // the end date passes, credentials stop working and the UI offers Upgrade.
  const companyId = companyIdOf(user)
  const sub = subscriptionForCompany(data.subscriptions, companyId)
  if (!licenceAllowsLogin(sub)) {
    return NextResponse.json({
      error: 'Your subscription has expired. Upgrade to continue signing in.',
      subscriptionExpired: true,
      companyId,
      planId: sub?.planId ?? null,
      endDate: sub?.endDate ?? null,
    }, { status: 403 })
  }

  // Migrate legacy plaintext passwords (and upgrade weak parameters) on sign-in.
  if (legacyPlaintext || needsRehash(stored)) {
    try {
      if (index >= 0) {
        users[index] = { ...user, passwordHash: await hashPassword(password) }
        delete users[index].password
      }
      const nextUsers = index >= 0 ? users : [...users, { ...user, passwordHash: await hashPassword(password) }]
      await writeData({ ...data, users: nextUsers, audit: [auditEntry(String(user.name), 'Signed in', String(user.email)), ...(data.audit || [])].slice(0, 300) })
    } catch {}
  } else {
    try {
      await writeData({ ...data, audit: [auditEntry(String(user.name), 'Signed in', String(user.email)), ...(data.audit || [])].slice(0, 300) })
    } catch {}
  }

  const name = String(user.name)
  const role = String(user.role)
  const mustChange = user.mustChangePassword === 'true'
  const sv = Number(user.sessionVersion || 0)
  const token = await createSessionToken({ kind: 'portal', name, email: String(user.email), role, mustChange, sv, companyId })

  const res = NextResponse.json({ name, email: String(user.email), role, mustChange })
  res.cookies.set(PORTAL_COOKIE, token, cookieOptions(request))
  return res
}
