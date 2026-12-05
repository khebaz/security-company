'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { CreditCard, KeyRound, Lock, Mail } from 'lucide-react'
import { useStore } from '@/lib/store'
import BrandMark from '@/components/BrandMark'

type Company = { slug: string; name: string; companyId: string; websiteEnabled: boolean }

/** Company-specific login at /portal/<slug>/login. URL identifies the company; it grants NOTHING — you must authenticate. No source/PII. */
export default function CompanyLoginPage() {
  const params = useParams<{ slug: string }>()
  const slug = String(params?.slug || '').trim()
  const { ready, session, login, checkSubscription } = useStore()
  const router = useRouter()
  const [company, setCompany] = useState<Company | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [totp, setTotp] = useState('')
  const [needTotp, setNeedTotp] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [expired, setExpired] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetch(`/api/companies/public/${encodeURIComponent(slug)}`, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : Promise.reject()))
      .then((c: Company) => { if (!cancelled) setCompany(c) })
      .catch(() => { if (!cancelled) setNotFound(true) })
    return () => { cancelled = true }
  }, [slug])

  useEffect(() => { if (ready && session) router.replace(session.mustChange ? '/portal/change-password' : '/portal') }, [ready, session, router])

  useEffect(() => {
    setExpired(false)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return
    let cancelled = false
    const t = window.setTimeout(async () => {
      const info = await checkSubscription(email, slug)
      if (!cancelled && info.found && info.expired) setExpired(true)
    }, 400)
    return () => { cancelled = true; window.clearTimeout(t) }
  }, [email, slug, checkSubscription])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (expired) { router.push('/subscribe'); return }
    setPending(true); setError('')
    const err = await login(email, password, totp, slug)
    setPending(false)
    if (err === 'TOTP_REQUIRED') { setNeedTotp(true); setError('Enter the 6-digit code from your authenticator app.'); return }
    if (err) {
      if (/expired/i.test(err)) setExpired(true)
      setError(err); return
    }
    router.replace('/portal')
  }

  return (
    <div className="login">
      <div className="login-card">
        <div className="login-head">
          <BrandMark />
          <div><strong>{company?.name || 'Company sign in'}</strong><small>{notFound ? 'Company not found' : `Security Services Management Suite · ${company?.name ?? slug}`}</small></div>
        </div>
        {notFound ? (
          <p className="muted">No company found for “{slug}”. <Link href="/portal/login">Go to sign in</Link>.</p>
        ) : (
          <form onSubmit={submit} className="login-form">
            <p className="muted">You are signing in to <b>{company?.name || slug}</b>. The company in the URL grants no access; you must authenticate.</p>
            <label className="field"><span><Mail size={14} /> Email</span><input className="input" type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="username" required /></label>
            {!expired ? (
              <>
                <label className="field"><span><Lock size={14} /> Password</span><input className="input" type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required /></label>
                {needTotp && <label className="field"><span><KeyRound size={14} /> 6-digit code</span><input className="input" inputMode="numeric" value={totp} onChange={e => setTotp(e.target.value)} autoComplete="one-time-code" required /></label>}
                {error && <div className="alert err">{error}</div>}
                <button className="btn btn-primary" type="submit" disabled={pending}>{pending ? 'Signing in…' : 'Sign in'}</button>
              </>
            ) : (
              <div className="alert err" style={{ display: 'grid', gap: 10 }}>
                <strong>Subscription expired</strong>
                <span>Sign-in is paused until this company renews its licence. Data is retained.</span>
                <Link className="btn btn-primary" href="/subscribe" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><CreditCard size={15} /> Upgrade subscription</Link>
              </div>
            )}
            <p className="muted"><Link href={`/portal/forgot-password`}>Forgot password?</Link> · <Link href="/portal/login">Not your company?</Link></p>
          </form>
        )}
      </div>
    </div>
  )
}
