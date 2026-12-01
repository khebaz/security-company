'use client'
import { Suspense, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { ArrowRight, Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react'
import BrandMark from '@/components/BrandMark'
import { useStore } from '@/lib/store'

function ResetPasswordForm() {
  const { settings } = useStore()
  const router = useRouter()
  const sp = useSearchParams()
  const token = sp.get('token') || ''
  const [pw, setPw] = useState('')
  const [confirm, setConfirm] = useState('')
  const [show, setShow] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (pw.length < 8) return setError('Password must be at least 8 characters.')
    if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return setError('Password must include at least one letter and one number.')
    if (pw !== confirm) return setError('Passwords do not match.')
    if (!token) return setError('Invalid or expired reset link.')
    setPending(true)
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password: pw }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body?.error || 'Reset failed')
      setDone(true)
      setTimeout(() => router.replace('/portal/login'), 1800)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed')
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
          <h2>Choose a new<br /><em>password.</em></h2>
          <p>After resetting, sign in with your new password. If your account still requires a first-time change, the portal will guide you.</p>
        </div>
        <div className="auth-foot"><span className="mono">SECURE</span><span>One-time link</span><span>Staff access only</span></div>
      </div>
      <div className="login-form-wrap">
        <div className="login-brand-m"><BrandMark /><span>{settings.companyName}</span></div>
        <form className="login-card" onSubmit={submit} noValidate>
          <p className="auth-eyebrow"><ShieldCheck size={14} /> Set new password</p>
          <h1>Reset password</h1>
          <p style={{ color: 'var(--muted)', margin: '0 0 26px' }}>Use at least 8 characters with a letter and a number.</p>
          {done ? (
            <div className="auth-success" role="status">Password updated. Redirecting to sign in…</div>
          ) : (
            <div style={{ display: 'grid', gap: 16 }}>
              <label className="field"><span>New password</span>
                <div style={{ position: 'relative' }}><KeyRound size={16} style={{ position: 'absolute', left: 12, top: 13, color: 'var(--faint)' }} />
                  <input className="input" style={{ paddingLeft: 38, paddingRight: 44 }} type={show ? 'text' : 'password'} autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} required />
                  <button type="button" className="row-btn" style={{ position: 'absolute', right: 5, top: 5 }} onClick={() => setShow(s => !s)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button></div>
              </label>
              <label className="field"><span>Confirm password</span>
                <div style={{ position: 'relative' }}><KeyRound size={16} style={{ position: 'absolute', left: 12, top: 13, color: 'var(--faint)' }} />
                  <input className="input" style={{ paddingLeft: 38 }} type={show ? 'text' : 'password'} autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} required /></div>
              </label>
              {error && <div className="field-error auth-error" role="alert">{error}</div>}
              <button className="btn btn-primary btn-lg" type="submit" disabled={!token || pending || !pw || !confirm}>{pending ? 'Saving…' : <>Reset password <ArrowRight size={17} /></>}</button>
            </div>
          )}
          <p style={{ marginTop: 18, fontSize: 13.5 }}><Link href="/portal/login" style={{ color: 'var(--sand-dark)', fontWeight: 600 }}>← Back to sign in</Link></p>
        </form>
      </div>
    </div>
  )
}

export default function ResetPasswordPage() {
  return <Suspense fallback={<div className="login-form-wrap"><div className="login-card">Loading…</div></div>}><ResetPasswordForm /></Suspense>
}