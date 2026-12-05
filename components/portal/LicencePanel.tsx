'use client'

import { useCallback, useEffect, useState } from 'react'
import { Check, KeyRound, ShieldCheck } from 'lucide-react'

type Status = {
  hasKey: boolean
  masked: string
  issuedAt: string | null
  planName: string | null
  status: string
  endDate: string | null
}

/**
 * Tenant-side licence key entry. Verification is entirely server-side and
 * tenant-scoped; a correct key only confirms entitlement — it never changes
 * subscription status, dates or access.
 */
export default function LicencePanel() {
  const [info, setInfo] = useState<Status | null>(null)
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null)

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/licence/verify', { cache: 'no-store' })
      if (res.ok) setInfo(await res.json())
    } catch { /* status is optional; verification still works */ }
  }, [])

  useEffect(() => { void load() }, [load])

  async function verify(e: React.FormEvent) {
    e.preventDefault()
    if (!key.trim() || busy) return
    setBusy(true)
    setResult(null)
    try {
      const res = await fetch('/api/licence/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: key.trim() }),
      })
      const json = await res.json().catch(() => ({}))
      if (json.ok) {
        setResult({ ok: true, message: `Verified — ${json.planName} · ${String(json.status).replace(/_/g, ' ')}. Your licence is valid for this company.` })
        setKey('')
        void load()
      } else {
        setResult({ ok: false, message: json.error || 'That key could not be verified.' })
      }
    } catch {
      setResult({ ok: false, message: 'Verification is unavailable. Try again shortly.' })
    } finally {
      setBusy(false)
    }
  }

  const day = (iso: string | null) => {
    if (!iso || !Number.isFinite(Date.parse(iso))) return '—'
    return new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
  }

  return (
    <section id="licence" className="panel panel-pad" style={{ marginTop: 18 }}>
      <div className="panel-head">
        <div>
          <p className="eyebrow" style={{ margin: 0 }}>Subscription</p>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}><KeyRound size={17} /> Licence key</h2>
        </div>
      </div>
      <p className="muted" style={{ fontSize: 13, margin: '0 0 14px' }}>
        Enter the key issued by the platform team to confirm this company&apos;s entitlement.
        Verification never activates, extends or changes access — it only checks the key
        against the subscription stored for your company.
      </p>

      {info && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginBottom: 16 }}>
          <div style={{ border: '1px solid var(--line-2)', borderRadius: 10, padding: '9px 11px', background: 'var(--surface-2)' }}>
            <div className="muted" style={{ fontSize: 11, textTransform: 'uppercase' }}>Key on file</div>
            <strong className="mono" style={{ fontSize: 14 }}>{info.masked}</strong>
          </div>
          <div style={{ border: '1px solid var(--line-2)', borderRadius: 10, padding: '9px 11px', background: 'var(--surface-2)' }}>
            <div className="muted" style={{ fontSize: 11, textTransform: 'uppercase' }}>Plan</div>
            <strong style={{ fontSize: 14 }}>{info.planName || 'No plan'}</strong>
          </div>
          <div style={{ border: '1px solid var(--line-2)', borderRadius: 10, padding: '9px 11px', background: 'var(--surface-2)' }}>
            <div className="muted" style={{ fontSize: 11, textTransform: 'uppercase' }}>Access</div>
            <strong style={{ fontSize: 14 }}>{String(info.status).replace(/_/g, ' ')}</strong>
          </div>
          <div style={{ border: '1px solid var(--line-2)', borderRadius: 10, padding: '9px 11px', background: 'var(--surface-2)' }}>
            <div className="muted" style={{ fontSize: 11, textTransform: 'uppercase' }}>Valid until</div>
            <strong style={{ fontSize: 14 }}>{day(info.endDate)}</strong>
          </div>
        </div>
      )}

      <form onSubmit={verify} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'end' }}>
        <label className="field" style={{ flex: '1 1 280px' }}>
          <span>Licence key</span>
          <input
            className="input mono"
            value={key}
            onChange={e => setKey(e.target.value)}
            maxLength={80}
            placeholder="SSMS-XXXX-XXXX-XXXX-XXXX"
            aria-label="Licence key"
            autoComplete="off"
          />
        </label>
        <button className="btn btn-primary" type="submit" disabled={busy || !key.trim()}>
          <ShieldCheck size={15} /> {busy ? 'Verifying…' : 'Verify key'}
        </button>
      </form>

      {result && (
        <div className="panel" style={{ padding: '10px 14px', marginTop: 12, borderLeft: `4px solid var(--${result.ok ? 'good' : 'bad'})`, fontSize: 13 }}>
          {result.ok ? <Check size={14} style={{ verticalAlign: -2, marginRight: 6 }} /> : null}{result.message}
        </div>
      )}
    </section>
  )
}
