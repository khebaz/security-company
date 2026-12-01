import { NextResponse } from 'next/server'
import { readData, writeData } from '@/lib/fileStore'
import { readPortalSession } from '@/lib/session.server'
import { originCheck } from '@/lib/apiGuard.server'
import { verifyPassword, isPasswordHash } from '@/lib/password'
import { timingSafeEqualStrings } from '@/lib/session.server'
import type { Rec } from '@/lib/modules'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const csrf = originCheck(request)
  if (csrf) return new NextResponse(csrf.body, { status: csrf.status })
  const portal = await readPortalSession()
  if (!portal) return NextResponse.json({ error: 'Not signed in.' }, { status: 401 })

  let password = ''
  try { password = String((await request.json())?.password ?? '') } catch {}
  if (!password) return NextResponse.json({ error: 'Enter your password to disable 2FA.' }, { status: 400 })

  const data = await readData()
  const users = Array.isArray(data.users) ? (data.users as Rec[]) : []
  const idx = users.findIndex(u => String(u.email ?? '').trim().toLowerCase() === portal.email.toLowerCase())
  if (idx < 0) return NextResponse.json({ error: 'Account not found.' }, { status: 404 })
  const user = users[idx]
  const stored = String(user.passwordHash ?? user.password ?? '')
  const ok = isPasswordHash(stored) ? await verifyPassword(password, stored) : timingSafeEqualStrings(password, stored)
  if (!ok) return NextResponse.json({ error: 'Incorrect password.' }, { status: 400 })

  delete users[idx].totpSecret
  delete users[idx].totpPendingSecret
  users[idx].totpEnabled = 'false'
  await writeData({ ...data, users, audit: [{ id: Math.random().toString(36).slice(2, 10), time: new Date().toISOString(), user: String(user.name), action: 'Disabled 2FA', module: 'Authentication', detail: String(user.email) }, ...(data.audit || [])].slice(0, 300) })
  return NextResponse.json({ ok: true })
}