'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Bell, ChevronDown, LogOut, Menu, Search, Globe, X } from 'lucide-react'
import { MODULES, MODULE_MAP } from '@/lib/modules'
import { can } from '@/lib/access'
import { useStore } from '@/lib/store'
import { Icon } from '@/components/portal/icons'
import ThemeToggle from '@/components/ThemeToggle'
import '@/components/portal/ops-wall.css'

const GROUPS: { title: string; items: { href: string; label: string; icon: string; slug?: string }[] }[] = [
  { title: 'Overview', items: [{ href: '/portal', label: 'Dashboard', icon: 'LayoutDashboard' }] },
  { title: 'Operations', items: ['clients', 'contracts', 'sites', 'deployment', 'rosters', 'attendance', 'shift-swaps', 'incidents', 'occurrence-book', 'visitors', 'gate-log', 'patrols', 'vehicles'].map(s => ({ href: `/portal/${s}`, label: MODULE_MAP[s].label, icon: MODULE_MAP[s].icon, slug: s })) },
  { title: 'Control Room', items: [{ href: '/portal/control-room', label: 'Control Dashboard', icon: 'LayoutDashboard', slug: 'control-room' }, { href: '/portal/site-monitoring', label: 'Site Monitoring', icon: 'Activity', slug: 'site-monitoring' }, { href: '/portal/cctv', label: 'CCTV & Cameras', icon: 'Camera', slug: 'cctv' }, { href: '/portal/calls', label: 'Call Handling', icon: 'Phone', slug: 'calls' }] },
  { title: 'People', items: ['staff', 'timesheets', 'leave', 'equipment', 'uniforms', 'licences', 'training'].map(s => ({ href: `/portal/${s}`, label: MODULE_MAP[s].label, icon: MODULE_MAP[s].icon, slug: s })) },
  { title: 'Finance', items: ['payroll', 'invoices', 'expenses'].map(s => ({ href: `/portal/${s}`, label: MODULE_MAP[s].label, icon: MODULE_MAP[s].icon, slug: s })) },
  { title: 'Inbox', items: [...['messages', 'quotes'].map(s => ({ href: `/portal/${s}`, label: MODULE_MAP[s].label, icon: MODULE_MAP[s].icon, slug: s })), { href: '/portal/notifications', label: 'Notifications', icon: 'Bell', slug: 'notifications' }] },
  { title: 'Admin', items: [{ href: '/portal/website', label: 'Website Content', icon: 'Globe', slug: 'website' }, { href: '/portal/reports', label: 'Reports', icon: 'BarChart3', slug: 'reports' }, { href: '/portal/users', label: 'Users & Permissions', icon: 'KeyRound', slug: 'users' }, { href: '/portal/settings#licence', label: 'Licence Key', icon: 'KeyRound', slug: 'settings' }, { href: '/portal/settings', label: 'System Settings', icon: 'Settings', slug: 'settings' }, { href: '/portal/audit-logs', label: 'Audit Logs', icon: 'ScrollText', slug: 'audit-logs' }] },
]

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  const { ready, session, data, logout, settings } = useStore()
  const router = useRouter()
  const path = usePathname()
  const [dd, setDd] = useState<string | null>(null)
  const [menu, setMenu] = useState(false)
  const [nav, setNav] = useState(false)
  const [q, setQ] = useState('')
  const [now, setNow] = useState<Date | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const navRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!ready) return
    if (!session) { router.replace('/portal/login'); return }
    if (session.mustChange && path !== '/portal/change-password') router.replace('/portal/change-password')
  }, [ready, session, path, router])
  useEffect(() => { setDd(null); setMenu(false); setNav(false) }, [path])
  useEffect(() => {
    setNow(new Date())
    const t = setInterval(() => setNow(new Date()), 30000)
    return () => clearInterval(t)
  }, [])
  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false)
      if (navRef.current && !navRef.current.contains(e.target as Node)) setDd(null)
    }
    document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h)
  }, [])

  const role = session?.role || ''
  const visibleGroups = useMemo(
    () => GROUPS.map(g => ({ ...g, items: g.items.filter(i => !i.slug || can(role, i.slug)) })).filter(g => g.items.length),
    [role],
  )

  const counts = useMemo(() => ({
    messages: (data.messages || []).filter(r => r.status === 'New').length,
    quotes: (data.quotes || []).filter(r => r.status === 'New').length,
    incidents: (data.incidents || []).filter(r => r.status === 'Open').length,
    leave: (data.leave || []).filter(r => r.status === 'Pending').length,
  }), [data])
  const badge = (slug?: string) => slug === 'messages' ? counts.messages : slug === 'quotes' ? counts.quotes : slug === 'incidents' ? counts.incidents : 0

  const results = useMemo(() => {
    const t = q.trim().toLowerCase()
    if (t.length < 2) return []
    const out: { slug: string; label: string; title: string; sub: string }[] = []
    for (const m of MODULES) for (const r of data[m.slug] || []) {
      if (m.slug === 'users' || !can(role, m.slug)) continue
      const hay = m.fields.map(f => String(r[f.key] ?? '')).join(' ').toLowerCase()
      if (hay.includes(t)) out.push({ slug: m.slug, label: m.label, title: String(r[m.columns[0]]), sub: m.label })
      if (out.length >= 8) return out
    }
    return out
  }, [q, data, role])

  if (!ready || !session) return <div style={{ display: 'grid', placeItems: 'center', minHeight: '100vh', color: 'var(--muted)' }}>Loading portal…</div>

  if (session.mustChange) return <>{children}</>

  const initials = session.name.split(' ').filter(Boolean).map(s => s[0]).slice(0, 2).join('').toUpperCase()
  const unread = counts.messages + counts.quotes + counts.incidents + counts.leave
  const clock = now ? now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '--:--'
  const today = now ? now.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : ''
  const logo = String(settings.logo || '').trim()
  const isActive = (href: string) => (href === '/portal' ? path === '/portal' : path === href)

  return (
    <div className="ow-shell">
      <header className="ow-top">
        <button className="ow-burger" onClick={() => setNav(true)} aria-label="Open menu" aria-expanded={nav}><Menu size={19} /></button>
        <Link href="/portal" className="ow-brand">
          <span className={`ow-badge ${logo ? 'img' : ''}`}>{logo ? <img src={logo} alt={settings.companyName} /> : 'PS'}</span>
          <span><b>{settings.companyName.replace(' Security', '')}</b><small>Security · {role || 'Admin'}</small></span>
        </Link>
        <nav className="ow-nav" aria-label="Primary" ref={navRef}>
          {visibleGroups.map(g => {
            const groupActive = g.items.some(i => isActive(i.href))
            if (g.title === 'Overview') {
              const it = g.items[0]
              return <Link key={g.title} href={it.href} className={`ow-ddt ${isActive(it.href) ? 'on' : ''}`}>{it.label}</Link>
            }
            return (
              <div className="ow-dd" key={g.title}>
                <button className={`ow-ddt ${groupActive || dd === g.title ? 'on' : ''}`} onClick={() => setDd(dd === g.title ? null : g.title)} aria-haspopup="menu" aria-expanded={dd === g.title}>
                  {g.title}<ChevronDown size={14} />
                </button>
                {dd === g.title && (
                  <div className={`ow-ddmenu ${g.items.length > 7 ? 'wide' : ''}`} role="menu">
                    {g.items.map(i => {
                      const n = badge(i.slug)
                      return <Link key={i.href} href={i.href} className={isActive(i.href) ? 'on' : ''}><Icon name={i.icon} size={16} /><span>{i.label}</span>{n > 0 && <span className="n">{n}</span>}</Link>
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </nav>
        <div className="ow-end">
          <div className="ow-clock"><b className="mono">{clock}</b><span>{today}</span></div>
          <div className="ow-srch">
            <Search size={15} />
            <input placeholder="Search…" value={q} onChange={e => setQ(e.target.value)} onBlur={() => setTimeout(() => setQ(''), 150)} aria-label="Search portal" />
            {results.length > 0 && <div className="search-pop">{results.map((r, i) => <Link key={i} href={`/portal/${r.slug}`}><span>{r.title}</span><small>{r.sub}</small></Link>)}</div>}
          </div>
          <ThemeToggle className="ow-icbtn" />
          <Link href="/portal/notifications" className="ow-icbtn" aria-label="Notifications"><Bell size={17} />{unread > 0 && <i className="ow-dot-badge" />}</Link>
          <div className="ow-me" ref={menuRef}>
            <button className="ow-ava" onClick={() => setMenu(v => !v)} aria-haspopup="menu" aria-expanded={menu}>{initials}</button>
            {menu && <div className="ow-menu" role="menu">
              <Link href="/" target="_blank"><Globe size={16} /> View website</Link>
              <button onClick={() => { logout(); router.replace('/portal/login') }}><LogOut size={16} /> Sign out</button>
            </div>}
          </div>
        </div>
      </header>

      <div className={`ow-scrim ${nav ? 'show' : ''}`} onClick={() => setNav(false)} />
      <aside className={`ow-drawer ${nav ? 'show' : ''}`} aria-label="Portal menu">
        <div className="ow-dhead">
          <span className={`ow-badge ${logo ? 'img' : ''}`}>{logo ? <img src={logo} alt={settings.companyName} /> : 'PS'}</span>
          <div style={{ minWidth: 0, flex: 1 }}>
            <b>{settings.companyName}</b>
            <div className="ow-drole">{role || 'Admin'}</div>
          </div>
          <button className="ow-dclose" onClick={() => setNav(false)} aria-label="Close menu"><X size={18} /></button>
        </div>
        <nav className="ow-dnav">
          {visibleGroups.map(g => (
            <div key={g.title}>
              <div className="ow-grp">{g.title}</div>
              {g.items.map(i => {
                const n = badge(i.slug)
                return <Link key={i.href} href={i.href} className={isActive(i.href) ? 'on' : ''}><Icon name={i.icon} size={16} /><span>{i.label}</span>{n > 0 && <span className="n">{n}</span>}</Link>
              })}
            </div>
          ))}
        </nav>
        <div className="ow-dfoot">
          <Link href="/" target="_blank"><Globe size={16} /> View website</Link>
          <button onClick={() => { logout(); router.replace('/portal/login') }}><LogOut size={16} /> Sign out</button>
        </div>
      </aside>

      <div className="ow-ribbon">
        <span className="ow-live"><i className="ow-pulse" />LIVE</span>
        <div className="ow-rt">{settings.companyName} · <span>{settings.hours}</span></div>
      </div>

      <main className="ow-main">{path === '/portal' ? children : <div className="content">{children}</div>}</main>
    </div>
  )
}
