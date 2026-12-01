import { promises as fs } from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { readPortalSession, readGuardSession } from '@/lib/session.server'
import { originCheck } from '@/lib/apiGuard.server'
import { readData } from '@/lib/fileStore'
import { companyIdOf, DEFAULT_COMPANY_ID, normalizeCompanyId, scopeRowsToCompany } from '@/lib/tenant'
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

/** Tenant-safe directory. Files are stored per company; never shared across tenants. */
function dirFor(companyId: string): string {
  return path.join(DIR, normalizeCompanyId(companyId))
}

function safeName(name: string): boolean {
  return /^[a-z0-9-]+\.(jpg|jpeg|png|webp|webm|mp4|mov|bin)$/i.test(name) && !name.includes('..') && !name.includes('/') && !name.includes('\\')
}

/** Guard-access control: a guard may only fetch files attached to records they authored, in their own company. */
async function guardOwnsFile(name: string, guardName: string, companyId: string): Promise<boolean> {
  const data = await readData()
  const wanted = `/api/media?f=${name}`
  const incidents = scopeRowsToCompany(data.incidents, companyId)
  const occurrences = scopeRowsToCompany(data['occurrence-book'], companyId)
  for (const i of incidents) if (String(i.reportedBy || '') === guardName && mediaUrls(i).includes(wanted)) return true
  for (const o of occurrences) if (String(o.officer || '') === guardName && mediaUrls(o).includes(wanted)) return true
  return false
}

export async function POST(request: Request) {
  const csrf = originCheck(request)
  if (csrf) return csrf
  const [portal, guard] = await Promise.all([readPortalSession(), readGuardSession()])
  if (!portal && !guard) return new Response('Unauthorized', { status: 401 })
  const companyId = normalizeCompanyId(portal ? companyIdOf(portal) : guard ? companyIdOf(guard) : DEFAULT_COMPANY_ID)
  try {
    const buf = Buffer.from(await request.arrayBuffer())
    if (!buf.length) return new Response('Empty body', { status: 400 })
    if (buf.length > 48 * 1024 * 1024) return new Response('File too large', { status: 413 })
    const ext = safeExt((request.headers.get('x-ext') || 'bin').replace(/[^a-z0-9]/gi, ''))
    const dir = dirFor(companyId)
    await fs.mkdir(dir, { recursive: true })
    const name = `${Date.now()}-${randomBytes(4).toString('hex')}.${ext}`
    await fs.writeFile(path.join(dir, name), buf)
    return Response.json({ url: `/api/media?f=${name}` })
  } catch {
    return new Response('Upload failed', { status: 500 })
  }
}

export async function GET(request: Request) {
  const [portal, guard] = await Promise.all([readPortalSession(), readGuardSession()])
  if (!portal && !guard) return new Response('Not found', { status: 404 })
  const name = new URL(request.url).searchParams.get('f') || ''
  if (!safeName(name)) return new Response('Not found', { status: 404 })
  const companyId = normalizeCompanyId(portal ? companyIdOf(portal) : guard ? companyIdOf(guard) : DEFAULT_COMPANY_ID)
  if (guard && !portal && !(await guardOwnsFile(name, guard.name, companyId))) {
    return new Response('Not found', { status: 404 })
  }
  const candidates = [path.join(dirFor(companyId), name)]
  // Legacy single-tenant files stored directly in data/media belong to port-sahara.
  if (companyId === DEFAULT_COMPANY_ID) candidates.push(path.join(DIR, name))
  for (const file of candidates) {
    try {
      const buf = await fs.readFile(file)
      const ext = name.split('.').pop()!.toLowerCase()
      return new Response(new Uint8Array(buf), {
        headers: { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': 'private, max-age=31536000' },
      })
    } catch {}
  }
  return new Response('Not found', { status: 404 })
}
