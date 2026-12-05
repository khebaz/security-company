import { NextResponse } from 'next/server'
import { readData, writeData } from '@/lib/fileStore'
import { originCheck } from '@/lib/apiGuard.server'
import { clientKey, rateLimit } from '@/lib/rateLimit'
import { claimByKey, createCompanyAccounts, type AccountInput } from '@/lib/companySetup.ts'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Public, one-time first-admin setup gated by the company's licence key.
 * The key never activates a subscription and never grants access by itself;
 * it only permits creating the initial company users once.
 */
export async function POST(request: Request) {
  const csrf = originCheck(request)
  if (csrf) return new NextResponse(csrf.body, { status: csrf.status })
  if (!rateLimit(clientKey(request, 'licence-setup'), 12, 5 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many attempts. Try again shortly.' }, { status: 429 })
  }

  let body: {
    key?: string
    admin?: AccountInput
    opm?: AccountInput | null
    control?: AccountInput | null
  } = {}
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Bad request' }, { status: 400 }) }

  const data = await readData()
  const claim = claimByKey(data, body.key)
  if (!claim) {
    return NextResponse.json({ error: 'That key is not valid or the subscription is not active yet.' })
  }
  if (claim.expired) {
    return NextResponse.json({ error: 'This licence has expired. Upgrade the subscription before creating accounts.', subscriptionExpired: true })
  }
  if (claim.alreadySetup) {
    return NextResponse.json({ error: 'This company already has an Administrator. Use normal sign-in or password reset.' })
  }

  const optional = (v: AccountInput | null | undefined): AccountInput | null => {
    if (!v || !String(v.name ?? '').trim() || !String(v.email ?? '').trim()) return null
    return v
  }

  try {
    const created = await createCompanyAccounts(data, claim, {
      admin: body.admin ?? ({} as AccountInput),
      opm: optional(body.opm),
      control: optional(body.control),
    })
    await writeData(data)
    // Generated passwords appear in this response ONLY; they are never stored.
    return NextResponse.json({ ok: true, companyName: claim.companyName, accounts: created })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not create the company accounts.'
    return NextResponse.json({ error: message }, { status: 400 })
  }
}
