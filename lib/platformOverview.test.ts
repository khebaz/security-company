import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Data } from './seed.ts'
import { platformOverview } from './platformOverview.ts'
import { activateSubscription, createPendingSubscription, type Subscription } from './subscription.ts'

const NOW = '2026-12-03T00:00:00.000Z'

function active(companyId: string, planId: '3months' | 'lifetime', id: string): Subscription {
  const pending = createPendingSubscription({ id, companyId, planId, startIso: '2026-12-01T00:00:00.000Z' })
  return activateSubscription(pending, NOW)
}

function dataWith(extra: Partial<Record<string, unknown>> = {}): Data {
  return {
    companies: [
      { id: 'port-sahara', companyId: 'port-sahara', name: 'Port Sahara Security', status: 'Active' },
      { id: 'acme', companyId: 'acme', name: 'Acme Ltd', status: 'Active' },
    ],
    subscriptions: [active('acme', '3months', 's-acme')],
    payment_transactions: [],
    subscription_events: [],
    ...extra,
  } as unknown as Data
}

describe('platform overview (all companies, including Port Sahara)', () => {
  it('lists every company; a tenant with no subscription is shown as none', () => {
    const { rows } = platformOverview(dataWith(), NOW)
    const byId = Object.fromEntries(rows.map(r => [r.companyId, r]))
    assert.ok(byId['port-sahara'], 'Port Sahara must appear like any other tenant')
    assert.equal(byId['port-sahara'].status, 'none')
    assert.equal(byId['port-sahara'].subscriptionId, null)
    assert.equal(byId['acme'].status, 'active')
    assert.equal(byId['acme'].planName, '3 Months')
  })

  it('lifetime is active with no day countdown', () => {
    const { rows, summary } = platformOverview(
      dataWith({ subscriptions: [active('acme', 'lifetime', 's-life')] }),
      NOW,
    )
    const acme = rows.find(r => r.companyId === 'acme')!
    assert.equal(acme.lifetime, true)
    assert.equal(acme.status, 'active')
    assert.equal(acme.daysRemaining, null)
    assert.equal(summary.lifetime, 1)
  })

  it('shows a subscription for a company not yet in the companies list', () => {
    const { rows } = platformOverview(
      dataWith({ subscriptions: [active('newco', '3months', 's-new')] }),
      NOW,
    )
    assert.ok(rows.some(r => r.companyId === 'newco' && r.status === 'active'))
  })

  it('counts verified revenue separately from flagged payments', () => {
    const { summary } = platformOverview(
      dataWith({
        payment_transactions: [
          { id: 'p1', provider: 'paypal', status: 'succeeded', amountMinor: 10500, currency: 'USD' },
          { id: 'p2', provider: 'paypal', status: 'succeeded', amountMinor: 100000, currency: 'USD', reconciliation: 'amount_mismatch' },
          { id: 'p3', provider: 'paypal', status: 'succeeded', amountMinor: 42000, currency: 'USD', reconciliation: 'unmatched_subscription' },
          { id: 'p4', provider: 'paypal', status: 'failed', amountMinor: 10500, currency: 'USD' },
        ],
      }),
      NOW,
    )
    assert.equal(summary.verifiedPayments, 1)
    assert.equal(summary.verifiedRevenueMinor, 10500)
    assert.equal(summary.flaggedPayments, 2)
  })
})
