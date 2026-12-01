import { NextResponse } from 'next/server'
import { readData, writeData } from '@/lib/fileStore'
import { hashPassword } from '@/lib/password'
import { originCheck } from '@/lib/apiGuard.server'
import { rateLimit, clientKey } from '@/lib/rateLimit'
import { consumePasswordReset } from '@/lib/passwordReset'
import type { Rec } from '@/lib/modules'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function auditEntry(user: string, detail: string) {
  return { id: Math.random().toString(36).slice(2, 10), time: new Date().toISOString(), user, action: 'Reset password', module: 'Authentication', detail }
}

function validatePassword(pw: string): string | null {
  if (pw.length < 8) return 'Password must be at least 8 characters.'
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return 'Password must include at least one letter and one number.'
  return null
}

export async function POST(request: Request) {
  const csrf = originCheck(request)
  if (csrf) return new NextResponse(csrf.body, { status: csrf.status })
  if (!rateLimit(clientKey(request, 'reset-password'), 8, 15 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many attempts. Please wait a few minutes and try again.' }, { status: 429 })
  }

  let token = ''
  let password = ''
  try {
    const body = await request.json()
    token = String(body?.token ?? '').trim()
    password = String(body?.password ?? '')
  } catch {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  }

  const pwErr = validatePassword(password)
  if (pwErr) return NextResponse.json({ error: pwErr }, { status: 400 })
  if (!token) return NextResponse.json({ error: 'Invalid or expired reset link.' }, { status: 400 })

  const consumed = await consumePasswordReset(token)
  if (!consumed) return NextResponse.json({ error: 'Invalid or expired reset link.' }, { status: 400 })

  const data = await readData()
  const users = Array.isArray(data.users) ? (data.users as Rec[]) : []
  const idx = users.findIndex(u => String(u.email ?? '').trim().toLowerCase() === consumed.email)
  if (idx < 0) return NextResponse.json({ error: 'Invalid or expired reset link.' }, { status: 400 })

  const user = users[idx]
  users[idx] = {
    ...user,
    passwordHash: await hashPassword(password),
    mustChangePassword: 'false',
    sessionVersion: Number(user.sessionVersion || 0) + 1,
  }
  delete users[idx].password
  await writeData({
    ...data,
    users,
    audit: [auditEntry(String(user.name || user.email), String(user.email)), ...(data.audit || [])].slice(0, 300),
  })

  return NextResponse.json({ ok: true })
}