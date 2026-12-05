'use client'

import { useState } from 'react'
import Link from 'next/link'
import { AlertCircle, ArrowRight, Check, Copy, KeyRound, Lock, Mail, ShieldCheck, User } from 'lucide-react'
import BrandMark from '@/components/BrandMark'

type Claim = {
  companyName: string
  planName: string
  endDate: string
  alreadySetup: boolean
}

type Created = { name: string; email: string; role: string; password?: string }

type Account = { name: string; email: string; password?: string }

const emptyAccount = (): Account => ({ name: '', email: '', password: '' })

export default function ActivatePage() {
  const [step, setStep] = useState<'key' | 'accounts' | 'done'>('key')
  const [key, setKey] = useState('')
  const [claim, setClaim] = useState<Claim | null>(null)
  const [admin, setAdmin] = useState<Account>(emptyAccount)
  const [confirm, setConfirm] = useState('')
  const [withOpm, setWithOpm] = useState(false)
  const [opm, setOpm] = useState<Account>(emptyAccount)
  const [withControl, setWithControl] = useState(false)
  const [control, setControl] = useState<Account>(emptyAccount)
  const [created, setCreated] = useState<Created[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function checkKey(e: React.FormEvent) {
    e.preventDefault()
    if (!key.trim() || busy) return
    setBusy(true); setError('')
    try {
      const res = await fetch('/api/licence/claim', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: key.trim() }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json.ok) { setError(json.error || 'That key could not be verified.'); return }
      setClaim(json)
      setStep(json.alreadySetup ? 'key' : 'accounts')
      if (json.alreadySetup) setError('This company is already set up. Sign in at the portal instead.')
    } catch {
      setError('Verification is unavailable. Try again shortly.')
    } finally { setBusy(false) }
  }

  async function setup(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    if (String(admin.password ?? '').length < 10) { setError('Choose an Administrator password of at least 10 characters.'); return }
    if (admin.password !== confirm) { setError('Administrator passwords do not match.'); return }
    setBusy(true)
    try {
      const res = await fetch('/api/licence/setup', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          key: key.trim(),
          admin,
          opm: withOpm ? { name: opm.name, email: opm.email } : null,
          control: withControl ? { name: control.name, email: control.email } : null,
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json.ok) { setError(json.error || 'Could not create the accounts.'); return }
      setCreated(json.accounts || [])
      setAdmin(a => ({ ...a, password: '' })); setConfirm('')
      setKey('')
      setStep('done')
    } catch {
      setError('Setup is unavailable. Try again shortly.')
    } finally { setBusy(false) }
  }

  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text) } catch { /* manual copy still possible */ }
  }

  return (
    <div className="login">
      <div className="login-art">
        <div className="auth-top">
          <div className="site-brand"><BrandMark />SSMS</div>
          <span className="auth-live"><span className="auth-dot" />New company setup</span>
        </div>
        <div className="auth-copy">
          <p className="auth-kicker">One-time onboarding</p>
          <h2>Your licence.<br />Your portal.<br /><em>Your accounts.</em></h2>
          <p>Enter the licence key issued by the platform team to create your company&apos;s first Administrator and, optionally, its Operations Manager and Control Room accounts.</p>
          <div className="auth-figures">
            <div><b>1×</b><span>Key setup</span></div>
            <div><b>3</b><span>Roles available</span></div>
            <div><b>Encrypted</b><span>Passwords</span></div>
          </div>
        </div>
        <div className="auth-foot"><span>SSMS · Subscription control</span><span>Licence required</span></div>
      </div>

      <div className="login-form-wrap">
        <div className="login-brand-m"><BrandMark /><span>Activate your company</span></div>
        <div className="login-card">
          <p className="auth-eyebrow"><KeyRound size={14} /> Step {step === 'key' ? '1 of 2' : '2 of 2'}</p>

          {step === 'key' && (
            <>
              <h1>Enter your licence key</h1>
              <p style={{ color: 'var(--muted)', margin: '0 0 22px' }}>The key comes from the platform team after your subscription is active.</p>
              <form onSubmit={checkKey} style={{ display: 'grid', gap: 16 }}>
                <label className="field"><span>Licence key</span>
                  <input className="input mono" value={key} onChange={e => { setKey(e.target.value); setError('') }} maxLength={80} placeholder="SSMS-XXXX-XXXX-XXXX-XXXX" autoComplete="off" required />
                </label>
                {error && <div className="field-error auth-error" role="alert"><AlertCircle size={15} />{error}</div>}
                <button className="btn btn-primary btn-lg" type="submit" disabled={busy || !key.trim()}>
                  {busy ? 'Checking…' : <>Continue <ArrowRight size={17} /></>}
                </button>
              </form>
              {claim?.alreadySetup && (
                <p style={{ marginTop: 14, fontSize: 13.5 }}><Link href="/portal/login" style={{ fontWeight: 600 }}>Go to portal sign-in →</Link></p>
              )}
            </>
          )}

          {step === 'accounts' && claim && (
            <>
              <h1>Create your login accounts</h1>
              <p style={{ color: 'var(--muted)', margin: '0 0 8px' }}>
                {claim.companyName} · {claim.planName}
              </p>
              <form onSubmit={setup} style={{ display: 'grid', gap: 14 }}>
                <div style={{ borderTop: '1px solid var(--line-2)', paddingTop: 12 }}>
                  <strong style={{ fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 6 }}><User size={14} /> Administrator (required)</strong>
                  <div style={{ display: 'grid', gap: 10, marginTop: 10 }}>
                    <label className="field"><span>Full name</span><input className="input" value={admin.name} onChange={e => setAdmin(a => ({ ...a, name: e.target.value }))} required /></label>
                    <label className="field"><span>Email</span><input className="input" type="email" value={admin.email} onChange={e => setAdmin(a => ({ ...a, email: e.target.value }))} required /></label>
                    <label className="field"><span>Password (10+ characters)</span><input className="input" type="password" value={admin.password} onChange={e => setAdmin(a => ({ ...a, password: e.target.value }))} required /></label>
                    <label className="field"><span>Confirm password</span><input className="input" type="password" value={confirm} onChange={e => setConfirm(e.target.value)} required /></label>
                  </div>
                </div>

                <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
                  <input type="checkbox" checked={withOpm} onChange={e => setWithOpm(e.target.checked)} /> Add an Operations Manager account (password generated)
                </label>
                {withOpm && (
                  <div style={{ display: 'grid', gap: 10 }}>
                    <label className="field"><span>Operations Manager name</span><input className="input" value={opm.name} onChange={e => setOpm(a => ({ ...a, name: e.target.value }))} required /></label>
                    <label className="field"><span>Operations Manager email</span><input className="input" type="email" value={opm.email} onChange={e => setOpm(a => ({ ...a, email: e.target.value }))} required /></label>
                  </div>
                )}

                <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
                  <input type="checkbox" checked={withControl} onChange={e => setWithControl(e.target.checked)} /> Add a Control Room account (password generated)
                </label>
                {withControl && (
                  <div style={{ display: 'grid', gap: 10 }}>
                    <label className="field"><span>Control Room name</span><input className="input" value={control.name} onChange={e => setControl(a => ({ ...a, name: e.target.value }))} required /></label>
                    <label className="field"><span>Control Room email</span><input className="input" type="email" value={control.email} onChange={e => setControl(a => ({ ...a, email: e.target.value }))} required /></label>
                  </div>
                )}

                {error && <div className="field-error auth-error" role="alert"><AlertCircle size={15} />{error}</div>}
                <button className="btn btn-primary btn-lg" type="submit" disabled={busy}>
                  <ShieldCheck size={15} /> {busy ? 'Creating accounts…' : 'Create accounts'}
                </button>
              </form>
            </>
          )}

          {step === 'done' && (
            <>
              <h1><Check size={20} style={{ verticalAlign: -3, color: 'var(--good)' }} /> Accounts created</h1>
              <p style={{ color: 'var(--muted)', margin: '0 0 16px' }}>
                Your company can now sign in. Each account will be asked to change its password at first login.
              </p>
              <div style={{ display: 'grid', gap: 10 }}>
                {created.map((c, i) => (
                  <div key={i} style={{ border: '1px solid var(--line-2)', borderRadius: 10, padding: '10px 12px', background: 'var(--surface-2)' }}>
                    <strong style={{ fontSize: 13 }}>{c.role}</strong>
                    <div className="muted" style={{ fontSize: 12.5 }}>{c.email}</div>
                    {c.password && (
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6 }}>
                        <code className="mono" style={{ fontSize: 12.5, wordBreak: 'break-all' }}>{c.password}</code>
                        <button type="button" className="btn btn-sm" onClick={() => copy(c.password!)}><Copy size={13} /> Copy</button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <p style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 12 }}>
                Generated passwords are shown once and are not stored in plain text. Save them now.
              </p>
              <Link className="btn btn-primary btn-lg" href="/portal/login" style={{ marginTop: 16, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Lock size={15} /> Go to portal sign-in
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
