import { NextResponse } from 'next/server'
import { readPortalSession } from '@/lib/session.server'
import { can } from '@/lib/access'
import { GATEWAY, cameraSource } from '@/lib/cctv.server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const BOUNDARY = 'psframe'

async function grab(src: string): Promise<Uint8Array | null> {
  try {
    const upstream = await fetch(`${GATEWAY}/api/frame.jpeg?src=${encodeURIComponent(src)}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    })
    if (!upstream.ok) return null
    const bytes = new Uint8Array(await upstream.arrayBuffer())
    return bytes.byteLength > 200 ? bytes : null
  } catch {
    return null
  }
}

export async function GET(request: Request) {
  const session = await readPortalSession()
  if (!session) return new NextResponse('Unauthorized', { status: 401 })
  if (!can(session.role, 'cctv')) return new NextResponse('Forbidden', { status: 403 })

  const id = new URL(request.url).searchParams.get('id') || ''
  const src = await cameraSource(id)
  if (!src) return new NextResponse('No stream configured', { status: 404 })

  const first = await grab(src)
  if (!first) return new NextResponse('Camera offline', { status: 502 })

  const encoder = new TextEncoder()
  let closed = false
  request.signal.addEventListener('abort', () => { closed = true })

  const stream = new ReadableStream({
    async start(controller) {
      const push = (frame: Uint8Array) => {
        controller.enqueue(encoder.encode(
          `--${BOUNDARY}\r\nContent-Type: image/jpeg\r\nContent-Length: ${frame.byteLength}\r\n\r\n`,
        ))
        controller.enqueue(frame)
        controller.enqueue(encoder.encode('\r\n'))
      }
      const deadline = Date.now() + 10 * 60 * 1000
      try {
        push(first)
        while (!closed && Date.now() < deadline) {
          await new Promise(resolve => setTimeout(resolve, 400))
          if (closed) break
          const frame = await grab(src)
          if (frame) push(frame)
        }
      } catch {}
      try { controller.close() } catch {}
    },
    cancel() { closed = true },
  })

  return new NextResponse(stream, {
    headers: {
      'Content-Type': `multipart/x-mixed-replace; boundary=${BOUNDARY}`,
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'X-Accel-Buffering': 'no',
      Connection: 'keep-alive',
    },
  })
}
