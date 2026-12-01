import { promises as fs } from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { readPortalSession, readGuardSession } from '@/lib/session.server'
import { originCheck } from '@/lib/apiGuard.server'
import { readData } from '@/lib/fileStore'
import type { Rec } from '@/lib/modules'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const DIR = path.join(process.cwd(), 'data', 'media')

const TYPES: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  webm: 'video/webm', mp4: 'video/mp4', mov: 'video/quicktime', bin: 'application/octet-stream',
}
const safeExt = (e: string) => (TYPES[e.toLowerCase()] ? e.toLowerCase() : 'bin')

const mediaUrls = (r: Rec | undefined) => String(r?.media || '').split(',').map(s => s.trim()).filter(Boolean)

/** Guard-access control: a guard may only fetch files attached to records they authored. */
async function guardOwnsFile(name: string, guardName: string): Promise<boolean> {
  const data = await readData()
  const wanted = `/api/media?f=${name}`
  for (const i of data.incidents || []) if (String(i.reportedBy || '') === guardName && mediaUrls(i).includes(wanted)) return true
  for (const o of data['occurrence-book'] || []) if (String(o.officer || '') === guardName && mediaUrls(o).includes(wanted)) return true
  return false
}

export async function POST(request: Request) {
  const csrf = originCheck(request)
  if (csrf) return csrf
  const [portal, guard] = await Promise.all([readPortalSession(), readGuardSession()])
  if (!portal && !guard) return new Response('Unauthorized', { status: 401 })
  try {
    const buf = Buffer.from(await request.arrayBuffer())
    if (!buf.length) return new Response('Empty body', { status: 400 })
    if (buf.length > 48 * 1024 * 1024) return new Response('File too large', { status: 413 })
    const ext = safeExt((request.headers.get('x-ext') || 'bin').replace(/[^a-z0-9]/gi, ''))
    await fs.mkdir(DIR, { recursive: true })
    const name = `${Date.now()}-${randomBytes(4).toString('hex')}.${ext}`
    await fs.writeFile(path.join(DIR, name), buf)
    return Response.json({ url: `/api/media?f=${name}` })
  } catch {
    return new Response('Upload failed', { status: 500 })
  }
}

export async function GET(request: Request) {
  const [portal, guard] = await Promise.all([readPortalSession(), readGuardSession()])
  if (!portal && !guard) return new Response('Not found', { status: 404 })
  const name = new URL(request.url).searchParams.get('f') || ''
  if (!/^[a-z0-9-]+\.(jpg|jpeg|png|webp|webm|mp4|mov|bin)$/i.test(name)) return new Response('Not found', { status: 404 })
  if (guard && !portal && !(await guardOwnsFile(name, guard.name))) {
    // Signed-in guard, but the file is not on one of their own records.
    return new Response('Not found', { status: 404 })
  }
  try {
    const buf = await fs.readFile(path.join(DIR, name))
    const ext = name.split('.').pop()!.toLowerCase()
    return new Response(new Uint8Array(buf), {
      headers: { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': 'private, max-age=31536000' },
    })
  } catch {
    return new Response('Not found', { status: 404 })
  }
}
