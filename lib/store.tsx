'use client'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { DEFAULT_CONTENT, DEFAULT_SETTINGS, MODULE_MAP, MODULES, type Rec } from './modules'
import { trimDataUrl } from './image'
import { seedData, type Data } from './seed'

type Session = { name: string; email: string; role: string; mustChange?: boolean } | null
export type GuardSession = { id: string; name: string; empNo: string; site: string; role: string } | null
export type QuoteResult = {
  ok: boolean
  saved?: boolean
  emailSent?: boolean
  fallback?: 'mailto'
  mailto?: string
  message?: string
  error?: string
}

const DATA_KEY = 'ps_data_v2'

const uid = () => Math.random().toString(36).slice(2, 10)
const today = () => new Date().toISOString().slice(0, 10)

function normalize(saved: Data): Data {
  const seed = seedData()
  for (const k of Object.keys(seed)) if (!(k in saved)) saved[k] = seed[k]
  if (Array.isArray(saved.slides) && saved.slides.some(s => /picsum\.photos|\.jfif/i.test(String(s?.image ?? '')))) saved.slides = seed.slides
  if (Array.isArray(saved.contacts)) saved.contacts = saved.contacts.map(c => c.value === '{phone}' ? { ...c, value: 'Call now' } : c)
  if (Array.isArray(saved.content)) saved.content = saved.content.map(c => (typeof c?.text === 'string' && c.text.includes('{phone}')) ? { ...c, text: c.text.replace('{phone}', 'us') } : c)
  saved.settings = [{ ...DEFAULT_SETTINGS, ...(saved.settings?.[0] || {}) }]
  return saved
}

type Ctx = {
  ready: boolean
  data: Data
  session: Session
  guard: GuardSession
  settings: typeof DEFAULT_SETTINGS
  content: typeof DEFAULT_CONTENT
  add: (slug: string, rec: Record<string, string | number>, by?: string) => void
  update: (slug: string, id: string, patch: Record<string, string | number>) => void
  remove: (slug: string, id: string) => void
  move: (slug: string, id: string, dir: -1 | 1) => void
  saveSettings: (patch: Record<string, string>) => void
  saveContent: (patch: Record<string, string>) => void
  login: (email: string, password: string, totp?: string, company?: string) => Promise<string | null>
  /** Pre-login subscription check; only used to offer Upgrade when access has expired. */
  checkSubscription: (email: string, company?: string) => Promise<{ found: boolean; expired: boolean; status?: string; planId?: string; endDate?: string }>
  changePassword: (currentPassword: string, newPassword: string) => Promise<string | null>
  logout: () => Promise<void>
  submitQuote: (rec: Record<string, string | number>) => Promise<QuoteResult>
  submitHourly: (rec: Record<string, string | number>) => Promise<string | null>
  refresh: () => Promise<void>
  toast: string
  notify: (msg: string) => void
}

const StoreCtx = createContext<Ctx | null>(null)

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<Data>(() => seedData())
  const [ready, setReady] = useState(false)
  const [session, setSession] = useState<Session>(null)
  const [guard, setGuard] = useState<GuardSession>(null)
  const [toast, setToast] = useState('')
  const timer = useRef<number | undefined>(undefined)
  const saveTimer = useRef<number | undefined>(undefined)
  const latestRef = useRef<Record<string, unknown> | null>(null)
  const sessionRef = useRef<Session>(null)
  const guardRef = useRef<GuardSession>(null)
  sessionRef.current = session
  guardRef.current = guard

  const notify = useCallback((msg: string) => {
    setToast(msg)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setToast(''), 3200)
  }, [])

  const applyServerData = useCallback((shared: Data) => {
    const server = normalize(shared)
    setData(server)
    try { localStorage.setItem(DATA_KEY, JSON.stringify(server)) } catch {}
  }, [])

  const refresh = useCallback(async () => {
    try {
      const [s, d] = await Promise.all([
        fetch('/api/auth/session', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null),
        fetch('/api/data', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null),
      ])
      if (s) { setSession((s.portal as Session) ?? null); setGuard((s.guard as GuardSession) ?? null) }
      if (d) applyServerData(d as Data)
    } catch {}
  }, [applyServerData])

  useEffect(() => {
    let alive = true
    try {
      const raw = localStorage.getItem(DATA_KEY)
      if (raw) {
        const cached = normalize(JSON.parse(raw) as Data)
        setData(cached)
        const logo = String(cached.settings[0].logo || '')
        if (/^data:image\/(png|jpe?g|webp)/i.test(logo)) {
          trimDataUrl(logo).then(newLogo => {
            if (!alive || !newLogo) return
            setData(prev => {
              const next = { ...prev, settings: [{ ...(prev.settings?.[0] || {}), logo: newLogo }] }
              try { localStorage.setItem(DATA_KEY, JSON.stringify(next)) } catch {}
              return next
            })
          })
        }
      }
    } catch {}
    refresh().finally(() => { if (alive) setReady(true) })
    return () => { alive = false }
  }, [refresh])

  // Live sync: anyone signed in (portal or guard app) picks up records other
  // users saved — occurrence-book entries, check-ins, control-room approvals —
  // without a manual reload. Skipped while this device still has local edits
  // in flight (its own writes win until they are acknowledged by the server).
  useEffect(() => {
    const pull = () => {
      if (document.visibilityState !== 'visible') return
      if (latestRef.current) return
      if (!(sessionRef.current || guardRef.current)) return
      refresh().catch(() => {})
    }
    const iv = window.setInterval(pull, 12000)
    document.addEventListener('visibilitychange', pull)
    window.addEventListener('focus', pull)
    return () => { window.clearInterval(iv); document.removeEventListener('visibilitychange', pull); window.removeEventListener('focus', pull) }
  }, [refresh])

  const persist = useCallback((patch: Record<string, unknown>, next: Data) => {
    try { localStorage.setItem(DATA_KEY, JSON.stringify(next)) }
    catch { notify('Storage is full. Your image may be too large to save — try a smaller one.') }
    // Only the changed top-level keys are sent to the server, merged with any
    // keys still pending from earlier edits, so one user's edit cannot
    // overwrite what another user (e.g. a guard checking in) saved meanwhile.
    latestRef.current = { ...(latestRef.current || {}), ...patch }
    window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => attempt(0), 300)
    // attempt() never gives up: quick retries first (each device must get its
    // records to the office even on weak signal), then a patient 60-second
    // cadence with a single heads-up — pending writes trickle out whenever the
    // server becomes reachable again.
    function attempt(tries: number) {
      const payload = latestRef.current
      if (!payload) return
      fetch('/api/data', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
        .then(r => {
          if (r.ok) { latestRef.current = null; return }
          if (r.status === 401) { notify('Your session has expired. Please sign in again.'); return }
          retry(tries)
        })
        .catch(() => { if (tries === 0) notify('Connection is down — your changes are saved and will be sent automatically.') ; retry(tries) })
    }
    function retry(tries: number) {
      window.clearTimeout(saveTimer.current)
      saveTimer.current = window.setTimeout(() => attempt(tries + 1), tries < 4 ? 8000 : 60000)
    }
  }, [notify])

  useEffect(() => {
    const flush = () => {
      const payload = latestRef.current
      if (!payload) return
      latestRef.current = null
      try {
        fetch('/api/data', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), keepalive: true }).catch(() => {})
      } catch {}
    }
    const onVis = () => { if (document.visibilityState === 'hidden') flush() }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', onVis)
    return () => { window.removeEventListener('pagehide', flush); document.removeEventListener('visibilitychange', onVis) }
  }, [])

  const mutate = useCallback((fn: (d: Data) => Data) => {
    setData(prev => {
      const next = fn(prev)
      const changed: Record<string, unknown> = {}
      for (const k of Object.keys(next)) if (next[k] !== prev[k]) changed[k] = next[k]
      if (Object.keys(changed).length) persist(changed, next)
      return next
    })
  }, [persist])

  const log = (d: Data, action: string, module: string, detail: string, by?: string): Data => ({
    ...d,
    audit: [{ id: uid(), time: new Date().toISOString(), user: by || sessionRef.current?.name || 'System', action, module, detail }, ...(d.audit || [])].slice(0, 300),
  })

  const nameOf = (slug: string, r: Record<string, string | number>) => String(r.name || r.label || r.ref || r.title || r.guard || r.employee || r.item || r.description || r.course || r.route || r.reg || r.holder || r.person || r.date || 'record')

  const add: Ctx['add'] = (slug, rec, by) => {
    const m = MODULE_MAP[slug]
    const full = { id: uid(), ...(m?.compute ? m.compute(rec) : rec) } as Rec
    mutate(d => log({ ...d, [slug]: [full, ...(d[slug] || [])] }, 'Created', m?.label || slug, nameOf(slug, full), by))
  }
  const update: Ctx['update'] = (slug, id, patch) => {
    const m = MODULE_MAP[slug]
    mutate(d => {
      const prev = (d[slug] || []).find(r => r.id === id)
      const list = (d[slug] || []).map(r => (r.id === id ? ({ ...(m?.compute ? m.compute({ ...r, ...patch }) : { ...r, ...patch }), id }) as Rec : r))
      const rec = list.find(r => r.id === id)
      let next: Data = { ...d, [slug]: list }
      if (slug === 'staff' && prev && patch.name != null && String(prev.name) !== String(patch.name)) {
        const oldName = String(prev.name)
        const newName = String(patch.name)
        next = { ...next }
        for (const other of MODULES) {
          const refKeys = other.fields.filter(f => f.source === 'staff').map(f => f.key)
          const rows = next[other.slug]
          if (!refKeys.length || !rows) continue
          next[other.slug] = rows.map(r => {
            let changed = false
            const copy: Rec = { ...r }
            for (const k of refKeys) if (String(copy[k]) === oldName) { copy[k] = newName; changed = true }
            return changed ? copy : r
          })
        }
      }
      return log(next, 'Updated', m?.label || slug, rec ? nameOf(slug, rec) : id)
    })
  }
  const remove: Ctx['remove'] = (slug, id) => {
    const m = MODULE_MAP[slug]
    mutate(d => {
      const rec = (d[slug] || []).find(r => r.id === id)
      return log({ ...d, [slug]: (d[slug] || []).filter(r => r.id !== id) }, 'Deleted', m?.label || slug, rec ? nameOf(slug, rec) : id)
    })
  }
  const move: Ctx['move'] = (slug, id, dir) => {
    mutate(d => {
      const list = [...(d[slug] || [])]
      const i = list.findIndex(r => r.id === id)
      const j = i + dir
      if (i < 0 || j < 0 || j >= list.length) return d
      ;[list[i], list[j]] = [list[j], list[i]]
      return { ...d, [slug]: list }
    })
  }
  const saveSettings: Ctx['saveSettings'] = patch => {
    mutate(d => log({ ...d, settings: [{ ...(d.settings?.[0] || DEFAULT_SETTINGS), ...patch } as Rec] }, 'Updated', 'System Settings', 'Company profile'))
  }
  const saveContent: Ctx['saveContent'] = patch => {
    mutate(d => log({ ...d, content: [{ ...(d.content?.[0] || { id: 'content', ...DEFAULT_CONTENT }), ...patch } as Rec] }, 'Updated', 'Website Content', 'Homepage copy'))
  }

  const login: Ctx['login'] = async (email, password, totp?: string, company?: string) => {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, totp, company }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) return body?.totpRequired ? 'TOTP_REQUIRED' : (body?.error || 'Incorrect email or password.')
      setSession({ name: String(body.name), email: String(body.email), role: String(body.role), mustChange: Boolean(body.mustChange) })
      const d = await fetch('/api/data', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null)
      if (d) applyServerData(d as Data)
      return null
    } catch {
      return 'Could not reach the server. Please try again.'
    }
  }
  const checkSubscription: Ctx['checkSubscription'] = async (email, company) => {
    try {
      const res = await fetch('/api/portal/subscription-status', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, company }),
      })
      const body = await res.json().catch(() => ({}))
      return {
        found: Boolean(body.found), expired: Boolean(body.expired),
        status: body.status, planId: body.planId, endDate: body.endDate,
      }
    } catch {
      return { found: false, expired: false }
    }
  }

  const changePassword: Ctx['changePassword'] = async (currentPassword, newPassword) => {
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) return body?.error || 'Could not change your password.'
      setSession({ name: String(body.name), email: String(body.email), role: String(body.role), mustChange: false })
      return null
    } catch {
      return 'Could not reach the server. Please try again.'
    }
  }
  const submitHourly: Ctx['submitHourly'] = async rec => {
    try {
      const res = await fetch('/api/hourly-reports', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(rec),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) return body?.error || 'Could not save your hourly report.'
      // Live sync for control/operations portals.
      await refresh()
      return null
    } catch {
      return 'Could not reach the server. Your hourly report was NOT saved. Please retry when connected.'
    }
  }

  const logout: Ctx['logout'] = async () => {
    setSession(null)
    setGuard(null)
    try { await fetch('/api/auth/logout', { method: 'POST' }) } catch {}
  }

  const submitQuote: Ctx['submitQuote'] = async rec => {
    try {
      const res = await fetch('/api/quote', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(rec),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) return { ok: false, error: body?.error || 'Could not send your request. Please try again, or call us.' }
      return { ok: true, ...body }
    } catch {
      return { ok: false, error: 'Could not reach the server. Please check your connection and try again.' }
    }
  }

  const settings = useMemo(() => ({ ...DEFAULT_SETTINGS, ...((data.settings?.[0] as any) || {}) }), [data.settings])
  const content = useMemo(() => ({ ...DEFAULT_CONTENT, ...((data.content?.[0] as any) || {}) }), [data.content])

  const value: Ctx = { ready, data, session, guard, settings, content, add, update, remove, move, saveSettings, saveContent, login, checkSubscription, changePassword, logout, submitQuote, submitHourly, refresh, toast, notify }
  return <StoreCtx.Provider value={value}>{children}{toast && <div className="toast" role="status">{toast}</div>}</StoreCtx.Provider>
}

export function useStore() {
  const c = useContext(StoreCtx)
  if (!c) throw new Error('StoreProvider missing')
  return c
}
export { today }
