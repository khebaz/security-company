import { NextResponse } from 'next/server'
import { readData } from '@/lib/fileStore'
import { originCheck } from '@/lib/apiGuard.server'
import { rateLimit, clientKey } from '@/lib/rateLimit'
import { buildResetUrl, createPasswordReset, resetMinutes } from '@/lib/passwordReset'
import { mailConfigured, passwordResetEmail, sendMail } from '@/lib/mail'
import type { Rec } from '@/lib/modules'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const GENERIC = { ok: true, message: 'If that email is registered, a password reset link has been sent.' }

export async function POST(request: Request) {
  const csrf = originCheck(request)
  if (csrf) return new NextResponse(csrf.body, { status: csrf.status })
  if (!rateLimit(clientKey(request, 'forgot-password'), 5, 15 * 60 * 1000)) {
    return NextResponse.json({ ok: true, message: 'If that email is registered, a password reset link has been sent.' })
  }

  let email = ''
  try {
    const body = await request.json()
    email = String(body?.email ?? '').trim().toLowerCase()
  } catch {
    return NextResponse.json(GENERIC)
  }
  if (!email || !email.includes('@')) return NextResponse.json(GENERIC)

  const data = await readData()
  const users = Array.isArray(data.users) ? (data.users as Rec[]) : []
  const user = users.find(u => String(u.email ?? '').trim().toLowerCase() === email && String(u.status || 'Active') === 'Active')
  if (!user) return NextResponse.json(GENERIC)

  const token = await createPasswordReset(email, request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || undefined)
  const resetUrl = buildResetUrl(token, request)
  if (!resetUrl) return NextResponse.json(GENERIC)

  if (mailConfigured()) {
    try {
      const mail = passwordResetEmail(resetUrl, resetMinutes())
      await sendMail({ to: email, ...mail })
    } catch (err) {
      console.error('password reset email failed', err)
    }
  } else {
    // No SMTP configured: log link for the operator (desktop/single-operator mode).
    console.info(`[password-reset] ${email}: ${resetUrl}`)
  }

  return NextResponse.json(GENERIC)
}