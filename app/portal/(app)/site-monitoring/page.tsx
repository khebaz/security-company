'use client'

import { useMemo, useState } from 'react'
import { useStore } from '@/lib/store'
import { can } from '@/lib/access'
import { buildSiteMonitoring, DEFAULT_GRACE_MINUTES, DEFAULT_TZ, hourBucket } from '@/lib/hourly'
import { Activity, AlertTriangle, RefreshCw, ShieldCheck } from 'lucide-react'

const statusTone: Record<string, string> = {
  ok: 'tone-good',
  late: 'tone-warn',
  missed: 'tone-bad',
  critical: 'tone-bad',
  empty: 'tone-sand',
  unstaffed: 'tone-bad',
}

export default function SiteMonitoringPage() {
  const { data, session, ready, refresh, settings } = useStore()
  const [siteFilter, setSiteFilter] = useState('')
  const [busy, setBusy] = useState(false)

  const timezone = String(settings.timezone || DEFAULT_TZ)
  const graceMinutes = Number(settings.hourlyGraceMinutes || DEFAULT_GRACE_MINUTES) || DEFAULT_GRACE_MINUTES
  const bucket = useMemo(() => hourBucket(new Date(), timezone), [timezone])
  const rows = useMemo(
    () => buildSiteMonitoring(data, bucket.hourStartUtc, timezone, graceMinutes),
    [data, bucket.hourStartUtc, timezone, graceMinutes],
  )
  const sites = useMemo(() => [...new Set(rows.map(r => r.siteName))].sort(), [rows])
  const filtered = rows.filter(r => !siteFilter || r.siteName === siteFilter)

  if (!ready || !session) return null
  const role = session.role || ''
  if (!can(role, 'site-monitoring')) return <div className="empty">You do not have access to Site Monitoring.</div>

  const totals = filtered.reduce((a, r) => ({
    expected: a.expected + r.expectedCount,
    reported: a.reported + r.reportedCount,
    missed: a.missed + r.missedCount,
    late: a.late + r.lateCount,
  }), { expected: 0, reported: 0, missed: 0, late: 0 })
  const coverage = totals.expected ? Math.round((totals.reported / totals.expected) * 100) : (totals.reported ? 100 : 0)

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">Control Room · Operations</p>
          <h1><Activity size={22} style={{ verticalAlign: '-4px' }} /> Site Monitoring</h1>
          <p className="sub">Hourly on-post reports per site/post. Current hour: {bucket.hourStartLocal} ({timezone}) · grace {graceMinutes} min. Guards are expected only while clocked in or on a Day/Night shift — a 12-hour rotation never expects the whole team at once.</p>
        </div>
        <button className="btn" type="button" onClick={async () => { setBusy(true); await refresh(); setBusy(false) }} disabled={busy}><RefreshCw size={16} /> Refresh</button>
      </div>

      <div className="kpi-row">
        <div className="panel stat"><div className="stat-top">Coverage<span className="stat-ico tone-good"><ShieldCheck size={17} /></span></div><div className="stat-val">{coverage}%</div></div>
        <div className="panel stat"><div className="stat-top">Expected</div><div className="stat-val">{totals.expected}</div></div>
        <div className="panel stat"><div className="stat-top">Reported</div><div className="stat-val">{totals.reported}</div></div>
        <div className="panel stat"><div className="stat-top">Missing</div><div className="stat-val">{totals.missed}</div></div>
        <div className="panel stat"><div className="stat-top">Late</div><div className="stat-val">{totals.late}</div></div>
      </div>

      <div className="toolbar" style={{ marginTop: 18 }}>
        <label className="field" style={{ marginBottom: 0, minWidth: 220 }}><span>Site / post</span>
          <select className="input select" value={siteFilter} onChange={e => setSiteFilter(e.target.value)}><option value="">All sites</option>{sites.map(s => <option key={s} value={s}>{s}</option>)}</select>
        </label>
      </div>

      <div className="panel" style={{ marginTop: 14 }}>
        <div className="table-wrap">
          <table className="tbl">
            <thead><tr><th>Site</th><th>Post</th><th>Hour</th><th>Expected</th><th>Reported</th><th>Missing</th><th>Late</th><th>Coverage</th><th>Last report</th><th>Status</th></tr></thead>
            <tbody>
              {filtered.map(r => (
                <tr key={`${r.siteId}|${r.post}|${r.hourStartUtc}`}>
                  <td>{r.siteName}</td>
                  <td>{r.post}</td>
                  <td>{r.hourStartLocal}</td>
                  <td>{r.expectedCount}</td>
                  <td>{r.reportedCount}</td>
                  <td>{r.missedCount ? <span title={r.missing.join(', ')}>{r.missedCount}</span> : 0}</td>
                  <td>{r.lateCount ? <span title={r.late.join(', ')}>{r.lateCount}</span> : 0}</td>
                  <td><b>{r.coveragePct}%</b></td>
                  <td>{r.lastReportAt ? new Date(r.lastReportAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '—'}</td>
                  <td><span className={`pill ${statusTone[r.status] || 'tone-sand'}`}>{r.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {filtered.length === 0 && <div className="empty"><AlertTriangle size={28} />No monitoring rows yet. Guards will appear here after check-in/deployment, even before any hourly report.</div>}
      </div>

      <div className="panel panel-pad" style={{ marginTop: 14 }}>
        <div className="panel-head"><h2>Guard hourly detail</h2></div>
        <p className="sub">Missing guards this hour are those on duty with no on-post report. Use raw audit for corrections; raw reports are not deleted.</p>
        {filtered.map(r => (
          <div className="report-line" key={`${r.siteName}|${r.post}|detail`}>
            <span><b>{r.siteName}</b> · {r.post}</span>
            <span>On duty: {r.expected.join(', ') || (r.status === 'unstaffed' ? 'nobody clocked in yet' : '—')} · Reported: {r.reported.join(', ') || '—'} · Missing: {r.missing.join(', ') || '—'}</span>
          </div>
        ))}
      </div>
    </>
  )
}
