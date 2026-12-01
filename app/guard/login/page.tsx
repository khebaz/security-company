'use client'
import { useState } from 'react'
import Link from 'next/link'
import { ShieldCheck } from 'lucide-react'
import { useStore } from '@/lib/store'
import BrandMark from '@/components/BrandMark'

export default function GuardLogin() {
  const { ready, settings } = useStore()
  const [empNo, setEmpNo] = useState('')
  const [phone, setPhone] = useState('')
  const [err, setErr] = useState('')
  const [pending, setPending] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr('')
    setPending(true)
    try {
      const res = await fetch('/api/auth/guard', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ empNo, phone }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) { setErr(body?.error || 'Employee number or phone not recognised.'); setPending(false); return }
      window.location.href = '/guard'
    } catch {
      setErr('Could not reach the server. Please try again.')
      setPending(false)
    }
  }

  return (
    <div className="guard-login">
      <div className="guard-card">
        <div className="guard-brand" style={{ justifyContent: 'center' }}>{settings?.logo ? <img className="guard-logo lg" src={String(settings.logo)} alt="Company logo" /> : <BrandMark size={40} />}<div><strong>{settings?.companyName || 'Port Sahara'}</strong><small>Guard Portal</small></div></div>
        <h1>Sign in</h1>
        <p className="guard-sub">Use your employee number and registered phone to check in, request leave and report incidents.</p>
        <form onSubmit={submit} noValidate>
          <label className="field full"><span>Employee no.</span><input className="input" placeholder="PS-1001" value={empNo} onChange={e => { setEmpNo(e.target.value); setErr('') }} autoFocus required /></label>
          <label className="field full"><span>Phone</span><input className="input" type="tel" placeholder="+267 71 234 501" value={phone} onChange={e => { setPhone(e.target.value); setErr('') }} required /></label>
          {err && <p className="guard-err">{err}</p>}
          <button className="btn btn-primary guard-btn" type="submit" disabled={!ready || pending}><ShieldCheck size={17} /> {pending ? 'Signing in…' : 'Sign in'}</button>
        </form>
        <Link href="/" className="guard-back">← Back to website</Link>
      </div>
    </div>
  )
}
