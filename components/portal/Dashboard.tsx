'use client'
import { useMemo } from 'react'
import Link from 'next/link'
import { AlertTriangle, Building2, CalendarDays, CheckCircle2, ChevronRight, ShieldCheck } from 'lucide-react'
import { TREND, toneOf, money } from '@/lib/modules'
import { useStore } from '@/lib/store'
import { Donut, StatRing } from './charts'

const SEV_COLOR: Record<string, string> = { Critical: '#c0392b', High: '#e0763a', Medium: '#d9a441', Low: '#7aa0c4' }

export default function Dashboard() {
  const { data, session } = useStore()
  const c = useMemo(() => {
    const staff = data.staff || []
    const inc = data.incidents || []
    const sites = data.sites || []
    const inv = data.invoices || []
    return {
      staffTotal: staff.length,
      guards: staff.filter(s => s.status === 'Active').length,
      sitesTotal: sites.length,
      sites: sites.filter(s => s.status !== 'Inactive').length,
      sitesWithGps: sites.filter(s => {
        const lat = Number(s.lat), lng = Number(s.lng)
        return String(s.lat ?? '').trim() !== '' && String(s.lng ?? '').trim() !== '' && Number.isFinite(lat) && Number.isFinite(lng)
      }).length,
      deployed: (data.deployment || []).filter(d => d.status === 'Deployed').length,
      auditCount: (data.audit || []).length,
      lastAudit: String((data.audit || [])[0]?.time || ''),
      incTotal: inc.length,
      open: inc.filter(i => i.status === 'Open' || i.status === 'Investigating').length,
      leave: (data.leave || []).filter(l => l.status === 'Pending').length,
      confirms: (data.attendance || []).filter(a => a.state === 'Confirmed').length,
      payDrafts: (data.payroll || []).filter(p => p.status === 'Draft').length,
      licences: (data.licences || []).filter(l => l.status === 'Expiring' || l.status === 'Expired').length,
      invTotal: inv.reduce((s, i) => s + Number(i.amount || 0), 0),
      outstanding: inv.filter(i => i.status === 'Sent' || i.status === 'Overdue').reduce((s, i) => s + Number(i.amount || 0), 0),
      needsCover: sites.filter(s => s.status === 'Needs cover').length,
      newInbox: (data.messages || []).filter(m => m.status === 'New').length + (data.quotes || []).filter(m => m.status === 'New').length,
    }
  }, [data])

  const first = session?.name.split(' ')[0] || ''
  const date = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const todayISO = new Date().toISOString().slice(0, 10)
  const shifts = (data.rosters || []).filter(r => r.date === todayISO)
  const shownShifts = shifts.length ? shifts : (data.rosters || []).slice(0, 3)
  const sev = ['Critical', 'High', 'Medium', 'Low'].map(s => ({ s, n: (data.incidents || []).filter(i => i.severity === s).length }))
  const sevTotal = sev.reduce((a, x) => a + x.n, 0)
  const att = data.attendance || []
  const today = att.filter(a => a.date === todayISO)
  const base = today.length ? today : att.slice(0, 3)

  const feed = [
    ...(data.audit || []).slice(0, 5).map(a => ({ id: a.id, title: `${a.action} · ${a.module}`, sub: `${a.detail} · ${a.user}`, tone: a.action === 'Deleted' ? 'bad' : a.action === 'Created' ? 'good' : 'info' })),
  ]

  return (
    <>
      <div className="page-head">
        <div><p className="eyebrow">{date}</p><h1>{first ? `${first}'s dashboard` : 'Dashboard'}</h1><p className="sub">Here is what is happening across your sites today.</p></div>
        <Link href="/portal/incidents" className="btn btn-primary"><AlertTriangle size={16} /> Log an incident</Link>
      </div>

      <section className="stats">
        <StatRing href="/portal/staff" label="Active staff" note={`${c.staffTotal} on the register`} value={c.guards} pct={c.staffTotal ? c.guards / c.staffTotal : 0} color="var(--good)" icon={<ShieldCheck size={20} />} />
        <StatRing href="/portal/sites" label="Sites covered" note={c.needsCover ? `${c.needsCover} need cover` : 'all sites staffed'} value={c.sites} pct={c.sitesTotal ? c.sites / c.sitesTotal : 0} color="var(--info)" icon={<Building2 size={20} />} />
        <StatRing href="/portal/incidents" label="Open incidents" note="open or investigating" value={c.open} pct={c.incTotal ? c.open / c.incTotal : 0} color="var(--bad)" icon={<AlertTriangle size={20} />} />
        <StatRing href="/portal/invoices" label="Outstanding" note="sent or overdue" value={money(c.outstanding)} pct={c.invTotal ? c.outstanding / c.invTotal : 0} color="var(--sand)" icon={<CalendarDays size={20} />} />
      </section>

      <section className="trust-strip" aria-label="Operational assurance">
        <div className="trust-item"><span className="trust-dot" /><div><small>Geofenced posts</small><b>{c.sitesWithGps}/{c.sitesTotal}</b></div></div>
        <div className="trust-item"><span className="trust-dot info" /><div><small>Officers deployed</small><b>{c.deployed}</b></div></div>
        <div className="trust-item"><span className="trust-dot sand" /><div><small>Audit events</small><b>{c.auditCount}</b></div></div>
        <div className="trust-item"><span className="trust-dot" /><div><small>Last audit</small><b>{c.lastAudit ? new Date(c.lastAudit).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'}</b></div></div>
      </section>

      <section className="grid-2">
        <article className="panel panel-pad">
          <div className="panel-head"><div><p className="eyebrow" style={{ margin: 0 }}>Attendance</p><h2>Guards on duty vs scheduled</h2></div></div>
          <div className="ring-grid">
            {TREND.map(p => (
              <div className="ring-cell" key={p.m}>
                <Donut
                  thickness={12}
                  ariaLabel={`${p.m}: ${p.on} guards on duty of ${p.sched} scheduled`}
                  center={p.on}
                  sub={`/ ${p.sched}`}
                  segments={[{ label: 'On duty', value: p.on, color: '#3d4b55' }, { label: 'Not on', value: Math.max(0, p.sched - p.on), color: '#9fb0bf' }]}
                />
                <small className="ring-cell-label">{p.m}</small>
              </div>
            ))}
          </div>
          <div className="legend"><span><i style={{ background: '#3d4b55' }} />On duty</span><span><i style={{ background: '#9fb0bf' }} />Scheduled</span></div>
        </article>
        <article className="panel panel-pad">
          <div className="panel-head"><h2>Needs your attention</h2></div>
          {[
            { n: c.leave, t: 'Leave requests waiting', href: '/portal/leave' },
            { n: c.confirms, t: 'Shifts auto-confirmed (paid attendance)', href: '/portal/attendance' },
            { n: c.payDrafts, t: 'Payroll records in draft', href: '/portal/payroll' },
            { n: c.newInbox, t: 'New messages and quote requests', href: '/portal/messages' },
            { n: c.licences, t: 'Licences expiring or expired', href: '/portal/licences' },
            { n: c.needsCover, t: 'Sites that need cover', href: '/portal/sites' },
          ].map(t => (
            <Link key={t.t} href={t.href} className="todo"><b className="n">{String(t.n).padStart(2, '0')}</b><span>{t.t}</span><ChevronRight size={16} color="#8a96a2" /></Link>
          ))}
        </article>
      </section>

      <section className="grid-3">
        <article className="panel panel-pad">
          <div className="panel-head"><h2>Duty roster</h2><Link className="link-btn" href="/portal/rosters">Open →</Link></div>
          {shownShifts.map(s => (
            <div className="shift" key={s.id}><time>{String(s.shift).slice(-11, -6)}</time><div style={{ flex: 1 }}>{String(s.shift).split(' ')[0]} shift<small>{s.site} · {s.guards} guards</small></div><span className={`pill ${toneOf(String(s.status))}`}>{s.status}</span></div>
          ))}
          {shownShifts.length === 0 && <div className="empty">No shifts rostered.</div>}
        </article>
        <article className="panel panel-pad">
          <div className="panel-head"><h2>Incidents by severity</h2></div>
          <div className="donut-wrap">
            <Donut thickness={16} ariaLabel={`${sevTotal} incidents by severity`} center={sevTotal} sub="incidents" segments={sev.map(x => ({ label: x.s, value: x.n, color: SEV_COLOR[x.s] }))} />
            <div className="legend legend-col">
              {sev.map(x => <span key={x.s}><i style={{ background: SEV_COLOR[x.s] }} />{x.s}<b>{x.n}</b></span>)}
            </div>
          </div>
          <div style={{ marginTop: 20 }} className="panel-head"><h2>Today’s attendance</h2></div>
          {base.map(a => <div className="shift" key={a.id}><div style={{ flex: 1 }}>{a.guard}<small>{a.site}</small></div><span className={`pill ${toneOf(String(a.status))}`}>{a.status}</span></div>)}
        </article>
        <article className="panel panel-pad">
          <div className="panel-head"><h2>Recent activity</h2><Link className="link-btn" href="/portal/audit-logs">View all →</Link></div>
          {feed.map(f => <div className="feed-row" key={f.id}><span className={`feed-ico tone-${f.tone}`}><CheckCircle2 size={16} /></span><div><strong>{f.title}</strong><span>{f.sub}</span></div></div>)}
        </article>
      </section>
    </>
  )
}
