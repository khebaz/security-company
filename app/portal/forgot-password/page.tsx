'use client'
import { useState } from 'react'
import Link from 'next/link'
import { ArrowRight, Mail, ShieldCheck } from 'lucide-react'
import BrandMark from '@/components/BrandMark'
import { useStore } from '@/lib/store'

export default function ForgotPasswordPage() {
  const { settings } = useStore()
  const [email, setEmail] = useState('')
  const [pending, setPending] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setPending(true)
    setError('')
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })
      if (!res.ok) throw new Error('Request failed')
      setDone(true)
    } catch {
      setError('Could not send reset request. Please try again.')
    } finally {
      setPending(false)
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
          <p className="auth-kicker">Account recovery</p>
          <h2>Reset access.<br /><em>Securely.</em></h2>
          <p>We send a time-limited reset link to your registered company email. If SMTP is not configured on this server, the link is written to the server log for the operator.</p>
        </div>
        <div className="auth-foot"><span className="mono">RECOVERY</span><span>30-minute link</span><span>Staff access only</span></div>
      </div>
      <div className="login-form-wrap">
        <div className="login-brand-m"><BrandMark /><span>{settings.companyName}</span></div>
        <form className="login-card" onSubmit={submit} noValidate>
          <p className="auth-eyebrow"><ShieldCheck size={14} /> Password recovery</p>
          <h1>Forgot password</h1>
          <p style={{ color: 'var(--muted)', margin: '0 0 26px' }}>Enter your account email and we’ll send a reset link.</p>
          {done ? (
            <div className="auth-success" role="status">If that email is registered, a reset link has been sent. Check your inbox and spam folder.</div>
          ) : (
            <div style={{ display: 'grid', gap: 16 }}>
              <label className="field"><span>Email</span>
                <div style={{ position: 'relative' }}><Mail size={16} style={{ position: 'absolute', left: 12, top: 13, color: 'var(--faint)' }} />
                  <input className="input" style={{ paddingLeft: 38 }} type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@company.co.bw" required /></div>
              </label>
              {error && <div className="field-error auth-error" role="alert">{error}</div>}
              <button className="btn btn-primary btn-lg" type="submit" disabled={!email || pending}>{pending ? 'Sending…' : <>Send reset link <ArrowRight size={17} /></>}</button>
            </div>
          )}
          <p style={{ marginTop: 18, fontSize: 13.5 }}><Link href="/portal/login" style={{ color: 'var(--sand-dark)', fontWeight: 600 }}>← Back to sign in</Link></p>
        </form>
      </div>
    </div>
  )
}