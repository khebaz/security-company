'use client'
import { useState } from 'react'
import { useStore } from '@/lib/store'
import { KeyRound, ShieldCheck, ShieldOff } from 'lucide-react'

export default function SecuritySettings() {
  const { session, notify } = useStore()
  const [qr, setQr] = useState('')
  const [secret, setSecret] = useState('')
  const [code, setCode] = useState('')
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [enabledHint, setEnabledHint] = useState(false)

  const setup = async () => {
    setBusy(true)
    try {
      const res = await fetch('/api/auth/2fa/setup', { method: 'POST' })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body?.error || 'Could not start 2FA setup.')
      setQr(String(body.qr || ''))
      setSecret(String(body.secret || ''))
      setEnabledHint(false)
    } catch (e) { notify(e instanceof Error ? e.message : 'Could not start 2FA setup.') }
    finally { setBusy(false) }
  }

  const enable = async () => {
    setBusy(true)
    try {
      const res = await fetch('/api/auth/2fa/enable', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body?.error || 'Could not enable 2FA.')
      setQr(''); setSecret(''); setCode(''); setEnabledHint(true)
      notify('Two-factor authentication enabled.')
    } catch (e) { notify(e instanceof Error ? e.message : 'Could not enable 2FA.') }
    finally { setBusy(false) }
  }

  const disable = async () => {
    setBusy(true)
    try {
      const res = await fetch('/api/auth/2fa/disable', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pw }) })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body?.error || 'Could not disable 2FA.')
      setPw(''); setEnabledHint(false)
      notify('Two-factor authentication disabled.')
    } catch (e) { notify(e instanceof Error ? e.message : 'Could not disable 2FA.') }
    finally { setBusy(false) }
  }

  return (
    <article className="panel panel-pad" style={{ marginTop: 18 }}>
      <div className="panel-head"><div><p className="eyebrow" style={{ margin: 0 }}>Security</p><h2>Two-factor authentication</h2></div></div>
      <p style={{ color: 'var(--muted)', margin: '0 0 16px', maxWidth: 720 }}>Protect your portal account with an authenticator app. After enabling, sign-in requires your password and a 6-digit code.</p>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
        <button className="btn btn-primary" type="button" onClick={setup} disabled={busy}><ShieldCheck size={16} /> Start 2FA setup</button>
      </div>
      {qr && (
        <div style={{ display: 'grid', gap: 14, maxWidth: 520, padding: 16, border: '1px solid var(--line)', borderRadius: 12, background: 'var(--surface-2)' }}>
          <img src={qr} alt="2FA QR code" width={220} height={220} style={{ borderRadius: 10, background: '#fff', padding: 8 }} />
          <div><small style={{ color: 'var(--muted)' }}>Manual secret</small><div className="mono" style={{ fontSize: 13, wordBreak: 'break-all' }}>{secret}</div></div>
          <label className="field"><span>Authenticator code</span>
            <div style={{ position: 'relative' }}><KeyRound size={16} style={{ position: 'absolute', left: 12, top: 13, color: 'var(--faint)' }} />
              <input className="input" style={{ paddingLeft: 38 }} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" placeholder="123456" /></div>
          </label>
          <button className="btn btn-primary" type="button" onClick={enable} disabled={busy || code.length !== 6}>Enable 2FA</button>
        </div>
      )}
      {enabledHint && <p style={{ color: '#166534', fontWeight: 600 }}>2FA is enabled for {session?.email}.</p>}
      <div style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid var(--line)', maxWidth: 520 }}>
        <p style={{ fontWeight: 700, marginBottom: 8 }}>Disable 2FA</p>
        <label className="field"><span>Current password</span><input className="input" type="password" value={pw} onChange={e => setPw(e.target.value)} autoComplete="current-password" /></label>
        <div style={{ marginTop: 10 }}><button className="btn" type="button" onClick={disable} disabled={busy || !pw}><ShieldOff size={16} /> Disable 2FA</button></div>
      </div>
    </article>
  )
}