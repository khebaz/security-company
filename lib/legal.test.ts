import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { LEGAL_DOCS, LEGAL_VERSION, NO_SOURCE_CODE, legalDoc, hasAccepted, recordAcceptance, pendingLegalAcceptance, legalReady, sourceExposureProtected, LEGAL_NOTICE } from './legal.ts'
import type { Data } from './seed.ts'

function emptyData(): Data { return {} as unknown as Data }

describe('legal docs (draft placeholders; not legal advice)', () => {
  it('covers all required items + no-source + retention + tax', () => {
    const ids = LEGAL_DOCS.map(d => d.id)
    for (const req of ['subscription-terms', 'privacy', 'refund', 'renewal', 'tax', 'retention', 'no-source']) assert.ok(ids.includes(req as never), req)
    assert.ok(LEGAL_DOCS.every(d => d.status === 'draft'))
    assert.ok(LEGAL_DOCS.every(d => d.notLegalAdvice === true))
    assert.ok(LEGAL_DOCS.every(d => d.requiresAcceptance))
    assert.equal(legalDoc('nope'), null)
    assert.ok(NO_SOURCE_CODE.toLowerCase().includes('source'))
    assert.ok(NO_SOURCE_CODE.toLowerCase().includes('server'))
    assert.ok(!NO_SOURCE_CODE.toLowerCase().includes('we will give you source'))
    assert.match(LEGAL_NOTICE, /not legal advice/i)
    assert.equal(sourceExposureProtected, true)
    assert.equal(LEGAL_VERSION, '0.1.0-draft')
  })
  it('no-source + retention + refund + renewal + tax bodies are placeholders', () => {
    assert.match(legalDoc('no-source')!.body, /source-code/i)
    assert.match(legalDoc('retention')!.body, /never auto-deletes/i)
    assert.match(legalDoc('refund')!.body, /chargeback|refund/i)
    assert.match(legalDoc('renewal')!.body, /grace/i)
    assert.match(legalDoc('tax')!.body, /vat|gst|tax/i)
  })
})

describe('append-only acceptance tracking + activation gate', () => {
  it('records acceptance scoped to company + user + doc + version; append-only', () => {
    const data = emptyData()
    const before = pendingLegalAcceptance(data, 'company-a', 'u1', 'a@x')
    assert.ok(before.length >= 7)
    assert.ok(!legalReady(data, 'company-a', 'u1', 'a@x'))
    recordAcceptance(data, { id: '1', companyId: 'company-a', userId: 'u1', email: 'a@x', doc: 'subscription-terms' })
    assert.ok(hasAccepted(data, 'subscription-terms', 'company-a', { userId: 'u1' }))
    assert.ok(!hasAccepted(data, 'subscription-terms', 'company-b', { userId: 'u1' })) // tenant isolation
    assert.ok(!hasAccepted(data, 'privacy', 'company-a', { userId: 'u1' }))
    const list = (data as unknown as { legal_acceptances: unknown[] }).legal_acceptances
    assert.equal(list.length, 1) // append-only; nothing removed
  })
  it('all required docs must be accepted', () => {
    const data = emptyData()
    for (const d of LEGAL_DOCS) recordAcceptance(data, { id: `x-${d.id}`, companyId: 'company-a', userId: 'u1', email: 'a@x', doc: d.id })
    assert.ok(legalReady(data, 'company-a', 'u1', 'a@x'))
    assert.equal(pendingLegalAcceptance(data, 'company-a', 'u1').length, 0)
  })
  it('wrong version not accepted', () => {
    const data = emptyData()
    recordAcceptance(data, { id: '1', companyId: 'company-a', doc: 'privacy', version: '0.0.0' })
    assert.ok(!hasAccepted(data, 'privacy', 'company-a')) // current version required
  })
})
