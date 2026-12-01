import { NextResponse } from 'next/server'
import QRCode from 'qrcode'
import { readData, writeData } from '@/lib/fileStore'
import { readPortalSession } from '@/lib/session.server'
import { originCheck } from '@/lib/apiGuard.server'
import { generateTotpSecret, otpauthUrl } from '@/lib/totp'
import type { Rec } from '@/lib/modules'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const csrf = originCheck(request)
  if (csrf) return new NextResponse(csrf.body, { status: csrf.status })
  const portal = await readPortalSession()
  if (!portal) return NextResponse.json({ error: 'Not signed in.' }, { status: 401 })

  const data = await readData()
  const users = Array.isArray(data.users) ? (data.users as Rec[]) : []
  const idx = users.findIndex(u => String(u.email ?? '').trim().toLowerCase() === portal.email.toLowerCase())
  if (idx < 0) return NextResponse.json({ error: 'Account not found.' }, { status: 404 })
  const user = users[idx]
  if (user.totpEnabled === 'true') return NextResponse.json({ error: 'Two-factor authentication is already enabled.' }, { status: 400 })

  const secret = generateTotpSecret()
  const url = otpauthUrl(secret, String(user.email))
  const qr = await QRCode.toDataURL(url, { margin: 1, width: 220 })

  users[idx] = { ...user, totpPendingSecret: secret }
  await writeData({ ...data, users })

  return NextResponse.json({ secret, otpauthUrl: url, qr })
}