import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { LogOut, ShieldCheck } from 'lucide-react'
import { readPlatformSession } from '@/lib/session.server'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Subscription Control | Security Services Management Suite',
  robots: { index: false, follow: false },
}

export default async function PlatformDashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await readPlatformSession()
  if (!session) redirect('/platform/login')

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)' }}>
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 18,
          flexWrap: 'wrap',
          padding: '16px 24px',
          background: 'var(--navy)',
          color: '#fff',
          borderBottom: '1px solid rgba(255,255,255,.1)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span
            aria-hidden="true"
            style={{
              display: 'grid',
              placeItems: 'center',
              width: 38,
              height: 38,
              borderRadius: 10,
              background: 'rgba(255,255,255,.1)',
              border: '1px solid rgba(255,255,255,.16)',
              fontWeight: 700,
              letterSpacing: '.04em',
            }}
          >
            SM
          </span>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', color: '#9fb0bf' }}>
              <ShieldCheck size={13} /> Platform control
            </div>
            <strong style={{ fontSize: 16 }}>Subscription control</strong>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <div style={{ textAlign: 'right', lineHeight: 1.35 }}>
            <div style={{ fontSize: 13.5, fontWeight: 600 }}>{session.name}</div>
            <div style={{ fontSize: 12, color: '#9fb0bf' }}>{session.email}</div>
          </div>
          <form action="/api/platform/auth/logout" method="post" style={{ margin: 0 }}>
            <button
              type="submit"
              className="btn"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 7, background: 'rgba(255,255,255,.1)', color: '#fff', border: '1px solid rgba(255,255,255,.18)' }}
            >
              <LogOut size={15} /> Sign out
            </button>
          </form>
        </div>
      </header>

      <main style={{ maxWidth: 1220, margin: '0 auto', padding: '28px 20px 64px' }}>{children}</main>
    </div>
  )
}
