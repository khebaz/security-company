import { NextResponse } from 'next/server'
import { readData } from '@/lib/fileStore'
import { createSessionToken, cookieOptions, GUARD_COOKIE } from '@/lib/session.server'
import { originCheck } from '@/lib/apiGuard.server'
import { rateLimit, clientKey } from '@/lib/rateLimit'
import { companyIdOf } from '@/lib/tenant'
import { licenceAllowsLogin, subscriptionForCompany } from '@/lib/subscription.ts'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const digits = (s: unknown) => String(s ?? '').replace(/\D/g, '')
// Botswana numbers are 8 digits. Accept local (72120894), +267 72 120 894,
// 26772120894 or 0026772120894 — compare the last 8 digits so a guard typing
// the local form still matches a store record saved with the country code.
const phoneKey = (s: unknown) => {
  const d = digits(s)
  return d.length > 8 ? d.slice(-8) : d
}
const empKey = (s: unknown) => String(s ?? '').replace(/\s+/g, '').trim().toLowerCase()
const GENERIC = 'Employee number or phone not recognised.'

export async function POST(request: Request) {
  const csrf = originCheck(request)
  if (csrf) return new NextResponse(csrf.body, { status: csrf.status })
  if (!rateLimit(clientKey(request, 'guard'), 12, 15 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many attempts. Please wait a few minutes and try again.' }, { status: 429 })
  }

  let empNo = ''
  let phone = ''
  try {
    const body = await request.json()
    empNo = empKey(body?.empNo)
    phone = phoneKey(body?.phone)
  } catch {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  }
  if (!empNo || !phone) return NextResponse.json({ error: GENERIC }, { status: 401 })

  const data = await readData()
  const staff = Array.isArray(data.staff) ? data.staff : []
  // A payroll-imported staff row can have no phone saved yet. Those guards
  // would be locked out entirely, so fall back to the employee number alone
  // only when the stored phone is blank. A stored phone must still match.
  const g = staff.find(s => {
    if (empKey(s.empNo) !== empNo) return false
    const stored = phoneKey(s.phone)
    return stored === '' || stored === phone
  })
  if (!g) return NextResponse.json({ error: GENERIC }, { status: 401 })
  if (g.status === 'Suspended') {
    return NextResponse.json({ error: 'This account is suspended. Contact your supervisor.' }, { status: 403 })
  }

  const id = String(g.id)
  const name = String(g.name)
  const guardEmpNo = String(g.empNo)
  const site = String(g.site ?? '')
  const role = String(g.role ?? '')
  const companyId = companyIdOf(g)
  // Guards are part of the paid suite too: no sign-in once the licence period
  // has ended. Tenant data is retained for renewal.
  if (!licenceAllowsLogin(subscriptionForCompany(data.subscriptions, companyId))) {
    return NextResponse.json({ error: 'This company subscription has expired. Contact your administrator to renew.', subscriptionExpired: true }, { status: 403 })
  }
  const token = await createSessionToken({ kind: 'guard', id, name, empNo: guardEmpNo, site, role, companyId })

  const res = NextResponse.json({ id, name, empNo: guardEmpNo, site, role, companyId })
  res.cookies.set(GUARD_COOKIE, token, cookieOptions(request))
  return res
}
