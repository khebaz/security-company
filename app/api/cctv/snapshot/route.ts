import { NextResponse } from 'next/server'
import { readPortalSession } from '@/lib/session.server'
import { can } from '@/lib/access'
import { GATEWAY, cameraSource } from '@/lib/cctv.server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const session = await readPortalSession()
  if (!session) return new NextResponse('Unauthorized', { status: 401 })
  if (!can(session.role, 'cctv')) return new NextResponse('Forbidden', { status: 403 })

  const id = new URL(request.url).searchParams.get('id') || ''
  const src = await cameraSource(id)
  if (!src) return new NextResponse('No stream configured', { status: 404 })

  try {
    const upstream = await fetch(`${GATEWAY}/api/frame.jpeg?src=${encodeURIComponent(src)}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    })
    if (!upstream.ok) return new NextResponse('Camera offline', { status: 502 })
    const bytes = await upstream.arrayBuffer()
    if (!bytes.byteLength) return new NextResponse('Camera offline', { status: 502 })
    return new NextResponse(bytes, {
      headers: {
        'Content-Type': upstream.headers.get('content-type') || 'image/jpeg',
        'Cache-Control': 'no-store, max-age=0',
      },
    })
  } catch {
    return new NextResponse('Camera offline', { status: 502 })
  }
}
