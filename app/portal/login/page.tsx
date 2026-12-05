'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AlertCircle, ArrowRight, CreditCard, Eye, EyeOff, KeyRound, Lock, Mail, ShieldCheck } from 'lucide-react'
import { useStore } from '@/lib/store'
import BrandMark from '@/components/BrandMark'

export default function LoginPage() {
  const { ready, session, login, checkSubscription, settings } = useStore()
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [totp, setTotp] = useState('')
  const [needTotp, setNeedTotp] = useState(false)
  const [show, setShow] = useState(false)
  const [caps, setCaps] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [clock, setClock] = useState('')
  const [expired, setExpired] = useState(false)

  useEffect(() => {
    const tick = () => setClock(new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }))
    tick()
    const id = window.setInterval(tick, 1000)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => { if (ready && session) router.replace(session.mustChange ? '/portal/change-password' : '/portal') }, [ready, session, router])

  // Only check subscription status for a plausible email; the result's sole
  // purpose is to replace Sign in with Upgrade once the paid period has ended.
  useEffect(() => {
    setExpired(false)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return
    let cancelled = false
    const t = window.setTimeout(async () => {
      const info = await checkSubscription(email)
      if (!cancelled && info.found && info.expired) setExpired(true)
    }, 400)
    return () => { cancelled = true; window.clearTimeout(t) }
  }, [email, checkSubscription])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setPending(true)
    const err = await login(email, password, totp)
    setPending(false)
    if (err === 'TOTP_REQUIRED') { setNeedTotp(true); setError('Enter the 6-digit code from your authenticator app.'); return }
    if (err) {
      if (/expired/i.test(err)) setExpired(true)
      setError(err)
    }
  }

  return (
    <div className="login">
      <div className="login-art">
        <div className="auth-top">
          <div className="site-brand"><BrandMark />{settings.companyName}</div>
          <span className="auth-live"><span className="auth-dot" />Control room online</span>
        </div>

        <div className="auth-copy">
          <p className="auth-kicker">Head office · Gaborone</p>
          <h2>Every post.<br />Every shift.<br /><em>Accounted for.</em></h2>
          <p>Rosters, incidents, payroll and client billing for the control room and head office — one record, no re-typing.</p>
          <div className="auth-figures">
            <div><b>24/7</b><span>Control room</span></div>
            <div><b>Live</b><span>Rosters &amp; posts</span></div>
            <div><b>Audited</b><span>Every change</span></div>
          </div>
        </div>

        <div className="auth-foot">
          <span className="mono">{clock || '--:--:--'}</span>
          <span>CAT · UTC+2</span>
          <span>Staff access only</span>
        </div>
      </div>

      <div className="login-form-wrap">
        <div className="login-brand-m"><BrandMark /><span>{settings.companyName}</span></div>
        <form className="login-card" onSubmit={submit} noValidate>
          <p className="auth-eyebrow"><ShieldCheck size={14} /> Secure sign-in</p>
          <h1>Welcome back</h1>
          <p style={{ color: 'var(--muted)', margin: '0 0 26px' }}>Use your company account to open the admin portal.</p>
          <div style={{ display: 'grid', gap: 16 }}>
            <label className="field"><span>Email</span>
              <div style={{ position: 'relative' }}><Mail size={16} style={{ position: 'absolute', left: 12, top: 13, color: 'var(--faint)' }} />
                <input className="input" style={{ paddingLeft: 38 }} type="email" autoComplete="username" value={email} onChange={e => { setEmail(e.target.value); setError(''); setNeedTotp(false) }} placeholder="you@company.co.bw" required /></div>
            </label>
            {!expired ? (
              <>
                <label className="field"><span>Password</span>
                  <div style={{ position: 'relative' }}><Lock size={16} style={{ position: 'absolute', left: 12, top: 13, color: 'var(--faint)' }} />
                    <input
                      className="input"
                      style={{ paddingLeft: 38, paddingRight: 44 }}
                      type={show ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={e => { setPassword(e.target.value); setError(''); setNeedTotp(false) }}
                      onKeyUp={e => setCaps(e.getModifierState?.('CapsLock') || false)}
                      onKeyDown={e => setCaps(e.getModifierState?.('CapsLock') || false)}
                      required
                    />
                    <button type="button" className="row-btn" style={{ position: 'absolute', right: 5, top: 5 }} onClick={() => setShow(s => !s)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button></div>
                </label>
                {needTotp && <label className="field"><span>Authenticator code</span>
                  <div style={{ position: 'relative' }}><KeyRound size={16} style={{ position: 'absolute', left: 12, top: 13, color: 'var(--faint)' }} />
                    <input className="input" style={{ paddingLeft: 38 }} inputMode="numeric" autoComplete="one-time-code" value={totp} onChange={e => { setTotp(e.target.value.replace(/\D/g, '').slice(0, 6)); setError('') }} placeholder="123456" /></div>
                </label>}
                {caps && <p className="auth-caps">Caps Lock is on.</p>}
                {error && <div className="field-error auth-error" role="alert"><AlertCircle size={15} />{error}</div>}
                <button className="btn btn-primary btn-lg" type="submit" disabled={!email || !password || pending}>{pending ? 'Signing in…' : <>Sign in <ArrowRight size={17} /></>}</button>
              </>
            ) : (
              <div className="panel" style={{ padding: '14px', borderLeft: '4px solid var(--warn)' }}>
                <strong style={{ fontSize: 14 }}>Subscription expired</strong>
                <p className="muted" style={{ fontSize: 13, margin: '6px 0 12px' }}>
                  This account&apos;s licence period has ended, so sign-in is paused. No company data was deleted.
                  Renew to restore access immediately.
                </p>
                <Link className="btn btn-primary btn-lg" href="/subscribe" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <CreditCard size={16} /> Upgrade subscription
                </Link>
              </div>
            )}
          </div>
          <p style={{ marginTop: 16, fontSize: 13 }}><Link href="/portal/forgot-password" style={{ color: 'var(--sand-dark)', fontWeight: 600 }}>Forgot your password?</Link></p>
          <p style={{ marginTop: 10, fontSize: 13 }}><Link href="/activate" style={{ color: 'var(--sand-dark)', fontWeight: 600 }}>New company? Activate your licence key →</Link></p>
          <p style={{ marginTop: 10, fontSize: 13.5 }}><Link href="/" style={{ color: 'var(--sand-dark)', fontWeight: 600 }}>← Back to website</Link></p>
        </form>
      </div>
    </div>
  )
}
