import { readData } from '@/lib/fileStore'
import { platformOverview } from '@/lib/platformOverview'
import { readPlatformSession } from '@/lib/session.server'

export const dynamic = 'force-dynamic'

const money = (minor: number, currency: string) =>
  `${currency} ${(minor / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const day = (iso: string) => {
  const t = Date.parse(iso)
  return Number.isFinite(t) ? new Date(t).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'
}

const pillClass = (status: string) => {
  if (status === 'active' || status === 'renewed') return 'good'
  if (status === 'pending') return 'info'
  if (status === 'expiring_soon' || status === 'grace') return 'warn'
  if (status === 'none') return 'muted'
  return 'bad'
}

export default async function PlatformDashboardPage() {
  const session = await readPlatformSession()
  const data = await readData()
  const { rows, summary, recentPayments, recentEvents } = platformOverview(data)

  const cards: [string, string | number][] = [
    ['Companies', summary.companies],
    ['Subscribed', summary.subscribed],
    ['Active', summary.active],
    ['Pending', summary.pending],
    ['Expiring soon', summary.expiringSoon],
    ['Expired', summary.expired],
    ['No subscription', summary.none],
    ['Lifetime', summary.lifetime],
    ['Verified revenue', money(summary.verifiedRevenueMinor, 'USD')],
  ]

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', marginBottom: 20 }}>
        <div>
          <p className="auth-eyebrow" style={{ marginBottom: 6 }}>Platform owner · read-only</p>
          <h1 style={{ margin: 0 }}>Subscription control</h1>
          <p className="muted" style={{ margin: '8px 0 0', maxWidth: 720 }}>
            Every company in the suite, including Port Sahara. This view is separate from the
            company admin portal: a company Administrator cannot open it, and nothing here is
            visible to tenants.
          </p>
        </div>
        <div style={{ textAlign: 'right', fontSize: 13 }}>
          <div className="muted">Signed in as</div>
          <strong>{session?.name || 'Platform owner'}</strong>
        </div>
      </div>

      <div className="stats">
        {cards.map(([label, value]) => (
          <div className="panel stat" key={label}>
            <div className="stat-top">{label}</div>
            <div className="stat-val">{value}</div>
          </div>
        ))}
      </div>

      <div className="panel" style={{ overflow: 'hidden', marginBottom: 22 }}>
        <div className="panel-head" style={{ padding: '18px 20px 0', marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>Companies &amp; subscriptions</h2>
          <span className="muted" style={{ fontSize: 13 }}>{rows.length} tenant{rows.length === 1 ? '' : 's'}</span>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>Company</th>
                <th>Plan</th>
                <th>Status</th>
                <th>Amount</th>
                <th>Start</th>
                <th>End</th>
                <th>Days left</th>
                <th>Website</th>
                <th>Legal</th>
                <th>Data retained</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.companyId}>
                  <td className="first">
                    {r.companyName}
                    <div className="muted" style={{ fontSize: 12 }}>{r.companyId}{r.companyActive ? '' : ' · inactive'}</div>
                  </td>
                  <td>{r.planName}</td>
                  <td><span className={`pill ${pillClass(r.status)}`}>{r.status.replace(/_/g, ' ')}</span></td>
                  <td>{r.subscriptionId ? money(r.amountMinor, r.currency) : '—'}</td>
                  <td>{r.startDate ? day(r.startDate) : '—'}</td>
                  <td>{r.lifetime ? 'Lifetime' : r.endDate ? day(r.endDate) : '—'}</td>
                  <td>{r.lifetime ? '∞' : r.daysRemaining ?? '—'}</td>
                  <td>{r.websiteEnabled ? 'Yes' : 'No'}</td>
                  <td>{r.legalReady ? 'Accepted' : 'Pending'}</td>
                  <td>{r.dataRetained ? 'Yes' : 'No'}</td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={10} className="muted">No companies yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid-2">
        <div className="panel" style={{ overflow: 'hidden' }}>
          <div className="panel-head" style={{ padding: '18px 20px 0', marginBottom: 12 }}>
            <h2 style={{ margin: 0 }}>Recent payment records</h2>
            <span className="muted" style={{ fontSize: 13 }}>
              {summary.verifiedPayments} verified · {summary.flaggedPayments} flagged
            </span>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="tbl">
              <thead>
                <tr><th>Provider</th><th>Order / capture</th><th>Amount</th><th>Status</th><th>Reconciliation</th><th>Recorded</th></tr>
              </thead>
              <tbody>
                {recentPayments.map(p => (
                  <tr key={String(p.id)}>
                    <td className="first">{String(p.provider || '—')}</td>
                    <td className="mono" style={{ fontSize: 12 }}>{String(p.providerTransactionId || p.orderId || '—')}</td>
                    <td>{money(Number(p.amountMinor) || 0, String(p.currency || 'USD'))}</td>
                    <td><span className={`pill ${String(p.status) === 'succeeded' ? 'good' : 'warn'}`}>{String(p.status || '—')}</span></td>
                    <td>{String(p.reconciliation || 'verified')}</td>
                    <td>{day(String(p.createdAt || p.settledAt || ''))}</td>
                  </tr>
                ))}
                {recentPayments.length === 0 && <tr><td colSpan={6} className="muted">No payment records yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel" style={{ padding: 20 }}>
          <h2 style={{ margin: '0 0 12px', fontSize: 17 }}>Recent subscription events</h2>
          {recentEvents.length === 0 && <p className="muted" style={{ margin: 0 }}>No subscription events yet.</p>}
          <div style={{ display: 'grid', gap: 10 }}>
            {recentEvents.slice(0, 12).map(e => (
              <div key={String(e.id)} style={{ borderBottom: '1px solid var(--line-2)', paddingBottom: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                  <strong style={{ fontSize: 13.5 }}>{String(e.type || 'event').replace(/_/g, ' ')}</strong>
                  <span className="muted" style={{ fontSize: 12 }}>{day(String(e.createdAt || ''))}</span>
                </div>
                <div className="muted" style={{ fontSize: 12.5, marginTop: 3 }}>
                  {String(e.companyId || '—')} · {String(e.actor || 'system')}
                </div>
                <div style={{ fontSize: 12.5, marginTop: 3 }}>{String(e.detail || '')}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <p className="muted" style={{ fontSize: 12.5, marginTop: 18 }}>
        Read-only. Verified revenue counts only succeeded payment records that are not flagged as
        mismatched or unmatched. Subscription amounts are not bank settlement. Platform 2FA is not
        enabled yet.
      </p>
    </>
  )
}
