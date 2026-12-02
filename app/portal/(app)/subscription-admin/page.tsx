'use client'
import { useEffect, useState } from 'react'
import { useStore } from '@/lib/store'

type Summary = Record<string, unknown>
type Row = { id: string; companyId: string; planId: string; status: string; effectiveStatus: string; amountMinor: number; currency: string; startDate: string; endDate: string; websiteEnabled: boolean; suiteOnly: boolean; dataRetained: boolean; daysRemaining: number | null }

const fmt = (n: number) => `$${(n / 100).toFixed(2)}`

/** Read-only Subscription Admin dashboard (scaffolding; not platform-admin authenticated; no payment). */
export default function SubscriptionAdminPage() {
  const { ready, session } = useStore()
  const [summary, setSummary] = useState<Summary | null>(null)
  const [rows, setRows] = useState<Row[]>([])
  const [err, setErr] = useState('')

  useEffect(() => {
    if (!ready) return
    fetch('/api/subscriptions/admin', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(d => { setSummary(d.summary); setRows(d.rows || []) })
      .catch(e => setErr(String(e)))
  }, [ready, session])

  return (
    <div className="content">
      <h1>Subscription Admin</h1>
      <p className="muted">Read-only. Not platform-admin authenticated + 2FA yet. No payment; no source exposure. <strong>totalRevenueMinor is not verified revenue / not settlement.</strong></p>
      {err && <div className="alert err">{err}</div>}
      {summary && (
        <>
          <div className="stats">
            {[['Total', summary.totalSubscriptions], ['Active', summary.active], ['Pending', summary.pending], ['Expiring', summary.expiringSoon], ['Grace', summary.grace], ['Expired', summary.expired], ['Cancelled', summary.cancelled], ['Suspended', summary.suspended], ['Payment failed', summary.paymentFailed], ['Renewed', summary.renewed], ['Website', summary.websiteEnabledCount], ['Suite-only', summary.suiteOnlyCount], ['Companies', summary.totalCompanies], ['Active companies', summary.activeCompanies], ['Revenue (not verified)', summary.totalRevenueCurrency + ' ' + (fmt(Number(summary.totalRevenueMinor || 0)))]].map(([k, v]) => (
              <div className="panel stat" key={String(k)}><div className="stat-top">{String(k)}</div><div className="stat-val">{String(v)}</div></div>
            ))}
          </div>
          <p className="muted">{(summary.notes as string[] || []).join(' · ')}</p>
        </>
      )}
      <table className="tbl">
        <thead><tr><th>ID</th><th>Company</th><th>Plan</th><th>Status</th><th>Effective</th><th>Amount</th><th>Start</th><th>End</th><th>Days left</th><th>Website</th><th>Suite-only</th><th>Data retained</th></tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.id}><td>{r.id}</td><td>{r.companyId}</td><td>{r.planId}</td><td>{r.status}</td><td>{r.effectiveStatus}</td><td>{r.currency} {fmt(r.amountMinor)}</td><td>{r.startDate}</td><td>{r.endDate}</td><td>{r.daysRemaining ?? '—'}</td><td>{String(r.websiteEnabled)}</td><td>{String(r.suiteOnly)}</td><td>{String(r.dataRetained)}</td></tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={12}>No subscriptions yet.</td></tr>}
        </tbody>
      </table>
    </div>
  )
}
