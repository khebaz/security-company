import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { companyIdOf, scopeDataToCompany, scopeRowsToCompany, mergeRowsInCompany, tagIncomingWithCompany } from './tenant.ts'
import { findCompanyUser, listCompanyUsers, isPlatformAdmin, isActiveCompanyUser, syncCompanyUsersAlias, companyUsersView } from './companyUsers.ts'
import type { Rec } from './modules.ts'
import type { Data } from './seed.ts'

const A = 'company-a'
const B = 'company-b'

function twoTenantStore(): Data {
  return {
    companies: [
      { id: A, slug: A, name: 'Company A', companyId: A, status: 'Active' } as Rec,
      { id: B, slug: B, name: 'Company B', companyId: B, status: 'Active' } as Rec,
    ],
    staff: [
      { id: 'a1', name: 'A guard', companyId: A, email: 'shared@x.test' } as Rec,
      { id: 'b1', name: 'B guard', companyId: B, email: 'shared@x.test' } as Rec,
      { id: 'p1', name: 'PS guard' } as Rec, // untagged → port-sahara
    ],
    incidents: [
      { id: 'i-a', title: 'A', companyId: A } as Rec,
      { id: 'i-b', title: 'B', companyId: B } as Rec,
    ],
    users: [{ id: 'u-a', email: 'admin@a.test', role: 'Administrator', companyId: A, status: 'Active' } as Rec],
    company_users: [{ id: 'u-b', email: 'admin@b.test', role: 'Administrator', companyId: B, status: 'Active' } as Rec],
    platform_admins: [{ id: 'pa', email: 'owner@x.test', status: 'Active' } as Rec],
    audit: [],
    payroll: [],
  } as unknown as Data
}

describe('tenant isolation — reads', () => {
  it('company A cannot see company B records', () => {
    const d = twoTenantStore()
    const a = scopeDataToCompany(d, A)
    assert.deepEqual((a.staff as Rec[]).map(r => r.id), ['a1'])
    assert.deepEqual((a.incidents as Rec[]).map(r => r.id), ['i-a'])
    assert.ok(!(a.staff as Rec[]).some(r => r.companyId === B))
    assert.ok(!(a.incidents as Rec[]).some(r => r.companyId === B))
  })
  it('company B cannot see company A or port-sahara records', () => {
    const b = scopeDataToCompany(twoTenantStore(), B)
    assert.deepEqual((b.staff as Rec[]).map(r => r.id), ['b1'])
    assert.deepEqual((b.incidents as Rec[]).map(r => r.id), ['i-b'])
  })
  it('port-sahara sees untagged + own, not company A/B', () => {
    const p = scopeDataToCompany(twoTenantStore(), 'port-sahara')
    assert.deepEqual((p.staff as Rec[]).map(r => r.id).sort(), ['p1'])
    assert.ok(!p.staff || !(p.staff as Rec[]).some(r => r.companyId === A))
  })
  it('same email in two companies is not cross-matched', () => {
    const rows = scopeRowsToCompany((twoTenantStore().staff as Rec[]), A)
    assert.deepEqual(rows.map(r => r.id), ['a1'])
  })
})

describe('tenant isolation — writes', () => {
  it('mergeRowsInCompany never clobbers another company', () => {
    const prev = (twoTenantStore().incidents as Rec[])
    const out = mergeRowsInCompany(prev, [{ id: 'i-a', title: 'A2' } as Rec], A, true)
    assert.equal(out.find(r => r.id === 'i-a')!.title, 'A2')
    assert.ok(out.some(r => r.id === 'i-b' && r.companyId === B))
    assert.equal(out.find(r => r.id === 'i-a')!.companyId, A)
  })
  it('dropMissing only removes in-company; other tenants preserved', () => {
    const out = mergeRowsInCompany((twoTenantStore().incidents as Rec[]), [], A, true)
    assert.ok(!out.some(r => r.id === 'i-a'))
    assert.ok(out.some(r => r.id === 'i-b'))
  })
  it('client cannot inject another company id', () => {
    const tagged = tagIncomingWithCompany([{ id: 'x', companyId: B } as Rec], A)
    assert.equal(tagged[0].companyId, A)
    const merged = mergeRowsInCompany([], [{ id: 'x', companyId: B } as Rec], A, true)
    assert.equal(merged[0].companyId, A)
    assert.ok(!merged.some(r => companyIdOf(r) === B))
  })
})

describe('company_users + platform_admins', () => {
  it('finds company user by email scoped to company; no cross-tenant', () => {
    const d = twoTenantStore()
    // 'shared@x.test' exists in staff not users; use real user emails
    const a = findCompanyUser(d, 'admin@a.test', A)
    assert.ok(a); assert.equal(a!.companyId, A)
    assert.equal(findCompanyUser(d, 'admin@a.test', B), null) // cannot match company-A user from company-B scope
    assert.equal(findCompanyUser(d, 'admin@b.test', A), null)
  })
  it('reads canonical company_users + legacy users alias', () => {
    const d = twoTenantStore()
    assert.ok(companyUsersView(d).some(u => u.email === 'admin@a.test'))
    assert.ok(companyUsersView(d).some(u => u.email === 'admin@b.test'))
    assert.equal(listCompanyUsers(d, B).length, 1)
    assert.equal(listCompanyUsers(d, A).length, 1)
  })
  it('same email across companies requires company scope; no silent pick', () => {
    const d = { users: [{ id: '1', email: 'x@x', companyId: A } as Rec, { id: '2', email: 'x@x', companyId: B } as Rec] } as unknown as Data
    assert.equal(findCompanyUser(d, 'x@x'), null) // ambiguous without scope
    assert.equal(findCompanyUser(d, 'x@x', A)!.id, '1')
    assert.equal(findCompanyUser(d, 'x@x', B)!.id, '2')
  })
  it('active company user check', () => {
    assert.ok(isActiveCompanyUser({ id: '1' } as Rec))
    assert.ok(isActiveCompanyUser({ id: '1', status: 'Active' } as Rec))
    assert.ok(!isActiveCompanyUser({ id: '1', status: 'Suspended' } as Rec))
    assert.ok(!isActiveCompanyUser(null))
  })
  it('syncs users + company_users alias per company without touching others', () => {
    const d = twoTenantStore()
    ;(d as unknown as { company_users: Rec[] }).company_users.push({ id: 'u-a2', email: 'x@a', companyId: A } as Rec)
    syncCompanyUsersAlias(d, A)
    const cu = (d as unknown as { company_users: Rec[] }).company_users
    assert.ok(cu.some(u => u.id === 'u-a'))
    assert.ok(cu.some(u => u.id === 'u-a2'))
    assert.ok(cu.some(u => u.id === 'u-b')) // other company kept
    const users = (d as { users: Rec[] }).users
    assert.ok(users.some(u => u.id === 'u-a'))
    assert.ok(!users.some(u => u.id === 'u-b')) // users alias scoped
  })
  it('platform admins are separate from company admins', () => {
    const d = twoTenantStore()
    assert.ok(isPlatformAdmin(d, 'owner@x.test'))
    assert.ok(!isPlatformAdmin(d, 'admin@a.test'))
    assert.ok(!isPlatformAdmin(d, 'nobody@x.test'))
    // platform admin need not be a company user
    assert.equal(findCompanyUser(d, 'owner@x.test', A), null)
  })
})
