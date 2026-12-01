import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  DEFAULT_COMPANY_ID, companyIdOf, normalizeCompanyId, scopeDataToCompany,
  scopeRowsToCompany, mergeRowsInCompany, tagIncomingWithCompany, tombstoneKey, withCompanyId,
} from './tenant.ts'
import type { Rec } from './modules.ts'
import type { Data } from './seed.ts'

const A = 'company-a'
const B = 'company-b'

describe('companyIdOf', () => {
  it('defaults untagged legacy rows to port-sahara', () => {
    assert.equal(companyIdOf({ id: '1' }), DEFAULT_COMPANY_ID)
    assert.equal(companyIdOf({ id: '1', companyId: '  ' }), DEFAULT_COMPANY_ID)
    assert.equal(companyIdOf(null), DEFAULT_COMPANY_ID)
    assert.equal(companyIdOf('x'), DEFAULT_COMPANY_ID)
  })
  it('reads companyId and legacy company_id', () => {
    assert.equal(companyIdOf({ id: '1', companyId: A }), A)
    assert.equal(companyIdOf({ id: '1', company_id: B }), B)
  })
})

describe('normalizeCompanyId', () => {
  it('trims and defaults', () => {
    assert.equal(normalizeCompanyId('  X '), 'X')
    assert.equal(normalizeCompanyId(''), DEFAULT_COMPANY_ID)
    assert.equal(normalizeCompanyId(undefined), DEFAULT_COMPANY_ID)
  })
})

describe('scopeRowsToCompany', () => {
  const rows = [
    { id: '1' } as Rec, // untagged → port-sahara
    { id: '2', companyId: A } as Rec,
    { id: '3', companyId: B } as Rec,
  ]
  it('port-sahara gets untagged + its own, not other companies', () => {
    const got = scopeRowsToCompany(rows, DEFAULT_COMPANY_ID).map(r => r.id)
    assert.deepEqual(got, ['1'])
  })
  it('company-a gets only company-a', () => {
    assert.deepEqual(scopeRowsToCompany(rows, A).map(r => r.id), ['2'])
  })
  it('company-b gets only company-b', () => {
    assert.deepEqual(scopeRowsToCompany(rows, B).map(r => r.id), ['3'])
  })
})

describe('scopeDataToCompany', () => {
  it('scopes every array and keeps non-arrays', () => {
    const data = {
      staff: [{ id: '1', companyId: A } as Rec, { id: '2', companyId: B } as Rec],
      sites: [{ id: 's1' } as Rec], // untagged → port-sahara
      settings: [{ id: 'company' } as Rec],
    } as unknown as Data
    const out = scopeDataToCompany(data, A)
    assert.deepEqual((out.staff as Rec[]).map(r => r.id), ['1'])
    assert.deepEqual((out.sites as Rec[]).map(r => r.id), [])
    assert.equal((out.settings as Rec[]).length, 0)
  })
  it('untagged data is port-sahara', () => {
    const data = { staff: [{ id: '1' } as Rec], settings: [{ id: 'company' } as Rec] } as unknown as Data
    const out = scopeDataToCompany(data, DEFAULT_COMPANY_ID)
    assert.equal((out.staff as Rec[]).length, 1)
    assert.equal((out.settings as Rec[]).length, 1)
  })
})

describe('mergeRowsInCompany — isolation + no clobbering other tenants', () => {
  const prev = [
    { id: 'a1', name: 'a', companyId: A } as Rec,
    { id: 'b1', name: 'b', companyId: B } as Rec,
    { id: 'p1', name: 'p' } as Rec, // untagged → port-sahara
  ]
  it('merges within company, preserves others, ignores client tenant', () => {
    const inc = [{ id: 'a1', name: 'a2', companyId: B } as Rec] // client tries to claim B
    const out = mergeRowsInCompany(prev, inc, A, false)
    // company-a row updated; name now a2; companyId forced to A; others kept
    const a1 = out.find(r => r.id === 'a1')!
    assert.equal(a1.name, 'a2')
    assert.equal(a1.companyId, A)
    assert.ok(out.some(r => r.id === 'b1' && r.companyId === B))
    assert.ok(out.some(r => r.id === 'p1'))
    assert.ok(!out.some(r => r.id === 'a1' && r.companyId === B))
  })
  it('dropMissing only removes rows in THIS company', () => {
    const out = mergeRowsInCompany(prev, [], A, true) // company-a sends empty list
    // a1 removed; b1 (B) and p1 (port-sahara) untouched
    assert.ok(!out.some(r => r.id === 'a1'))
    assert.ok(out.some(r => r.id === 'b1'))
    assert.ok(out.some(r => r.id === 'p1'))
  })
  it('new rows get companyId; duplicate ids in other company are independent', () => {
    const prev2 = [{ id: 'x', companyId: A } as Rec, { id: 'x', companyId: B } as Rec]
    const out = mergeRowsInCompany(prev2, [{ id: 'x', v: '1' } as Rec], A, false)
    const own = out.filter(r => companyIdOf(r) === A)
    assert.equal(own.length, 1)
    assert.equal(own[0].v, '1')
    assert.ok(out.some(r => r.id === 'x' && companyIdOf(r) === B))
  })
})

describe('tagIncomingWithCompany', () => {
  it('forces companyId, drops legacy company_id, keeps id', () => {
    const out = tagIncomingWithCompany([{ id: '1', companyId: B, company_id: 'x' } as Rec], A)
    assert.equal(out[0].companyId, A)
    assert.ok(!('company_id' in out[0]))
  })
})

describe('withCompanyId', () => {
  it('sets canonical field and removes legacy', () => {
    const r = withCompanyId({ id: '1', company_id: 'old' } as Rec, A)
    assert.equal(r.companyId, A)
    assert.ok(!('company_id' in r))
  })
})

describe('tombstoneKey', () => {
  it('is company-scoped', () => {
    assert.equal(tombstoneKey(A, 'staff'), `${A}|staff`)
    assert.equal(tombstoneKey('', 'staff'), `${DEFAULT_COMPANY_ID}|staff`)
  })
})
