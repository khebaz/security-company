import { NextResponse } from 'next/server'
import { readData, writeData } from '@/lib/fileStore'
import { readPortalSession } from '@/lib/session.server'
import { originCheck } from '@/lib/apiGuard.server'
import { recordAcceptance, legalDoc, type LegalDocId } from '@/lib/legal'
import { companyIdOf } from '@/lib/tenant'
import { randomUUID } from 'node:crypto'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Record append-only legal acceptance for the signed-in company user.
 * Server-resolved company; never trusts client company. NOT payment; NOT
 * subscription activation. Requires a known draft doc + current version.
 */
export async function POST(request: Request) {
  const csrf = originCheck(request)
  if (csrf) return new NextResponse(csrf.body, { status: csrf.status })

  const portal = await readPortalSession()
  if (!portal) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (portal.mustChange) return NextResponse.json({ error: 'Password change required' }, { status: 403 })

  let body: { doc?: string; version?: string } = {}
  try { body = await request.json() } catch { return NextResponse.json({ error: 'Bad request' }, { status: 400 }) }

  const doc = String(body.doc ?? '').trim()
  const d = legalDoc(doc)
  if (!d) return NextResponse.json({ error: 'unknown legal doc' }, { status: 400 })
  const version = String(body.version ?? d.version).trim() || d.version
  if (version !== d.version) return NextResponse.json({ error: 'version mismatch' }, { status: 409 })

  const data = await readData()
  const acceptance = recordAcceptance(data, {
    id: `la-${randomUUID()}`,
    companyId: companyIdOf(portal),
    userId: portal.name,
    email: portal.email,
    doc: d.id as LegalDocId,
    version,
  })
  try { await writeData(data) } catch { return NextResponse.json({ error: 'Failed to save' }, { status: 500 }) }
  return NextResponse.json({ ok: true, acceptance })
}
