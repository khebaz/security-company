import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Data } from './seed.ts'
import { claimByKey, createCompanyAccounts, generatedPassword } from './companySetup.ts'
import { activateSubscription, createPendingSubscription, type Subscription } from './subscription.ts'
import { verifyPassword } from './password.ts'

const NOW = '2026-12-05T08:00:00.000Z'
const KEY = 'SSMS-ABCD-EFGH-JKLM-NPQR'

function dataWith(status: 'active' | 'pending' = 'active'): Data {
  const pending = createPendingSubscription({ id: 's1', companyId: 'newco', planId: '6months', startIso: '2026-12-05T00:00:00.000Z' })
  const sub: Subscription = {
    ...(status === 'active' ? activateSubscription(pending, NOW) : pending),
    licenseKey: KEY,
  }
  return {
    companies: [{ id: 'newco', companyId: 'newco', name: 'New Co', status: 'Active' }],
    subscriptions: [sub],
    company_users: [],
    users: [],
    subscription_events: [],
  } as unknown as Data
}

describe('company licence-key onboarding', () => {
  it('claims only an active subscription with a matching key', () => {
    const data = dataWith()
    const claim = claimByKey(data, ' ssms-abcd efgh jklm npqr ', NOW)
    assert.ok(claim)
    assert.equal(claim.companyId, 'newco')
    assert.equal(claim.companyName, 'New Co')
    assert.equal(claim.alreadySetup, false)
    assert.equal(claimByKey(data, 'SSMS-AAAA-BBBB-CCCC-DDDD', NOW), null)
    const pendingClaim = claimByKey(dataWith('pending'), KEY, NOW)
    assert.ok(pendingClaim)
    assert.equal(pendingClaim!.expired, true)
  })

  it('creates hashed admin/OPM/control accounts once and returns generated passwords once', async () => {
    const data = dataWith()
    const claim = claimByKey(data, KEY, NOW)!
    const created = await createCompanyAccounts(data, claim, {
      admin: { name: 'Ada Admin', email: 'Ada@NewCo.test', password: 'long-enough-password' },
      opm: { name: 'Obi Opm', email: 'opm@newco.test' },
      control: { name: 'Cara Control', email: 'control@newco.test' },
    }, NOW)
    assert.equal(created.length, 3)
    assert.ok(created.find(c => c.role === 'Operations Manager')?.password)
    assert.ok(created.find(c => c.role === 'Control Room')?.password)
    assert.ok(!created.find(c => c.role === 'Administrator')?.password)
    const users = data.company_users as Array<Record<string, unknown>>
    assert.equal(users.length, 3)
    assert.equal((data.users as unknown[]).length, 3)
    for (const u of users) {
      assert.ok(String(u.passwordHash).startsWith('pbkdf2-sha256$'))
      assert.equal(u.password, undefined)
      assert.equal(u.mustChangePassword, 'true')
      assert.equal(u.companyId, 'newco')
    }
    const admin = users.find(u => u.role === 'Administrator')!
    assert.ok(await verifyPassword('long-enough-password', String(admin.passwordHash)))
    assert.equal((data.subscriptions as Array<Record<string, unknown>>)[0].setupCompletedAt, NOW)
    assert.ok((data.subscription_events as unknown[]).length > 0)

    const again = claimByKey(data, KEY, NOW)!
    assert.equal(again.alreadySetup, true)
    await assert.rejects(() => createCompanyAccounts(data, again, {
      admin: { name: 'Another', email: 'another@newco.test', password: 'long-enough-password' },
    }, NOW))
  })

  it('generates strong one-time passwords', () => {
    const a = generatedPassword()
    const b = generatedPassword()
    assert.notEqual(a, b)
    assert.ok(a.length >= 16)
    assert.match(a, /[!@#$%^&*]/)
    assert.match(a, /\d/)
  })
})
