'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, Eye, EyeOff, KeyRound, Lock } from 'lucide-react'
import { useStore } from '@/lib/store'
import BrandMark from '@/components/BrandMark'

export default function ChangePasswordPage() {
  const { ready, session, changePassword, logout, settings } = useStore()
  const router = useRouter()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  useEffect(() => { if (ready && !session) router.replace('/portal/login') }, [ready, session, router])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (next !== confirm) { setError('The new passwords do not match.'); return }
    setPending(true)
    const err = await changePassword(current, next)
    setPending(false)
    if (err) setError(err)
    else router.replace('/portal')
  }

  return (
    <div className="login">
      <div className="login-art">
        <div className="site-brand" style={{ justifyContent: 'center' }}><BrandMark />{settings.companyName}</div>
        <div>
          <h2>Set your own password.</h2>
          <p style={{ marginTop: 18 }}>For security, the temporary password must be replaced before you can use the portal.</p>
        </div>
        <small style={{ color: '#7f92a5' }}>Staff access only</small>
      </div>
      <div className="login-form-wrap">
        <div className="login-brand-m"><BrandMark /><span>{settings.companyName}</span></div>
        <form className="login-card" onSubmit={submit} noValidate>
          <h1>Change password</h1>
          <p style={{ color: 'var(--muted)', margin: '0 0 26px' }}>Signed in as <b>{session?.email}</b>.</p>
          <div style={{ display: 'grid', gap: 16 }}>
            <label className="field"><span>Current password</span>
              <div style={{ position: 'relative' }}><Lock size={16} style={{ position: 'absolute', left: 12, top: 13, color: 'var(--faint)' }} />
                <input className="input" style={{ paddingLeft: 38 }} type="password" autoComplete="current-password" value={current} onChange={e => { setCurrent(e.target.value); setError('') }} required /></div>
            </label>
            <label className="field"><span>New password</span>
              <div style={{ position: 'relative' }}><KeyRound size={16} style={{ position: 'absolute', left: 12, top: 13, color: 'var(--faint)' }} />
                <input className="input" style={{ paddingLeft: 38, paddingRight: 44 }} type={show ? 'text' : 'password'} autoComplete="new-password" value={next} onChange={e => { setNext(e.target.value); setError('') }} required />
                <button type="button" className="row-btn" style={{ position: 'absolute', right: 5, top: 5 }} onClick={() => setShow(s => !s)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button></div>
              <small style={{ color: 'var(--muted)', fontSize: 12.5 }}>At least 8 characters, with a letter and a number.</small>
            </label>
            <label className="field"><span>Confirm new password</span>
              <div style={{ position: 'relative' }}><KeyRound size={16} style={{ position: 'absolute', left: 12, top: 13, color: 'var(--faint)' }} />
                <input className="input" style={{ paddingLeft: 38 }} type={show ? 'text' : 'password'} autoComplete="new-password" value={confirm} onChange={e => { setConfirm(e.target.value); setError('') }} required /></div>
            </label>
            {error && <div className="field-error" role="alert">{error}</div>}
            <button className="btn btn-primary btn-lg" type="submit" disabled={!current || !next || !confirm || pending}>{pending ? 'Saving…' : <>Save password <ArrowRight size={17} /></>}</button>
          </div>
          <p style={{ marginTop: 22, fontSize: 13.5 }}><button type="button" onClick={() => { logout(); router.replace('/portal/login') }} style={{ background: 'none', border: 0, color: 'var(--sand-dark)', fontWeight: 600, cursor: 'pointer', padding: 0 }}>Sign out</button></p>
        </form>
      </div>
    </div>
  )
}
