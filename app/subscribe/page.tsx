'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import {
  useSubscribe,
  acceptPublicLegal,
  startPayPalCheckout,
  type SubscribeResult,
} from '@/lib/useSubscribe'
import { SUBSCRIPTION_PLANS, formatMinor, monthlyEquivalentMinor } from '@/lib/subscription'
import { PayPalHostedButton } from '@/components/site/PayPalHostedButton'

const REQUIRED_LEGAL = [
  ['subscription-terms', 'Subscription Terms'],
  ['privacy', 'Privacy Policy'],
  ['refund', 'Refund Policy'],
  ['renewal', 'Renewal Policy'],
  ['tax', 'Tax'],
  ['retention', 'Data Retention'],
  ['no-source', 'No Source-Code Access'],
] as const

/**
 * Public subscribe page. Real flow:
 *   1. choose a plan (price read from the server plan, never this page)
 *   2. create a pending subscription + accept the draft legal docs
 *   3. pay through PayPal (server-created order when configured; otherwise
 *      the owner-provided fixed-price hosted button with manual matching)
 * Nothing on this page can activate a subscription; activation happens only
 * server-side after a verified payment.
 */
export default function AdvertiseSubscribePage() {
  const { subscribe, pending } = useSubscribe()
  const [planId, setPlanId] = useState('12months')
  const [companySlug, setCompanySlug] = useState('')
  const [companyName, setCompanyName] = useState('')
  const [email, setEmail] = useState('')
  const [accepted, setAccepted] = useState(false)
  const [created, setCreated] = useState<SubscribeResult | null>(null)
  const [legalDone, setLegalDone] = useState(false)
  const [busy, setBusy] = useState(false)
  const [flowError, setFlowError] = useState('')

  const plan = useMemo(() => SUBSCRIPTION_PLANS.find(p => p.id === planId) ?? SUBSCRIPTION_PLANS[2], [planId])

  function selectPlan(id: string) {
    setPlanId(id)
    setCreated(null)
    setLegalDone(false)
    setFlowError('')
  }

  async function createAndAccept() {
    setFlowError('')
    if (!companySlug.trim()) { setFlowError('Enter your company name or slug.'); return }
    if (!email.trim()) { setFlowError('Enter the email that should receive the account.'); return }
    if (!accepted) { setFlowError('Please read and accept the legal documents.'); return }
    setBusy(true)
    const res = await subscribe({ planId, companySlug: companySlug.trim(), companyName: companyName.trim() || companySlug.trim() })
    if (!res.ok || !res.subscriptionId || !res.companyId) {
      setFlowError(res.error || res.message || 'Could not create the pending subscription.')
      setBusy(false)
      return
    }
    const legal = await acceptPublicLegal({ subscriptionId: res.subscriptionId, companyId: res.companyId, email: email.trim() })
    if (!legal.ok) {
      setCreated(res)
      setFlowError(legal.error || 'Could not record legal acceptance.')
      setBusy(false)
      return
    }
    setCreated(res)
    setLegalDone(true)
    setBusy(false)
  }

  async function payWithPayPal() {
    if (!created?.subscriptionId || !created.companyId) return
    setFlowError('')
    setBusy(true)
    const result = await startPayPalCheckout({ subscriptionId: created.subscriptionId, companyId: created.companyId })
    setBusy(false)
    if (result.ok && result.mode === 'rest_order') {
      window.location.assign(result.approveUrl)
      return
    }
    setFlowError(result.ok ? 'Unexpected checkout response.' : result.message)
  }

  const paypal = created?.paypal
  const statusHref = created?.subscriptionId && created.companyId
    ? `/subscribe/status?subscriptionId=${encodeURIComponent(created.subscriptionId)}&companyId=${encodeURIComponent(created.companyId)}`
    : '/subscribe'

  return (
    <main style={{ maxWidth: 1040, margin: '0 auto', padding: 24, fontFamily: 'system-ui' }}>
      <h1 style={{ marginBottom: 4 }}>Security Management Suite</h1>
      <p style={{ marginTop: 0 }}>
        <strong>Run your security company from one place.</strong> Guard app + hourly on-post, site monitoring, shifts,
        incidents, payroll, invoicing, clients, sites and leave. <strong>No source-code access.</strong>
      </p>

      <section>
        <h2>Choose a plan</h2>
        <p style={{ fontSize: 13, color: '#555' }}>
          USD, one payment per period. Identical suite features; only the duration differs. Lifetime is a single one-off
          payment. The price is always read from the server plan when you pay.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 12 }}>
          {SUBSCRIPTION_PLANS.map(p => {
            const selected = p.id === planId
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => selectPlan(p.id)}
                aria-pressed={selected}
                style={{
                  textAlign: 'left',
                  border: selected ? '2px solid #111' : '1px solid #ccc',
                  borderRadius: 8,
                  padding: 14,
                  background: selected ? '#f5f5f5' : '#fff',
                  cursor: 'pointer',
                }}
              >
                <strong>{p.name}</strong>
                {p.id === '12months' ? <span style={{ marginLeft: 6, fontSize: 11, color: '#555' }}>popular</span> : null}
                <div style={{ fontSize: 24, marginTop: 6 }}>{formatMinor(p.amountMinor)}</div>
                <div style={{ fontSize: 12, color: '#555' }}>
                  {p.lifetime ? 'one-off · never expires' : `${formatMinor(monthlyEquivalentMinor(p))}/month equivalent`}
                </div>
              </button>
            )
          })}
        </div>
      </section>

      <section style={{ marginTop: 24 }}>
        <h2>Your company</h2>
        <div style={{ display: 'grid', gap: 8, maxWidth: 560 }}>
          <label>
            <span style={{ fontSize: 13 }}>Company name</span>
            <input
              type="text"
              value={companyName}
              onChange={e => setCompanyName(e.target.value)}
              placeholder="e.g. Kalahari Protection Services"
              style={{ display: 'block', width: '100%', padding: 8, marginTop: 4 }}
            />
          </label>
          <label>
            <span style={{ fontSize: 13 }}>Company login slug</span>
            <input
              type="text"
              value={companySlug}
              onChange={e => setCompanySlug(e.target.value)}
              placeholder="e.g. kalahari-protection"
              style={{ display: 'block', width: '100%', padding: 8, marginTop: 4 }}
            />
          </label>
          <label>
            <span style={{ fontSize: 13 }}>Account email</span>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="you@company.com"
              style={{ display: 'block', width: '100%', padding: 8, marginTop: 4 }}
            />
          </label>
        </div>
      </section>

      <section style={{ marginTop: 24 }}>
        <h2>Legal</h2>
        <p style={{ fontSize: 13 }}>
          Draft placeholders, not legal advice. Counsel-approved text is still required. Read:{' '}
          {REQUIRED_LEGAL.map(([id, title], i) => (
            <span key={id}>
              {i > 0 ? ' · ' : ''}
              <Link href={`/legal/${id}`}>{title}</Link>
            </span>
          ))}
        </p>
        <label style={{ display: 'block', marginTop: 8 }}>
          <input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} /> I have read and
          accept all of the legal documents above.
        </label>
      </section>

      <section style={{ marginTop: 24, borderTop: '1px solid #ddd', paddingTop: 18 }}>
        {!created || !legalDone ? (
          <button
            type="button"
            onClick={createAndAccept}
            disabled={busy || pending}
            style={{ padding: '10px 18px', fontSize: 16, cursor: busy ? 'wait' : 'pointer' }}
          >
            {busy || pending ? 'Preparing…' : `Continue — ${formatMinor(plan.amountMinor)} ${plan.lifetime ? 'once-off' : ''}`}
          </button>
        ) : (
          <div>
            <h2 style={{ marginTop: 0 }}>Pay for {created.plan?.name ?? plan.name}</h2>
            <p style={{ fontSize: 13 }}>
              Amount: <strong>{formatMinor(created.plan?.amountMinor ?? plan.amountMinor)}</strong>{' '}
              {created.plan?.lifetime ? '(one-off)' : ''} · Reference <strong>{created.reference}</strong>
            </p>
            {paypal?.mode === 'rest' ? (
              <button
                type="button"
                onClick={payWithPayPal}
                disabled={busy}
                style={{ padding: '10px 18px', fontSize: 16, background: '#ffc439', border: 'none', borderRadius: 6, cursor: busy ? 'wait' : 'pointer' }}
              >
                {busy ? 'Opening PayPal…' : `Pay ${formatMinor(created.plan?.amountMinor ?? plan.amountMinor)} with PayPal`}
              </button>
            ) : paypal?.hostedButtonId ? (
              <div>
                <p style={{ fontSize: 13, color: '#7a4b00', background: '#fff7e6', border: '1px solid #ffe0a3', padding: 10, borderRadius: 6 }}>
                  Automatic PayPal verification is not configured yet (missing server-side PayPal secret). You can still
                  pay the exact price with the fixed-price button below. After paying, an administrator matches the
                  payment to your reference before activation — nothing is activated automatically.
                </p>
                <PayPalHostedButton clientId={paypal.clientId} hostedButtonId={paypal.hostedButtonId} currency={paypal.currency} />
              </div>
            ) : (
              <p style={{ color: '#b91c1c' }}>PayPal is not configured. Nothing was charged.</p>
            )}
            {legalDone ? (
              <p style={{ fontSize: 13 }}>
                Legal acceptance recorded. Check status at{' '}
                <Link href={statusHref}>your subscription status page</Link>.
              </p>
            ) : null}
          </div>
        )}

        {flowError ? <p style={{ color: '#b91c1c', marginTop: 12 }}>{flowError}</p> : null}

        {created?.subscriptionId ? (
          <p style={{ fontSize: 12, color: '#555', marginTop: 12 }}>
            Pending subscription <code>{created.subscriptionId}</code> ({created.companySlug}). Not active and not paid
            until the server verifies a payment and the legal documents are accepted.
          </p>
        ) : null}
      </section>

      <section style={{ marginTop: 30, fontSize: 12, color: '#666' }}>
        <p>
          No card data is stored on this server. Payments happen on PayPal. Subscription expiry never deletes company
          data. No customer can activate or extend a subscription; activation is server-side only.
        </p>
      </section>
    </main>
  )
}
