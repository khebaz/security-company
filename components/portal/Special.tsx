'use client'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, BadgeCheck, CalendarDays, Camera, Download, FileQuestion, Maximize2, MessageSquare, Minimize2, Pencil, Phone, Plus, Receipt, Send, Trash2 } from 'lucide-react'
import { money } from '@/lib/modules'
import { useStore } from '@/lib/store'
import ImageUpload from './ImageUpload'
import { Modal } from './Modal'
import { printTable } from '@/lib/printTable'
import SecuritySettings from './SecuritySettings'
import LicencePanel from './LicencePanel'

export function Reports() {
  const { data, notify } = useStore()
  const sum = (slug: string, key: string, pred: (r: any) => boolean = () => true) => (data[slug] || []).filter(pred).reduce((s, r) => s + Number(r[key] || 0), 0)
  const billed = sum('invoices', 'amount'), paid = sum('invoices', 'amount', r => r.status === 'Paid'), out = billed - paid
  const exp = sum('expenses', 'amount', r => r.status !== 'Rejected'), pay = sum('payroll', 'net')
  const contractsValue = sum('contracts', 'monthlyValue', r => r.status === 'Active' || r.status === 'Renewal due')
  const margin = paid - exp - pay
  const byCat = Object.entries((data.expenses || []).reduce((a: Record<string, number>, r) => { a[String(r.category)] = (a[String(r.category)] || 0) + Number(r.amount); return a }, {}))
  const byClient = Object.entries((data.invoices || []).reduce((a: Record<string, number>, r) => { a[String(r.client)] = (a[String(r.client)] || 0) + Number(r.amount); return a }, {}))
  const exportSummary = () => {
    const rowsOut = [
      ['Monthly contract value', contractsValue],
      ['Total invoiced', billed],
      ['Collected from clients', paid],
      ['Still outstanding', out],
      ['Expenses', exp],
      ['Payroll (net)', pay],
      ['Cash balance', margin],
    ]
    printTable({
      company: 'Port Sahara Security',
      title: 'Financial summary',
      subtitle: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }),
      cols: [{ key: 'metric', label: 'Metric' }, { key: 'value', label: 'Value (BWP)', align: 'right' }],
      rows: rowsOut.map(([metric, value]) => ({ metric: String(metric), value })),
    })
    notify('Summary exported to PDF.')
  }
  return (
    <>
      <div className="page-head"><div><p className="eyebrow">Admin</p><h1>Reports</h1><p className="sub">Live figures from invoices, payroll, expenses and contracts.</p></div><button className="btn btn-primary" onClick={exportSummary}><Download size={16} /> Export summary</button></div>
      <div className="kpi-row">
        {[['Monthly contract value', money(contractsValue), 'tone-sand'], ['Collected from clients', money(paid), 'tone-good'], ['Still outstanding', money(out), 'tone-warn']].map(([l, v, t]) => <div className="panel stat" key={l}><div className="stat-top">{l}</div><div className="stat-val">{v}</div></div>)}
      </div>
      <div className="grid-3">
        <article className="panel panel-pad"><div className="panel-head"><h2>Cash position</h2></div>
          {[['Collected', money(paid)], ['Expenses', `− ${money(exp)}`], ['Payroll (net)', `− ${money(pay)}`]].map(([a, b]) => <div className="report-line" key={a}><span>{a}</span><b>{b}</b></div>)}
          <div className="report-line"><span><b>Balance</b></span><b style={{ color: margin < 0 ? 'var(--bad)' : 'var(--good)' }}>{money(margin)}</b></div></article>
        <article className="panel panel-pad"><div className="panel-head"><h2>Expenses by category</h2></div>{byCat.map(([k, v]) => <div className="report-line" key={k}><span>{k}</span><b>{money(v)}</b></div>)}</article>
        <article className="panel panel-pad"><div className="panel-head"><h2>Invoiced by client</h2></div>{byClient.map(([k, v]) => <div className="report-line" key={k}><span>{k}</span><b>{money(v)}</b></div>)}</article>
      </div>
    </>
  )
}

export function Notifications() {
  const { data } = useStore()
  const items = [
    ...(data.incidents || []).filter(i => i.status === 'Open').map(i => ({ k: i.id, icon: AlertTriangle, tone: 'bad', title: `Open incident: ${i.title}`, sub: `${i.site} · ${i.severity} severity`, href: '/portal/incidents' })),
    ...(data.leave || []).filter(i => i.status === 'Pending').map(i => ({ k: i.id, icon: CalendarDays, tone: 'warn', title: `Leave request from ${i.guard}`, sub: `${i.type} · ${i.days} days`, href: '/portal/leave' })),
    ...(data.licences || []).filter(i => i.status !== 'Valid').map(i => ({ k: i.id, icon: BadgeCheck, tone: i.status === 'Expired' ? 'bad' : 'warn', title: `${i.type} ${String(i.status).toLowerCase()}: ${i.holder}`, sub: `Expiry ${i.expires}`, href: '/portal/licences' })),
    ...(data.invoices || []).filter(i => i.status === 'Overdue').map(i => ({ k: i.id, icon: Receipt, tone: 'bad', title: `Overdue invoice ${i.ref}`, sub: `${i.client} · ${money(i.amount)}`, href: '/portal/invoices' })),
    ...(data.messages || []).filter(i => i.status === 'New').map(i => ({ k: i.id, icon: MessageSquare, tone: 'info', title: `New message from ${i.name}`, sub: String(i.subject), href: '/portal/messages' })),
    ...(data.quotes || []).filter(i => i.status === 'New').map(i => ({ k: i.id, icon: FileQuestion, tone: 'info', title: `New quote request from ${i.name}`, sub: `${i.service} · ${i.company || 'Private'}`, href: '/portal/quotes' })),
    ...(data['hourly-reports'] || []).filter(h => h.status === 'missed' || h.status === 'late' || h.status === 'unable').slice(0, 40).map(h => ({ k: `hourly-${h.id}`, icon: AlertTriangle, tone: h.status === 'missed' ? 'bad' : 'warn', title: `Hourly ${String(h.status)}: ${h.guardName || h.guard || 'guard'}`, sub: `${h.siteName || h.site || 'site'} · ${h.hourStartLocal || ''}`, href: '/portal/site-monitoring' })),
    ...(data.platform_notifications || []).slice(-20).reverse().map(n => ({ k: `platform-${n.id}`, icon: MessageSquare, tone: 'info', title: String(n.subject || 'Message from platform'), sub: String(n.body || ''), href: '/portal/notifications' })),
  ]
  return (
    <>
      <div className="page-head"><div><p className="eyebrow">Inbox</p><h1>Notifications</h1><p className="sub">Things that need a decision or a follow-up.</p></div></div>
      <div className="panel panel-pad">
        {items.length === 0 && <div className="empty">You are all caught up.</div>}
        {items.map(n => <Link key={n.k} href={n.href} className="feed-row" style={{ alignItems: 'center' }}><span className={`feed-ico tone-${n.tone}`}><n.icon size={17} /></span><div><strong>{n.title}</strong><span>{n.sub}</span></div></Link>)}
      </div>
    </>
  )
}

export function AuditLogs() {
  const { data } = useStore()
  const [q, setQ] = useState('')
  const rows = (data.audit || []).filter(r => !q || Object.values(r).join(' ').toLowerCase().includes(q.toLowerCase()))
  const exportCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
    const head = ['When', 'User', 'Action', 'Module', 'Record']
    const body = rows.map(r => [r.time, r.user, r.action, r.module, r.detail].map(esc).join(','))
    const blob = new Blob([[head.join(','), ...body].join('\r\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `audit-log-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }
  return (
    <>
      <div className="page-head"><div><p className="eyebrow">Admin</p><h1>Audit Logs</h1><p className="sub">Every create, edit, delete and sign-in, newest first.</p></div></div>
      <div className="toolbar"><div className="search"><input className="input" placeholder="Filter by user, action or record…" value={q} onChange={e => setQ(e.target.value)} aria-label="Filter audit log" /></div><button className="btn" type="button" onClick={exportCsv}><Download size={16} /> Export CSV</button></div>
      <div className="panel"><div className="table-wrap"><table className="tbl"><thead><tr><th>When</th><th>User</th><th>Action</th><th>Module</th><th>Record</th></tr></thead><tbody>
        {rows.slice(0, 100).map(r => <tr key={r.id as string}><td>{new Date(String(r.time)).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td><td>{r.user}</td><td><span className={`pill ${r.action === 'Deleted' ? 'bad' : r.action === 'Created' ? 'good' : 'info'}`}>{r.action}</span></td><td>{r.module}</td><td className="clip">{r.detail}</td></tr>)}
      </tbody></table>{rows.length === 0 && <div className="empty">No matching entries.</div>}</div></div>
    </>
  )
}

export function SettingsView() {
  const { settings, saveSettings, notify } = useStore()
  const [v, setV] = useState({ ...settings } as Record<string, string>)
  const f = (k: string, label: string, full = false) => <label className={`field ${full ? 'full' : ''}`} style={full ? { gridColumn: '1 / -1' } : undefined}><span>{label}</span><input className="input" value={v[k] || ''} onChange={e => setV(p => ({ ...p, [k]: e.target.value }))} /></label>
  return (
    <>
      <div className="page-head"><div><p className="eyebrow">Admin</p><h1>System Settings</h1><p className="sub">Company details for the public website, plus the rules used by the payroll run.</p></div></div>
      <form className="panel panel-pad" onSubmit={e => { e.preventDefault(); const { id, ...rest } = v; saveSettings({ ...rest, whatsapp: String(rest.whatsapp).replace(/\D/g, '') }); notify('Settings saved.') }}>
        <div className="panel-head"><h2>Company logo</h2></div>
        <div className="field full" style={{ gridColumn: '1 / -1', marginBottom: 22 }}>
          <span>Logo</span>
          <ImageUpload value={v.logo || ''} onChange={val => setV(p => ({ ...p, logo: val }))} maxDim={512} keepAlpha trim hint="Used in the website header and footer, and in the portal. Transparent margins are trimmed automatically so the logo fills its tile. A PNG or SVG works best." />
        </div>
        <div className="form-grid">
          {f('companyName', 'Company name')}{f('phone', 'Phone number')}
          {f('whatsapp', 'WhatsApp number (digits only, with country code)')}{f('email', 'Public email (optional)')}
          {f('address', 'Address / area')}{f('hours', 'Opening hours note')}
          {f('tagline', 'Tagline', true)}
        </div>
        <div className="panel-head" style={{ marginTop: 26 }}><div><p className="eyebrow" style={{ margin: 0 }}>Payroll</p><h2>Pay rules</h2></div></div>
        <div className="form-grid">
          {f('dailyRate', 'Daily rate (P)')}{f('standardDays', 'Standard paid days per month')}
          {f('shiftHours', 'Standard shift hours (missed hourly report deducts 1 hour)')}
          {f('phFactor', 'Public holiday factor (0.6667 = ⅔ day)')}{f('restFactor', 'Rest day factor (1 = full day)')}
          {f('sickFactor', 'Paid sick leave factor (1.3333 = 4⁄3 day)')}{f('annualFactor', 'Paid annual leave factor (1.3333 = 4⁄3 day)')}
        </div>
        <div style={{ display: 'flex', gap: 10, marginTop: 22 }}><button className="btn btn-primary" type="submit">Save settings</button></div>
      </form>
      <SecuritySettings />
      <LicencePanel />
    </>
  )
}

export function Cctv() {
  const { data, session, add, update, remove, notify } = useStore()
  const [now, setNow] = useState(() => new Date())
  const [msg, setMsg] = useState('')
  const [active, setActive] = useState<number | null>(null)
  const [fs, setFs] = useState(false)
  const [editor, setEditor] = useState<number | 'new' | null>(null)
  const [form, setForm] = useState({ name: '', site: '', ip: '', rtsp: '', status: 'Online' })
  const [tick, setTick] = useState(0)
  const [failed, setFailed] = useState<Record<string, boolean>>({})
  const [viewFailed, setViewFailed] = useState(false)
  const camRef = useRef<HTMLDivElement>(null)
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t) }, [])
  useEffect(() => { const t = setInterval(() => { setTick(v => v + 1); setFailed({}) }, 5000); return () => clearInterval(t) }, [])
  useEffect(() => { const h = () => setFs(!!document.fullscreenElement); document.addEventListener('fullscreenchange', h); return () => document.removeEventListener('fullscreenchange', h) }, [])

  const cameras = data.cameras || []
  const chat = data.chat || []
  const calls = data.calls || []
  const stamp = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  const dateStamp = now.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
  const online = cameras.filter(c => c.status === 'Online').length
  const openIncidents = (data.incidents || []).filter(i => i.status === 'Open' || i.status === 'Investigating').length
  const view = active !== null ? cameras[active] : null
  const viewId = view ? String(view.id ?? '') : ''
  const viewHasStream = view ? Boolean(String(view.rtsp || '').trim() || String(view.ip || '').trim()) : false
  const viewOnline = view ? String(view.status || 'Online') === 'Online' : false
  const sites = (data.sites || []).map(s => String(s.name || '')).filter(Boolean)

  const openAdd = () => { setForm({ name: '', site: '', ip: '', rtsp: '', status: 'Online' }); setEditor('new') }
  const openEdit = (i: number) => {
    const c = cameras[i]
    setForm({ name: String(c.name || ''), site: String(c.site || ''), ip: String(c.ip || ''), rtsp: String(c.rtsp || ''), status: String(c.status || 'Online') })
    setEditor(i)
  }
  const saveCam = (e: React.FormEvent) => {
    e.preventDefault()
    const name = form.name.trim()
    if (!name) { notify('Camera name is required.'); return }
    const payload = { name, site: form.site.trim(), ip: form.ip.trim(), rtsp: form.rtsp.trim(), status: form.status }
    if (editor === 'new') add('cameras', payload, session?.name)
    else if (typeof editor === 'number') update('cameras', String(cameras[editor].id), payload)
    notify(editor === 'new' ? 'Camera added.' : 'Camera updated.')
    setFailed({})
    setEditor(null)
  }
  const deleteCam = () => {
    if (typeof editor !== 'number') return
    remove('cameras', String(cameras[editor].id))
    notify('Camera removed.')
    setEditor(null)
  }

  const send = (e: React.FormEvent) => {
    e.preventDefault()
    const text = msg.trim()
    if (!text) return
    add('chat', { from: session?.name || 'Control Room', text, time: stamp }, session?.name)
    setMsg('')
  }
  const logCall = (topic: string) => {
    add('calls', { caller: 'Control room note', number: '', topic, time: stamp, from: 'Other', status: 'New', notes: 'Logged from the camera wall.' }, session?.name)
    notify('Call logged.')
  }
  const toggleFs = () => {
    const el = camRef.current
    if (!el) return
    if (document.fullscreenElement) document.exitFullscreen()
    else el.requestFullscreen?.()
  }

  return (
    <>
      <div className="page-head"><div><p className="eyebrow">Control Room</p><h1>CCTV &amp; Cameras</h1><p className="sub">Live camera wall. Click any feed to enlarge, then flag an incident or log a call.</p></div><button className="btn btn-primary" onClick={openAdd}><Plus size={16} /> Add camera</button></div>
      <div className="kpi-row">
        {[['Cameras online', `${online} / ${cameras.length}`, 'tone-good'], ['Open incidents', openIncidents, openIncidents ? 'tone-warn' : 'tone-good'], ['Control room', dateStamp, 'tone-sand']].map(([l, v, t]) => (
          <div className="panel stat" key={String(l)}><div className="stat-top">{l}<span className={`stat-ico ${t}`}><Camera size={17} /></span></div><div className="stat-val">{v}</div></div>
        ))}
      </div>
      <div className="cctv-grid">
        {cameras.map((c, i) => {
          const id = String(c.id ?? i)
          const hasStream = Boolean(String(c.rtsp || '').trim() || String(c.ip || '').trim())
          const online = String(c.status || 'Online') === 'Online'
          return (
            <div className="cam-wrap" key={id}>
              <button type="button" className="cam" onClick={() => { setViewFailed(false); setActive(i) }} aria-label={`Open ${String(c.name)}`} title={`${String(c.name)} — click to enlarge`}>
                <div className="cam-feed" style={{ backgroundImage: `radial-gradient(circle at ${20 + (i * 9) % 60}% ${25 + (i * 7) % 50}%, rgba(150,170,185,.10), transparent 60%), repeating-linear-gradient(0deg, rgba(255,255,255,.03) 0 1px, transparent 1px 3px)` }} />
                {hasStream && online && !failed[id] && (
                  <img className="cam-stream" src={`/api/cctv/snapshot?id=${encodeURIComponent(id)}&t=${tick}`} alt="" referrerPolicy="no-referrer" onError={() => setFailed(f => ({ ...f, [id]: true }))} />
                )}
                <span className="cam-scan" />
                {!online ? <span className="cam-off">{String(c.status || 'Offline').toUpperCase()}</span>
                  : !hasStream ? <span className="cam-off">NO STREAM</span>
                  : failed[id] ? <span className="cam-off">SIGNAL LOST</span>
                  : <span className="cam-live">● LIVE</span>}
                <span className="cam-time">{stamp}</span>
                <span className="cam-zoom"><Maximize2 size={20} /></span>
                <div className="cam-foot">
                  <div><strong>{String(c.name)}</strong><small>{[c.site, c.ip].filter(Boolean).map(String).join(' · ') || 'No site or IP set'}</small></div>
                </div>
              </button>
              <button type="button" className="cam-edit" onClick={() => openEdit(i)} aria-label={`Rename or remove ${String(c.name)}`} title="Rename or remove"><Pencil size={15} /></button>
            </div>
          )
        })}
        {cameras.length === 0 && <div className="empty">No cameras configured.</div>}
      </div>
      <div className="grid-2" style={{ marginTop: 18 }}>
        <article className="panel panel-pad">
          <div className="panel-head"><h2>Control-room chat</h2><span className="pill info">{chat.length}</span></div>
          <div className="chat">
            {chat.map((c, i) => (
              <div className="chat-row" key={String(c.id ?? i)}>
                <span className="chat-av">{String(c.from || 'C').split(' ').map(s => s[0]).slice(0, 2).join('').toUpperCase()}</span>
                <div style={{ minWidth: 0 }}><strong>{String(c.from)}</strong> <span style={{ fontSize: 11, color: 'var(--faint)' }}>{String(c.time)}</span><span style={{ display: 'block' }}>{String(c.text)}</span></div>
              </div>
            ))}
            {chat.length === 0 && <div className="empty">No messages yet.</div>}
          </div>
          <form className="chat-form" onSubmit={send}>
            <input className="input" placeholder="Message the control room…" value={msg} onChange={e => setMsg(e.target.value)} aria-label="Chat message" />
            <button className="btn btn-primary" type="submit" aria-label="Send"><Send size={16} /></button>
          </form>
        </article>
        <article className="panel panel-pad">
          <div className="panel-head"><h2>Recent calls</h2><Link className="pill info" href="/portal/calls">Call log</Link></div>
          <div className="chat">
            {calls.slice(0, 6).map((c, i) => (
              <div className="chat-row" key={String(c.id ?? i)}>
                <span className="chat-av" style={{ background: 'var(--surface-2)', color: 'var(--ink)' }}>{String(c.caller || 'C')[0]}</span>
                <div style={{ minWidth: 0 }}><strong>{String(c.caller)}</strong> <span style={{ fontSize: 11, color: 'var(--faint)' }}>{String(c.time)}</span><span style={{ display: 'block' }}>{String(c.topic)}{c.status ? ` · ${String(c.status)}` : ''}</span></div>
              </div>
            ))}
            {calls.length === 0 && <div className="empty">No calls logged.</div>}
          </div>
          <div style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid var(--line)', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button className="btn" onClick={() => logCall('Camera check')}><Phone size={16} /> Log a call</button>
            <Link className="btn btn-primary" href="/portal/incidents"><AlertTriangle size={16} /> Flag incident</Link>
          </div>
        </article>
      </div>

      {view && (
        <Modal title={`Camera — ${String(view.name)}`} width={1360} onClose={() => { if (document.fullscreenElement) document.exitFullscreen(); setActive(null) }}>
          <div className="cam-view" ref={camRef}>
            <div className="cam-feed" style={{ backgroundImage: `repeating-linear-gradient(0deg, rgba(255,255,255,.03) 0 1px, transparent 1px 3px), radial-gradient(circle at 30% 25%, rgba(150,170,185,.12), transparent 62%)` }} />
            {viewHasStream && viewOnline && !viewFailed && (
              <img className="cam-stream" src={`/api/cctv/stream?id=${encodeURIComponent(viewId)}`} alt={`${String(view.name)} live feed`} referrerPolicy="no-referrer" onError={() => setViewFailed(true)} />
            )}
            <span className="cam-scan" />
            {!viewOnline ? <span className="cam-off">{String(view.status || 'Offline').toUpperCase()}</span>
              : !viewHasStream ? <span className="cam-off">NO STREAM</span>
              : viewFailed ? <span className="cam-off">SIGNAL LOST</span>
              : <span className="cam-live">● LIVE</span>}
            <span className="cam-time">{stamp}</span>
            <button type="button" className="cam-fs" onClick={toggleFs} aria-label={fs ? 'Exit full screen' : 'Full screen'}>
              {fs ? <Minimize2 size={16} /> : <Maximize2 size={16} />} {fs ? 'Exit' : 'Expand'}
            </button>
          </div>
          <div className="cam-view-body">
            <div className="cam-view-meta"><h3>{String(view.name)}</h3><small>{[view.site, view.ip].filter(Boolean).map(String).join(' · ') || 'No site or IP set'} · {String(view.status || 'Online')}</small></div>
            <div className="cam-view-actions">
              <button className="btn" onClick={() => { if (active !== null) { setActive(null); openEdit(active) } }}><Pencil size={16} /> Rename / edit</button>
              <button className="btn" onClick={() => { if (active !== null) { remove('cameras', String(view.id)); notify('Camera removed.'); setActive(null) } }}><Trash2 size={16} /> Remove</button>
              <button className="btn" onClick={() => logCall(`Camera check — ${String(view.name)}`)}><Phone size={16} /> Log a call</button>
              <Link className="btn btn-primary" href="/portal/incidents"><AlertTriangle size={16} /> Flag incident</Link>
            </div>
          </div>
          <div className="cam-view-stats">
            <div><small>Site</small><strong>{String(view.site) || '—'}</strong></div>
            <div><small>IP address</small><strong>{String(view.ip) || 'Not set'}</strong></div>
            <div><small>Status</small><strong>{String(view.status || 'Online')}</strong></div>
            <div><small>RTSP</small><strong>{String(view.rtsp || '').trim() ? 'Configured' : viewHasStream ? 'From IP' : 'Not set'}</strong></div>
            <div><small>Time</small><strong>{stamp}</strong></div>
          </div>
        </Modal>
      )}

      {editor !== null && (
        <Modal title={editor === 'new' ? 'Add camera' : 'Edit camera'} onClose={() => setEditor(null)}>
          <form onSubmit={saveCam}>
            <div className="modal-body">
              <label className="field full"><span>Camera name <i>*</i></span>
                <input className="input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. Main Gate" required autoFocus />
              </label>
              <label className="field"><span>Site</span>
                <input className="input" list="cctv-sites" value={form.site} onChange={e => setForm({ ...form, site: e.target.value })} placeholder="Select or type a site…" autoComplete="off" />
                <datalist id="cctv-sites">{sites.map(s => <option key={s} value={s} />)}</datalist>
              </label>
              <label className="field"><span>IP address</span>
                <input className="input" value={form.ip} onChange={e => setForm({ ...form, ip: e.target.value })} placeholder="192.168.1.64" autoComplete="off" />
              </label>
              <label className="field full"><span>RTSP URL</span>
                <input className="input" value={form.rtsp} onChange={e => setForm({ ...form, rtsp: e.target.value })} placeholder="rtsp://user:pass@192.168.1.64:554/stream1" autoComplete="off" spellCheck={false} />
                <small style={{ color: 'var(--faint)', fontSize: 11.5 }}>Paste the camera&apos;s full RTSP URL (HTTP/HTTPS MJPEG links also work). If left blank, the portal tries rtsp://&lt;ip&gt;:554/.</small>
              </label>
              <label className="field"><span>Status</span>
                <select className="input select" value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}>
                  <option>Online</option><option>Offline</option><option>Maintenance</option>
                </select>
              </label>
            </div>
            <div className="modal-foot">
              {editor !== 'new' && <button type="button" className="btn btn-danger" onClick={deleteCam}><Trash2 size={15} /> Delete</button>}
              <button type="button" className="btn" onClick={() => setEditor(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary">{editor === 'new' ? 'Add camera' : 'Save changes'}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}

export function Calls() {
  const { data, add, remove, update, session, notify } = useStore()
  const [v, setV] = useState({ caller: '', number: '', topic: '', time: '', from: 'Client', status: 'New', notes: '' })
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!v.caller.trim() || !v.topic.trim()) { notify('Caller and topic are required.'); return }
    add('calls', { ...v, time: v.time || new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) }, session?.name)
    notify('Call logged.')
    setV({ caller: '', number: '', topic: '', time: '', from: 'Client', status: 'New', notes: '' })
  }
  const rows = data.calls || []
  return (
    <>
      <div className="page-head"><div><p className="eyebrow">Control Room</p><h1>Call Handling</h1><p className="sub">Log calls from clients, staff and guards so the whole room can see them.</p></div></div>
      <div className="grid-2" style={{ gridTemplateColumns: '1fr 1.4fr' }}>
        <form className="panel panel-pad" onSubmit={submit}>
          <div className="panel-head"><h2>Log a call</h2></div>
          <div className="form-grid" style={{ gap: 14 }}>
            <label className="field full"><span>Caller *</span><input className="input" value={v.caller} onChange={e => setV(p => ({ ...p, caller: e.target.value }))} /></label>
            <label className="field"><span>Phone</span><input className="input" type="tel" value={v.number} onChange={e => setV(p => ({ ...p, number: e.target.value }))} /></label>
            <label className="field"><span>Time</span><input className="input" placeholder="14:32" value={v.time} onChange={e => setV(p => ({ ...p, time: e.target.value }))} /></label>
            <label className="field full"><span>Topic *</span><input className="input" value={v.topic} onChange={e => setV(p => ({ ...p, topic: e.target.value }))} /></label>
            <label className="field"><span>Caller type</span><select className="input select" value={v.from} onChange={e => setV(p => ({ ...p, from: e.target.value }))}><option>Client</option><option>Staff</option><option>Guard</option><option>Vendor</option><option>Other</option></select></label>
            <label className="field"><span>Status</span><select className="input select" value={v.status} onChange={e => setV(p => ({ ...p, status: e.target.value }))}><option>New</option><option>In progress</option><option>Resolved</option><option>Escalated</option></select></label>
            <label className="field full"><span>Notes</span><textarea className="input" rows={3} value={v.notes} onChange={e => setV(p => ({ ...p, notes: e.target.value }))} /></label>
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 16 }}><button className="btn btn-primary" type="submit"><Plus size={16} /> Log call</button></div>
        </form>
        <article className="panel panel-pad">
          <div className="panel-head"><h2>Call log</h2><span className="pill info">{rows.length}</span></div>
          <div className="table-wrap">
            <table className="tbl"><thead><tr><th>Time</th><th>Caller</th><th>Topic</th><th>Status</th><th></th></tr></thead><tbody>
              {rows.map(r => (
                <tr key={String(r.id)}>
                  <td>{String(r.time)}</td>
                  <td className="first">{String(r.caller)}<small style={{ display: 'block', color: 'var(--muted)', fontSize: 12 }}>{String(r.from)}</small></td>
                  <td className="clip">{String(r.topic)}{r.notes ? <small style={{ display: 'block', color: 'var(--muted)', fontSize: 12 }}>{String(r.notes)}</small> : null}</td>
                  <td><select className="row-status" value={String(r.status)} onChange={e => { update('calls', String(r.id), { status: e.target.value }); notify('Status updated.') }} aria-label="Call status"><option>New</option><option>In progress</option><option>Resolved</option><option>Escalated</option></select></td>
                  <td><button className="row-btn del" onClick={() => { remove('calls', String(r.id)); notify('Call deleted.') }} aria-label="Delete"><Trash2 size={16} /></button></td>
                </tr>
              ))}
            </tbody></table>
            {rows.length === 0 && <div className="empty">No calls logged yet.</div>}
          </div>
        </article>
      </div>
    </>
  )
}
