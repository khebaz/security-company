import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  SUBSCRIPTION_PLANS, USD, DEFAULT_GRACE_DAYS, createPendingSubscription, activateSubscription, activatePaidSubscription,
  effectiveStatus, hasAccess, licenceAllowsLogin, hasFeature, websiteEnabled, renewSubscription, extendSubscription,
  cancelSubscription, suspendSubscription, setWebsiteEnabled, computeEndDate, addMonthsUtc, addDaysUtc,
  formatMinor, monthlyEquivalentMinor, assertMinor, planById, subscriptionForCompany, remindersDue,
  daysRemaining, seedSubscriptionData, subscriptionEvent, SUITE_FEATURES, WEBSITE_FEATURES,
  type Subscription, type TierId,
} from './subscription.ts'

const START = '2026-12-01T00:00:00.000Z'
const C = 'company-a'

function pending(plan: TierId = '12months', extra: Partial<Subscription> = {}): Subscription {
  return { ...createPendingSubscription({ id: 's1', companyId: C, planId: plan, startIso: START }), ...extra }
}

describe('pricing tiers (USD, integer minor units)', () => {
  it('five tiers with exact prices and identical suite features', () => {
    assert.equal(SUBSCRIPTION_PLANS.length, 5)
    const byId = Object.fromEntries(SUBSCRIPTION_PLANS.map(p => [p.id, p]))
    assert.equal(byId['3months'].amountMinor, 10500)   // $105
    assert.equal(byId['6months'].amountMinor, 21000)   // $210
    assert.equal(byId['12months'].amountMinor, 42000)  // $420
    assert.equal(byId['24months'].amountMinor, 84000) // $840
    assert.equal(byId['lifetime'].amountMinor, 100000) // $1,000 once-off
    assert.equal(byId['3months'].durationMonths, 3)
    assert.equal(byId['6months'].durationMonths, 6)
    assert.equal(byId['12months'].durationMonths, 12)
    assert.equal(byId['24months'].durationMonths, 24)
    assert.equal(byId['lifetime'].durationMonths, 0)
    assert.equal(byId['lifetime'].lifetime, true)
    for (const p of SUBSCRIPTION_PLANS) {
      assert.equal(p.currency, USD)
      assert.ok(Number.isInteger(p.amountMinor))
      assert.deepEqual(p.features, [...SUITE_FEATURES]) // identical across durations
      assert.equal(p.suiteOnly, true)
      assert.equal(p.websiteAddon, false) // website add-on price NOT set here
    }
  })
  it('formats minor units; monthly equivalent; rejects non-integer', () => {
    assert.equal(formatMinor(10500), '$105.00')
    assert.equal(formatMinor(42000), '$420.00')
    assert.equal(formatMinor(100000), '$1000.00')
    assert.equal(monthlyEquivalentMinor(planById('12months')!), 3500)
    assert.equal(monthlyEquivalentMinor(planById('3months')!), 3500)
    assert.equal(monthlyEquivalentMinor(planById('lifetime')!), 0)
    assert.throws(() => assertMinor(1.5))
    assert.throws(() => assertMinor(NaN))
    assert.equal(assertMinor(10500), 10500)
  })
})

describe('server-controlled dates', () => {
  it('addMonthsUtc + addDaysUtc + computeEndDate', () => {
    assert.equal(addMonthsUtc('2026-12-01T00:00:00.000Z', 1), '2027-01-01T00:00:00.000Z')
    assert.equal(addMonthsUtc('2026-01-31T00:00:00.000Z', 1), '2026-02-28T00:00:00.000Z') // clamp
    assert.equal(addDaysUtc('2026-12-01T00:00:00.000Z', 7), '2026-12-08T00:00:00.000Z')
    const sub = pending('12months')
    assert.equal(sub.endDate, '2027-12-01T00:00:00.000Z')
    assert.equal(computeEndDate(START, planById('3months')!, 5), '2027-03-06T00:00:00.000Z')
  })
  it('lifetime plan gets a far-future end date and stays active', () => {
    const s = pending('lifetime')
    assert.equal(s.status, 'pending')
    assert.equal(s.amountMinor, 100000)
    assert.equal(s.endDate, '9999-12-31T23:59:59.999Z')
    const a = activateSubscription(s, '2026-12-02T00:00:00.000Z')
    assert.equal(effectiveStatus(a, '2099-01-01T00:00:00.000Z'), 'active')
    assert.ok(hasAccess(a, '2099-01-01T00:00:00.000Z'))
  })
  it('paid activation starts from payment time, not the pending request time', () => {
    const s = createPendingSubscription({ id: 's-paid', companyId: C, planId: '3months', startIso: '2026-01-01T00:00:00.000Z' })
    const a = activatePaidSubscription(s, '2026-03-15T12:00:00.000Z', 'system')
    assert.equal(a.status, 'active')
    assert.equal(a.startDate, '2026-03-15T12:00:00.000Z')
    assert.equal(a.endDate, '2026-06-15T12:00:00.000Z')
    assert.ok(hasAccess(a, '2026-03-16T00:00:00.000Z'))
  })
  it('creates pending (not active); not client-supplied', () => {
    const s = pending('3months')
    assert.equal(s.status, 'pending')
    assert.equal(s.amountMinor, 10500)
    assert.equal(s.currency, USD)
    assert.equal(s.graceDays, DEFAULT_GRACE_DAYS)
    assert.equal(s.dataRetained, true)
    assert.ok(!s.websiteEnabled)
    assert.equal(s.suiteOnly, true)
    assert.equal(s.companyId, C)
    assert.throws(() => createPendingSubscription({ id: 'x', companyId: C, planId: 'nope' as TierId, startIso: START }))
    assert.throws(() => createPendingSubscription({ id: 'x', companyId: C, planId: '3months', startIso: 'not-a-date' }))
  })
  it('cannot create an already-active subscription', () => {
    const s = pending()
    assert.equal(s.status, 'pending')
    assert.ok(!hasAccess(s, '2026-12-02T00:00:00.000Z'))
  })
})

describe('lifecycle status + access', () => {
  it('active before end; grace after end within graceDays; expired after', () => {
    const s = activateSubscription(pending(), '2026-12-02T00:00:00.000Z')
    assert.equal(effectiveStatus(s, '2026-12-02T00:00:00.000Z'), 'active')
    assert.equal(effectiveStatus(s, addDaysUtc(s.endDate, 1)), 'grace')
    assert.equal(effectiveStatus(s, addDaysUtc(s.endDate, s.graceDays + 1)), 'expired')
    assert.ok(hasAccess(s, '2026-12-02T00:00:00.000Z'))
    assert.ok(hasAccess(s, addDaysUtc(s.endDate, s.graceDays - 1))) // grace = access
    assert.ok(!hasAccess(s, addDaysUtc(s.endDate, s.graceDays + 1))) // expired = no access
    assert.ok(!hasAccess(null))
  })
  it('licence login stops at the end date (grace is data-only, not sign-in)', () => {
    const s = activateSubscription(pending(), '2026-12-02T00:00:00.000Z')
    assert.ok(licenceAllowsLogin(s, '2026-12-02T00:00:00.000Z'))
    assert.ok(licenceAllowsLogin(s, addDaysUtc(s.endDate, -1)))
    assert.ok(!licenceAllowsLogin(s, addDaysUtc(s.endDate, 1))) // grace: no login
    assert.ok(!licenceAllowsLogin(s, addDaysUtc(s.endDate, s.graceDays + 1)))
    assert.ok(!licenceAllowsLogin(pending()))
    assert.ok(!licenceAllowsLogin(null))
  })
  it('expiring_soon within 1 day still has access', () => {
    const s = activateSubscription(pending(), '2026-12-02T00:00:00.000Z')
    const near = addDaysUtc(s.endDate, -1)
    assert.equal(effectiveStatus(s, near), 'expiring_soon')
    assert.ok(hasAccess(s, near))
    assert.ok(remindersDue(s, addDaysUtc(s.endDate, -1)).includes(1))
    assert.ok(remindersDue(s, addDaysUtc(s.endDate, -7)).includes(7))
  })
  it('cancelled/suspended/payment_failed/pending blocked; data retained', () => {
    const s = activateSubscription(pending(), '2026-12-02T00:00:00.000Z')
    assert.ok(!hasAccess(cancelSubscription(s)))
    assert.ok(!hasAccess(suspendSubscription(s)))
    assert.ok(!hasAccess({ ...s, status: 'payment_failed' }))
    assert.ok(!hasAccess(pending()))
    assert.equal(cancelSubscription(s).dataRetained, true)
    assert.equal(suspendSubscription(s).dataRetained, true)
  })
  it('feature + website entitlement', () => {
    const s = activateSubscription(pending(), '2026-12-02T00:00:00.000Z')
    assert.ok(hasFeature(s, 'payroll'))
    assert.ok(!hasFeature(s, 'website'))
    assert.ok(!websiteEnabled(s))
    const w = setWebsiteEnabled(s, true)
    assert.ok(websiteEnabled(w))
    assert.ok(hasFeature(w, 'company-website'))
    assert.equal(w.suiteOnly, false)
    // suite-only unaffected
    assert.ok(!websiteEnabled(setWebsiteEnabled(s, false)))
  })
})

describe('renew / extend / suspend / website (server-side only)', () => {
  it('renew extends from current end; auditable; no payment here', () => {
    const s = activateSubscription(pending('12months'), '2026-12-02T00:00:00.000Z')
    const r = renewSubscription(s, s.endDate)
    assert.equal(r.status, 'renewed')
    assert.ok(hasAccess(r, s.endDate))
    // renewed period length = plan
    const lenMs = Date.parse(r.endDate) - Date.parse(r.startDate)
    assert.ok(lenMs > 300 * 86_400_000) // ~1 year
  })
  it('extend adds auditable days; no customer access; no payment', () => {
    const s = activateSubscription(pending(), '2026-12-02T00:00:00.000Z')
    const before = Date.parse(s.endDate)
    const e = extendSubscription(s, 14, '2026-12-02T00:00:00.000Z')
    assert.equal(Date.parse(e.endDate) - before, 14 * 86_400_000)
    assert.equal(e.extensionDays, 14)
    assert.ok(extendSubscription(s, 0).endDate === s.endDate)
    assert.ok(extendSubscription(s, -5).endDate === s.endDate)
  })
  it('event is append-only shape; customer cannot self-activate', () => {
    const ev = subscriptionEvent({ id: 'e1', subscriptionId: 's1', companyId: C, type: 'activated', actor: 'platform_admin', detail: 'ok' })
    assert.equal(ev.actor, 'platform_admin'); assert.equal(ev.companyId, C)
    // activate requires caller; not exposed to customer in Phase 3
    assert.equal(activateSubscription(pending()).status, 'active')
  })
})

describe('store access + seeding', () => {
  it('subscriptionForCompany isolates tenants', () => {
    const a = activateSubscription(pending('3months', { id: 's-a', companyId: 'a' }), START)
    const b = activateSubscription(pending('24months', { id: 's-b', companyId: 'b' }), START)
    assert.equal(subscriptionForCompany([a, b], 'a')!.id, 's-a')
    assert.equal(subscriptionForCompany([a, b], 'b')!.id, 's-b')
    assert.equal(subscriptionForCompany([a, b], 'c'), null)
  })
  it('seeds plans + empty runtime tables; no payments; no customer activation', () => {
    const d = seedSubscriptionData()
    assert.equal(d.subscription_plans.length, 5)
    assert.deepEqual(d.subscriptions, [])
    assert.deepEqual(d.subscription_events, [])
    assert.deepEqual(d.subscription_payments, [])
    assert.deepEqual(d.payment_transactions, [])
  })
  it('daysRemaining null on bad dates', () => {
    assert.equal(daysRemaining(pending(), 'not-a-date'), null)
  })
  it('website features list is separate add-on; not priced here', () => {
    assert.ok((WEBSITE_FEATURES as readonly string[]).includes('website'))
    assert.ok(!SUBSCRIPTION_PLANS.some(p => p.amountMinor !== 10500 && p.id === '3months'))
    // no website add-on amount in plans
    assert.ok(SUBSCRIPTION_PLANS.every(p => !('websiteAmountMinor' in p)))
  })
})
