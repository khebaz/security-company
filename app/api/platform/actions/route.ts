import { NextResponse } from 'next/server'
import { mutateData } from '@/lib/fileStore'
import { originCheck } from '@/lib/apiGuard.server'
import { clientKey, rateLimit } from '@/lib/rateLimit'
import { readPlatformSession } from '@/lib/session.server'
import { applyPlatformAction, type PlatformActionInput } from '@/lib/platformActions'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Platform-owner subscription actions. Requires a valid `ps_platform` session;
 * a company session is rejected. All dates and prices are computed on the
 * server, never accepted from the browser.
 */
export async function POST(request: Request) {
  const csrf = originCheck(request)
  if (csrf) return new NextResponse(csrf.body, { status: csrf.status })

  const session = await readPlatformSession()
  if (!session) return NextResponse.json({ error: 'Platform sign-in required.' }, { status: 401 })

  if (!rateLimit(clientKey(request, 'platform-action'), 90, 60_000)) {
    return NextResponse.json({ error: 'Too many actions. Wait a moment and try again.' }, { status: 429 })
  }

  let input: PlatformActionInput
  try {
    input = (await request.json()) as PlatformActionInput
  } catch {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  }

  try {
    const result = await mutateData(data => applyPlatformAction(data, input, session.email))
    return NextResponse.json(result)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Action failed.'
    return NextResponse.json({ error: message }, { status: 400 })
  }
}
