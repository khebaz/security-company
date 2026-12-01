'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, Bell, CalendarDays, Camera, CheckCircle2, ClipboardCheck, Clock3, DoorOpen, LogOut, MapPin, Navigation, Plus, Radio, RefreshCw, Repeat, ShieldAlert, UserCheck, Video, X } from 'lucide-react'
import { useStore, today } from '@/lib/store'
import { distanceMetres, fenceRadius, siteCoord } from '@/lib/geo'
import { DEFAULT_TZ, hourBucket } from '@/lib/hourly'
import BrandMark from '@/components/BrandMark'
import ThemeToggle from '@/components/ThemeToggle'

type Geo = { lat: number; lng: number; accuracy: number } | null
type Tab = 'post' | 'hourly' | 'gate' | 'shift' | 'leave' | 'report' | 'log'

const SHIFTS = ['Morning 06:00–18:00', 'Night 18:00–06:00']
const GEOFENCE_M = 150
const clock = () => new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

/** Cross-date worked time: "2026-10-28" 07:47 → "2026-10-29" 09:15 → "25h 28m".
 *  Same-day shifts behave exactly as before. */
function hrsBetweenDates(inDate: string, a: string, outDate: string, b: string): string {
  const p = (v: string) => (/^\d{1,2}:\d{2}$/.test(v) ? v.split(':').map(Number) : null)
  const x = p(a), y = p(b)
  if (!x || !y || !/^\d{4}-\d{2}-\d{2}$/.test(inDate) || !/^\d{4}-\d{2}-\d{2}$/.test(outDate)) return ''
  const days = Math.round((Date.parse(outDate + 'T00:00:00') - Date.parse(inDate + 'T00:00:00')) / 86400000)
  let m = days * 1440 + y[0] * 60 + y[1] - (x[0] * 60 + x[1])
  if (m < 0) m = 0
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`
}

export default function GuardApp() {
  const { ready, data, add, update, notify, guard: me, logout, settings, submitHourly } = useStore()
  const router = useRouter()
  const [tab, setTab] = useState<Tab>('post')
  const [hourlyBusy, setHourlyBusy] = useState(false)
  const [hourlyMsg, setHourlyMsg] = useState('')
  const [reminderSnoozedUntil, setReminderSnoozedUntil] = useState<number>(0)
  const [reminderPermission, setReminderPermission] = useState<'granted' | 'denied' | 'default' | 'unsupported'>('default')
  const [reminderShown, setReminderShown] = useState<string | null>(null)
  const [reminderDismissedFor, setReminderDismissedFor] = useState<string | null>(null)
  const alarmCtxRef = useRef<AudioContext | null>(null)
  const alarmTimerRef = useRef<number | null>(null)

  const [geo, setGeo] = useState<Geo>(null)
  const [geoBusy, setGeoBusy] = useState(false)
  const [geoErr, setGeoErr] = useState('')

  const [swap, setSwap] = useState({ date: '', shift: SHIFTS[0], swapWith: '', reason: '' })
  const [leave, setLeave] = useState({ type: 'Annual', from: '', to: '' })
  const [incident, setIncident] = useState({ title: '', severity: 'Low', details: '' })
  const [log, setLog] = useState({ entry: '' })
  const [visit, setVisit] = useState({ name: '', company: '', phone: '', idNo: '', vehicle: '', purpose: 'Meeting', host: '', badge: '' })
  const [gate, setGate] = useState({ direction: 'In', person: '', company: '', vehicle: '', purpose: 'Visitor', notes: '' })

  const [media, setMedia] = useState<string[]>([])
  const [camOn, setCamOn] = useState(false)
  const [recording, setRecording] = useState(false)
  const [count, setCount] = useState(30)
  const [busy, setBusy] = useState(false)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const recRef = useRef<MediaRecorder | null>(null)

  useEffect(() => { if (ready && !me) router.replace('/guard/login') }, [ready, me, router])

  const date = today()
  const myAttendance = useMemo(() => (data.attendance || []).filter(a => a.guard === me?.name), [data.attendance, me])
  const myLeave = useMemo(() => (data.leave || []).filter(l => l.guard === me?.name), [data.leave, me])
  const mySwaps = useMemo(() => (data['shift-swaps'] || []).filter(s => s.guard === me?.name), [data, me])
  const myLog = useMemo(() =>
    (data['occurrence-book'] || [])
      .filter(o => o.officer === me?.name)
      .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.time || '').localeCompare(String(a.time || '')))
      .slice(0, 6)
  , [data, me])
  const myIncidents = useMemo(() => (data.incidents || []).filter(i => i.reportedBy === me?.name).slice(0, 4), [data.incidents, me])
  const myHourly = useMemo(() => (data['hourly-reports'] || []).filter(h => h.guardName === me?.name || h.guard === me?.name), [data, me])
  // A still-open shift may have been started on a previous day (e.g. an
  // 18:00 night shift) — the officer must close THAT shift before starting a
  // new one, so the duty state follows the newest open record, not today's.
  const openShift = useMemo(() =>
    myAttendance
      .filter(a => a.state === 'Open')
      .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.clockIn || '').localeCompare(String(a.clockIn || '')))[0] || null
  , [myAttendance])
  const duty = !!openShift
  const pendingLeave = myLeave.filter(l => l.status === 'Pending').length
  // A row still without a check-out — checking in again the same day (after a
  // confirmed morning shift, say) creates a second row instead of waking a
  // closed one.
  const todayOpen = myAttendance.find(a => a.date === date && !a.clockOut && a.state !== 'Confirmed')

  const post = useMemo(() => {
    const dep = (data.deployment || []).find(d => d.guard === me?.name && d.status === 'Deployed')
    const name = String(dep?.site || me?.site || '')
    const site = (data.sites || []).find(s => s.name === name) || null
    return { dep, name, site, shift: String(dep?.shiftPattern || '') }
  }, [data.deployment, data.sites, me])

  const coord = siteCoord(post.site as Record<string, unknown> | null)
  const hasFence = !!coord
  const siteLat = coord?.lat ?? NaN
  const siteLng = coord?.lng ?? NaN
  const away = geo && coord ? Math.round(distanceMetres({ lat: geo.lat, lng: geo.lng }, coord)) : null
  const fenceM = fenceRadius(post.site as Record<string, unknown> | null, GEOFENCE_M)
  const within = away == null ? null : away <= fenceM

  const locStr = (g: Geo) => (g ? `${g.lat.toFixed(5)}, ${g.lng.toFixed(5)} (±${Math.round(g.accuracy)}m)` : '')

  const locate = (): Promise<Geo> => {
    setGeoBusy(true); setGeoErr('')
    if (!('geolocation' in navigator)) { setGeoErr('This device cannot share its location.'); setGeoBusy(false); return Promise.resolve(null) }
    return new Promise<Geo>(resolve => {
      navigator.geolocation.getCurrentPosition(
        p => { const g = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }; setGeo(g); setGeoBusy(false); resolve(g) },
        e => { setGeoErr(e.code === 1 ? 'Location permission denied — enable it to verify your post.' : 'Could not get your location.'); setGeoBusy(false); resolve(null) },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
      )
    })
  }

  useEffect(() => { if (me) locate() /* eslint-disable-line react-hooks/exhaustive-deps */ }, [me])

  const stopCam = () => {
    try { recRef.current?.stop() } catch {}
    recRef.current = null
    streamRef.current?.getTracks().forEach(t => t.stop())
    streamRef.current = null
    setCamOn(false); setRecording(false)
  }
  useEffect(() => { setMedia([]); stopCam() /* eslint-disable-line react-hooks/exhaustive-deps */ }, [tab])
  useEffect(() => () => stopCam() /* eslint-disable-line react-hooks/exhaustive-deps */, [])
  // (Re)attach the stream to the <video> once it is actually mounted —
  // attaching inside startCam's rAF races React's commit on some devices and
  // left the preview black, which made photos capture nothing.
  useEffect(() => {
    const v = videoRef.current
    if (camOn && v && streamRef.current && !v.srcObject) {
      v.srcObject = streamRef.current
      v.play().catch(() => {})
    }
  }, [camOn])

  // ---------------- Hourly on-post reminder ----------------
  // Every hook must run before the early return below, otherwise React throws
  // "Rendered more hooks than during the previous render" once `ready` flips.

  const reminderTz = String((post.site as Record<string, unknown> | null)?.timezone || settings.timezone || DEFAULT_TZ)

  useEffect(() => {
    if (typeof Notification === 'undefined') {
      setReminderPermission('unsupported')
      return
    }
    setReminderPermission(Notification.permission as 'granted' | 'denied' | 'default')
  }, [])

  // Unlock audio on the first tap so the hourly alarm is allowed to sound.
  useEffect(() => {
    const unlock = () => {
      try {
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        if (!Ctx) return
        if (!alarmCtxRef.current) alarmCtxRef.current = new Ctx()
        if (alarmCtxRef.current.state === 'suspended') void alarmCtxRef.current.resume()
      } catch {}
    }
    window.addEventListener('pointerdown', unlock, { once: true })
    return () => window.removeEventListener('pointerdown', unlock)
  }, [])

  useEffect(() => {
    if (!ready || !me || !post.name || !duty) return
    const check = () => {
      if (Date.now() < reminderSnoozedUntil) return
      const now = new Date()
      const bucket = hourBucket(now, reminderTz)
      const key = `${bucket.dateLocal}-${bucket.hourLocal}`
      if (reminderShown === key) return
      if (reminderDismissedFor === key) return
      const reported = (data['hourly-reports'] || []).some(h =>
        (h.guardName === me.name || h.guard === me.name) &&
        String(h.hourStartUtc || '') === bucket.hourStartUtc &&
        String(h.status || '') !== 'voided'
      )
      if (reported) {
        setReminderShown(null)
        setReminderDismissedFor(null)
        stopReminderAlarm()
        return
      }
      setReminderShown(key)
      playReminderAlarm()
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try { navigator.vibrate([400, 200, 400, 200, 400]) } catch {}
      }
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try {
          new Notification(`Hourly on-post reminder — ${post.name}`, {
            body: `It is ${now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}. Tap “I am on post — hourly report” to confirm you are at post.`,
            icon: '/icon.svg',
            tag: `hourly-${bucket.hourStartUtc}`,
          })
        } catch {}
      }
      notify(`Hourly reminder: report on post at ${post.name}.`)
    }
    check()
    const id = setInterval(check, 20_000) // every 20s: new hour, snooze expiry, report refresh
    return () => clearInterval(id)
  }, [ready, me, post.name, duty, reminderSnoozedUntil, reminderShown, reminderDismissedFor, reminderTz, data, notify])

  if (!ready || !me) return <div className="guard-loading">Loading…</div>

  const requestReminderPermission = async () => {
    if (typeof Notification === 'undefined') return
    const perm = await Notification.requestPermission()
    setReminderPermission(perm as 'granted' | 'denied' | 'default')
  }

  const playReminderAlarm = () => {
    stopReminderAlarm()
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctx) return
      const ctx = alarmCtxRef.current && alarmCtxRef.current.state !== 'closed' ? alarmCtxRef.current : new Ctx()
      alarmCtxRef.current = ctx
      if (ctx.state === 'suspended') void ctx.resume()
      const beep = (when: number, freq: number) => {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'square'
        osc.frequency.value = freq
        gain.gain.setValueAtTime(0.0001, ctx.currentTime + when)
        gain.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + when + 0.02)
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + when + 0.4)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start(ctx.currentTime + when)
        osc.stop(ctx.currentTime + when + 0.45)
      }
      const cycle = () => { beep(0, 880); beep(0.5, 1046); beep(1.0, 880) }
      cycle()
      alarmTimerRef.current = window.setInterval(cycle, 3000)
    } catch {}
  }

  const stopReminderAlarm = () => {
    if (alarmTimerRef.current != null) {
      window.clearInterval(alarmTimerRef.current)
      alarmTimerRef.current = null
    }
    try { void alarmCtxRef.current?.suspend() } catch {}
  }

  const snoozeReminder = (minutes = 15) => {
    stopReminderAlarm()
    setReminderShown(null)
    setReminderSnoozedUntil(Date.now() + minutes * 60_000)
    notify(`Hourly reminder snoozed for ${minutes} minutes.`)
  }

  const dismissReminder = () => {
    stopReminderAlarm()
    const bucket = hourBucket(new Date(), reminderTz)
    setReminderDismissedFor(`${bucket.dateLocal}-${bucket.hourLocal}`)
    setReminderShown(null)
    notify('Hourly reminder dismissed for this hour.')
  }

  // Hourly on-post reminder banner (shows when a reminder is active)
  const reminderBanner = reminderShown && (
    <div className="guard-reminder">
      <div className="guard-reminder-body">
        <span className="guard-reminder-icon">🔔</span>
        <div>
          <strong>Hourly on-post reminder</strong>
          <div className="guard-reminder-detail">Time to report on post at {post.name}. Tap “I am on post — hourly report” below.</div>
        </div>
        <div className="guard-reminder-actions">
          <button className="btn btn-primary" onClick={() => { setTab('hourly'); dismissReminder() }}><ClipboardCheck size={16} /> Report on post</button>
          <button className="btn" onClick={() => snoozeReminder(15)}>Snooze 15 min</button>
          <button className="btn" onClick={dismissReminder}>Dismiss</button>
        </div>
      </div>
    </div>
  )

  const signOut = () => { stopCam(); logout().finally(() => router.replace('/guard/login')) }

  const toggleDuty = async () => {
    const t = clock()
    setBusy(true)
    const g = geo || (await locate())
    setBusy(false)
    const loc = locStr(g)
    const verified = within == null ? 'Unverified' : within ? 'Within site' : 'Outside site'
    const withFix = (row: Record<string, string | number>): Record<string, string | number> => {
      if (!g) return row
      return { ...row, lat: g.lat, lng: g.lng, accuracy: Math.round(g.accuracy) }
    }
    if (duty) {
      if (openShift) {
        const hours = hrsBetweenDates(String(openShift.date || date), String(openShift.clockIn || ''), date, t)
        update('attendance', openShift.id, withFix({ clockOut: t, clockOutDate: date, state: 'Confirmed', confirmedBy: 'Auto — guard check-out', status: 'Present', hours, location: loc || String(openShift.location || '') }))
        notify(`Checked out at ${t}.${hours ? ` ${hours} worked — ` : ' '}attendance auto-confirmed, it now counts for payroll.`)
      }
    } else {
      if (todayOpen) update('attendance', todayOpen.id, withFix({ clockIn: t, clockOut: '', state: 'Open', status: 'Present', site: post.name, location: loc, verified }))
      else add('attendance', withFix({ date, guard: me.name, site: post.name, clockIn: t, clockOut: '', shift: '', state: 'Open', status: 'Present', location: loc, verified }), me.name)
      notify(`Checked in at ${t}.${within === false ? ` You appear ${away}m from your post.` : ''}`)
    }
  }

  const verify = async () => {
    const g = geo || (await locate())
    const verified = within == null ? 'Unverified' : within ? 'Within site' : 'Outside site'
    add('occurrence-book', { date, time: clock(), site: post.name, officer: me.name, status: 'Logged', entry: `At-post check. ${g ? 'Location ' + locStr(g) : 'Location unavailable.'}${away != null ? ` (${away}m from post)` : ''}. ${verified}.` }, me.name)
    notify('At-post check logged.')
  }

  const hourlyOnPost = async () => {
    if (!me || !post.name) { setHourlyMsg('No assigned post. Ask your supervisor to deploy you.'); return }
    setHourlyBusy(true); setHourlyMsg('')
    const g = geo || (await locate())
    const tz = String((post.site as Record<string, unknown> | null)?.timezone || settings.timezone || DEFAULT_TZ)
    const bucket = hourBucket(new Date(), tz)
    const offlineClientId = `hr-${me.id}-${post.name}-${bucket.hourStartUtc}`
    const err = await submitHourly({
      guardId: me.id, guardName: me.name, empNo: me.empNo,
      siteName: post.name, post: post.name,
      offlineClientId, appVersion: 'portal',
      submittedAtClient: new Date().toISOString(),
      proofType: g ? 'gps' : 'tap',
      gpsLat: g ? g.lat : 0, gpsLng: g ? g.lng : 0, gpsAccuracyM: g ? Math.round(g.accuracy) : 0,
    })
    setHourlyBusy(false)
    if (err) { setHourlyMsg(err); notify(err); return }
    const msg = `Hourly report saved for ${bucket.hourStartLocal}. ${within === false ? `You appear ${away}m from your post.` : ''}`
    setHourlyMsg(msg)
    stopReminderAlarm()
    setReminderShown(null)
    setReminderDismissedFor(null)
    notify('Hourly on-post report saved.')
  }

  const panic = async () => {
    if (!window.confirm('Send an SOS alert to the control room now?')) return
    const g = await locate()
    const ref = `INC-${String((data.incidents || []).length + 49).padStart(4, '0')}`
    add('incidents', { ref, title: 'PANIC — SOS triggered', site: post.name, severity: 'Critical', date, reportedBy: me.name, status: 'Open', details: `SOS triggered at ${clock()}. ${g ? 'Location ' + locStr(g) : 'Location unavailable.'}` }, me.name)
    notify('SOS sent to the control room.')
  }

  const submitSwap = (e: React.FormEvent) => {
    e.preventDefault()
    if (!swap.date) { notify('Pick the shift date.'); return }
    if (swap.swapWith && swap.swapWith === me.name) { notify('Pick a different colleague.'); return }
    add('shift-swaps', { guard: me.name, date: swap.date, shift: swap.shift, swapWith: swap.swapWith, reason: swap.reason, status: 'Pending' }, me.name)
    notify('Shift swap request sent for approval.')
    setSwap({ date: '', shift: SHIFTS[0], swapWith: '', reason: '' }); setTab('post')
  }

  const submitLeave = (e: React.FormEvent) => {
    e.preventDefault()
    if (!leave.from || !leave.to) { notify('Pick both dates.'); return }
    add('leave', { guard: me.name, type: leave.type, from: leave.from, to: leave.to, status: 'Pending' }, me.name)
    notify('Leave request sent for approval.'); setLeave({ type: 'Annual', from: '', to: '' }); setTab('post')
  }

  const submitIncident = (e: React.FormEvent) => {
    e.preventDefault()
    if (!incident.title.trim()) { notify('Give the incident a short title.'); return }
    const ref = `INC-${String((data.incidents || []).length + 49).padStart(4, '0')}`
    add('incidents', { ref, title: incident.title, site: post.name, severity: incident.severity, date, reportedBy: me.name, status: 'Open', details: incident.details, media: media.join(', ') }, me.name)
    notify('Incident sent to the control room.')
    setIncident({ title: '', severity: 'Low', details: '' }); stopCam(); setMedia([]); setTab('post')
  }

  const submitLog = (e: React.FormEvent) => {
    e.preventDefault()
    if (!log.entry.trim()) { notify('Write an entry first.'); return }
    add('occurrence-book', { date, time: clock(), site: post.name, officer: me.name, status: 'Logged', entry: log.entry, media: media.join(', ') }, me.name)
    notify('Entry added to the occurrence book.')
    setLog({ entry: '' }); stopCam(); setMedia([]); setTab('post')
  }

  const checkIn = (e: React.FormEvent) => {
    e.preventDefault()
    const name = visit.name.trim()
    if (!name) { notify('Enter the visitor’s name.'); return }
    const t = clock()
    add('visitors', { ...visit, name, date, site: post.name, host: visit.host || me.name, timeIn: t, timeOut: '', status: 'On site' }, me.name)
    add('gate-log', { date, time: t, site: post.name, direction: 'In', person: name, company: visit.company, vehicle: visit.vehicle, purpose: 'Visitor', officer: me.name, notes: visit.purpose ? `Purpose: ${visit.purpose}` : '' }, me.name)
    notify(`${name} signed in.`)
    setVisit({ name: '', company: '', phone: '', idNo: '', vehicle: '', purpose: 'Meeting', host: '', badge: '' })
  }

  const checkOut = (v: Record<string, string | number>) => {
    const t = clock()
    update('visitors', String(v.id), { timeOut: t, status: 'Checked out' })
    add('gate-log', { date, time: t, site: String(v.site || post.name), direction: 'Out', person: String(v.name), company: String(v.company || ''), vehicle: String(v.vehicle || ''), purpose: 'Visitor', officer: me.name, notes: 'Visitor signed out.' }, me.name)
    notify(`${String(v.name)} signed out.`)
  }

  const submitGate = (e: React.FormEvent) => {
    e.preventDefault()
    if (!gate.person.trim()) { notify('Enter who is at the gate.'); return }
    add('gate-log', { ...gate, person: gate.person.trim(), date, time: clock(), site: post.name, officer: me.name }, me.name)
    notify(`Gate ${gate.direction.toLowerCase()} logged.`)
    setGate({ direction: 'In', person: '', company: '', vehicle: '', purpose: 'Visitor', notes: '' })
  }

  const startCam = async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      streamRef.current = s
      setCamOn(true)
      requestAnimationFrame(() => { if (videoRef.current) { videoRef.current.srcObject = s; videoRef.current.play().catch(() => {}) } })
    } catch { notify('Camera unavailable — check permissions.') }
  }
  const upload = async (blob: Blob, ext: string) => {
    setBusy(true)
    try {
      const res = await fetch('/api/media', { method: 'POST', headers: { 'Content-Type': blob.type || 'application/octet-stream', 'x-ext': ext }, body: blob })
      if (!res.ok) throw new Error('upload')
      const { url } = (await res.json()) as { url: string }
      setMedia(m => [...m, url])
      notify('Attachment saved — press the button below to send it.')
    } catch { notify('Upload failed — check your connection.') } finally { setBusy(false) }
  }
  const snap = () => {
    const v = videoRef.current
    if (!v) return
    const shoot = () => {
      try {
        const w = 960, h = Math.round((v.videoHeight / v.videoWidth) * w)
        const c = document.createElement('canvas'); c.width = w; c.height = h
        const ctx = c.getContext('2d')
        if (!ctx) return
        ctx.drawImage(v, 0, 0, w, h)
        c.toBlob(b => { if (b) upload(b, 'jpg') }, 'image/jpeg', 0.82)
      } catch { notify('Could not take the photo — try again.') }
    }
    if (v.videoWidth) { shoot(); return }
    // The preview needs a moment to produce its first frame on some phones.
    window.setTimeout(() => { if (v.videoWidth) shoot(); else notify('Camera is still starting — reopen it and try again.') }, 900)
  }
  const record = () => {
    const s = streamRef.current
    if (!s || recording) return
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8') ? 'video/webm;codecs=vp8' : (MediaRecorder.isTypeSupported('video/webm') ? 'video/webm' : '')
    let r: MediaRecorder
    const chunks: BlobPart[] = []
    try { r = mime ? new MediaRecorder(s, { mimeType: mime }) : new MediaRecorder(s) } catch { notify('Recording is not supported on this device.'); return }
    recRef.current = r
    r.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
    r.onstop = () => {
      setRecording(false)
      const b = new Blob(chunks, { type: mime || 'video/webm' })
      if (!b.size) { notify('Nothing was recorded — try again.'); return }
      // iPhones default to MP4; the file extension must match the video
      // really inside, or the saved clip never plays in the portals.
      const ext = /mp4/i.test(b.type) ? 'mp4' : /quicktime/i.test(b.type) ? 'mov' : 'webm'
      upload(b, ext)
    }
    r.start()
    setRecording(true); setCount(30)
    let n = 30
    const iv = window.setInterval(() => {
      n -= 1; setCount(n)
      if (n <= 0) { window.clearInterval(iv); try { r.stop() } catch {} }
    }, 1000)
  }

  const others = (data.staff || []).filter(s => s.name !== me.name)
  const onSite = (data.visitors || []).filter(v => String(v.status) === 'On site')
  const gateRows = (data['gate-log'] || []).filter(g => String(g.date) === date).slice(0, 8)
  const visitorTone = (s: string) => s === 'Denied' ? 'Rejected' : s === 'Checked out' ? 'Approved' : 'Present'
  const mediaLister = (url: string) => /\.(jpe?g|png|webp)$/i.test(url)
  const captureBlock = (
    <div className="guard-capture">
      <span className="field-label">Photo / 30-second video</span>
      {!camOn ? (
        <button type="button" className="btn" onClick={startCam}><Camera size={16} /> Open camera</button>
      ) : (
        <div className="guard-cam">
          <video ref={videoRef} playsInline autoPlay muted className="guard-cam-video" />
          {recording && <span className="guard-rec"><i /> REC {count}s</span>}
          <div className="guard-cam-actions">
            <button type="button" className="btn btn-sm" onClick={snap} disabled={busy || recording}><Camera size={15} /> Photo</button>
            {!recording
              ? <button type="button" className="btn btn-sm btn-primary" onClick={record} disabled={busy}><Video size={15} /> Record 30s</button>
              : <button type="button" className="btn btn-sm btn-danger" onClick={() => { try { recRef.current?.stop() } catch {} }}>Stop</button>}
            <button type="button" className="btn btn-sm" onClick={stopCam}>Close</button>
          </div>
        </div>
      )}
      {media.length > 0 && (
        <div className="guard-media">
          {media.map(url => (
            <div key={url} className="guard-media-item">
              {mediaLister(url)
                ? <img src={url} alt="Attachment" />
                : <video src={url} controls />}
              <button type="button" className="guard-media-x" onClick={() => setMedia(m => m.filter(u => u !== url))} aria-label="Remove attachment"><X size={12} /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  )

  return (
    <div className="guard-app">
      <header className="guard-top">
        <div className="guard-brand">{settings?.logo ? <img className="guard-logo" src={String(settings.logo)} alt="Company logo" /> : <BrandMark size={32} />}<div><strong>{String(settings?.companyName || 'Port Sahara').replace(' Security', '')}</strong><small>{me.name} · {me.empNo}{post.name ? ` · ${post.name}` : ''}</small></div></div>
        <div className="guard-top-actions">
          <ThemeToggle className="guard-theme" />
          <button className="icon-btn" onClick={signOut} aria-label="Sign out"><LogOut size={18} /></button>
        </div>
      </header>

      <div className="guard-hero">
        <span className={`guard-duty ${duty ? 'on' : ''}`}><i />{duty ? 'On duty' : 'Off duty'}</span>
        <h1>{me.name.split(' ')[0]}, you are {post.name ? <>at <b>{post.name}</b></> : <b>not yet posted</b>}</h1>
        <p>{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })} · {clock()}</p>
        <div className="guard-geo">
          <Navigation size={14} />
          <span>{geoBusy ? 'Getting location…' : geo ? locStr(geo) : geoErr || 'Location not shared'}</span>
          {within != null && <b className={`guard-verify ${within ? 'in' : 'out'}`}>{within ? 'Within site' : `${away}m away`}</b>}
          <button type="button" className="guard-geo-btn" onClick={() => locate()} aria-label="Refresh location"><RefreshCw size={14} /></button>
        </div>
        <button className={`btn ${duty ? '' : 'btn-primary'} guard-big`} onClick={toggleDuty} disabled={busy}>
          <ClipboardCheck size={18} /> {busy ? 'Working…' : duty ? 'Check out' : 'Check in'}
        </button>
        {duty && openShift && openShift.date !== date && (
          <p className="guard-hint">Your shift of {String(openShift.date)} ({String(openShift.clockIn || '—')}) is still open — check out to close it.</p>
        )}
        <button type="button" className="btn btn-danger guard-sos" onClick={panic}><ShieldAlert size={17} /> SOS / Panic</button>
      </div>

      <nav className="guard-tabs">
        {([
          { k: 'post' as const, label: 'Post', Icon: MapPin },
          { k: 'hourly' as const, label: 'Hourly', Icon: ClipboardCheck },
          { k: 'gate' as const, label: `Gate${onSite.length ? ` (${onSite.length})` : ''}`, Icon: DoorOpen },
          { k: 'shift' as const, label: 'Shift', Icon: Repeat },
          { k: 'leave' as const, label: `Leave${pendingLeave ? ` (${pendingLeave})` : ''}`, Icon: CalendarDays },
          { k: 'report' as const, label: 'Report', Icon: AlertTriangle },
          { k: 'log' as const, label: 'Log', Icon: Clock3 },
        ]).map(({ k, label, Icon }) => (
          <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}><Icon size={16} /> {label}</button>
        ))}
      </nav>
      {reminderBanner}

      {tab === 'post' && (
        <section className="guard-panel">
          <h2><Radio size={17} /> Your post</h2>
          {post.name ? (
            <>
              <div className="guard-row"><MapPin size={16} /><span>Assigned post</span><b>{post.name}</b></div>
              {post.site?.client ? <div className="guard-row"><span>Client</span><b>{String(post.site.client)}</b></div> : null}
              {post.site?.location ? <div className="guard-row"><span>Area</span><b>{String(post.site.location)}</b></div> : null}
              {post.shift ? <div className="guard-row"><Clock3 size={16} /><span>Shift pattern</span><b>{post.shift}</b></div> : null}
              <div className="guard-row"><Navigation size={16} /><span>At post</span><b>{within === true ? 'Within site' : within === false ? `${away}m away` : hasFence ? 'Move to check' : 'No fence set'}</b></div>
              {hasFence ? <a className="guard-map" href={`https://www.google.com/maps?q=${siteLat},${siteLng}`} target="_blank" rel="noreferrer">View post on map</a> : <p className="guard-hint">Ask the office to add the post&apos;s GPS coordinates to enable on-site checks.</p>}
            </>
          ) : <p className="guard-empty">No post assigned yet — ask your supervisor to deploy you.</p>}

          <div className="guard-actions">
            <button type="button" className="btn" onClick={verify}><CheckCircle2 size={16} /> Log at-post check</button>
          </div>

          <h2 style={{ marginTop: 20 }}>Recent attendance</h2>
          {myAttendance.slice(0, 6).map(a => (
            <div className="guard-row" key={a.id}>
              <span>{a.date}{a.location ? <small className="guard-loc">{String(a.location)}</small> : null}</span>
              <span>{String(a.clockIn || '—')} → {String(a.clockOut || '—')}{a.hours ? ` · ${String(a.hours)}` : ''}</span>
              <b className={`guard-pill ${String(a.state || a.status)}`}>{String(a.state || a.status)}</b>
            </div>
          ))}
          {myAttendance.length === 0 && <p className="guard-empty">No attendance recorded yet.</p>}
        </section>
      )}

      {tab === 'hourly' && (
        <section className="guard-panel">
          <h2><ClipboardCheck size={17} /> Hourly on-post report</h2>
          <p className="guard-hint">Tap once every hour while you are on duty. This updates Control Room and Operations site monitoring. A tap proves a report was submitted; GPS/geofence is shown for verification, not a substitute for patrol checks.</p>
          <div className="guard-row"><MapPin size={16} /><span>Assigned post</span><b>{post.name || 'No post assigned'}</b></div>
          <div className="guard-row"><Clock3 size={16} /><span>Current hour</span><b>{hourBucket(new Date(), String((post.site as Record<string, unknown> | null)?.timezone || settings.timezone || DEFAULT_TZ)).hourStartLocal}</b></div>
          <div className="guard-row"><Navigation size={16} /><span>Fence</span><b>{within === true ? `Within ${fenceM}m` : within === false ? `${away}m away` : hasFence ? 'Location needed' : 'No fence set'}</b></div>
          <div className="guard-actions">
            <button type="button" className="btn btn-primary" onClick={hourlyOnPost} disabled={hourlyBusy || !post.name}><ClipboardCheck size={16} />{hourlyBusy ? 'Saving…' : 'I am on post — hourly report'}</button>
            <button type="button" className="btn" onClick={() => { void locate() }}><Navigation size={16} /> Refresh location</button>
            {reminderPermission === 'default' && (
              <button type="button" className="btn" onClick={requestReminderPermission}><Bell size={16} /> Allow hourly alerts</button>
            )}
            <button type="button" className="btn" onClick={() => { playReminderAlarm(); notify('Alarm test — this is what the hourly reminder sounds like.'); window.setTimeout(stopReminderAlarm, 4000) }}><Bell size={16} /> Test alarm</button>
            {reminderPermission === 'denied' && (
              <p className="guard-hint" style={{ marginTop: 6, fontSize: 12 }}>Browser notifications blocked — enable them in site settings to receive hourly reminders.</p>
            )}
          </div>
          {hourlyMsg && <p className="guard-hint" role="status">{hourlyMsg}</p>}
          <h2 style={{ marginTop: 20 }}>Your recent hourly reports</h2>
          {myHourly.slice(0, 8).map(h => (
            <div className="guard-row" key={h.id}>
              <span>{String(h.hourStartLocal || h.date)}<small className="guard-loc">{String(h.siteName || h.site || post.name)} · {String(h.source || 'guard-tap')}{h.withinFence === 1 ? ' · in fence' : h.withinFence === 0 ? ' · outside/no GPS' : ''}</small></span>
              <b className="guard-pill">{String(h.status || 'on-post')}</b>
            </div>
          ))}
          {myHourly.length === 0 && <p className="guard-empty">No hourly reports yet.</p>}
        </section>
      )}

      {tab === 'gate' && (
        <>
          <section className="guard-panel">
            <h2><UserCheck size={17} /> Visitors on site</h2>
            {onSite.map(v => (
              <div className="guard-row" key={v.id}>
                <span>{String(v.name)}<small className="guard-loc">{String(v.company || 'No company')}{v.vehicle ? ` · ${String(v.vehicle)}` : ''} · in at {String(v.timeIn || '—')}</small></span>
                <button type="button" className="btn btn-sm" onClick={() => checkOut(v)}>Sign out</button>
              </div>
            ))}
            {onSite.length === 0 && <p className="guard-empty">No visitors on site right now.</p>}

            <h2 style={{ marginTop: 20 }}>Sign in a visitor</h2>
            <form onSubmit={checkIn} className="guard-form">
              <label className="field"><span>Visitor name *</span><input className="input" value={visit.name} onChange={e => setVisit(p => ({ ...p, name: e.target.value }))} placeholder="Full name on the ID" /></label>
              <label className="field"><span>Company</span><input className="input" value={visit.company} onChange={e => setVisit(p => ({ ...p, company: e.target.value }))} /></label>
              <label className="field"><span>Phone</span><input className="input" type="tel" value={visit.phone} onChange={e => setVisit(p => ({ ...p, phone: e.target.value }))} placeholder="+267 …" /></label>
              <label className="field"><span>ID / passport no.</span><input className="input" value={visit.idNo} onChange={e => setVisit(p => ({ ...p, idNo: e.target.value }))} /></label>
              <label className="field"><span>Vehicle reg.</span><input className="input" value={visit.vehicle} onChange={e => setVisit(p => ({ ...p, vehicle: e.target.value }))} placeholder="B 123 ABC" /></label>
              <label className="field"><span>Purpose</span><select className="input select" value={visit.purpose} onChange={e => setVisit(p => ({ ...p, purpose: e.target.value }))}><option>Meeting</option><option>Delivery</option><option>Maintenance</option><option>Contractor</option><option>Interview</option><option>Other</option></select></label>
              <label className="field"><span>Host</span><select className="input select" value={visit.host} onChange={e => setVisit(p => ({ ...p, host: e.target.value }))}><option value="">Select who they are visiting…</option>{(data.staff || []).map(s => <option key={s.id as string}>{String(s.name)}</option>)}</select></label>
              <label className="field"><span>Badge no.</span><input className="input" value={visit.badge} onChange={e => setVisit(p => ({ ...p, badge: e.target.value }))} placeholder="V-014" /></label>
              <button className="btn btn-primary" type="submit"><UserCheck size={16} /> Sign in visitor</button>
            </form>
          </section>

          <section className="guard-panel">
            <h2><DoorOpen size={17} /> Gate log</h2>
            <form onSubmit={submitGate} className="guard-form">
              <label className="field"><span>Direction</span><select className="input select" value={gate.direction} onChange={e => setGate(p => ({ ...p, direction: e.target.value }))}><option>In</option><option>Out</option></select></label>
              <label className="field"><span>Person / party *</span><input className="input" value={gate.person} onChange={e => setGate(p => ({ ...p, person: e.target.value }))} placeholder="Name on the ID" /></label>
              <label className="field"><span>Company</span><input className="input" value={gate.company} onChange={e => setGate(p => ({ ...p, company: e.target.value }))} /></label>
              <label className="field"><span>Vehicle reg.</span><input className="input" value={gate.vehicle} onChange={e => setGate(p => ({ ...p, vehicle: e.target.value }))} placeholder="B 123 ABC" /></label>
              <label className="field"><span>Reason</span><select className="input select" value={gate.purpose} onChange={e => setGate(p => ({ ...p, purpose: e.target.value }))}><option>Visitor</option><option>Delivery</option><option>Contractor</option><option>Staff</option><option>Vehicle</option><option>Other</option></select></label>
              <label className="field"><span>Notes</span><textarea className="input" rows={2} value={gate.notes} onChange={e => setGate(p => ({ ...p, notes: e.target.value }))} placeholder="Anything the next shift should know." /></label>
              <button className="btn btn-primary" type="submit"><DoorOpen size={16} /> Log gate entry</button>
            </form>

            <h2 style={{ marginTop: 20 }}>Today at the gate</h2>
            {gateRows.map(g => (
              <div className="guard-row" key={g.id}>
                <span>{String(g.time || '—')} · {String(g.person)}{g.company ? <small className="guard-loc">{String(g.company)}{g.vehicle ? ` · ${String(g.vehicle)}` : ''}</small> : null}</span>
                <b className={`guard-pill ${g.direction === 'In' ? 'Present' : 'Approved'}`}>{String(g.direction)}</b>
              </div>
            ))}
            {gateRows.length === 0 && <p className="guard-empty">No gate entries today.</p>}
          </section>
        </>
      )}

      {tab === 'shift' && (
        <section className="guard-panel">
          <h2><Repeat size={17} /> Request a shift swap</h2>
          <form onSubmit={submitSwap} className="guard-form">
            <label className="field"><span>Shift date</span><input className="input" type="date" value={swap.date} onChange={e => setSwap(p => ({ ...p, date: e.target.value }))} /></label>
            <label className="field"><span>Shift</span><select className="input select" value={swap.shift} onChange={e => setSwap(p => ({ ...p, shift: e.target.value }))}>{SHIFTS.map(s => <option key={s}>{s}</option>)}</select></label>
            <label className="field"><span>Swap with</span><select className="input select" value={swap.swapWith} onChange={e => setSwap(p => ({ ...p, swapWith: e.target.value }))}><option value="">Select a colleague…</option>{others.map(s => <option key={s.id as string}>{String(s.name)}</option>)}</select></label>
            <label className="field full"><span>Reason</span><textarea className="input" rows={3} value={swap.reason} onChange={e => setSwap(p => ({ ...p, reason: e.target.value }))} placeholder="Why you need to swap." /></label>
            <button className="btn btn-primary" type="submit"><Plus size={16} /> Send request</button>
          </form>
          <h2 style={{ marginTop: 20 }}>Your requests</h2>
          {mySwaps.map(s => (
            <div className="guard-row" key={s.id}><span>{String(s.date)} · {String(s.shift)}</span><span>⇄ {String(s.swapWith || 'anyone')}</span><b className={`guard-pill ${String(s.status)}`}>{String(s.status)}</b></div>
          ))}
          {mySwaps.length === 0 && <p className="guard-empty">No shift-swap requests yet.</p>}
        </section>
      )}

      {tab === 'leave' && (
        <section className="guard-panel">
          <h2><CalendarDays size={17} /> Request leave</h2>
          <form onSubmit={submitLeave} className="guard-form">
            <label className="field"><span>Type</span><select className="input select" value={leave.type} onChange={e => setLeave(p => ({ ...p, type: e.target.value }))}><option>Annual</option><option>Sick</option><option>Maternity / Paternity</option><option>Compassionate</option><option>Study</option></select></label>
            <label className="field"><span>From</span><input className="input" type="date" value={leave.from} onChange={e => setLeave(p => ({ ...p, from: e.target.value }))} /></label>
            <label className="field"><span>To</span><input className="input" type="date" value={leave.to} onChange={e => setLeave(p => ({ ...p, to: e.target.value }))} /></label>
            <button className="btn btn-primary" type="submit"><Plus size={16} /> Send request</button>
          </form>
          <h2 style={{ marginTop: 20 }}>Your requests</h2>
          {myLeave.map(l => (
            <div className="guard-row" key={l.id}><span>{l.type}</span><span>{l.from} → {l.to}</span><b className={`guard-pill ${String(l.status)}`}>{String(l.status)}</b></div>
          ))}
          {myLeave.length === 0 && <p className="guard-empty">No leave requests yet.</p>}
        </section>
      )}

      {tab === 'report' && (
        <section className="guard-panel">
          <h2><AlertTriangle size={17} /> Report an incident</h2>
          <form onSubmit={submitIncident} className="guard-form guard-form-col">
            <label className="field full"><span>What happened *</span><input className="input" value={incident.title} onChange={e => setIncident(p => ({ ...p, title: e.target.value }))} placeholder="e.g. Gate forced after hours" /></label>
            <label className="field"><span>Severity</span><select className="input select" value={incident.severity} onChange={e => setIncident(p => ({ ...p, severity: e.target.value }))}><option>Low</option><option>Medium</option><option>High</option><option>Critical</option></select></label>
            <label className="field full"><span>Details</span><textarea className="input" rows={4} value={incident.details} onChange={e => setIncident(p => ({ ...p, details: e.target.value }))} placeholder="Time, location, what you saw, who you informed." /></label>
            {captureBlock}
            <button className="btn btn-primary" type="submit" disabled={busy}><AlertTriangle size={16} /> Send to control room</button>
          </form>

          <h2 style={{ marginTop: 20 }}>Recent reports</h2>
          {myIncidents.map(i => (
            <div className="guard-row" key={i.id as string}>
              <span>{String(i.ref)}<small className="guard-loc">{String(i.site || '')} · {String(i.date)}</small></span>
              <span className="guard-loc">{String(i.title)}</span>
              <b className={`guard-pill ${String(i.status)}`}>{String(i.status)}</b>
            </div>
          ))}
          {myIncidents.length === 0 && <p className="guard-empty">No reports sent yet.</p>}
        </section>
      )}

      {tab === 'log' && (
        <section className="guard-panel">
          <h2><Clock3 size={17} /> Occurrence book</h2>
          <form onSubmit={submitLog} className="guard-form guard-form-col">
            <label className="field full"><span>Entry *</span><textarea className="input" rows={4} value={log.entry} onChange={e => setLog({ entry: e.target.value })} placeholder="Everything noteworthy at your post: handovers, deliveries, visitors, anything unusual." /></label>
            {captureBlock}
            <button className="btn btn-primary" type="submit" disabled={busy}><Plus size={16} /> Add to occurrence book</button>
          </form>

          <h2 style={{ marginTop: 20 }}>Your latest entries</h2>
          {myLog.map(l => (
            <div className="guard-row" key={l.id as string}>
              <span>{String(l.time || '')} · {String(l.date)}<small className="guard-loc">{String(l.site || '')}</small></span>
              <span className="guard-loc">{String(l.entry).slice(0, 70)}{String(l.entry).length > 70 ? '…' : ''}</span>
              <b className={`guard-pill ${String(l.status)}`}>{String(l.status)}</b>
            </div>
          ))}
          {myLog.length === 0 && <p className="guard-empty">No entries yet — each entry goes straight to the office; the office sees it instantly.</p>}
        </section>
      )}
    </div>
  )
}
