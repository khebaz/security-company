'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import {
  Activity, ArrowRight, BadgeCheck, Building2, Check, CheckCircle2, ChevronDown,
  Clock3, CreditCard, FileCheck2, FileText, Lock, Mail, ShieldCheck,
  Smartphone, Users, Wallet,
} from 'lucide-react'
import {
  useSubscribe,
  acceptPublicLegal,
  startPayPalCheckout,
  type SubscribeResult,
} from '@/lib/useSubscribe'
import { SUBSCRIPTION_PLANS, formatMinor, monthlyEquivalentMinor } from '@/lib/subscription'
import { PayPalHostedButton } from '@/components/site/PayPalHostedButton'
import BrandMark from '@/components/BrandMark'
import { useStore } from '@/lib/store'

const REQUIRED_LEGAL = [
  ['subscription-terms', 'Subscription Terms'],
  ['privacy', 'Privacy Policy'],
  ['refund', 'Refund Policy'],
  ['renewal', 'Renewal Policy'],
  ['tax', 'Tax'],
  ['retention', 'Data Retention'],
  ['no-source', 'No Source-Code Access'],
] as const

const PLAN_COPY: Record<string, { badge?: string; headline: string; points: string[] }> = {
  '3months': {
    badge: 'Short commitment',
    headline: 'A focused 90-day rollout for one site or a first pilot. Prove the operation before committing to a longer term.',
    points: ['Full suite for 3 months', 'Ideal for a single-site trial', 'No auto-renewal', 'Upgrade whenever you are ready'],
  },
  '6months': {
    badge: 'Operational term',
    headline: 'Six months to bed in the guard app, hourly reporting and payroll across a growing team without a year-long contract.',
    points: ['Full suite for 6 months', 'Covers a full seasonal cycle', 'Guard app + hourly proof', 'No auto-renewal'],
  },
  '12months': {
    badge: 'Most popular',
    headline: 'The standard choice for established security companies. One annual payment, the lowest monthly cost and a full year of uninterrupted operations.',
    points: ['Full suite for 12 months', 'Lowest monthly equivalent', 'Budget once, run all year', 'Priority onboarding'],
  },
  '24months': {
    badge: 'Best price certainty',
    headline: 'Two years locked in for multi-site operators who want predictable costs and no annual renewal admin.',
    points: ['Full suite for 24 months', 'Price certainty for 2 years', 'Ideal for multi-site rollouts', 'Same suite, no add-ons'],
  },
  lifetime: {
    badge: 'Pay once',
    headline: 'One payment for permanent access. Built for owners who want the platform fully settled and no recurring subscription to manage.',
    points: ['One payment, never expires', 'All suite features unlocked', 'No renewal admin', 'Data retained permanently'],
  },
}

const FEATURES = [
  { icon: ShieldCheck, title: 'Guard operations', text: 'Clock-in, occurrence book, incident reports, patrols, gate logs and visitor control from the guard app.' },
  { icon: Activity, title: 'Hourly on-post proof', text: 'Scheduled hourly reports per site and post, with missed and late submissions visible to the control room.' },
  { icon: Users, title: 'Rosters & people', text: 'Duty rosters, shift swaps, leave, attendance, licences, training, uniforms and equipment in one place.' },
  { icon: Wallet, title: 'Payroll & finance', text: 'Attendance-driven payroll, client invoices, expenses, quotes and contract values without spreadsheet reconciliation.' },
  { icon: Building2, title: 'Clients & sites', text: 'Every client, contract, site, post and deployed guard mapped to the correct company and location.' },
  { icon: Lock, title: 'Control & audit', text: 'Role permissions, an append-only audit trail, tenant-isolated data and no source-code access for any tenant.' },
]

const FAQS = [
  {
    q: 'What exactly is included in every plan?',
    a: 'Every duration unlocks the same complete Security Management Suite: guard app, hourly on-post reporting, site monitoring, rosters, attendance, incidents, patrols, clients, sites, contracts, payroll, invoices, expenses, quotes, reports, users, settings and audit logs. The only difference between plans is how long access lasts.',
  },
  {
    q: 'Does the subscription renew automatically?',
    a: 'No. These are one-off payments for a fixed access period. There is no automatic renewal and no stored card mandate. When you are ready to continue, you choose a plan and pay again.',
  },
  {
    q: 'When is my company activated?',
    a: 'A payment is never trusted from the browser. The server verifies the PayPal payment against the exact plan amount and your company reference. Once verification succeeds, activation is applied server-side. If a payment needs manual matching, it is reviewed before access is granted.',
  },
  {
    q: 'What happens when my plan ends?',
    a: 'Access pauses. Your company data is never deleted on expiry. Renewing or extending the subscription restores access to the same records, users and history.',
  },
  {
    q: 'Do I get the source code?',
    a: 'No. This is a hosted software service. Customers receive secure access to the platform, not the source code or the right to resell or redistribute it.',
  },
  {
    q: 'Can each company see another company’s data?',
    a: 'No. Tenant isolation is enforced on the server. Every record is scoped to a company, and a company session cannot read or write another tenant’s data.',
  },
]

function slugify(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
}

/**
 * Public subscription page.
 *
 * Flow: choose a plan -> create a server-side pending subscription -> accept
 * the required legal documents -> pay with PayPal. Nothing here activates a
 * subscription; only a verified server-side payment can do that.
 */
export default function SubscribePage() {
  const { settings } = useStore()
  const { subscribe, pending } = useSubscribe()
  const [planId, setPlanId] = useState('12months')
  const [companySlug, setCompanySlug] = useState('')
  const [companyName, setCompanyName] = useState('')
  const [slugTouched, setSlugTouched] = useState(false)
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

  function onCompanyName(value: string) {
    setCompanyName(value)
    if (!slugTouched) setCompanySlug(slugify(value))
  }

  function onSlug(value: string) {
    setSlugTouched(true)
    setCompanySlug(slugify(value))
  }

  function validate() {
    if (!companyName.trim()) return 'Enter your company name.'
    if (!/^[a-z0-9][a-z0-9-]{1,47}$/.test(companySlug)) return 'Choose a login handle with at least 2 letters, numbers or hyphens.'
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return 'Enter a valid work email address.'
    if (!accepted) return 'Please read and accept the legal documents before continuing.'
    return ''
  }

  async function createAndAccept() {
    setFlowError('')
    const invalid = validate()
    if (invalid) { setFlowError(invalid); return }
    setBusy(true)
    const res = await subscribe({ planId, companySlug: companySlug.trim(), companyName: companyName.trim() })
    if (!res.ok || !res.subscriptionId || !res.companyId) {
      setFlowError(res.error || res.message || 'Could not create the pending subscription.')
      setBusy(false)
      return
    }
    const legal = await acceptPublicLegal({ subscriptionId: res.subscriptionId, companyId: res.companyId, email: email.trim() })
    setCreated(res)
    if (!legal.ok) {
      setFlowError(legal.error || 'Could not record legal acceptance.')
      setBusy(false)
      return
    }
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
  const chosenPlan = created?.plan
  const totalMinor = chosenPlan?.amountMinor ?? plan.amountMinor
  const statusHref = created?.subscriptionId && created.companyId
    ? `/subscribe/status?subscriptionId=${encodeURIComponent(created.subscriptionId)}&companyId=${encodeURIComponent(created.companyId)}`
    : '/subscribe'

  return (
    <div className="sub-page">
      <header className="sub-nav">
        <div className="wrap sub-nav-inner">
          <Link href="/" className="site-brand">
            <BrandMark />
            <span className="brand-name">{settings.companyName || 'Port Sahara Security'}</span>
          </Link>
          <nav className="sub-nav-links">
            <a href="#plans">Plans</a>
            <a href="#included">What is included</a>
            <a href="#faq">FAQ</a>
          </nav>
          <div className="sub-nav-cta">
            <Link href="/portal/login" className="btn btn-sm">Client sign in</Link>
            <a href="#checkout" className="btn btn-sm btn-gold">Get started <ArrowRight size={15} /></a>
          </div>
        </div>
      </header>

      <section className="sub-hero">
        <div className="wrap sub-hero-grid">
          <div>
            <p className="eyebrow sub-eyebrow">Security Management Suite · SaaS</p>
            <h1>The operating system for a <em>serious security company.</em></h1>
            <p className="sub-lead">
              Run guards, sites, hourly on-post reports, rosters, payroll, clients and invoicing from one
              secure platform. Built for security operators who need proof of service — not another
              spreadsheet.
            </p>
            <ul className="sub-checks">
              <li><CheckCircle2 size={17} /> Guard app with hourly on-post proof</li>
              <li><CheckCircle2 size={17} /> Payroll, invoicing and client records</li>
              <li><CheckCircle2 size={17} /> Server-verified payments and tenant isolation</li>
            </ul>
            <div className="sub-hero-actions">
              <a href="#plans" className="btn btn-gold btn-lg">Compare plans <ArrowRight size={18} /></a>
              <a href="#included" className="btn btn-lg sub-ghost-btn">See what is included</a>
            </div>
            <p className="sub-hero-note">USD pricing · one payment per period · no automatic renewal</p>
          </div>

          <aside className="sub-hero-card" aria-label="Selected plan summary">
            <div className="sub-hero-card-top">
              <span className="sub-pill">Your selection</span>
              <span className="sub-pill sub-pill-soft">{PLAN_COPY[plan.id]?.badge ?? 'Full suite'}</span>
            </div>
            <div className="sub-hero-plan">{plan.name}</div>
            <div className="sub-hero-price">
              {formatMinor(plan.amountMinor)} <small>USD</small>
            </div>
            <div className="sub-hero-per">
              {plan.lifetime ? 'One-off payment · never expires' : `${formatMinor(monthlyEquivalentMinor(plan))} / month equivalent`}
            </div>
            <p className="sub-hero-desc">{PLAN_COPY[plan.id]?.headline}</p>
            <ul className="sub-hero-list">
              {(PLAN_COPY[plan.id]?.points ?? []).slice(0, 3).map(point => (
                <li key={point}><Check size={15} /> {point}</li>
              ))}
            </ul>
            <a href="#checkout" className="btn btn-primary btn-lg sub-hero-cta">
              Continue with {plan.name} <ArrowRight size={17} />
            </a>
            <div className="sub-hero-secure"><Lock size={13} /> Secure PayPal checkout · no card data stored</div>
          </aside>
        </div>
      </section>

      <div className="sub-trustbar">
        <div className="wrap sub-trustbar-inner">
          <span><ShieldCheck size={16} /> Built for security operations</span>
          <span><Smartphone size={16} /> Guard mobile app included</span>
          <span><Clock3 size={16} /> Hourly on-post reporting</span>
          <span><Lock size={16} /> Tenant data isolated</span>
          <span><FileCheck2 size={16} /> Append-only audit trail</span>
        </div>
      </div>

      <section className="sub-section" id="plans">
        <div className="wrap">
          <div className="sub-section-head">
            <p className="eyebrow">Simple, honest pricing</p>
            <h2>One complete suite. Five commitment lengths.</h2>
            <p>
              Every plan unlocks exactly the same platform. Choose only how long you want access for.
              There are no feature tiers, no hidden modules and no automatic renewal.
            </p>
          </div>

          <div className="sub-plans" role="radiogroup" aria-label="Subscription plans">
            {SUBSCRIPTION_PLANS.map(p => {
              const selected = p.id === planId
              const copy = PLAN_COPY[p.id]
              return (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => selectPlan(p.id)}
                  className={`sub-plan${selected ? ' is-selected' : ''}`}
                >
                  {copy?.badge && <span className="sub-plan-badge">{copy.badge}</span>}
                  <span className="sub-plan-name">{p.name}</span>
                  <span className="sub-plan-price">{formatMinor(p.amountMinor)}</span>
                  <span className="sub-plan-per">
                    {p.lifetime ? 'one payment' : `${formatMinor(monthlyEquivalentMinor(p))} / month equivalent`}
                  </span>
                  <span className="sub-plan-desc">{copy?.headline}</span>
                  <span className="sub-plan-list">
                    {(copy?.points ?? []).map(point => (
                      <span key={point}><Check size={13} /> {point}</span>
                    ))}
                  </span>
                  <span className="sub-plan-select">
                    {selected ? <><CheckCircle2 size={15} /> Selected</> : 'Select plan'}
                  </span>
                </button>
              )
            })}
          </div>

          <p className="sub-fineprint">
            All prices are in US dollars and are charged once per plan period. The amount is always
            read from the server plan at payment time, never from this page. No automatic renewal.
          </p>
        </div>
      </section>

      <section className="sub-section alt" id="included">
        <div className="wrap">
          <div className="sub-section-head">
            <p className="eyebrow">Everything in one subscription</p>
            <h2>The work does not fit in five spreadsheets.</h2>
            <p>
              The suite connects the control room, the guard on post, the office and the client record.
              Every plan below includes all of it.
            </p>
          </div>
          <div className="sub-features">
            {FEATURES.map(f => (
              <div className="sub-feature" key={f.title}>
                <span className="sub-feature-ico"><f.icon size={20} /></span>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </div>
            ))}
          </div>
          <div className="sub-assurance">
            <div><BadgeCheck size={19} /><strong>Server-verified activation</strong><span>A browser cannot activate a subscription. Payment and legal checks happen on the server.</span></div>
            <div><FileText size={19} /><strong>Data retained on expiry</strong><span>Expiring never deletes your company records, users or history.</span></div>
            <div><Lock size={19} /><strong>No source-code access</strong><span>You buy secure access to the hosted service, not the code or resale rights.</span></div>
          </div>
        </div>
      </section>

      <section className="sub-section" id="checkout">
        <div className="wrap sub-checkout-grid">
          <div>
            <div className="sub-steps" aria-label="Checkout progress">
              <span className={created && legalDone ? 'is-done' : 'is-active'}><b>1</b> Choose plan</span>
              <span className={created && legalDone ? 'is-done' : created ? 'is-active' : ''}><b>2</b> Company details</span>
              <span className={created && legalDone ? 'is-active' : ''}><b>3</b> Payment</span>
            </div>

            <h2 className="sub-checkout-title">
              {created && legalDone ? 'Complete your payment' : 'Start your subscription'}
            </h2>

            {!created || !legalDone ? (
              <>
                <p className="sub-checkout-sub">
                  Enter the company that will own this subscription. You can add your team and sites after activation.
                </p>
                <div className="sub-form-card">
                  <div className="sub-form-grid">
                    <label className="field sub-span-2">
                      <span>Company name</span>
                      <input
                        className="input"
                        type="text"
                        value={companyName}
                        onChange={e => onCompanyName(e.target.value)}
                        placeholder="e.g. Kalahari Protection Services"
                        autoComplete="organization"
                      />
                    </label>
                    <label className="field sub-span-2">
                      <span>Company login handle</span>
                      <div className="sub-slug">
                        <span>portal/</span>
                        <input
                          className="input"
                          type="text"
                          value={companySlug}
                          onChange={e => onSlug(e.target.value)}
                          placeholder="kalahari-protection"
                          autoComplete="off"
                          spellCheck={false}
                        />
                      </div>
                      <small className="sub-help">Used to identify your company at sign-in. Lowercase letters, numbers and hyphens.</small>
                    </label>
                    <label className="field sub-span-2">
                      <span>Work email</span>
                      <input
                        className="input"
                        type="email"
                        value={email}
                        onChange={e => setEmail(e.target.value)}
                        placeholder="you@company.com"
                        autoComplete="email"
                      />
                      <small className="sub-help">The owner account and payment receipt will use this address.</small>
                    </label>
                  </div>

                  <label className="sub-legal">
                    <input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} />
                    <span>
                      I have read and accept the{' '}
                      {REQUIRED_LEGAL.map(([id, title], i) => (
                        <span key={id}>
                          {i > 0 ? (i === REQUIRED_LEGAL.length - 1 ? ' and ' : ', ') : ''}
                          <a href={`/legal/${id}`} target="_blank" rel="noreferrer">{title}</a>
                        </span>
                      ))}.
                    </span>
                  </label>

                  {flowError && <div className="sub-alert" role="alert">{flowError}</div>}

                  <button
                    type="button"
                    className="btn btn-primary btn-lg sub-continue"
                    onClick={createAndAccept}
                    disabled={busy || pending}
                  >
                    {busy || pending ? 'Preparing your subscription…' : <>Continue to payment — {formatMinor(plan.amountMinor)} <ArrowRight size={17} /></>}
                  </button>
                  <p className="sub-form-note"><Lock size={13} /> No card details are entered on this page. Payment is completed on PayPal.</p>
                </div>
              </>
            ) : (
              <div className="sub-form-card sub-pay-card">
                <div className="sub-pay-head">
                  <span className="sub-pay-ico"><CreditCard size={22} /></span>
                  <div>
                    <h3>Pay {formatMinor(totalMinor)} for {chosenPlan?.name ?? plan.name}</h3>
                    <p>Reference <code>{created.reference || '—'}</code> · {created.companySlug}</p>
                  </div>
                </div>

                {paypal?.mode === 'rest' ? (
                  <button type="button" className="btn sub-paypal-btn btn-lg" onClick={payWithPayPal} disabled={busy}>
                    {busy ? 'Opening PayPal…' : <>Pay {formatMinor(totalMinor)} with PayPal <ArrowRight size={17} /></>}
                  </button>
                ) : paypal?.hostedButtonId ? (
                  <div className="sub-hosted">
                    <p className="sub-hosted-note">
                      Pay the exact amount using the secure PayPal button below. Keep your reference
                      <strong> {created.reference}</strong> in the payment note. Activation follows server-side payment verification.
                    </p>
                    <PayPalHostedButton clientId={paypal.clientId} hostedButtonId={paypal.hostedButtonId} currency={paypal.currency} />
                  </div>
                ) : (
                  <div className="sub-alert">
                    PayPal is temporarily unavailable. Please contact {settings.email || 'the platform team'} and quote reference <strong>{created.reference}</strong>. Nothing has been charged.
                  </div>
                )}

                <div className="sub-next">
                  <h4>What happens next</h4>
                  <ol>
                    <li><span>1</span> PayPal confirms your payment.</li>
                    <li><span>2</span> The server verifies the amount and reference.</li>
                    <li><span>3</span> Your company is activated and you receive sign-in details.</li>
                  </ol>
                </div>

                {legalDone && (
                  <p className="sub-status-link">
                    Legal acceptance recorded. You can track this subscription on the{' '}
                    <Link href={statusHref}>status page</Link>.
                  </p>
                )}

                {flowError && <div className="sub-alert" role="alert">{flowError}</div>}
              </div>
            )}
          </div>

          <aside className="sub-summary">
            <div className="sub-summary-head">
              <h3>Order summary</h3>
              <a href="#plans">Change plan</a>
            </div>
            <div className="sub-summary-plan">
              <div>
                <strong>{plan.name}</strong>
                <span>{plan.lifetime ? 'Lifetime access' : `${plan.durationMonths} months of full suite access`}</span>
              </div>
              <b>{formatMinor(plan.amountMinor)}</b>
            </div>
            <div className="sub-summary-row"><span>Currency</span><strong>USD</strong></div>
            <div className="sub-summary-row"><span>Billing</span><strong>{plan.lifetime ? 'One-off' : 'One payment'}</strong></div>
            <div className="sub-summary-row"><span>Automatic renewal</span><strong>No</strong></div>
            <div className="sub-summary-row"><span>Features</span><strong>Full suite</strong></div>
            <div className="sub-summary-total">
              <span>Total due</span>
              <b>{formatMinor(plan.amountMinor)}</b>
            </div>
            <p className="sub-summary-note">
              The server confirms the plan price at checkout. If the amount does not match, the payment is flagged and never silently activated.
            </p>
            <div className="sub-summary-trust">
              <span><Lock size={14} /> PayPal checkout</span>
              <span><ShieldCheck size={14} /> Server-verified</span>
            </div>
          </aside>
        </div>
      </section>

      <section className="sub-section alt" id="faq">
        <div className="wrap">
          <div className="sub-section-head sub-center">
            <p className="eyebrow">Questions, answered</p>
            <h2>Before you pay</h2>
          </div>
          <div className="sub-faq">
            {FAQS.map(item => (
              <details className="sub-faq-item" key={item.q}>
                <summary>{item.q} <ChevronDown size={17} /></summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
          <div className="sub-helpbox">
            <div>
              <h3>Need to talk it through first?</h3>
              <p>Ask about onboarding, multiple sites or the right term for your company.</p>
            </div>
            <div className="sub-helpbox-actions">
              {settings.email && <a className="btn" href={`mailto:${settings.email}`}><Mail size={16} /> Email us</a>}
              {settings.phone && <a className="btn btn-primary" href={`tel:${String(settings.phone).replace(/[^\d+]/g, '')}`}>{settings.phone}</a>}
            </div>
          </div>
        </div>
      </section>

      <footer className="sub-footer">
        <div className="wrap sub-footer-inner">
          <div>
            <Link href="/" className="site-brand"><BrandMark /><span className="brand-name">{settings.companyName || 'Port Sahara Security'}</span></Link>
            <p>Security operations software for professional security companies.</p>
          </div>
          <div className="sub-footer-links">
            <Link href="/">Website</Link>
            <Link href="/subscribe/status">Check subscription status</Link>
            <Link href="/portal/login">Client sign in</Link>
            <Link href="/legal/subscription-terms">Subscription terms</Link>
            <Link href="/legal/privacy">Privacy</Link>
          </div>
        </div>
        <div className="wrap sub-footer-bottom">
          <span>© {new Date().getFullYear()} {settings.companyName || 'Port Sahara Security'}. All rights reserved.</span>
          <span>Prices in USD. Payments processed by PayPal.</span>
        </div>
      </footer>
    </div>
  )
}
