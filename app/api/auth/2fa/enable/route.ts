import { NextResponse } from 'next/server'
import { readData, writeData } from '@/lib/fileStore'
import { readPortalSession } from '@/lib/session.server'
import { originCheck } from '@/lib/apiGuard.server'
import { verifyTotp } from '@/lib/totp'
import type { Rec } from '@/lib/modules'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const csrf = originCheck(request)
  if (csrf) return new NextResponse(csrf.body, { status: csrf.status })
  const portal = await readPortalSession()
  if (!portal) return NextResponse.json({ error: 'Not signed in.' }, { status: 401 })

  let code = ''
  try { code = String((await request.json())?.code ?? '').replace(/\s+/g, '') } catch {}
  if (!/^\d{6}$/.test(code)) return NextResponse.json({ error: 'Enter the 6-digit code from your authenticator app.' }, { status: 400 })

  const data = await readData()
  const users = Array.isArray(data.users) ? (data.users as Rec[]) : []
  const idx = users.findIndex(u => String(u.email ?? '').trim().toLowerCase() === portal.email.toLowerCase())
  if (idx < 0) return NextResponse.json({ error: 'Account not found.' }, { status: 404 })
  const user = users[idx]
  const secret = String(user.totpPendingSecret || user.totpSecret || '')
  if (!secret) return NextResponse.json({ error: 'Start 2FA setup first.' }, { status: 400 })
  if (!verifyTotp(secret, code)) return NextResponse.json({ error: 'Invalid code. Check your authenticator app and try again.' }, { status: 400 })

  users[idx] = { ...user, totpSecret: secret, totpEnabled: 'true' }
  delete users[idx].totpPendingSecret
  await writeData({ ...data, users, audit: [{ id: Math.random().toString(36).slice(2, 10), time: new Date().toISOString(), user: String(user.name), action: 'Enabled 2FA', module: 'Authentication', detail: String(user.email) }, ...(data.audit || [])].slice(0, 300) })
  return NextResponse.json({ ok: true })
}