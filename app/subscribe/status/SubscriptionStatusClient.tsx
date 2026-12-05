'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { acceptPublicLegal } from '@/lib/useSubscribe'

type Status = {
  subscriptionId: string
  companyId: string
  planId: string
  status: string
  effectiveStatus: string
  amountMinor: number
  currency: string
  startDate: string
  endDate: string
  lifetime: boolean
  paid: boolean
  paymentsTotalMinor: number
  legalReady: boolean
  pendingLegalDocs: string[]
  paypal: { mode: 'rest' | 'hosted_button' | 'none'; sandbox: boolean; hostedButtonId: string | null }
}

function money(minor: number, currency: string): string {
  return `${currency} ${(minor / 100).toFixed(2)}`
}

/**
 * Shows SERVER state for one subscription. The `state` query parameter is a
 * hint only; the "paid"/"active" labels come from the server response.
 */
export function SubscriptionStatusClient({
  subscriptionId,
  companyId,
  stateHint,
  reason,
}: {
  subscriptionId: string
  companyId: string
  stateHint: string
  reason: string
}) {
  const [status, setStatus] = useState<Status | null>(null)
  const [error, setError] = useState('')
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [legalMessage, setLegalMessage] = useState('')

  const load = useCallback(async () => {
    if (!subscriptionId || !companyId) return
    try {
      const res = await fetch(
        `/api/subscribe/status?subscriptionId=${encodeURIComponent(subscriptionId)}&companyId=${encodeURIComponent(companyId)}`,
        { cache: 'no-store' },
      )
      const body = (await res.json().catch(() => ({}))) as { status?: Status; error?: string }
      if (!res.ok || !body.status) {
        setError(body.error || 'Could not load subscription status.')
        return
      }
      setStatus(body.status)
      setError('')
    } catch {
      setError('Could not reach the server.')
    }
  }, [subscriptionId, companyId])

  useEffect(() => { void load() }, [load])

  async function acceptLegal() {
    if (!email.trim()) { setLegalMessage('Enter the account email.'); return }
    setBusy(true)
    const r = await acceptPublicLegal({ subscriptionId, companyId, email: email.trim() })
    setBusy(false)
    if (!r.ok) { setLegalMessage(r.error || 'Could not record acceptance.'); return }
    setLegalMessage(r.activated ? 'Legal accepted and subscription activated.' : 'Legal accepted. Payment still needs verification.')
    await load()
  }

  if (!subscriptionId || !companyId) {
    return (
      <main style={{ maxWidth: 760, margin: '0 auto', padding: 24, fontFamily: 'system-ui' }}>
        <h1>Subscription status</h1>
        <p>Missing subscription reference. Return to <Link href="/subscribe">subscribe</Link>.</p>
      </main>
    )
  }

  return (
    <main style={{ maxWidth: 760, margin: '0 auto', padding: 24, fontFamily: 'system-ui' }}>
      <h1>Subscription status</h1>
      <p style={{ fontSize: 12, color: '#666' }}>
        PayPal return: <code>{stateHint || 'unknown'}</code>
        {reason ? <> · <code>{reason}</code></> : null}. Labels below are read from the server, not the URL.
      </p>

      {error ? <p style={{ color: '#b91c1c' }}>{error}</p> : null}

      {status ? (
        <section style={{ border: '1px solid #ddd', borderRadius: 8, padding: 16 }}>
          <p style={{ marginTop: 0 }}>
            <strong>{status.paid ? 'Payment verified' : 'No verified payment yet'}</strong>
            {' · '}
            <strong>{status.effectiveStatus === 'active' ? 'Active' : status.status}</strong>
          </p>
          <ul style={{ fontSize: 14 }}>
            <li>Plan: {status.planId}{status.lifetime ? ' (lifetime, one-off)' : ''}</li>
            <li>Price: {money(status.amountMinor, status.currency)}</li>
            <li>Paid total: {money(status.paymentsTotalMinor, status.currency)}</li>
            <li>Start: {new Date(status.startDate).toLocaleString()}</li>
            <li>{status.lifetime ? 'Expires: never' : `End: ${new Date(status.endDate).toLocaleString()}`}</li>
            <li>Legal: {status.legalReady ? 'accepted' : `pending (${status.pendingLegalDocs.join(', ')})`}</li>
            <li>PayPal mode: {status.paypal.mode}{status.paypal.sandbox ? ' (sandbox)' : ''}</li>
          </ul>

          {!status.legalReady ? (
            <div style={{ borderTop: '1px solid #eee', paddingTop: 12 }}>
              <p style={{ fontSize: 14 }}>
                Accept the draft legal documents to allow activation once a verified payment exists. Draft placeholders,
                not legal advice. <Link href="/legal/subscription-terms">Read them</Link>.
              </p>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="account email"
                style={{ padding: 8, marginRight: 8 }}
              />
              <button type="button" onClick={acceptLegal} disabled={busy}>
                {busy ? 'Saving…' : 'I accept the legal documents'}
              </button>
              {legalMessage ? <p style={{ fontSize: 13 }}>{legalMessage}</p> : null}
            </div>
          ) : null}

          {status.paid && !status.legalReady ? (
            <p style={{ fontSize: 13, color: '#7a4b00' }}>
              Your payment is verified; activation is waiting for legal acceptance.
            </p>
          ) : null}

          {status.status === 'pending' && !status.paid ? (
            <p style={{ fontSize: 13 }}>
              If you have not paid yet, return to <Link href="/subscribe">subscribe</Link>. If you paid with a
              fixed-price PayPal button, an administrator must match the payment to your reference before activation.
            </p>
          ) : null}

          <p style={{ fontSize: 13, borderTop: '1px solid #eee', paddingTop: 12 }}>
            Once your subscription is active, the platform team will issue your licence key.
            Use it at <Link href="/activate">Activate your company login</Link> to create your
            Administrator, Operations Manager and Control Room accounts.
          </p>
        </section>
      ) : !error ? (
        <p>Loading…</p>
      ) : null}
    </main>
  )
}
