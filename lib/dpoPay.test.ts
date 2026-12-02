import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DPO_PAY_NAME, DPO_RESULT_PAID, DPO_OK_XML, escapeXml, xmlTag, xmlValue, buildCreateTokenXml, buildVerifyTokenXml, dpoResultToStatus, parsePushPayments, dpoPayConfig, dpoPayProvider } from './dpoPay.ts'

describe('DPO Pay XML (minimal, no dependency)', () => {
  it('escapes XML', () => {
    assert.equal(escapeXml(`a<b>&"'`), 'a&lt;b&gt;&amp;&quot;&apos;')
    assert.equal(xmlTag('CompanyToken', 'x&y'), '<CompanyToken>x&amp;y</CompanyToken>')
    assert.equal(xmlTag('X', null), '')
  })
  it('reads first tag; unescapes', () => {
    assert.equal(xmlValue('<API3G><Result>000</Result><TransToken>T</TransToken></API3G>', 'Result'), '000')
    assert.equal(xmlValue('<API3G><Result>000</Result></API3G>', 'Nope'), null)
    assert.equal(xmlValue('<X a="1">v</X>', 'X'), 'v')
    assert.equal(xmlValue('<TransactionAmount>950.00</TransactionAmount>', 'TransactionAmount'), '950.00')
    assert.equal(xmlValue('<a>&lt;x&gt;&amp;</a>', 'a'), '<x>&')
  })
  it('buildCreateTokenXml', () => {
    const cfg = dpoPayConfig({} as NodeJS.ProcessEnv)
    const xml = buildCreateTokenXml({ ...cfg, companyToken: 'CT' }, { subscriptionId: 'sub-1', companyId: 'company-a', amountMinor: 2900, currency: 'USD', successUrl: 'https://app/x', webhookUrl: 'https://app/cb', metadata: {} })
    assert.ok(xml.includes('<CompanyToken>CT</CompanyToken>'))
    assert.ok(xml.includes('<Request>createToken</Request>'))
    assert.ok(xml.includes('<PaymentAmount>29.00</PaymentAmount>'))
    assert.ok(xml.includes('<PaymentCurrency>USD</PaymentCurrency>'))
    assert.ok(xml.includes('<CompanyRef>sub-1</CompanyRef>'))
    assert.ok(xml.includes('<RedirectURL>https://app/x</RedirectURL>'))
    assert.ok(xml.includes('<BackURL>https://app/cb</BackURL>'))
    assert.ok(xml.includes('<CompanyRefUnique>0</CompanyRefUnique>'))
    assert.ok(xml.includes('<ServiceType>3854</ServiceType>'))
  })
  it('buildVerifyTokenXml', () => {
    const cfg = { ...dpoPayConfig({} as NodeJS.ProcessEnv), companyToken: 'CT' }
    const xml = buildVerifyTokenXml(cfg, { transactionToken: 'T', verifyTransaction: true })
    assert.ok(xml.includes('<Request>verifyToken</Request>')); assert.ok(xml.includes('<CompanyToken>CT</CompanyToken>'))
    assert.ok(xml.includes('<TransactionToken>T</TransactionToken>')); assert.ok(xml.includes('<VerifyTransaction>1</VerifyTransaction>'))
    assert.ok(buildVerifyTokenXml(cfg, { companyRef: 'R', verifyTransaction: false }).includes('<VerifyTransaction>0</VerifyTransaction>'))
  })
})

describe('DPO result codes', () => {
  it('000 paid; 001 authorized; 002 over/underpaid NOT silently paid; 900/901/902/903/904; 904 cancelled', () => {
    assert.equal(dpoResultToStatus(DPO_RESULT_PAID), 'succeeded')
    assert.equal(dpoResultToStatus('000'), 'succeeded')
    assert.equal(dpoResultToStatus('001'), 'succeeded')
    assert.equal(dpoResultToStatus('002'), 'failed') // not silently paid; amount match required
    assert.equal(dpoResultToStatus('900'), 'pending')
    assert.equal(dpoResultToStatus('901'), 'failed')
    assert.equal(dpoResultToStatus('902'), 'failed')
    assert.equal(dpoResultToStatus('903'), 'failed')
    assert.equal(dpoResultToStatus('904'), 'cancelled')
    assert.equal(dpoResultToStatus('xyz'), 'pending')
  })
  it('OK XML shape', () => { assert.ok(DPO_OK_XML.includes('<Response>OK</Response>')); assert.ok(DPO_OK_XML.includes('API3G')) })
})

describe('parsePushPayments', () => {
  const xml = `<?xml version="1.0" encoding="utf-8"?><API3G><Result>000</Result><ResultExplanation>Transaction paid</ResultExplanation><TransactionToken>T</TransactionToken><TransactionRef>A123</TransactionRef><CompanyRef>SUB-1</CompanyRef><CustomerName>John Doe</CustomerName><TransactionCurrency>USD</TransactionCurrency><TransactionAmount>950.00</TransactionAmount><FraudAlert>000</FraudAlert></API3G>`
  it('extracts canonical event; NOT paid-activation; amount minor', () => {
    const e = parsePushPayments(xml)!
    assert.equal(e.result, '000'); assert.equal(e.transactionToken, 'T'); assert.equal(e.transactionRef, 'A123'); assert.equal(e.companyRef, 'SUB-1')
    assert.equal(e.currency, 'USD'); assert.equal(e.amountMinor, 95000); assert.equal(e.status, 'succeeded'); assert.equal(e.transactionId, 'T')
  })
  it('null on non-API3G', () => { assert.equal(parsePushPayments('nope'), null); assert.equal(parsePushPayments(''), null) })
})

describe('dpoPayConfig', () => {
  it('defaults v6 https base; no invented CompanyToken; sandbox; currency; provider name', () => {
    const c = dpoPayConfig({} as NodeJS.ProcessEnv)
    assert.equal(c.name, DPO_PAY_NAME); assert.equal(c.name, 'dpo-pay')
    assert.equal(c.baseUrl, 'https://secure.3gdirectpay.com/API/v6/'); assert.equal(c.apiVersion, 'v6'); assert.equal(c.companyToken, '')
    assert.equal(c.subscriptionCurrency, 'USD'); assert.equal(c.sandbox, true)
  })
  it('reads CompanyToken via PAYMENT_SECRET_KEY; base URL; v7; NOT NEXT_PUBLIC_*', () => {
    const c = dpoPayConfig({ PAYMENT_SECRET_KEY: 'CT', PAYMENT_DPO_API_VERSION: 'v7', PAYMENT_DPO_BASE_URL: 'https://x/API/v7/', PAYMENT_PROVIDER: 'dpo-pay', PAYOUT_CURRENCY: 'BWP', NEXT_PUBLIC_PAYMENT_SECRET_KEY: 'leak' } as unknown as NodeJS.ProcessEnv)
    assert.equal(c.companyToken, 'CT'); assert.equal(c.apiVersion, 'v7'); assert.equal(c.baseUrl, 'https://x/API/v7/'); assert.equal(c.payoutCurrency, 'BWP')
    assert.ok(!JSON.stringify(c).includes('leak'))
  })
})

describe('dpoPayProvider — not implemented without CompanyToken; no real charge; no activation', () => {
  it('createCheckout notImplemented when no CompanyToken; integer minor', async () => {
    const p = dpoPayProvider(dpoPayConfig({} as NodeJS.ProcessEnv))
    assert.equal(p.name, 'dpo-pay')
    const r = await p.createCheckout({ subscriptionId: 's', companyId: 'c', amountMinor: 2900, currency: 'USD' })
    assert.equal(r.status, 'not_implemented')
    const bad = await p.createCheckout({ subscriptionId: 's', companyId: 'c', amountMinor: 1.5, currency: 'USD' })
    assert.equal(bad.status, 'not_implemented')
  })
  it('verifyWebhook null when no CompanyToken; retrieveTransaction null; refund notImplemented', async () => {
    const p = dpoPayProvider(dpoPayConfig({} as NodeJS.ProcessEnv))
    assert.equal(await p.verifyWebhook('<API3G><Result>000</Result><TransactionToken>T</TransactionToken></API3G>', {}), null)
    assert.equal(await p.retrieveTransaction('T'), null)
    assert.equal((await p.refund('T')).status, 'not_implemented')
  })
})
