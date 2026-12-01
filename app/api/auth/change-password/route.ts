import { NextResponse } from 'next/server'
import { readData, writeData } from '@/lib/fileStore'
import { verifyPassword, hashPassword, isPasswordHash } from '@/lib/password'
import { readPortalSession, createSessionToken, cookieOptions, PORTAL_COOKIE, timingSafeEqualStrings } from '@/lib/session.server'
import { originCheck } from '@/lib/apiGuard.server'
import { rateLimit, clientKey } from '@/lib/rateLimit'
import type { Rec } from '@/lib/modules'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MIN_LENGTH = 8
const MAX_LENGTH = 128

function auditEntry(user: string, detail: string) {
  return { id: Math.random().toString(36).slice(2, 10), time: new Date().toISOString(), user, action: 'Password changed', module: 'Authentication', detail }
}

/** Returns an error string, or null when the password is acceptable. */
function validatePassword(password: string, current: string): string | null {
  if (password.length < MIN_LENGTH) return `New password must be at least ${MIN_LENGTH} characters.`
  if (password.length > MAX_LENGTH) return 'New password is too long.'
  if (password === current) return 'New password must be different from the current one.'
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return 'Include at least one letter and one number.'
  return null
}

export async function POST(request: Request) {
  const csrf = originCheck(request)
  if (csrf) return new NextResponse(csrf.body, { status: csrf.status })
  const portal = await readPortalSession()
  if (!portal) return NextResponse.json({ error: 'Not signed in.' }, { status: 401 })

  if (!rateLimit(clientKey(request, 'change-password'), 8, 15 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many attempts. Please wait a few minutes.' }, { status: 429 })
  }

  let currentPassword = ''
  let newPassword = ''
  try {
    const body = await request.json()
    currentPassword = String(body?.currentPassword ?? '')
    newPassword = String(body?.newPassword ?? '')
  } catch {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  }
  if (!currentPassword || !newPassword) return NextResponse.json({ error: 'Please fill in both fields.' }, { status: 400 })

  const invalid = validatePassword(newPassword, currentPassword)
  if (invalid) return NextResponse.json({ error: invalid }, { status: 400 })

  const email = portal.email.trim().toLowerCase()
  const data = await readData()
  const users = Array.isArray(data.users) ? (data.users as Rec[]) : []
  const index = users.findIndex(u => String(u.email ?? '').trim().toLowerCase() === email)
  if (index < 0) return NextResponse.json({ error: 'Account not found.' }, { status: 404 })

  const user = users[index]
  const stored = String(user.passwordHash ?? user.password ?? '')
  const ok = isPasswordHash(stored)
    ? await verifyPassword(currentPassword, stored)
    : timingSafeEqualStrings(currentPassword, stored)
  if (!ok) return NextResponse.json({ error: 'Your current password is incorrect.' }, { status: 400 })

  users[index] = { ...user, passwordHash: await hashPassword(newPassword), mustChangePassword: 'false' }
  delete users[index].password

  try {
    await writeData({
      ...data,
      users,
      audit: [auditEntry(String(user.name), String(user.email)), ...(data.audit || [])].slice(0, 300),
    })
  } catch {
    return NextResponse.json({ error: 'Could not save your new password. Please try again.' }, { status: 500 })
  }

  const name = String(user.name)
  const role = String(user.role)
  const sv = Number(users[index].sessionVersion || 0)
  const token = await createSessionToken({ kind: 'portal', name, email: String(user.email), role, mustChange: false, sv })
  const res = NextResponse.json({ name, email: String(user.email), role, mustChange: false })
  res.cookies.set(PORTAL_COOKIE, token, cookieOptions(request))
  return res
}
