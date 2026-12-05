import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Data } from './seed.ts'
import { ensureLicenseKeys, licenseKeyMatches, maskLicenseKey, newLicenseKey } from './licenseKeys.ts'

describe('tenant licence keys', () => {
  it('generates unique, unambiguous, server-side keys', () => {
    const a = newLicenseKey()
    const b = newLicenseKey()
    assert.match(a, /^SSMS-[A-HJ-NP-Z2-9]{4}(-[A-HJ-NP-Z2-9]{4}){3}$/)
    assert.notEqual(a, b)
    assert.equal(maskLicenseKey(a), `SSMS-••••-••••-••••-${a.slice(-4)}`)
    assert.ok(licenseKeyMatches(a.toLowerCase().replace(/-/g, ' '), a))
    assert.ok(!licenseKeyMatches('SSMS-AAAA-BBBB-CCCC-DDDD', a))
    assert.ok(!licenseKeyMatches('', a))
  })

  it('backfills older subscriptions exactly once', () => {
    const data = {
      subscriptions: [{ id: 's1', companyId: 'acme' }, { id: 's2', companyId: 'beta', licenseKey: 'SSMS-ABCD-EFGH-JKLM-NPQR' }],
    } as unknown as Data
    assert.equal(ensureLicenseKeys(data, '2026-12-05T00:00:00.000Z'), true)
    const subs = data.subscriptions as Array<Record<string, unknown>>
    assert.match(String(subs[0].licenseKey), /^SSMS-/)
    assert.equal(subs[0].licenseKeyIssuedAt, '2026-12-05T00:00:00.000Z')
    const issued = String(subs[0].licenseKey)
    assert.equal(subs[1].licenseKey, 'SSMS-ABCD-EFGH-JKLM-NPQR')
    assert.equal(ensureLicenseKeys(data), false)
    assert.equal(subs[0].licenseKey, issued)
  })
})
