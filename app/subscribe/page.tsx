'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useSubscribe } from '@/lib/useSubscribe'
import { SUBSCRIPTION_PLANS, formatMinor, monthlyEquivalentMinor } from '@/lib/subscription'

/** Public advertising page for the Security Management Suite. Hooks `/api/subscribe` + existing scaffolded payment/legal/login routes. NOT real payment; NOT activation; NOT source. */
export default function AdvertiseSubscribePage() {
  const { subscribe, pending, result, error } = useSubscribe()
  const [companySlug, setCompanySlug] = useState('')
  const [websiteEnabled, setWebsiteEnabled] = useState(false)
  const [suiteOnly, setSuiteOnly] = useState(true)

  return (
    <main style={{ maxWidth: 1000, margin: '0 auto', padding: 24, fontFamily: 'system-ui' }}>
      <h1>Security Management Suite</h1>
      <p><strong>Run your security company from one place.</strong> Guard app + hourly on-post, site monitoring, shifts, incidents, payroll, invoicing, clients, sites, leave â€” plus an optional company website. <strong>No source-code access.</strong></p>

      <section>
        <h2>Subscription</h2>
        <p><small>USD Â· no trial Â· identical features across durations Â· server-controlled expiry Â· grace Â· <strong>DPO Pay + PayPal fallback scaffolding + PayPal fallback; no `CompanyToken`/link yet; nothing charged</strong> Â· no customer self-activation Â· no source. (Website add-on price + product/domain TBD.)</small></p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 12 }}>
          {SUBSCRIPTION_PLANS.map(p => (
            <div key={p.id} style={{ border: '1px solid #ccc', borderRadius: 8, padding: 14 }}>
              <h3>{p.name}</h3>
              <div style={{ fontSize: 24 }}>{formatMinor(p.amountMinor)}</div>
              <div><small>{formatMinor(monthlyEquivalentMinor(p))}/month equivalent</small></div>
              <div><small>{p.durationMonths} months</small></div>
              <button
                style={{ marginTop: 10 }}
                disabled={pending || !companySlug.trim()}
                onClick={() => subscribe({ planId: p.id, companySlug: companySlug.trim(), suiteOnly, websiteEnabled })}
              >Subscribe (pending; no payment)</button>
            </div>
          ))}
        </div>
      </section>

      <section style={{ marginTop: 20 }}>
        <h2>Options</h2>
        <label><input type="text" value={companySlug} onChange={e => setCompanySlug(e.target.value)} placeholder="your-company" /> company slug</label>
        <div><label><input type="checkbox" checked={websiteEnabled} onChange={e => { setWebsiteEnabled(e.target.checked); setSuiteOnly(!e.target.checked) }} /> Suite + Company Website (add-on price TBD)</label></div>
        <div><label><input type="checkbox" checked={suiteOnly} onChange={e => { setSuiteOnly(e.target.checked); setWebsiteEnabled(!e.target.checked) }} /> Suite only</label></div>
      </section>

      <section style={{ marginTop: 20 }}>
        <h2>Legal</h2>
        <p><small>Draft placeholders; not legal advice; counsel-approved text required. <Link href="/legal/subscription-terms">Subscription Terms</Link> Â· <Link href="/legal/privacy">Privacy</Link> Â· <Link href="/legal/refund">Refund</Link> Â· <Link href="/legal/renewal">Renewal</Link> Â· <Link href="/legal/tax">Tax</Link> Â· <Link href="/legal/retention">Retention</Link> Â· <Link href="/legal/no-source">No source</Link></small></p>
      </section>

      {error && <p style={{ color: 'red' }}>{error}</p>}
      {result?.ok && (
        <section style={{ marginTop: 20, border: '1px solid #ccc', padding: 14 }}>
          <h3>Pending subscription created (not active, not paid)</h3>
          <p><small>{result.message}</small></p>
          <ul>
            <li>Legal: accept drafts (still not legal-advice) â†’ `POST /api/legal/accept`</li>
            <li>Payment scaffolding â†’ `POST /api/payments/checkout` (not implemented / manual; nothing charged)</li>
            <li>Signed webhook scaffold â†’ `POST /api/payments/webhook` (nothing activated)</li>
            <li>DPO Pay + PayPal fallback scaffolding; no activation. <strong>Not safe for money yet.</strong></li>
          </ul>
        </section>
      )}
    </main>
  )
}


