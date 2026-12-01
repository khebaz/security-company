'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import {
  BookOpen, CheckCircle2, ClipboardCheck, Clock3, Copy, DoorOpen, MapPin,
  MessageCircle, Navigation, Phone, RefreshCw, Route, Siren, Users, VolumeX, X,
} from 'lucide-react'
import { toneOf, type Rec } from '@/lib/modules'
import { useStore, today } from '@/lib/store'

const isTime = (v: unknown) => /^\d{1,2}:\d{2}$/.test(String(v || ''))
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

/* ---------- date-aware worked minutes (mirrors the attendance module) ---------- */

/** Same math the Attendance module applies: whole days between the check-in and
 *  check-out dates plus the clock difference, so a shift from 07:47 yesterday
 *  to 09:12 today counts 25h 25m everywhere — board, module and payroll. */
function attMinutes(r: Rec): number | null {
  if (!isTime(r.clockIn) || !isTime(r.clockOut)) return null
  const [ah, am] = String(r.clockIn).split(':').map(Number)
  const [bh, bm] = String(r.clockOut).split(':').map(Number)
  const inDate = DAY_RE.test(String(r.date || '')) ? String(r.date) : ''
  const outDate = DAY_RE.test(String(r.clockOutDate || '')) ? String(r.clockOutDate) : inDate
  let days = 0
  if (inDate && outDate) days = Math.round((Date.parse(outDate + 'T00:00:00') - Date.parse(inDate + 'T00:00:00')) / 86400000)
  let m = days * 1440 + bh * 60 + bm - (ah * 60 + am)
  if (m < 0 && (!outDate || outDate === inDate)) m += 1440 // night shift past midnight
  if (m < 0) m = 0
  return m
}

function fmtMins(m: number | null): string {
  if (m == null) return '—'
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`
}

/** Short "28 Oct" for change-of-date rows on the board. */
function shortDate(iso: unknown): string {
  if (!DAY_RE.test(String(iso || ''))) return ''
  const d = new Date(String(iso) + 'T00:00:00')
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

/** Initials for the ops-wall chips (same convention as the admin wall). */
const ini = (n: string) => n.split(' ').filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase()

/* ---------- site GPS row (unchanged behaviour) ---------- */

function parseCoord(raw: string): number | null {
  const s = String(raw || '').trim().replace(/[()°'\"]/g, '').replace(/\u2212|[\u2013\u2014]/g, '-').replace(/,/g, '.')
  const m = s.match(/-?\d+(?:\.\d+)?/g)
  const n = m ? Number(m[0]) : NaN
  return Number.isFinite(n) ? n : null
}

function parseCoords(latRaw: string, lngRaw: string): { lat: number; lng: number } | null {
  const pair = latRaw.includes(',') ? latRaw.split(',') : []
  const lat = parseCoord(pair[0] ?? latRaw)
  const lng = pair.length > 1 ? parseCoord(pair[pair.length - 1]) : parseCoord(lngRaw)
  if (lat == null || lng == null) return null
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null
  return { lat, lng }
}

function SiteGpsRow({ site, onSave }: { site: Rec; onSave: (id: string, patch: Record<string, string>) => void }) {
  const [lat, setLat] = useState(String(site.lat ?? ''))
  const [lng, setLng] = useState(String(site.lng ?? ''))
  const [saved, setSaved] = useState(false)
  const dirty = lat !== String(site.lat ?? '') || lng !== String(site.lng ?? '')
  const parsed = parseCoords(lat, lng)
  const has = parsed != null
  // Botswana is in the southern hemisphere: the phone's GPS reports latitude
  // negative. A pasted "+24.59" would make every guard check-in read "X m away"
  // even standing at the gate — flip the sign on save when it is Botswana-sized.
  const fixed = parsed ? { lat: parsed.lat > 0 && Math.abs(parsed.lat) < 35 ? -parsed.lat : parsed.lat, lng: parsed.lng } : null
  const signFixed = !!fixed && !!parsed && fixed.lat !== parsed.lat
  // A missing minus and a swapped pair look alike at this size, so also offer a
  // one-click swap; the maps link verifies which one is right.
  const swappable = parsed != null && Math.abs(parsed.lat) >= 15 && Math.abs(parsed.lat) <= 35 && Math.abs(parsed.lng) >= 15 && Math.abs(parsed.lng) <= 35
  return (
    <div className="ctl-gps-row">
      <div className="ctl-gps-name">
        <span className={`stat-ico tone-${has ? 'good' : 'warn'}`} style={{ width: 30, height: 30 }}><MapPin size={15} /></span>
        <div><b>{String(site.name)}</b><small>{String(site.client || site.location || 'Unassigned client')}</small></div>
      </div>
      <input className="input" value={lat} onChange={e => { setLat(e.target.value); setSaved(false) }} placeholder="Latitude e.g. -24.593486" aria-label={`${String(site.name)} latitude`} inputMode="decimal" />
      <input className="input" value={lng} onChange={e => { setLng(e.target.value); setSaved(false) }} placeholder="Longitude e.g. 24.748059" aria-label={`${String(site.name)} longitude`} inputMode="decimal" />
      <div className="ctl-gps-act">
        <button className="btn btn-sm btn-primary" disabled={!dirty} onClick={() => { if (fixed) { onSave(String(site.id), { lat: String(fixed.lat), lng: String(fixed.lng) }); setSaved(true) } }}>{saved && !dirty ? 'Saved' : 'Save'}</button>
        {swappable && <button className="btn btn-sm" title="If the pin falls in the wrong place, latitude and longitude are probably swapped — switch them" onClick={() => { setLat(lng); setLng(lat); setSaved(false) }}>Swap</button>}
        {has
          ? <a className="row-btn" href={`https://www.google.com/maps?q=${fixed!.lat},${fixed!.lng}`} target="_blank" rel="noreferrer" title="Verify on map" aria-label="Verify on map"><Navigation size={15} /></a>
          : <span className="ctl-gps-warn">No GPS</span>}
      </div>
      {(signFixed || swappable) && (
        <div style={{ gridColumn: '1 / -1', marginTop: -4 }}>
          {signFixed && <small style={{ color: 'var(--warn)', fontSize: 12 }}>Sign corrected on save — Botswana latitudes are negative (e.g. -24.59), matching the guard phone GPS. </small>}
          {swappable && <small style={{ color: 'var(--muted)', fontSize: 12 }}>Tap the map arrow to verify the pin sits on the real post; use Swap if it lands in the wrong place.</small>}
        </div>
      )}
    </div>
  )
}

/* ---------- SOS audio alarm ---------- */

function beep() {
  try {
    const win = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }
    const Ctx = win.AudioContext || win.webkitAudioContext
    if (!Ctx) return
    const ctx = new Ctx()
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = 'square'
    o.frequency.value = 900
    g.gain.value = 0.07
    o.connect(g)
    g.connect(ctx.destination)
    o.start()
    o.stop(ctx.currentTime + 0.22)
    window.setTimeout(() => ctx.close().catch(() => {}), 500)
  } catch { /* audio unavailable — silent fallback */ }
}

/* ==================================================================== */

/* ---------- deployment map (Leaflet + satellite tiles, no embedded iframe) ---------- */

type MapSite = { name: string; lat: number; lng: number }

/** Embedded map tiles via <iframe> can be blocked by the browser's
 *  third-party-content rules ("this content is blocked"). Rendering the tiles
 *  directly as images sidesteps that entirely, so the map never blanks out. */
function DeploymentMap({ sites }: { sites: MapSite[] }) {
  const ref = useRef<HTMLDivElement | null>(null)
  const [state, setState] = useState<'load' | 'ok' | 'fail'>('load')

  useEffect(() => {
    let cancelled = false
    const done = (ok: boolean) => { if (!cancelled) setState(ok ? 'ok' : 'fail') }
    ;(window as unknown as { __ctlMap?: { remove: () => void } }).__ctlMap?.remove()

    const build = () => {
      try {
        /* eslint-disable @typescript-eslint/no-explicit-any */
        const L = (window as unknown as { L?: any }).L
        if (!L || !ref.current) return
        const map = L.map(ref.current, { scrollWheelZoom: false }).setView([sites[0].lat, sites[0].lng], 12)
        L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
          maxZoom: 18,
          attribution: 'Imagery &copy; Esri, Maxar',
        }).addTo(map)
        const group = L.featureGroup()
        for (const s of sites) {
          // HTML pin (divIcon) — no icon images shipped in the package, and it
          // styles cleanly against the site palette.
          const pin = L.divIcon({ className: '', iconAnchor: [14, 30], iconSize: [28, 30], html: `<span class="ctl-pin"><svg width="22" height="28" viewBox="0 0 22 28"><path d="M11 0C4.9 0 0 4.9 0 11c0 7.4 9.3 15.9 10.4 16.9a1 1 0 0 0 1.3 0C12.7 26.9 22 18.4 22 11 22 4.9 17.1 0 11 0z" fill="#c0392b"/><circle cx="11" cy="11" r="4.6" fill="#fff"/></svg></span>` })
          L.marker([s.lat, s.lng], { icon: pin, title: s.name })
            .bindTooltip(s.name, { permanent: true, direction: 'bottom', offset: [0, 6] })
            .addTo(group)
        }
        group.addTo(map)
        map.fitBounds(group.getBounds().pad(0.35))
        ;(window as unknown as { __ctlMap?: unknown }).__ctlMap = map
        done(true)
      } catch { done(false) }
    }

    const win = window as unknown as { L?: unknown }
    if (win.L) { build(); return () => { cancelled = true } }
    // Leaflet is served from our own origin under /vendor (the site CSP only
    // allows 'self' for scripts/styles, and the CDN route also broke the
    // offline-friendly story). A 404 here is a fixable file problem, not a
    // browser embed block.
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = '/vendor/leaflet/leaflet.css'
    document.head.appendChild(link)
    const script = document.createElement('script')
    script.src = '/vendor/leaflet/leaflet.js'
    script.async = true
    script.onload = build
    script.onerror = () => done(false)
    document.head.appendChild(script)
    const timer = window.setTimeout(() => { if (!win.L) done(false) }, 10000)
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [sites])

  return (
    <>
      {state !== 'fail' && <div ref={ref} className="ctl-leaflet" style={{ height: 340, borderRadius: 12, border: '1px solid var(--line)' }} aria-label="Deployment map" />}
      {state === 'fail' && <p className="ctl-ow-hint">The map library could not load from the network. Use the arrow buttons next to each site below — they open the exact post location in Google Maps.</p>}
    </>
  )
}

export default function ControlDashboard() {
  const { data, update, notify, session, refresh } = useStore()
  const dateISO = today()
  const [attFilter, setAttFilter] = useState<'today' | 'all'>('today')
  const [now, setNow] = useState<Date | null>(null)
  const [handoverSite, setHandoverSite] = useState<string>('__all')
  const [mutedUntil, setMutedUntil] = useState(0)
  const prevSosCount = useRef<number | null>(null)

  useEffect(() => {
    setNow(new Date())
    const t = setInterval(() => setNow(new Date()), 60000)
    return () => clearInterval(t)
  }, [])

  const c = useMemo(() => {
    const att = data.attendance || []
    const todays = att.filter(a => a.date === dateISO)
    // Duty = the guard still has an OPEN shift, whichever date it started —
    // a night guard who checked in yesterday 18:00 is on duty this morning.
    const openShifts = new Map(att.filter(a => isTime(a.clockIn) && !a.clockOut).map(a => [String(a.guard), a] as const))
    const onDuty = att.filter(a => isTime(a.clockIn) && !a.clockOut)
    const incidents = data.incidents || []
    const openInc = incidents.filter(i => i.status === 'Open' || i.status === 'Investigating')
    const sos = openInc.filter(i => /SOS|PANIC/i.test(String(i.title)) || i.severity === 'Critical')
    const pendingLeave = (data.leave || []).filter(l => l.status === 'Pending')
    const endedToday = todays.filter(a => a.clockOut).length
    const sites = data.sites || []
    const noGps = sites.filter(s => String(s.lat ?? '').trim() === '' || String(s.lng ?? '').trim() === '' || !Number.isFinite(Number(s.lat)) || !Number.isFinite(Number(s.lng)))
    return { att, todays, onDuty, openShifts, openInc, sos, pendingLeave, endedToday, sites, noGps }
  }, [data, dateISO])

  /* ---- no-show / late detection ---- */
  const sickFirst = useMemo(() => [...c.pendingLeave].sort((a, b) => (a.type === 'Sick' ? -1 : 0) - (b.type === 'Sick' ? -1 : 0)), [c.pendingLeave])
  const onLeaveToday = useMemo(() => new Set((data.leave || []).filter(l => {
    if (l.status !== 'Approved') return false
    return String(l.from || '') <= dateISO && String(l.to || '') >= dateISO
  }).map(l => String(l.guard))), [data.leave, dateISO])

  const timing = useMemo(() => { // minute of day — null-safe on first render pass
    return now ? now.getHours() * 60 + now.getMinutes() : null
  }, [now])

  const guards = useMemo(() => {
    const dep = data.deployment || []
    const todays = (data.attendance || []).filter(a => a.date === dateISO)
    const list = (data.staff || []).filter(s =>
      s.role === 'Security Guard' || s.role === 'Site Supervisor' || dep.some(d => d.guard === s.name))
    return list.map(s => {
      const d = dep.find(x => x.guard === s.name && x.status === 'Deployed') || dep.find(x => x.guard === s.name)
      const open = c.openShifts.get(String(s.name)) || null
      const duty = !!open
      const a = open || todays.find(x => x.guard === s.name) || null
      // No-show logic. The board can't excuse a guard the roster expects, so the
      // two fixed shifts set the windows: Morning 06:00 (late after 06:45,
      // no-show after 09:00), Night 18:00 (late after 18:45, no-show after 21:00).
      let flag: '' | 'no-show' | 'late' = ''
      if (!duty && !onLeaveToday.has(String(s.name)) && timing != null) {
        // Morning window: expected from 06:00 (late after 06:45, no-show after
        // 09:00). Night window: 18:00 (late after 18:45, no-show after 21:00).
        // Between midnight and 06:00 it is still the previous night shift, so
        // today's morning roll is not judged yet.
        if (timing >= 18 * 60) flag = timing >= 21 * 60 ? 'no-show' : timing >= 18 * 60 + 45 ? 'late' : ''
        else if (timing >= 6 * 60) flag = timing >= 9 * 60 ? 'no-show' : timing >= 6 * 60 + 45 ? 'late' : ''
      }
      return { s, site: String(d?.site || ''), shift: String(d?.shiftPattern || ''), att: a, duty, flag }
    }).sort((x, y) =>
      (x.flag === 'no-show' ? -1 : y.flag === 'no-show' ? 1 : x.flag === 'late' ? -1 : y.flag === 'late' ? 1 : 0) ||
      Number(y.duty) - Number(x.duty) ||
      String(x.s.name).localeCompare(String(y.s.name)))
  }, [data.deployment, data.attendance, data.staff, dateISO, c.openShifts, onLeaveToday, timing])

  const noShow = useMemo(() => guards.filter(g => g.flag === 'no-show'), [guards])
  const late = useMemo(() => guards.filter(g => g.flag === 'late'), [guards])

  const attRows = useMemo(() => {
    const rows = (attFilter === 'today' ? (data.attendance || []).filter(a => a.date === dateISO) : (data.attendance || []))
    return [...rows].sort((a, b) => String(b.date).localeCompare(String(a.date)))
  }, [data.attendance, attFilter, dateISO])

  const totalMins = useMemo(() => attRows.reduce((sum, a) => sum + (attMinutes(a) || 0), 0), [attRows])

  /* ---- today's activity band ---- */
  const activity = useMemo(() => {
    const inGate = (row: Rec) => row.date === dateISO
    const gate = (data['gate-log'] || []).filter(inGate)
    const visitors = (data.visitors || []).filter(v => v.status === 'On site')
    const patrols = (data.patrols || []).filter(inGate)
    const occ = (data['occurrence-book'] || []).filter(inGate)
    return { gateIn: gate.filter(g => g.direction === 'In').length, gateOut: gate.filter(g => g.direction === 'Out').length, visitorsOn: visitors.length, patrolsDone: patrols.filter(p => p.status === 'Completed').length, patrols: patrols.length, occ: occ.length }
  }, [data, dateISO])

  /* ---- site pins map ---- */
  const mapSites = useMemo(() => c.sites
    .map(s => ({ name: String(s.name), lat: Number(s.lat), lng: Number(s.lng) }))
    .filter(s => Number.isFinite(s.lat) && Number.isFinite(s.lng)), [c.sites])

  /* ---- handover digest ---- */
  const handover = useMemo(() => {
    const siteKey = handoverSite
    const mine = siteKey === '__all' ? (r: Rec) => r.date === dateISO : (r: Rec) => r.date === dateISO && String(r.site) === siteKey
    return {
      att: (data.attendance || []).filter(mine) as Rec[],
      inc: (data.incidents || []).filter(i => i.date === dateISO && (siteKey === '__all' || String(i.site) === siteKey)) as Rec[],
      occ: (data['occurrence-book'] || []).filter(mine) as Rec[],
      vis: (data.visitors || []).filter(v => v.date === dateISO && (siteKey === '__all' || String(v.site) === siteKey)) as Rec[],
      gate: (data['gate-log'] || []).filter(mine) as Rec[],
    }
  }, [data, dateISO, handoverSite])

  useEffect(() => { if (handoverSite !== '__all' && !(c.sites.some(s => String(s.name) === handoverSite))) setHandoverSite('__all') }, [c.sites, handoverSite])

  /* ---- SOS audio + browser notification ---- */
  useEffect(() => {
    const first = prevSosCount.current
    prevSosCount.current = c.sos.length
    if (c.sos.length === 0) return
    // Ask once for the browser-notification permission (needs one user gesture;
    // the first click anywhere on the board covers it).
    if (first == null) {
      const ask = () => { try { Notification.requestPermission().catch(() => {}) } catch {} }
      document.addEventListener('click', ask, { once: true })
    } else if (c.sos.length > first) {
      try {
        if ('Notification' in window && Notification.permission === 'granted') {
          new Notification('SOS received — Port Sahara', { body: c.sos.map(i => `${String(i.title)} — ${String(i.reportedBy || 'guard')} · ${String(i.site || 'no site')}`).join('\n') })
        }
      } catch { /* notifications unavailable */ }
      setMutedUntil(0) // a brand-new SOS always sounds again
    }
  }, [c.sos])

  const alarmRef = useRef<number>(0)
  useEffect(() => {
    if (c.sos.length === 0) return
    const fire = () => { if (Date.now() >= mutedUntil) { beep(); window.setTimeout(beep, 350); window.setTimeout(beep, 700) } }
    fire()
    alarmRef.current = window.setInterval(fire, 6000)
    return () => window.clearInterval(alarmRef.current)
  }, [c.sos.length, mutedUntil])

  const date = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const first = session?.name.split(' ')[0] || ''

  const setStatus = (id: string, status: string, label: string) => { update('incidents', id, { status }); notify(`Report marked ${label}.`) }

  const handoverText = useMemo(() => {
    const who = handoverSite === '__all' ? 'All sites' : handoverSite
    const lines = [`PORT SAHARA — SHIFT HANDOVER — ${dateISO} — ${who}`, '']
    if (!handover.att.length && !handover.inc.length && !handover.occ.length && !handover.vis.length && !handover.gate.length) return lines.join('\n') + '\n(No activity recorded yet today.)'
    if (handover.att.length) {
      lines.push('ATTENDANCE')
      for (const a of handover.att) lines.push(`  ${a.clockIn || '—'} → ${a.clockOut || 'on shift'}  ${a.guard} — ${a.site || 'no site'} (${attMinutes(a) != null ? fmtMins(attMinutes(a)) : 'open'}) [${a.state || ''}]`)
      lines.push('')
    }
    if (handover.inc.length) {
      lines.push('INCIDENTS TODAY')
      for (const i of handover.inc) lines.push(`  ${i.ref || ''} ${i.title} — ${i.severity || ''} — ${i.status}`)
      lines.push('')
    }
    if (handover.occ.length) {
      lines.push('OCCURRENCE BOOK')
      for (const o of handover.occ) lines.push(`  ${o.time || ''} ${String(o.entry).slice(0, 120)} (${o.officer || ''})`)
      lines.push('')
    }
    if (handover.vis.length) {
      lines.push('VISITORS')
      for (const v of handover.vis) lines.push(`  ${v.timeIn || ''} ${v.name} — ${v.company || ''} — ${v.status}`)
      lines.push('')
    }
    if (handover.gate.length) {
      lines.push('GATE LOG')
      for (const g of handover.gate) lines.push(`  ${g.time || ''} ${g.direction} — ${g.person} ${g.vehicle || ''}`)
      lines.push('')
    }
    return lines.join('\n')
  }, [handover, dateISO, handoverSite])

  const copyHandover = async () => {
    try { await navigator.clipboard.writeText(handoverText); notify('Handover copied — paste it in chat or email.') }
    catch {
      const ta = document.createElement('textarea')
      ta.value = handoverText; document.body.appendChild(ta); ta.select()
      try { document.execCommand('copy'); notify('Handover copied.') } catch { notify('Copy failed — select the text manually.') }
      ta.remove()
    }
  }

  const dutyPct = guards.length ? Math.round((c.onDuty.length / guards.length) * 100) : 0
  const gpsOk = c.sites.length - c.noGps.length

  return (
    <div className="ow-wrap ctl-ow">
      <div className="ow-stack">
        <section className="ow-panel ow-hero">
          <svg className="ow-dune" width="250" height="66" viewBox="0 0 260 70" fill="none">
            <circle cx="212" cy="26" r="15" fill="#9fb0ba" opacity=".6" />
            <path d="M0 62 C 50 40 96 62 140 50 S 220 34 260 52" stroke="#5d707c" strokeWidth="2" opacity=".5" />
            <path d="M0 68 C 60 52 110 70 160 60 S 230 48 260 62" stroke="#3d4b55" strokeWidth="1.5" opacity=".4" />
          </svg>
          <div className="ow-hd">
            <div>
              <h2 className="slab">Control Room · Live Ops</h2>
              <div className="sub">{first ? `${first}'s shift · ` : ''}{date} · {c.sites.length} sites on the board</div>
            </div>
            <div className="badge">
              <div className="big mono">{c.onDuty.length}<span style={{ color: 'var(--muted)', fontSize: 22 }}>/{guards.length}</span></div>
              <div className="cap">officers on duty now</div>
              <button className="btn btn-sm ctl-hero-refresh" onClick={() => { refresh(); notify('Live data refreshed.') }}><RefreshCw size={14} /> Refresh</button>
            </div>
          </div>
          <div className="ow-gauge"><i style={{ width: `${dutyPct}%` }} /></div>
          <div className="ow-gauge-x">
            <span>{dutyPct}% of the register on post</span>
            <span>{noShow.length} no-show · {late.length} late · {c.sos.length} SOS</span>
          </div>
          <div className="ow-board">
            <div className="ow-col on">
              <div className="ow-ch"><span className="t">On duty</span><span className="n mono">{c.onDuty.length}</span></div>
              <div className="ow-chips">
                {c.onDuty.slice(0, 11).map(a => <span className="ow-chip" key={String(a.id)} title={String(a.guard)}>{ini(String(a.guard))}</span>)}
                {c.onDuty.length > 11 && <span className="ow-chip more">+{c.onDuty.length - 11}</span>}
                {c.onDuty.length === 0 && <span className="ow-empty" style={{ padding: 0 }}>No check-ins yet.</span>}
              </div>
            </div>
            <div className="ow-col rel">
              <div className="ow-ch"><span className="t">No-show</span><span className="n mono">{noShow.length}</span></div>
              <div className="ow-chips">
                {noShow.slice(0, 11).map(g => <span className="ow-chip" key={String(g.s.id)} title={String(g.s.name)}>{ini(String(g.s.name))}</span>)}
                {noShow.length > 11 && <span className="ow-chip more">+{noShow.length - 11}</span>}
                {noShow.length === 0 && <span className="ow-empty" style={{ padding: 0 }}>All posts covered.</span>}
              </div>
            </div>
            <div className="ow-col off">
              <div className="ow-ch"><span className="t">Late</span><span className="n mono">{late.length}</span></div>
              <div className="ow-chips">
                {late.slice(0, 11).map(g => <span className="ow-chip" key={String(g.s.id)} title={String(g.s.name)}>{ini(String(g.s.name))}</span>)}
                {late.length === 0 && <span className="ow-empty" style={{ padding: 0 }}>None.</span>}
              </div>
            </div>
          </div>
        </section>

        <section className="ow-panel" id="monitor">
          <div className="ow-ph"><h3 className="slab">Live post monitor</h3><Link className="r" href="/portal/attendance">Attendance →</Link></div>
          <div className="ow-rule" />
          {(noShow.length > 0 || late.length > 0) && (
            <p className={`ctl-ow-note ${noShow.length ? 'bad' : 'warn'}`}>
              {noShow.length ? `${noShow.length} guard${noShow.length === 1 ? '' : 's'} expected but not on duty — call before the post runs open.` : `${late.length} check-in${late.length === 1 ? ' is' : 's are'} still pending.`}
            </p>
          )}
          <div className="ctl-mon">
            {guards.map(g => {
              const phone = String(g.s.phone || '').replace(/[^\d+]/g, '')
              const wa = phone ? `https://wa.me/${phone.replace(/^\+/, '')}?text=${encodeURIComponent(`Control room: please update on your post (${g.site || 'assigned site'}).`)}` : ''
              const inDate = g.att && g.att.date !== dateISO ? shortDate(g.att.date) : ''
              return (
                <div className={`ow-fi ctl-ow-row ${g.duty ? 'dep' : g.flag === 'no-show' ? 'hi' : g.flag === 'late' ? 'mid' : 'lo'}`} key={g.s.id as string}>
                  <div className="ctl-ow-main">
                    <div className="ti">{String(g.s.name)}</div>
                    <div className="su">{g.site || 'Not posted'}{g.shift ? ` · ${g.shift}` : ''}{inDate && g.att ? ` · in ${inDate}` : ''}</div>
                    <div className="ctl-ow-sub">
                      {g.att
                        ? `${String(g.att.clockIn || '—')} → ${String(g.att.clockOut || 'now')}${g.att.clockOut ? ` · ${fmtMins(attMinutes(g.att))}` : g.duty ? ' · on shift' : ''}`
                        : onLeaveToday.has(String(g.s.name)) ? 'On leave today' : 'No check-in'}
                    </div>
                  </div>
                  <div className="ctl-ow-right">
                    {g.flag === 'no-show'
                      ? <span className="pill bad">No-show</span>
                      : g.flag === 'late'
                      ? <span className="pill warn">Late</span>
                      : g.duty
                      ? g.att?.verified === 'Within site'
                        ? <span className="pill good" title="Within site geofence">Within site</span>
                        : g.att?.verified === 'Outside site'
                        ? <span className="pill bad" title="Outside site geofence">Outside site</span>
                        : <span className="pill muted">Unverified</span>
                      : onLeaveToday.has(String(g.s.name))
                      ? <span className="pill info">On leave</span>
                      : <span className="pill muted">Off duty</span>}
                    {phone && (
                      <>
                        <a className="row-btn" href={`tel:${phone}`} title={`Call ${String(g.s.name)}`} aria-label={`Call ${String(g.s.name)}`}><Phone size={15} /></a>
                        <a className="row-btn" href={wa} target="_blank" rel="noreferrer" title={`WhatsApp ${String(g.s.name)}`} aria-label={`WhatsApp ${String(g.s.name)}`}><MessageCircle size={15} /></a>
                      </>
                    )}
                  </div>
                </div>
              )
            })}
            {guards.length === 0 && <div className="ow-empty">No guards on the register yet.</div>}
          </div>
        </section>

        <section className="ow-panel" id="timekeeping">
          <div className="ow-ph">
            <h3 className="slab">Check-ins &amp; check-outs</h3>
            <div className="ctl-seg" style={{ marginLeft: 'auto' }}>
              <button className={`btn btn-sm ${attFilter === 'today' ? 'btn-primary' : ''}`} onClick={() => setAttFilter('today')}>Today</button>
              <button className={`btn btn-sm ${attFilter === 'all' ? 'btn-primary' : ''}`} onClick={() => setAttFilter('all')}>All records</button>
            </div>
          </div>
          <div className="ow-rule" />
          <p className="ctl-ow-hint">Check-outs confirm themselves the moment a guard checks out — attendance flows to payroll automatically. Contest a wrong shift in the Attendance module.</p>
          <div className="ctl-tk-sum">
            <span><ClipboardCheck size={15} /> {attRows.length} {attRows.length === 1 ? 'record' : 'records'}</span>
            <span><Clock3 size={15} /> Total hours: <b>{fmtMins(totalMins)}</b></span>
          </div>
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>Date</th><th>Guard</th><th>Site</th><th>In</th><th>Out</th><th>Hours</th><th>State</th><th>At site</th></tr></thead>
              <tbody>
                {attRows.map(a => (
                  <tr key={a.id as string}>
                    <td className="first">{String(a.date)}{a.clockOutDate && a.clockOutDate !== a.date ? <small style={{ display: 'block' }}>out {shortDate(a.clockOutDate)}</small> : null}</td>
                    <td>{String(a.guard)}</td>
                    <td>{String(a.site || '—')}</td>
                    <td>{String(a.clockIn || '—')}</td>
                    <td>{String(a.clockOut || '—')}</td>
                    <td>{a.clockOut ? fmtMins(attMinutes(a)) : a.clockIn ? 'on shift' : '—'}</td>
                    <td><span className={`pill ${String(a.state) === 'Confirmed' ? 'good' : String(a.state) === 'Rejected' ? 'bad' : 'muted'}`}>{String(a.state || '—')}</span></td>
                    <td>{a.verified ? <span className={`pill ${a.verified === 'Within site' ? 'good' : a.verified === 'Outside site' ? 'bad' : 'muted'}`}>{String(a.verified)}</span> : <span style={{ color: 'var(--muted)' }}>—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {attRows.length === 0 && <div className="ow-empty">No attendance recorded {attFilter === 'today' ? 'today' : 'yet'}.</div>}
          </div>
        </section>

        <section className="ow-panel" id="handover">
          <div className="ow-ph">
            <h3 className="slab">Shift handover — {dateISO}</h3>
            <button className="btn btn-sm" style={{ marginLeft: 'auto' }} onClick={copyHandover}><Copy size={15} /> Copy digest</button>
          </div>
          <div className="ow-rule" />
          <div className="ctl-seg ctl-seg-pad">
            <button className={`btn btn-sm ${handoverSite === '__all' ? 'btn-primary' : ''}`} onClick={() => setHandoverSite('__all')}>All sites</button>
            {c.sites.map(s => <button key={String(s.id)} className={`btn btn-sm ${handoverSite === String(s.name) ? 'btn-primary' : ''}`} onClick={() => setHandoverSite(String(s.name))}>{String(s.name)}</button>)}
          </div>
          <div className="ctl-handover">{handoverText.split('\n').map((l, i) => l ? <div key={i} className={l === l.toUpperCase() && l.trim() ? 'ctl-ho-head' : undefined}>{l}</div> : <div key={i}>&nbsp;</div>)}</div>
        </section>

        <section className="ow-panel" id="sites">
          <div className="ow-ph">
            <h3 className="slab">Site GPS coordinates</h3>
            <span className="r">{gpsOk}/{c.sites.length} with GPS</span>
            <Link className="r" href="/portal/sites" style={{ marginLeft: 10 }}>Sites →</Link>
          </div>
          <div className="ow-rule" />
          <p className="ctl-ow-hint">Set the latitude and longitude of each post so the guard app can confirm a guard is on site. Botswana latitudes are negative.</p>
          <div className="ctl-gps">
            {c.sites.map(s => <SiteGpsRow key={s.id as string} site={s} onSave={(id, patch) => { update('sites', id, patch); notify('Site coordinates saved.') }} />)}
            {c.sites.length === 0 && <div className="ow-empty">No sites yet — add one first.</div>}
          </div>
        </section>
      </div>

      <div className="ow-stack">
        <section className={`ow-panel ctl-sos ${c.sos.length ? 'live' : ''}`} role={c.sos.length ? 'alert' : undefined}>
          <div className="ow-ph">
            <span className={`ctl-sos-ico ${c.sos.length ? 'live' : 'ok'}`}><Siren size={15} /></span>
            <h3 className="slab">{c.sos.length ? 'SOS — emergency' : 'Emergency channel'}</h3>
            <span className={`r ${c.sos.length ? 'ctl-bad' : ''}`}>{c.sos.length ? `${c.sos.length} live` : 'All clear'}</span>
          </div>
          <div className="ow-rule" />
          {c.sos.length > 0 ? (
            <div className="ctl-sos-body">
              <div className="ctl-sos-list">
                {c.sos.map(i => (
                  <div key={String(i.id)}>
                    <b>{String(i.reportedBy || 'Guard')}</b> — {String(i.site || 'unknown post')}
                    <small>{String(i.title)}</small>
                  </div>
                ))}
              </div>
              <div className="ctl-sos-acts">
                <button className="btn btn-sm" onClick={() => setMutedUntil(Date.now() + 10 * 60000)}><VolumeX size={15} /> Mute 10 min</button>
                <Link href="/portal/incidents" className="btn btn-sm btn-danger">Open incidents</Link>
              </div>
              <small className="ctl-sos-sub">Sounds every 6 seconds — {Date.now() < mutedUntil ? 'muted until ' + new Date(mutedUntil).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : 'audible now'}</small>
            </div>
          ) : (
            <div className="ow-empty">No emergencies. The alarm sounds automatically if one arrives.</div>
          )}
        </section>

        <section className="ow-panel" id="activity">
          <div className="ow-ph"><h3 className="slab">Activity so far</h3><span className="r">Today</span></div>
          <div className="ow-rule" />
          <div className="ctl-activity">
            <span><DoorOpen size={15} /> Gate {activity.gateIn} in / {activity.gateOut} out</span>
            <span><Users size={15} /> {activity.visitorsOn} visitor{activity.visitorsOn === 1 ? '' : 's'} on site</span>
            <span><Route size={15} /> Patrols {activity.patrolsDone}/{activity.patrols} done</span>
            <span><BookOpen size={15} /> {activity.occ} occurrence entr{activity.occ === 1 ? 'y' : 'ies'}</span>
          </div>
        </section>

        <section className="ow-panel" id="coverage-map">
          <div className="ow-ph">
            <h3 className="slab">Deployment map</h3>
            <span className="r">{gpsOk}/{c.sites.length} with GPS</span>
          </div>
          <div className="ow-rule" />
          <div className="ctl-map-wrap">
            {mapSites.length > 0 ? <DeploymentMap sites={mapSites} /> : <p className="ctl-ow-hint">Save latitude/longitude for at least one site below and the map appears here.</p>}
          </div>
        </section>

        <section className="ow-panel" id="reports">
          <div className="ow-ph"><h3 className="slab">Reports from guards</h3><Link className="r" href="/portal/incidents">All →</Link></div>
          <div className="ow-rule" />
          <div className="ctl-reports">
            {c.openInc.map(i => (
              <div className="ctl-rep" key={i.id as string}>
                <div className="ctl-rep-top">
                  <span className={`pill ${toneOf(String(i.severity))}`}>{String(i.severity)}</span>
                  <b>{String(i.title)}</b>
                  <span className={`pill ${toneOf(String(i.status))}`}>{String(i.status)}</span>
                </div>
                <small className="ctl-rep-meta">{String(i.ref)} · {String(i.reportedBy || 'Unknown')} · {String(i.site || 'No site')} · {String(i.date)}</small>
                {i.details ? <p className="ctl-rep-detail">{String(i.details)}</p> : null}
                <div className="ctl-rep-acts">
                  {i.status === 'Open' && <button className="btn btn-sm" onClick={() => setStatus(String(i.id), 'Investigating', 'investigating')}>Investigate</button>}
                  <button className="btn btn-sm" onClick={() => setStatus(String(i.id), 'Resolved', 'resolved')}><CheckCircle2 size={14} /> Resolve</button>
                  <button className="btn btn-sm" onClick={() => setStatus(String(i.id), 'Closed', 'closed')}><X size={14} /> Close</button>
                  {i.media ? <a className="btn btn-sm" href={String(String(i.media).split(',')[0].trim())} target="_blank" rel="noreferrer">Media</a> : null}
                </div>
              </div>
            ))}
            {c.openInc.length === 0 && <div className="ow-empty">No open reports. All clear.</div>}
          </div>
        </section>

        <section className="ow-panel" id="leave">
          <div className="ow-ph"><h3 className="slab">Leave to approve</h3><Link className="r" href="/portal/leave">All leave →</Link></div>
          <div className="ow-rule" />
          {sickFirst.map(l => (
            <div className="ow-fi lea ctl-ow-row" key={l.id as string}>
              <div className="ctl-ow-main">
                <div className="ti">{String(l.guard)}</div>
                <div className="su">{String(l.type)} · {String(l.from)} → {String(l.to)} · {String(l.days || 1)} day{l.days === 1 ? '' : 's'}</div>
              </div>
              <div className="ctl-ow-right">
                {l.type === 'Sick' && <span className="pill warn">Sick</span>}
                <button className="btn btn-sm btn-primary" onClick={() => { update('leave', String(l.id), { status: 'Approved' }); notify('Leave approved.') }}>Approve</button>
                <button className="btn btn-sm btn-danger" onClick={() => { update('leave', String(l.id), { status: 'Rejected' }); notify('Leave rejected.') }}>Reject</button>
              </div>
            </div>
          ))}
          {c.pendingLeave.length === 0 && <div className="ow-empty">No leave waiting for approval.</div>}
        </section>
      </div>

      <div className="ow-band">
        <div className="ow-st"><span className="accent" style={{ background: 'var(--green)' }} /><div className="l">On duty now</div><div className="v mono">{c.onDuty.length}</div><div className="d">{guards.length} on the register</div></div>
        <div className="ow-st"><span className="accent" style={{ background: 'var(--terra)' }} /><div className="l">Open reports</div><div className="v mono">{c.openInc.length}</div><div className="d">{c.sos.length ? `${c.sos.length} SOS / critical` : 'Open or investigating'}</div></div>
        <div className="ow-st"><span className="accent" style={{ background: 'var(--gold)' }} /><div className="l">Leave to approve</div><div className="v mono">{c.pendingLeave.length}</div><div className="d">{c.pendingLeave.filter(l => l.type === 'Sick').length} sick</div></div>
        <div className="ow-st"><span className="accent" style={{ background: 'var(--ink)' }} /><div className="l">Shifts ended</div><div className="v mono">{c.endedToday}</div><div className="d">auto-confirmed at check-out</div></div>
      </div>
    </div>
  )
}
