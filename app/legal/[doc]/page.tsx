import { notFound } from 'next/navigation'
import { legalDoc, LEGAL_NOTICE } from '@/lib/legal'

/** Public draft legal doc. NOT legal advice. */
export default async function LegalDocPage({ params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params
  const d = legalDoc(doc)
  if (!d) notFound()
  return (
    <main style={{ maxWidth: 760, margin: '40px auto', padding: 16, fontFamily: 'system-ui' }}>
      <h1>{d.title}</h1>
      <p><em>{LEGAL_NOTICE}</em></p>
      <p><small>Version {d.version} · status {d.status} · effective {d.effectiveDate ?? 'TBD (draft)'} · requires acceptance: {String(d.requiresAcceptance)}</small></p>
      <hr />
      <p style={{ whiteSpace: 'pre-wrap' }}>{d.body}</p>
      <hr />
      <p><small>No source-code access. Draft placeholder; obtain qualified legal advice before accepting payment.</small></p>
    </main>
  )
}
