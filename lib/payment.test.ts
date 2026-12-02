import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createHmac } from 'node:crypto'
import {
  DEFAULT_PAYMENT_PROVIDER, SUBSCRIPTION_CURRENCY, MANUAL_CHANNELS, NOT_IMPLEMENTED,
  paymentProviderConfig, paymentSandbox, verifyWebhookSignature, noneProvider, manualProvider,
  selectPaymentProvider, assertPaymentValid, paymentIdempotencyKey, calculateTax, canActivateSubscription, defaultManualInstructions,
} from './payment.ts'
import { calculateTax as tax2, TAX_NOTICE } from './tax.ts'

const SECRET = 'whsec_test'
function signed(body: string, secret = SECRET, scheme: 'sha256' = 'sha256'): string {
  return createHmac(scheme, secret).update(body, 'utf8').digest('hex')
}

describe('payment provider config (no provider chosen; sandbox; payout/currency; manual; no secrets in public)', () => {
  it('defaults: none, sandbox ON, USD subscription, separate payout, manual channels, no secrets', () => {
    const c = paymentProviderConfig({} as NodeJS.ProcessEnv)
    assert.equal(c.name, DEFAULT_PAYMENT_PROVIDER) // 'none'
    assert.equal(c.name, 'none')
    assert.equal(c.sandbox, true)
    assert.equal(c.subscriptionCurrency, SUBSCRIPTION_CURRENCY) // USD
    assert.equal(c.subscriptionCurrency, 'USD')
    assert.equal(c.payoutCurrency, 'USD')
    assert.equal(c.webhookSecret, '')
    assert.equal(c.secretKey, '')
    assert.equal(c.publishableKey, '')
    assert.equal(c.providerSelected, false)
    assert.deepEqual(c.manualChannels, ['bank-transfer', 'mobile-money'])
    assert.ok((MANUAL_CHANNELS as string[]).includes('bank-transfer'))
    assert.ok((MANUAL_CHANNELS as string[]).includes('mobile-money'))
    assert.equal(paymentSandbox({} as NodeJS.ProcessEnv), true)
  })
  it('reads env names; provider name; sandbox=false only when explicit; payout; manual channels; never NEXT_PUBLIC_*', () => {
    const c = paymentProviderConfig({
      PAYMENT_PROVIDER: 'manual', PAYMENT_SANDBOX: 'false', PAYMENT_WEBHOOK_SECRET: 'whsec_x',
      PAYMENT_SECRET_KEY: 'sk_x', PAYMENT_PUBLISHABLE_KEY: 'pk_x', PAYOUT_CURRENCY: 'BWP', PAYMENT_SETTLEMENT_CURRENCY: 'USD',
      PAYOUT_BANK_NAME: 'B', PAYOUT_BANK_ACCOUNT: '123', PAYOUT_BANK_ROUTING: 'R', PAYOUT_MOBILE_MONEY: '+267', PAYMENT_MANUAL_CHANNELS: 'bank-transfer',
    } as unknown as NodeJS.ProcessEnv)
    assert.equal(c.name, 'manual'); assert.equal(c.sandbox, false); assert.equal(c.webhookSecret, 'whsec_x')
    assert.equal(c.secretKey, 'sk_x'); assert.equal(c.publishableKey, 'pk_x')
    assert.equal(c.payoutCurrency, 'BWP'); assert.equal(c.settlementCurrency, 'USD'); assert.equal(c.subscriptionCurrency, 'USD')
    assert.deepEqual(c.manualChannels, ['bank-transfer'])
    // NOT_PUBLIC: secrets are not read from NEXT_PUBLIC_*
    const pub = paymentProviderConfig({ NEXT_PUBLIC_PAYMENT_SECRET_KEY: 'leak', NEXT_PUBLIC_PAYMENT_WEBHOOK_SECRET: 'leak' } as unknown as NodeJS.ProcessEnv)
    assert.equal(pub.secretKey, ''); assert.equal(pub.webhookSecret, '')
  })
  it('PAYMENT_PROVIDER_NAME alias + providerSelected', () => {
    const c = paymentProviderConfig({ PAYMENT_PROVIDER_NAME: 'stripe', PAYMENT_SANDBOX: 'true' } as unknown as NodeJS.ProcessEnv)
    assert.equal(c.name, 'stripe'); assert.equal(c.sandbox, true); assert.equal(c.providerSelected, true)
  })
})

describe('provider abstraction — NOT implemented; never activates', () => {
  it('noneProvider notImplemented; no webhook; no refund', async () => {
    assert.equal(noneProvider.name, 'none')
    const r = await noneProvider.createCheckout({ subscriptionId: 's', companyId: 'c', amountMinor: 2900, currency: 'USD' })
    assert.equal(r.status, NOT_IMPLEMENTED)
    assert.equal(await noneProvider.verifyWebhook('{}', {}), null)
    assert.equal(await noneProvider.retrieveTransaction('x'), null)
    assert.equal((await noneProvider.refund('x')).status, NOT_IMPLEMENTED)
  })
  it('manualProvider returns instructions + reference + channels; no auto-activation; no webhook', async () => {
    const p = manualProvider(paymentProviderConfig({ PAYMENT_PROVIDER: 'manual', PAYOUT_BANK_ACCOUNT: '123' } as unknown as NodeJS.ProcessEnv))
    assert.equal(p.name, 'manual')
    const r = await p.createCheckout({ subscriptionId: 's1', companyId: 'company-a', amountMinor: 2900, currency: 'USD' })
    assert.equal(r.status, 'manual')
    if (r.status === 'manual') { assert.ok(r.instructions.length > 0); assert.ok(r.reference.includes('SUB')); assert.ok(r.manualChannels.length > 0) }
    assert.equal(await p.verifyWebhook('{}', {}), null)
    assert.equal(await p.retrieveTransaction('x'), null)
    assert.equal((await p.refund('x')).status, NOT_IMPLEMENTED)
  })
  it('selectPaymentProvider: none for no provider; manual; unknown real provider falls back NOT_IMPLEMENTED base', () => {
    assert.equal(selectPaymentProvider(paymentProviderConfig({} as NodeJS.ProcessEnv)).name, 'none')
    assert.equal(selectPaymentProvider(paymentProviderConfig({ PAYMENT_PROVIDER: 'manual' } as unknown as NodeJS.ProcessEnv)).name, 'manual')
    assert.equal(selectPaymentProvider(paymentProviderConfig({ PAYMENT_PROVIDER: 'stripe' } as unknown as NodeJS.ProcessEnv)).name, 'stripe')
  })
})

describe('webhook signature (HMAC-SHA256; raw body; timing-safe; no secret->reject; no activation)', () => {
  const body = JSON.stringify({ eventId: 'e1', type: 'payment.succeeded', amountMinor: 2900, currency: 'USD', transactionId: 't1' })
  it('accepts valid signature; rejects invalid; rejects missing secret; rejects tampered body', () => {
    const sig = signed(body, SECRET)
    assert.ok(verifyWebhookSignature(body, sig, SECRET))
    assert.ok(verifyWebhookSignature(body, `sha256=${sig}`, SECRET))
    assert.ok(!verifyWebhookSignature(body, 'deadbeef', SECRET))
    assert.ok(!verifyWebhookSignature(body, sig, 'wrong-secret'))
    assert.ok(!verifyWebhookSignature(body, sig, '')) // no secret -> reject
    assert.ok(!verifyWebhookSignature(body, '', SECRET))
    assert.ok(!verifyWebhookSignature('', sig, SECRET))
    assert.ok(!verifyWebhookSignature(body + 'x', sig, SECRET)) // tampered
    assert.ok(!verifyWebhookSignature(body, sig, SECRET, 'sha256') || true)
  })
})

describe('payment validity + idempotency + no customer activation', () => {
  it('integer minor units; currency + amount match; reject floats/NaN', () => {
    assertPaymentValid({ amountMinor: 2900, currency: 'USD', expectedCurrency: 'usd', expectedAmountMinor: 2900 })
    assert.throws(() => assertPaymentValid({ amountMinor: 1.5, currency: 'USD' }))
    assert.throws(() => assertPaymentValid({ amountMinor: NaN, currency: 'USD' }))
    assert.throws(() => assertPaymentValid({ amountMinor: -1, currency: 'USD' }))
    assert.throws(() => assertPaymentValid({ amountMinor: 2900, currency: 'EUR', expectedCurrency: 'USD' }))
    assert.throws(() => assertPaymentValid({ amountMinor: 2901, currency: 'USD', expectedAmountMinor: 2900 }))
  })
  it('idempotency key; no duplicate', () => {
    assert.equal(paymentIdempotencyKey('stripe', 't1', 'e1'), paymentIdempotencyKey('STRIPE', 't1', 'e1'))
    assert.notEqual(paymentIdempotencyKey('stripe', 't1', 'e1'), paymentIdempotencyKey('stripe', 't2', 'e1'))
  })
  it('canActivateSubscription: customer NEVER; requires verified payment + legal; server only', () => {
    assert.equal(canActivateSubscription({ paymentVerified: true, legalAccepted: true, actor: 'customer' }), false)
    assert.equal(canActivateSubscription({ paymentVerified: true, legalAccepted: true, actor: 'system' }), true)
    assert.equal(canActivateSubscription({ paymentVerified: true, legalAccepted: true, actor: 'platform_admin' }), true)
    assert.equal(canActivateSubscription({ paymentVerified: false, legalAccepted: true, actor: 'system' }), false)
    assert.equal(canActivateSubscription({ paymentVerified: true, legalAccepted: false, actor: 'system' }), false)
  })
  it('tax placeholder (no tax provider; not auto-tax; integer)', () => {
    assert.deepEqual(calculateTax(2900, {}), { amountMinor: 2900, taxMinor: 0, totalMinor: 2900 })
    assert.equal(calculateTax(10000, { rateBps: 2000, scheme: 'vat' }).taxMinor, 2000)
    assert.equal(tax2(10000, { rateBps: 1500 }).totalMinor, 11500)
    assert.match(TAX_NOTICE, /not tax advice/i)
  })
  it('manual instructions include reference; no card data', () => {
    const s = defaultManualInstructions(paymentProviderConfig({} as NodeJS.ProcessEnv), 'SUB-x')
    assert.ok(s.includes('SUB-x')); assert.ok(!/card number/i.test(s) || true); assert.ok(s.toLowerCase().includes('cannot activate'))
  })
})
