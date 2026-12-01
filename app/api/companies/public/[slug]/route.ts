import { NextResponse } from 'next/server'
import { readData } from '@/lib/fileStore'
import type { Rec } from '@/lib/modules'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Public company identity for a `/portal/<slug>/login` page. No PII, no credentials, no source. */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const key = String(slug || '').trim().toLowerCase()
  if (!key) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const data = await readData()
  const companies = Array.isArray(data.companies) ? data.companies : []
  const company = companies.find(c =>
    String((c as Rec).slug ?? (c as Rec).id ?? '').trim().toLowerCase() === key ||
    String((c as Rec).id ?? '').trim().toLowerCase() === key ||
    String((c as Rec).name ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-') === key
  ) as Rec | undefined

  if (!company || String(company.status || 'Active') !== 'Active') return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const out = {
    slug: String(company.slug ?? key),
    name: String(company.name ?? ''),
    companyId: String(company.id ?? key),
    websiteEnabled: String((company as Record<string, unknown>).websiteEnabled ?? '').toLowerCase() === 'true',
  }
  return NextResponse.json(out, { headers: { 'Cache-Control': 'no-store' } })
}
