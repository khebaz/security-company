'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  Activity, Ban, Bell, CalendarPlus, Check, ChevronRight, CircleDollarSign,
  Copy, CreditCard, Download, ExternalLink, Globe, History, KeyRound, Mail,
  Pause, Play, Power, RefreshCw, RotateCcw, Search, Send, ShieldCheck,
  Square, X, Zap,
} from 'lucide-react'
import type {
  PlatformActivityItem,
  PlatformCompanyRow,
  PlatformCompanyStats,
  PlatformNotification,
  PlatformOverviewSummary,
} from '@/lib/platformOverview'
import { monthlyEquivalentMinor, type SubscriptionPlan } from '@/lib/subscription'

type Props = {
  ownerName: string
  ownerEmail: string
  rows: PlatformCompanyRow[]
  summary: PlatformOverviewSummary
  stats: Record<string, PlatformCompanyStats>
  activity: PlatformActivityItem[]
  notifications: PlatformNotification[]
  plans: SubscriptionPlan[]
  updatedAt: string
  eventsByCompany: Record<string, Array<Record<string, unknown>>>
  paymentsByCompany: Record<string, Array<Record<string, unknown>>>
  subscriptionsByCompany: Record<string, Array<Record<string, unknown>>>
}

type ActionPayload = {
  action: string
  companyId?: string
  planId?: string
  days?: number
  subject?: string
  body?: string
  enabled?: boolean
  template?: string
}

const money = (minor: number, currency = 'USD') =>
  `$${((Number(minor) || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const day = (iso: string) => {
  const t = Date.parse(iso)
  return Number.isFinite(t)
    ? new Date(t).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    : '—'
}

const clock = (iso: string) => {
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return '—'
  return new Date(t).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}

function pillClass(status: string) {
  if (status === 'active' || status === 'renewed') return 'good'
  if (status === 'pending') return 'info'
  if (status === 'expiring_soon' || status === 'grace' || status === 'paused') return 'warn'
  if (status === 'none') return 'muted'
  return 'bad'
}

function isLive(status: string) {
  return status === 'active' || status === 'expiring_soon' || status === 'grace' || status === 'renewed'
}

export default function PlatformConsole({
  ownerName, ownerEmail, rows, summary, stats, activity, notifications, plans, updatedAt,
  eventsByCompany, paymentsByCompany, subscriptionsByCompany,
}: Props) {
  const router = useRouter()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [showKeys, setShowKeys] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [planId, setPlanId] = useState('6months')
  const [days, setDays] = useState('30')
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [broadcastSubject, setBroadcastSubject] = useState('')
  const [broadcastBody, setBroadcastBody] = useState('')
  const [now, setNow] = useState<number | null>(null)

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000)
    setNow(Date.now())
    return () => clearInterval(t)
  }, [])

  // Live feed: refresh the server component every 15 seconds.
  useEffect(() => {
    const t = setInterval(() => router.refresh(), 15_000)
    return () => clearInterval(t)
  }, [router])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 4500)
    return () => clearTimeout(t)
  }, [toast])

  const selected = rows.find(r => r.companyId === selectedId) ?? null

  useEffect(() => {
    if (!selected) return
    setPlanId(selected.planId || '6months')
    setError(null)
    setSubject(`Update from the Security Services Management Suite platform team`)
    setBody('')
  }, [selectedId]) // eslint-disable-line react-hooks/exhaustive-deps

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const statusOk = (r: PlatformCompanyRow) => {
      if (statusFilter === 'all') return true
      if (statusFilter === 'live') return isLive(r.status)
      if (statusFilter === 'needs-action') return ['pending', 'payment_failed', 'expired', 'grace', 'expiring_soon', 'none'].includes(r.status)
      return r.status === statusFilter
    }
    return rows.filter(r => statusOk(r) && (!q ||
      [r.companyName, r.companyId, r.planName, r.status, r.licenseKey ?? ''].join(' ').toLowerCase().includes(q)))
  }, [rows, query, statusFilter])

  const statusTabs = [
    { id: 'all', label: 'All' },
    { id: 'live', label: 'Live' },
    { id: 'needs-action', label: 'Needs action' },
    { id: 'pending', label: 'Pending' },
    { id: 'active', label: 'Active' },
    { id: 'suspended', label: 'Suspended' },
    { id: 'expired', label: 'Expired' },
    { id: 'none', label: 'No plan' },
  ]

  async function copyKey(key: string) {
    try {
      await navigator.clipboard.writeText(key)
      setToast('Licence key copied to clipboard.')
    } catch {
      setError('Clipboard unavailable — select and copy the key manually.')
    }
  }

  function exportCsv() {
    const head = ['Company', 'Company ID', 'Company status', 'Plan', 'Subscription status', 'Amount USD', 'End date', 'Days left', 'Licence key']
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
    const lines = [head.map(esc).join(','), ...filtered.map(r => [
      r.companyName, r.companyId, r.companyStatus, r.planName, r.status,
      r.amountMinor / 100, r.lifetime ? 'Lifetime' : r.endDate, r.daysRemaining ?? '', r.licenseKey ?? '',
    ].map(esc).join(','))]
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `ssms-companies-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
    setToast(`Exported ${filtered.length} companies.`)
  }

  async function run(payload: ActionPayload, key: string) {
    setBusy(key)
    setError(null)
    try {
      const res = await fetch('/api/platform/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Action failed.')
      setToast(json.message || 'Done.')
      router.refresh()
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed.')
      return false
    } finally {
      setBusy(null)
    }
  }

  const cards: { label: string; value: string | number; note: string; tone?: string }[] = [
    { label: 'Companies', value: summary.companies, note: 'all tenants' },
    { label: 'Subscribed', value: summary.subscribed, note: 'have a record' },
    { label: 'Active', value: summary.active, note: 'paid access', tone: 'good' },
    { label: 'Pending', value: summary.pending, note: 'awaiting payment', tone: 'info' },
    { label: 'Expiring', value: summary.expiringSoon, note: 'within a day', tone: 'warn' },
    { label: 'Grace', value: summary.grace, note: 'past end date', tone: 'warn' },
    { label: 'Expired', value: summary.expired, note: 'access ended', tone: 'bad' },
    { label: 'Suspended', value: summary.suspended, note: 'access on hold', tone: 'bad' },
    { label: 'No plan', value: summary.none, note: 'not subscribed', tone: 'muted' },
    { label: 'Verified revenue', value: money(summary.verifiedRevenueMinor), note: `${summary.verifiedPayments} payments` },
    { label: 'Flagged payments', value: summary.flaggedPayments, note: 'needs review', tone: 'bad' },
  ]

  return (
    <>
      <style>{`
        .pf-shell { display: grid; grid-template-columns: minmax(0, 1fr) 380px; gap: 18px; align-items: start; }
        @media (max-width: 1020px) { .pf-shell { grid-template-columns: 1fr; } }
        .pf-feed { max-height: 720px; overflow: auto; }
        .pf-feed-row { display: flex; gap: 11px; padding: 11px 0; border-bottom: 1px solid var(--line-2); }
        .pf-feed-row:last-child { border-bottom: 0; }
        .pf-dot { width: 30px; height: 30px; flex: none; display: grid; place-items: center; border-radius: 50%; background: var(--surface-2); }
        .pf-modal { position: fixed; inset: 0; z-index: 90; display: grid; place-items: center; padding: 18px; background: rgba(10,20,30,.58); backdrop-filter: blur(3px); }
        .pf-modal-card { width: min(760px, 100%); max-height: calc(100vh - 36px); overflow: auto; background: var(--surface); border: 1px solid var(--line); border-radius: 16px; box-shadow: 0 30px 80px rgba(0,0,0,.35); }
        .pf-actions { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; }
        .pf-live { display: inline-flex; align-items: center; gap: 7px; font-size: 12px; font-weight: 700; color: var(--good); }
        .pf-live i { width: 8px; height: 8px; border-radius: 50%; background: var(--good); box-shadow: 0 0 0 4px var(--good-bg); animation: pf-pulse 1.8s infinite; }
        @keyframes pf-pulse { 50% { opacity: .35; } }
        .pf-row-actions { display: flex; gap: 6px; }
        .pf-statgrid { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 10px; }
        .pf-small { font-size: 12px; color: var(--muted); }
        .pf-shell .tbl th { position: sticky; top: 0; z-index: 1; background: var(--surface); }
        .pf-shell .tbl tbody tr:hover { background: var(--surface-2); }
        .pf-plans { display: grid; grid-template-columns: repeat(auto-fit, minmax(205px, 1fr)); gap: 12px; align-items: stretch; }
        .pf-plan { position: relative; display: flex; flex-direction: column; min-height: 178px; padding: 15px 16px; border: 1px solid var(--line-2); border-radius: 14px; background: var(--surface-2); transition: transform .15s ease, box-shadow .15s ease, border-color .15s ease; }
        .pf-plan:hover { transform: translateY(-2px); border-color: var(--line); box-shadow: 0 12px 30px rgba(0,0,0,.12); }
        .pf-plan.popular { border-color: var(--good); box-shadow: inset 0 0 0 1px var(--good-bg); }
        .pf-plan-badge { position: absolute; top: -9px; right: 12px; padding: 3px 9px; border-radius: 999px; background: var(--good); color: var(--surface); font-size: 10px; font-weight: 800; letter-spacing: .07em; text-transform: uppercase; }
        .pf-plan-name { font-size: 14px; font-weight: 750; margin: 0; }
        .pf-plan-price { font-size: 26px; font-weight: 800; letter-spacing: -.02em; line-height: 1.15; margin-top: 8px; }
        .pf-plan-term { margin-top: 3px; font-size: 11.5px; color: var(--muted); }
        .pf-plan-chips { display: flex; flex-wrap: wrap; gap: 5px; margin-top: auto; padding-top: 12px; border-top: 1px solid var(--line-2); }
        .pf-plan-chip { font-size: 10.5px; line-height: 1.6; color: var(--muted); border: 1px solid var(--line-2); background: var(--surface); border-radius: 999px; padding: 1px 8px; }
      `}</style>

      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', marginBottom: 18 }}>
        <div>
          <p className="auth-eyebrow" style={{ marginBottom: 6 }}>Platform owner · live control</p>
          <h1 style={{ margin: 0 }}>Subscription control</h1>
          <p className="muted" style={{ margin: '8px 0 0', maxWidth: 720 }}>
            Every company in the suite, including Port Sahara. Activate, pause, suspend, extend,
            notify and monitor tenants here. Nothing on this page is visible to company admins.
          </p>
        </div>
        <div style={{ textAlign: 'right', fontSize: 13 }}>
          <span className="pf-live"><i /> Live</span>
          <div className="muted" style={{ marginTop: 4 }}>Refreshes every 15s · {clock(updatedAt)}</div>
          <div style={{ marginTop: 3 }}><strong>{ownerName}</strong> · {ownerEmail}</div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm" onClick={() => router.refresh()}>
              <RefreshCw size={14} /> Refresh
            </button>
            <button type="button" className="btn btn-sm" onClick={exportCsv} disabled={filtered.length === 0}>
              <Download size={14} /> Export CSV
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setShowKeys(v => !v)}>
              <KeyRound size={14} /> {showKeys ? 'Hide keys' : 'Reveal keys'}
            </button>
            <Link className="btn btn-sm" href="/subscribe" target="_blank">
              <ExternalLink size={14} /> Public plans page
            </Link>
          </div>
        </div>
      </div>

      <div className="stats" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(148px, 1fr))' }}>
        {cards.map(c => (
          <div className="panel stat" key={c.label}>
            <div className="stat-top">{c.label}</div>
            <div className="stat-val" style={{ fontSize: 26 }}>{c.value}</div>
            <div className="stat-note">{c.note}</div>
          </div>
        ))}
      </div>

      {toast && (
        <div className="panel" style={{ padding: '12px 16px', marginBottom: 14, borderLeft: '4px solid var(--good)' }}>
          <strong style={{ fontSize: 13.5 }}>{toast}</strong>
        </div>
      )}

      <div className="pf-shell">
        <div>
          <div className="panel" style={{ overflow: 'hidden', marginBottom: 18 }}>
            <div className="panel-head" style={{ padding: '18px 20px 0', marginBottom: 10 }}>
              <div>
                <h2 style={{ margin: 0 }}>Companies &amp; subscriptions</h2>
                <span className="muted" style={{ fontSize: 13 }}>{filtered.length} of {rows.length} tenants</span>
              </div>
              <div className="search" style={{ maxWidth: 260 }}>
                <Search size={15} />
                <input className="input" placeholder="Search company, plan, status or key…" value={query} onChange={e => setQuery(e.target.value)} aria-label="Search companies" />
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', padding: '0 20px 12px' }}>
              {statusTabs.map(t => (
                <button
                  key={t.id}
                  type="button"
                  className={`btn btn-sm ${statusFilter === t.id ? 'btn-primary' : ''}`}
                  onClick={() => setStatusFilter(t.id)}
                >
                  {t.label} <span className="muted">{rows.filter(r => t.id === 'all' || (t.id === 'live' ? isLive(r.status) : t.id === 'needs-action' ? ['pending', 'payment_failed', 'expired', 'grace', 'expiring_soon', 'none'].includes(r.status) : r.status === t.id)).length}</span>
                </button>
              ))}
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Company</th>
                    <th>Licence key</th>
                    <th>Plan</th>
                    <th>Status</th>
                    <th>Amount</th>
                    <th>Ends</th>
                    <th>Days left</th>
                    <th>Controls</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(r => (
                    <tr key={r.companyId}>
                      <td className="first">
                        <button
                          type="button"
                          onClick={() => setSelectedId(r.companyId)}
                          style={{ all: 'unset', cursor: 'pointer', color: 'var(--ink)', fontWeight: 600 }}
                        >
                          {r.companyName} <ChevronRight size={13} style={{ verticalAlign: -2 }} />
                        </button>
                        <div className="muted" style={{ fontSize: 12 }}>{r.companyId}{r.companyActive ? '' : ' · inactive'}</div>
                      </td>
                      <td>
                        {r.licenseKey ? (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <code style={{ fontSize: 11.5, whiteSpace: 'nowrap' }}>{showKeys ? r.licenseKey : `${r.licenseKey.slice(0, 4)}-••••-••••-${r.licenseKey.slice(-4)}`}</code>
                            <button type="button" className="btn btn-sm" title="Copy licence key" aria-label="Copy licence key" onClick={() => copyKey(r.licenseKey!)}><Copy size={12} /></button>
                          </span>
                        ) : <span className="muted">—</span>}
                      </td>
                      <td>{r.planName}</td>
                      <td><span className={`pill ${pillClass(r.status)}`}>{r.status.replace(/_/g, ' ')}</span></td>
                      <td>{r.subscriptionId ? money(r.amountMinor, r.currency) : '—'}</td>
                      <td>{r.lifetime ? 'Lifetime' : r.endDate ? day(r.endDate) : '—'}</td>
                      <td>{r.lifetime ? '∞' : r.daysRemaining ?? '—'}</td>
                      <td>
                        <div className="pf-row-actions">
                          {!r.subscriptionId && (
                            <button type="button" className="btn btn-sm btn-primary" onClick={() => { setSelectedId(r.companyId); setPlanId('6months') }}>
                              <Zap size={13} /> Activate
                            </button>
                          )}
                          {(r.status === 'pending' || r.status === 'payment_failed') && (
                            <button type="button" className="btn btn-sm" title="Confirm payment and activate (dates preserved)" disabled={busy === r.companyId} onClick={() => run({ action: 'mark_paid', companyId: r.companyId }, r.companyId)}>
                              <Check size={13} /> Confirm paid
                            </button>
                          )}
                          {(r.status === 'paused' || r.status === 'suspended') && (
                            <button type="button" className="btn btn-sm" disabled={busy === r.companyId} onClick={() => run({ action: 'resume', companyId: r.companyId }, r.companyId)}>
                              <Play size={13} /> Resume
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-sm"
                            title={r.companyActive ? 'Deactivate company (signs users out, keeps data)' : 'Reactivate company'}
                            disabled={busy === `company-${r.companyId}`}
                            onClick={() => run(
                              { action: r.companyActive ? 'deactivate' : 'activate_company', companyId: r.companyId },
                              `company-${r.companyId}`,
                            )}
                          >
                            <Power size={13} /> {r.companyActive ? 'Deactivate' : 'Reactivate'}
                          </button>
                          {r.subscriptionId && isLive(r.status) && (
                            <button type="button" className="btn btn-sm" disabled={busy === r.companyId} onClick={() => run({ action: 'pause', companyId: r.companyId }, r.companyId)}>
                              <Pause size={13} /> Pause
                            </button>
                          )}
                          <button type="button" className="btn btn-sm" onClick={() => setSelectedId(r.companyId)}>
                            Open
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filtered.length === 0 && <tr><td colSpan={8} className="muted">No companies match.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>

          <div className="panel" style={{ padding: 20 }}>
            <div className="panel-head" style={{ marginBottom: 12 }}>
              <div>
                <p className="auth-eyebrow" style={{ margin: '0 0 4px' }}>Catalogue · server controlled</p>
                <h2 style={{ margin: 0 }}>Plans &amp; marketing page</h2>
                <span className="muted" style={{ fontSize: 13 }}>Identical features — only the term and price differ. 6 Months is the default.</span>
              </div>
              <Link className="btn btn-sm btn-primary" href="/subscribe" target="_blank">
                <ExternalLink size={14} /> Open public page
              </Link>
            </div>
            <div className="pf-plans">
              {plans.map(p => {
                const popular = p.id === '6months'
                return (
                  <article key={p.id} className={`pf-plan ${popular ? 'popular' : ''}`}>
                    {popular && <span className="pf-plan-badge">Most popular</span>}
                    <h3 className="pf-plan-name">{p.name}</h3>
                    <div className="pf-plan-price">{money(p.amountMinor, p.currency)}</div>
                    <div className="pf-plan-term">
                      {p.lifetime
                        ? 'One-off payment · never expires'
                        : `Fixed ${p.durationMonths}-month term · ${money(monthlyEquivalentMinor(p), p.currency)}/mo equivalent`}
                    </div>
                    <div className="pf-plan-chips">
                      <span className="pf-plan-chip">{p.features.length} suite modules</span>
                      <span className="pf-plan-chip">{p.lifetime ? 'Lifetime access' : 'Renew anytime'}</span>
                      <span className="pf-plan-chip">Data retained</span>
                    </div>
                  </article>
                )
              })}
            </div>
            <p className="pf-small" style={{ margin: '12px 0 0' }}>
              Prices come from the server plan table. Customers pay on <Link href="/subscribe" target="_blank">/subscribe</Link>;
              activation is only ever applied here or by a verified PayPal callback.
            </p>
          </div>
        </div>

        <aside className="panel" style={{ padding: 18 }}>
          <div className="panel-head" style={{ marginBottom: 8 }}>
            <div>
              <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 7 }}><Activity size={17} /> Live activity</h2>
              <span className="muted" style={{ fontSize: 12.5 }}>Payments · activations · notifications</span>
            </div>
            <span className="pf-live"><i /> Live</span>
          </div>
          <div className="pf-feed">
            {activity.length === 0 && <p className="muted" style={{ margin: '10px 0' }}>No activity yet. Activate a plan or send a notification.</p>}
            {activity.map(item => (
              <div className="pf-feed-row" key={`${item.kind}-${item.id}`}>
                <span className="pf-dot" style={{ color: `var(--${item.tone === 'muted' ? 'muted' : item.tone})` }}>
                  {item.kind === 'payment' ? <CircleDollarSign size={15} /> : item.kind === 'notification' ? <Mail size={15} /> : <ShieldCheck size={15} />}
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <strong style={{ fontSize: 13, textTransform: 'capitalize' }}>{item.title}</strong>
                    <span className="muted" style={{ fontSize: 11.5, whiteSpace: 'nowrap' }}>
                      {now ? relative(item.at, now) : clock(item.at)}
                    </span>
                  </div>
                  <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>{item.companyName} · {item.kind}</div>
                  {item.detail && <div style={{ fontSize: 12.3, marginTop: 2 }}>{item.detail}</div>}
                </div>
              </div>
            ))}
          </div>
        </aside>
      </div>

      <div className="panel" style={{ padding: 20, marginTop: 18 }}>
        <div className="panel-head" style={{ marginBottom: 10 }}>
          <div>
            <h2 style={{ margin: 0 }}>Broadcast to every company</h2>
            <span className="muted" style={{ fontSize: 13 }}>Appears in each tenant&apos;s portal notifications.</span>
          </div>
          {notifications.length > 0 && <span className="muted" style={{ fontSize: 12.5 }}>{notifications.length} recent sent</span>}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 2fr) auto', gap: 10, alignItems: 'end' }}>
          <label className="field"><span>Subject</span><input className="input" value={broadcastSubject} onChange={e => setBroadcastSubject(e.target.value)} maxLength={160} placeholder="e.g. Scheduled maintenance" /></label>
          <label className="field"><span>Message</span><input className="input" value={broadcastBody} onChange={e => setBroadcastBody(e.target.value)} maxLength={4000} placeholder="Short message for all tenants" /></label>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy === 'broadcast' || !broadcastSubject.trim() || !broadcastBody.trim()}
            onClick={async () => {
              const ok = await run({ action: 'broadcast', subject: broadcastSubject, body: broadcastBody }, 'broadcast')
              if (ok) { setBroadcastSubject(''); setBroadcastBody('') }
            }}
          >
            <Send size={15} /> Send to all
          </button>
        </div>
      </div>

      {selected && (
        <div className="pf-modal" role="dialog" aria-modal="true" aria-label={`${selected.companyName} controls`} onClick={e => { if (e.target === e.currentTarget) setSelectedId(null) }}>
          <div className="pf-modal-card">
            <div className="modal-head">
              <div>
                <div className="muted" style={{ fontSize: 11.5, letterSpacing: '.08em', textTransform: 'uppercase' }}>Tenant control</div>
                <h2 style={{ margin: '3px 0 0' }}>{selected.companyName}</h2>
                <span className="muted" style={{ fontSize: 12.5 }}>{selected.companyId} · joined {day(selected.startDate || updatedAt)}</span>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => setSelectedId(null)} aria-label="Close"><X size={16} /></button>
            </div>

            <div style={{ padding: '18px 24px 24px' }}>
              {error && <div className="panel" style={{ padding: '10px 14px', marginBottom: 12, borderLeft: '4px solid var(--bad)', color: 'var(--bad)', fontSize: 13 }}>{error}</div>}

              <div className="pf-statgrid" style={{ marginBottom: 16 }}>
                <Mini label="Company" value={selected.companyStatus} />
                <Mini label="Subscription" value={selected.planName} />
                <Mini label="Status" value={selected.status.replace(/_/g, ' ')} />
                <Mini label="Amount" value={selected.subscriptionId ? money(selected.amountMinor) : '—'} />
                <Mini label="Ends" value={selected.lifetime ? 'Lifetime' : selected.endDate ? day(selected.endDate) : '—'} />
                <Mini label="Days left" value={selected.lifetime ? '∞' : String(selected.daysRemaining ?? '—')} />
                <Mini label="Website" value={selected.websiteEnabled ? 'Enabled' : 'Not enabled'} />
              </div>

              <div className="pf-statgrid" style={{ marginBottom: 18 }}>
                <Mini label="Users" value={String(stats[selected.companyId]?.users ?? 0)} />
                <Mini label="Staff" value={String(stats[selected.companyId]?.staff ?? 0)} />
                <Mini label="Clients" value={String(stats[selected.companyId]?.clients ?? 0)} />
                <Mini label="Sites" value={String(stats[selected.companyId]?.sites ?? 0)} />
                <Mini label="Open incidents" value={String(stats[selected.companyId]?.incidents ?? 0)} />
                <Mini label="Data retained" value={selected.dataRetained ? 'Yes' : 'No'} />
              </div>

              <div className="panel" style={{ padding: '12px 14px', marginBottom: 18, borderLeft: '3px solid var(--accent, var(--info))' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: 13.5, display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                    <KeyRound size={15} /> Licence key
                  </strong>
                  {selected.licenseKey && (
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" className="btn btn-sm" onClick={() => copyKey(selected.licenseKey!)}><Copy size={13} /> Copy</button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busy === `rotate-${selected.companyId}`}
                        title="Issue a new key; the old key stops working"
                        onClick={() => { if (confirm('Rotate this licence key? The old key will no longer be valid.')) run({ action: 'rotate_key', companyId: selected.companyId }, `rotate-${selected.companyId}`) }}
                      >
                        <RotateCcw size={13} /> Rotate
                      </button>
                    </div>
                  )}
                </div>
                <code style={{ display: 'block', marginTop: 8, fontSize: 15, letterSpacing: '.08em', wordBreak: 'break-all' }}>
                  {selected.licenseKey || 'No key issued yet — activate a plan to issue one.'}
                </code>
                {selected.licenseKeyIssuedAt && <div className="pf-small" style={{ marginTop: 5 }}>Issued {clock(selected.licenseKeyIssuedAt)}</div>}
                <div className="pf-small" style={{ marginTop: 6 }}>
                  Company login setup: <strong>{selected.setupCompletedAt ? `done ${clock(selected.setupCompletedAt)}` : 'not done'}</strong>
                  {' · '}<Link href="/activate" target="_blank">tenant setup page /activate</Link>
                </div>
                <div className="pf-small" style={{ marginTop: 4 }}>
                  Give the key to the company: they enter it before login to create their Administrator, Operations Manager and Control Room accounts.
                </div>
              </div>

              <h3 style={{ fontSize: 14, margin: '0 0 8px' }}>Activate or change plan</h3>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 18 }}>
                <select className="input" value={planId} onChange={e => setPlanId(e.target.value)} style={{ maxWidth: 220 }} aria-label="Plan">
                  {plans.map(p => <option key={p.id} value={p.id}>{p.name} · {money(p.amountMinor)}</option>)}
                </select>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy === `activate-${selected.companyId}`}
                  onClick={() => run({ action: 'activate', companyId: selected.companyId, planId }, `activate-${selected.companyId}`)}
                >
                  <Zap size={15} /> {selected.subscriptionId ? 'Apply plan from today' : 'Activate plan'}
                </button>
              </div>

              <h3 style={{ fontSize: 14, margin: '0 0 8px' }}>Access controls</h3>
              <div className="pf-actions" style={{ marginBottom: 18 }}>
                <button type="button" className="btn" disabled={!selected.subscriptionId || !['pending', 'payment_failed'].includes(selected.status) || busy === `paid-${selected.companyId}`} onClick={() => run({ action: 'mark_paid', companyId: selected.companyId }, `paid-${selected.companyId}`)}>
                  <Check size={15} /> Confirm paid
                </button>
                <button type="button" className="btn" disabled={selected.companyActive === false || busy === `deactivate-${selected.companyId}`} onClick={() => { if (confirm('Deactivate this company? All its users will be signed out; data is retained.')) run({ action: 'deactivate', companyId: selected.companyId }, `deactivate-${selected.companyId}`) }}>
                  <Power size={15} /> Deactivate
                </button>
                <button type="button" className="btn" disabled={selected.companyActive !== false || busy === `reactivate-${selected.companyId}`} onClick={() => run({ action: 'activate_company', companyId: selected.companyId }, `reactivate-${selected.companyId}`)}>
                  <Power size={15} /> Reactivate
                </button>
                <button type="button" className="btn" disabled={!selected.subscriptionId || busy === `pause-${selected.companyId}`} onClick={() => run({ action: 'pause', companyId: selected.companyId }, `pause-${selected.companyId}`)}>
                  <Pause size={15} /> Pause
                </button>
                <button type="button" className="btn" disabled={!selected.subscriptionId || busy === `resume-${selected.companyId}`} onClick={() => run({ action: 'resume', companyId: selected.companyId }, `resume-${selected.companyId}`)}>
                  <Play size={15} /> Resume
                </button>
                <button type="button" className="btn" disabled={!selected.subscriptionId || busy === `suspend-${selected.companyId}`} onClick={() => run({ action: 'suspend', companyId: selected.companyId }, `suspend-${selected.companyId}`)}>
                  <Ban size={15} /> Suspend
                </button>
                <button type="button" className="btn" disabled={!selected.subscriptionId || busy === `website-${selected.companyId}`} onClick={() => run({ action: 'website', companyId: selected.companyId, enabled: !selected.websiteEnabled }, `website-${selected.companyId}`)}>
                  <Globe size={15} /> {selected.websiteEnabled ? 'Disable website' : 'Enable website'}
                </button>
                <button type="button" className="btn btn-danger" disabled={!selected.subscriptionId || busy === `cancel-${selected.companyId}`} onClick={() => { if (confirm('Cancel this subscription? Tenant data is retained.')) run({ action: 'cancel', companyId: selected.companyId }, `cancel-${selected.companyId}`) }}>
                  <Square size={14} /> Cancel
                </button>
              </div>

              <h3 style={{ fontSize: 14, margin: '0 0 8px' }}>Extend access</h3>
              <div style={{ display: 'flex', gap: 8, marginBottom: 18, flexWrap: 'wrap' }}>
                <input className="input" type="number" min={1} max={3650} value={days} onChange={e => setDays(e.target.value)} style={{ maxWidth: 130 }} aria-label="Days to extend" />
                <button type="button" className="btn" disabled={!selected.subscriptionId || busy === `extend-${selected.companyId}`} onClick={() => run({ action: 'extend', companyId: selected.companyId, days: Number(days) }, `extend-${selected.companyId}`)}>
                  <CalendarPlus size={15} /> Add days
                </button>
              </div>

              <h3 style={{ fontSize: 14, margin: '0 0 8px' }}><Bell size={15} style={{ verticalAlign: -2 }} /> Subscription notices (one click)</h3>
              <p className="pf-small" style={{ margin: '0 0 8px' }}>Wording, dates and amounts are built on the server from stored subscription data.</p>
              <div className="pf-actions" style={{ marginBottom: 18 }}>
                {([
                  ['activation', 'Activation notice', Check],
                  ['payment', 'Payment reminder', CreditCard],
                  ['renewal', 'Renewal reminder', RefreshCw],
                  ['expiry', 'Expiry notice', Bell],
                  ['suspension', 'Suspension notice', Ban],
                ] as const).map(([template, label, Icon]) => (
                  <button
                    key={template}
                    type="button"
                    className="btn"
                    disabled={busy === `tpl-${template}-${selected.companyId}`}
                    onClick={() => run({ action: 'notify_template', companyId: selected.companyId, template }, `tpl-${template}-${selected.companyId}`)}
                  >
                    <Icon size={14} /> {label}
                  </button>
                ))}
              </div>

              <details style={{ marginBottom: 18 }}>
                <summary style={{ cursor: 'pointer', fontSize: 13.5, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 7 }}>
                  <History size={15} /> Audit trail, payments &amp; plan history
                </summary>
                <div style={{ marginTop: 10, display: 'grid', gap: 10 }}>
                  <div>
                    <strong className="pf-small">Recent events</strong>
                    {(eventsByCompany[selected.companyId] || []).length === 0
                      ? <p className="pf-small">No events yet.</p>
                      : (eventsByCompany[selected.companyId] || []).map((e, i) => (
                        <div key={`${String(e.id)}-${i}`} className="pf-small" style={{ padding: '4px 0', borderBottom: '1px solid var(--line-2)' }}>
                          <span className="muted">{clock(String(e.at ?? ''))}</span> · <strong>{String(e.type ?? 'event').replace(/_/g, ' ')}</strong> · {String(e.detail ?? '')}
                        </div>
                      ))}
                  </div>
                  <div>
                    <strong className="pf-small">Payments</strong>
                    {(paymentsByCompany[selected.companyId] || []).length === 0
                      ? <p className="pf-small">No payment records yet.</p>
                      : (paymentsByCompany[selected.companyId] || []).map((p, i) => (
                        <div key={`${String(p.id)}-${i}`} className="pf-small" style={{ padding: '4px 0', borderBottom: '1px solid var(--line-2)' }}>
                          <span className="muted">{clock(String(p.createdAt ?? ''))}</span> · <strong>{String(p.status ?? 'recorded')}</strong> · {money(Number(p.amountMinor) || 0)} · {String(p.provider ?? '')}
                          {p.reconciliation ? ` · ${String(p.reconciliation)}` : ''}
                        </div>
                      ))}
                  </div>
                  <div>
                    <strong className="pf-small">Plan history</strong>
                    {(subscriptionsByCompany[selected.companyId] || []).map((s, i) => (
                      <div key={`${String(s.id)}-${i}`} className="pf-small" style={{ padding: '4px 0', borderBottom: '1px solid var(--line-2)' }}>
                        {String(s.planId ?? '')} · {String(s.status ?? '')} · created {clock(String(s.createdAt ?? ''))} · ends {day(String(s.endDate ?? ''))}
                      </div>
                    ))}
                  </div>
                </div>
              </details>

              <h3 style={{ fontSize: 14, margin: '0 0 8px' }}><Bell size={15} style={{ verticalAlign: -2 }} /> Custom notification</h3>
              <div style={{ display: 'grid', gap: 8 }}>
                <input className="input" value={subject} onChange={e => setSubject(e.target.value)} maxLength={160} placeholder="Subject" aria-label="Notification subject" />
                <textarea className="input" value={body} onChange={e => setBody(e.target.value)} maxLength={4000} placeholder="Message shown in the tenant portal" aria-label="Notification message" />
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="button" className="btn btn-primary" disabled={busy === `notify-${selected.companyId}` || !subject.trim() || !body.trim()} onClick={async () => {
                    const ok = await run({ action: 'notify', companyId: selected.companyId, subject, body }, `notify-${selected.companyId}`)
                    if (ok) setBody('')
                  }}>
                    <Send size={15} /> Send notification
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ border: '1px solid var(--line-2)', borderRadius: 10, padding: '9px 11px', background: 'var(--surface-2)' }}>
      <div className="muted" style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '.05em' }}>{label}</div>
      <strong style={{ fontSize: 14, display: 'block', marginTop: 2 }}>{value}</strong>
    </div>
  )
}

function relative(iso: string, now: number) {
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return '—'
  const s = Math.max(0, Math.round((now - t) / 1000))
  if (s < 60) return `${s}s ago`
  const m = Math.round(s / 60)
  if (m < 60) return `${m}m ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h}h ago`
  const d = Math.round(h / 24)
  return `${d}d ago`
}
