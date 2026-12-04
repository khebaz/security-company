'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AlertCircle, ArrowRight, Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react'

/**
 * Platform-owner sign-in. Separate from the company portal on purpose: this
 * credential opens subscription control across every tenant, so it is not a
 * company Administrator login.
 */
export default function PlatformLoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setPending(true)
    setError('')
    try {
      const res = await fetch('/api/platform/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
        cache: 'no-store',
      })
      const body = (await res.json().catch(() => ({}))) as { error?: string }
      if (!res.ok) {
        setError(body.error || 'Sign-in failed.')
        return
      }
      router.replace('/platform')
      router.refresh()
    } catch {
      setError('Network error. Please try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="login">
      <div className="login-art">
        <div className="auth-top">
          <div className="site-brand">
            <span className="logo-mark" aria-hidden="true">SM</span>
            Security Services Management Suite (SSMS)
          </div>
          <span className="auth-live"><span className="auth-dot" />Platform control</span>
        </div>

        <div className="auth-copy">
          <p className="auth-kicker">Subscription control · every tenant</p>
          <h2>One ledger.<br />Every company.<br /><em>No blind spots.</em></h2>
          <p>
            Monitor subscriptions, plan status, legal acceptance and verified payments across
            all companies — including Port Sahara — from a portal that company administrators
            cannot open.
          </p>
          <div className="auth-figures">
            <div><b>All</b><span>Companies</span></div>
            <div><b>Live</b><span>Subscription state</span></div>
            <div><b>Audited</b><span>Payments &amp; events</span></div>
          </div>
        </div>

        <div className="auth-foot">
          <span>Platform owners only</span>
          <span>Separate from company login</span>
        </div>
      </div>

      <div className="login-form-wrap">
        <form className="login-card" onSubmit={submit} noValidate>
          <p className="auth-eyebrow"><ShieldCheck size={14} /> Platform owner access</p>
          <h1>Subscription control</h1>
          <p style={{ color: 'var(--muted)', margin: '0 0 26px' }}>
            This is not a company portal. It is the developer-owned subscription control for the Security Services Management Suite.
          </p>
          <div style={{ display: 'grid', gap: 16 }}>
            <label className="field"><span>Platform email</span>
              <div style={{ position: 'relative' }}>
                <Mail size={16} style={{ position: 'absolute', left: 12, top: 13, color: 'var(--faint)' }} />
                <input
                  className="input"
                  style={{ paddingLeft: 38 }}
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={e => { setEmail(e.target.value); setError('') }}
                  placeholder="owner@yourcompany.com"
                  required
                />
              </div>
            </label>
            <label className="field"><span>Password</span>
              <div style={{ position: 'relative' }}>
                <Lock size={16} style={{ position: 'absolute', left: 12, top: 13, color: 'var(--faint)' }} />
                <input
                  className="input"
                  style={{ paddingLeft: 38, paddingRight: 44 }}
                  type={show ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={e => { setPassword(e.target.value); setError('') }}
                  required
                />
                <button
                  type="button"
                  className="row-btn"
                  style={{ position: 'absolute', right: 5, top: 5 }}
                  onClick={() => setShow(s => !s)}
                  aria-label={show ? 'Hide password' : 'Show password'}
                >
                  {show ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </label>
            {error && <div className="field-error auth-error" role="alert"><AlertCircle size={15} />{error}</div>}
            <button className="btn btn-primary btn-lg" type="submit" disabled={!email || !password || pending}>
              {pending ? 'Signing in…' : <>Open subscription control <ArrowRight size={17} /></>}
            </button>
          </div>
          <p style={{ marginTop: 16, fontSize: 13 }}>
            <Link href="/portal/login" style={{ color: 'var(--sand-dark)', fontWeight: 600 }}>Company portal sign-in →</Link>
          </p>
          <p style={{ marginTop: 10, fontSize: 13.5 }}>
            <Link href="/" style={{ color: 'var(--sand-dark)', fontWeight: 600 }}>← Back to website</Link>
          </p>
        </form>
      </div>
    </div>
  )
}
