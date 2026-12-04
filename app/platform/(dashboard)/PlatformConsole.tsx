'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  Activity, Ban, Bell, CalendarPlus, ChevronRight, CircleDollarSign,
  ExternalLink, Globe, Mail, Pause, Play, RefreshCw, Search, Send, ShieldCheck,
  Square, X, Zap,
} from 'lucide-react'
import type {
  PlatformActivityItem,
  PlatformCompanyRow,
  PlatformCompanyStats,
  PlatformNotification,
  PlatformOverviewSummary,
} from '@/lib/platformOverview'
import type { SubscriptionPlan } from '@/lib/subscription'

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
}

type ActionPayload = {
  action: string
  companyId?: string
  planId?: string
  days?: number
  subject?: string
  body?: string
  enabled?: boolean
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
}: Props) {
  const router = useRouter()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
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
    if (!q) return rows
    return rows.filter(r =>
      [r.companyName, r.companyId, r.planName, r.status].join(' ').toLowerCase().includes(q),
    )
  }, [rows, query])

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
    { label: 'Suspended', value: summary.suspended, note: 'access on hold', tone: 'bad' },
    { label: 'No plan', value: summary.none, note: 'not subscribed', tone: 'muted' },
    { label: 'Verified revenue', value: money(summary.verifiedRevenueMinor), note: `${summary.verifiedPayments} payments` },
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
      `}</style>

      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', marginBottom: 18 }}>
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
                <input className="input" placeholder="Search company, plan or status…" value={query} onChange={e => setQuery(e.target.value)} aria-label="Search companies" />
              </div>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Company</th>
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
                          {(r.status === 'paused' || r.status === 'suspended') && (
                            <button type="button" className="btn btn-sm" disabled={busy === r.companyId} onClick={() => run({ action: 'resume', companyId: r.companyId }, r.companyId)}>
                              <Play size={13} /> Resume
                            </button>
                          )}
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
                  {filtered.length === 0 && <tr><td colSpan={7} className="muted">No companies match.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>

          <div className="panel" style={{ padding: 20 }}>
            <div className="panel-head" style={{ marginBottom: 12 }}>
              <div>
                <h2 style={{ margin: 0 }}>Plans &amp; marketing page</h2>
                <span className="muted" style={{ fontSize: 13 }}>Identical features; duration only differs.</span>
              </div>
              <Link className="btn btn-sm btn-primary" href="/subscribe" target="_blank">
                <ExternalLink size={14} /> Open public page
              </Link>
            </div>
            <div className="pf-statgrid">
              {plans.map(p => (
                <div key={p.id} style={{ border: '1px solid var(--line-2)', borderRadius: 11, padding: '12px 14px', background: 'var(--surface-2)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <strong style={{ fontSize: 14 }}>{p.name}</strong>
                    <b>{money(p.amountMinor, p.currency)}</b>
                  </div>
                  <div className="pf-small" style={{ marginTop: 4 }}>
                    {p.lifetime ? 'One-off · never expires' : `${p.durationMonths} months of full suite access`}
                  </div>
                </div>
              ))}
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

              <h3 style={{ fontSize: 14, margin: '0 0 8px' }}><Bell size={15} style={{ verticalAlign: -2 }} /> Notify this company</h3>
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
