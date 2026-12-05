import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Data } from './seed.ts'
import { applyPlatformAction, PLATFORM_NOTIFICATIONS_KEY } from './platformActions.ts'
import { effectiveStatus, type Subscription } from './subscription.ts'

const NOW = '2026-12-04T09:00:00.000Z'

function emptyData(): Data {
  return {
    companies: [{ id: 'acme', companyId: 'acme', name: 'Acme Ltd', status: 'Active' }],
    subscriptions: [],
    subscription_events: [],
    platform_notifications: [],
  } as unknown as Data
}

function subs(data: Data): Subscription[] {
  return data.subscriptions as unknown as Subscription[]
}

describe('platform actions', () => {
  it('activates a plan with server-computed dates and an audit event', () => {
    const data = emptyData()
    const result = applyPlatformAction(data, { action: 'activate', companyId: 'acme', planId: '6months' }, 'owner@example.com', NOW)
    assert.equal(result.status, 'active')
    const sub = subs(data)[0]
    assert.equal(sub.planId, '6months')
    assert.equal(sub.amountMinor, 21000)
    assert.equal(sub.startDate, NOW)
    assert.equal(sub.endDate, '2027-06-04T09:00:00.000Z')
    assert.equal((data.subscription_events as unknown[]).length, 1)
  })

  it('pauses and resumes without losing paid time', () => {
    const data = emptyData()
    applyPlatformAction(data, { action: 'activate', companyId: 'acme', planId: '3months' }, 'owner', NOW)
    const before = subs(data)[0].endDate
    applyPlatformAction(data, { action: 'pause', companyId: 'acme' }, 'owner', '2026-12-10T09:00:00.000Z')
    assert.equal(effectiveStatus(subs(data)[0], '2026-12-11T09:00:00.000Z'), 'paused')
    applyPlatformAction(data, { action: 'resume', companyId: 'acme' }, 'owner', '2026-12-20T09:00:00.000Z')
    const after = Date.parse(subs(data)[0].endDate)
    assert.equal(after - Date.parse(before), 10 * 86_400_000)
    assert.equal(effectiveStatus(subs(data)[0], '2026-12-21T09:00:00.000Z'), 'active')
  })

  it('suspends, cancels and always retains tenant data', () => {
    const data = emptyData()
    applyPlatformAction(data, { action: 'activate', companyId: 'acme', planId: '12months' }, 'owner', NOW)
    applyPlatformAction(data, { action: 'suspend', companyId: 'acme' }, 'owner', NOW)
    assert.equal(subs(data)[0].status, 'suspended')
    applyPlatformAction(data, { action: 'cancel', companyId: 'acme' }, 'owner', NOW)
    const sub = subs(data)[0]
    assert.equal(sub.status, 'cancelled')
    assert.equal(sub.dataRetained, true)
  })

  it('extends access and records the added days', () => {
    const data = emptyData()
    applyPlatformAction(data, { action: 'activate', companyId: 'acme', planId: '3months' }, 'owner', NOW)
    const before = Date.parse(subs(data)[0].endDate)
    applyPlatformAction(data, { action: 'extend', companyId: 'acme', days: 14 }, 'owner', NOW)
    assert.equal(Date.parse(subs(data)[0].endDate) - before, 14 * 86_400_000)
    assert.equal(subs(data)[0].extensionDays, 14)
  })

  it('stores a tenant notification and broadcasts one to every company', () => {
    const data = emptyData()
    applyPlatformAction(data, { action: 'notify', companyId: 'acme', subject: 'Hello', body: 'Renewal due soon' }, 'owner', NOW)
    assert.equal((data[PLATFORM_NOTIFICATIONS_KEY] as unknown[]).length, 1)
    data.companies = [
      { id: 'acme', companyId: 'acme', name: 'Acme Ltd' },
      { id: 'beta', companyId: 'beta', name: 'Beta Ltd' },
    ] as unknown as Data['companies']
    applyPlatformAction(data, { action: 'broadcast', subject: 'Maintenance', body: 'Tonight' }, 'owner', NOW)
    assert.equal((data[PLATFORM_NOTIFICATIONS_KEY] as unknown[]).length, 3)
  })

  it('issues a licence key on activation and rotates it on request', () => {
    const data = emptyData()
    const first = applyPlatformAction(data, { action: 'activate', companyId: 'acme', planId: '6months' }, 'owner', NOW)
    const key = first.licenseKey!
    assert.match(key, /^SSMS-[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/)
    const next = applyPlatformAction(data, { action: 'rotate_key', companyId: 'acme' }, 'owner', NOW)
    assert.notEqual(next.licenseKey, key)
    assert.equal(subs(data)[0].licenseKey, next.licenseKey)
    assert.ok((data.subscription_events as unknown[]).some(e => (e as { type: string }).type === 'license_key_rotated'))
  })

  it('confirms a pending payment and starts the licence period from activation', () => {
    const data = emptyData()
    applyPlatformAction(data, { action: 'activate', companyId: 'acme', planId: '6months' }, 'owner', NOW)
    subs(data)[0].status = 'pending'
    const before = subs(data)[0].endDate
    const result = applyPlatformAction(data, { action: 'mark_paid', companyId: 'acme' }, 'owner', '2026-12-10T09:00:00.000Z')
    assert.equal(result.status, 'active')
    assert.equal(subs(data)[0].startDate, '2026-12-10T09:00:00.000Z')
    assert.notEqual(subs(data)[0].endDate, before)
    assert.ok(subs(data)[0].licenseKey)
  })

  it('deactivates a company (revoking sessions) and restores it later', () => {
    const data = emptyData()
    data.company_users = [{ id: 'u1', email: 'admin@acme.test', companyId: 'acme', status: 'Active', role: 'Administrator', sessionVersion: 3 }] as Data['company_users']
    applyPlatformAction(data, { action: 'activate', companyId: 'acme', planId: '3months' }, 'owner', NOW)
    applyPlatformAction(data, { action: 'deactivate', companyId: 'acme' }, 'owner', NOW)
    assert.equal(data.companies[0].status, 'Inactive')
    assert.equal((data.company_users as unknown as Array<Record<string, unknown>>)[0].status, 'Inactive')
    assert.equal((data.company_users as unknown as Array<Record<string, unknown>>)[0].sessionVersion, 4)
    assert.equal(subs(data)[0].status, 'suspended')
    applyPlatformAction(data, { action: 'activate_company', companyId: 'acme' }, 'owner', NOW)
    assert.equal(data.companies[0].status, 'Active')
    assert.equal((data.company_users as unknown as Array<Record<string, unknown>>)[0].status, 'Active')
    assert.equal((data.company_users as unknown as Array<Record<string, unknown>>)[0].sessionVersion, 5)
    assert.equal(subs(data)[0].status, 'active')
  })

  it('builds a subscription notice entirely on the server', () => {
    const data = emptyData()
    applyPlatformAction(data, { action: 'activate', companyId: 'acme', planId: '6months' }, 'owner', NOW)
    applyPlatformAction(data, { action: 'notify_template', companyId: 'acme', template: 'renewal' }, 'owner', NOW)
    const notice = (data[PLATFORM_NOTIFICATIONS_KEY] as Array<Record<string, unknown>>)[0]
    assert.match(String(notice.subject), /Renewal reminder/)
    assert.match(String(notice.body), /Acme Ltd/)
    assert.match(String(notice.body), /2027-06-04/)
    assert.throws(() => applyPlatformAction(data, { action: 'notify_template', companyId: 'acme', template: 'bogus' }, 'owner', NOW))
  })

  it('rejects invalid plan and missing company', () => {
    const data = emptyData()
    assert.throws(() => applyPlatformAction(data, { action: 'activate', companyId: 'acme', planId: 'nope' }, 'owner', NOW))
    assert.throws(() => applyPlatformAction(data, { action: 'pause', companyId: '' }, 'owner', NOW))
    assert.throws(() => applyPlatformAction(data, { action: 'pause', companyId: 'acme' }, 'owner', NOW))
  })
})
