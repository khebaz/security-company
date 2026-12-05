import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  DEFAULT_PAYPAL_PUBLIC_CLIENT_ID,
  PAYPAL_HOSTED_BUTTON_PRICES_MINOR,
  PAYPAL_NAME,
  capturePayPalOrder,
  createPayPalOrder,
  minorToPaypalAmount,
  payPalConfig,
  paypalAmountToMinor,
  paypalHostedButtonForAmountMinor,
  paypalHostedButtonForPlan,
  paypalOrderToEvent,
  paypalPlanForHostedButton,
  paypalProvider,
  paypalResourceToEvent,
  paypalWebhookStatus,
  parsePayPalWebhook,
  verifyPayPalWebhook,
} from './paypal.ts'
import { SUBSCRIPTION_PLANS } from './subscription.ts'

type Call = { url: string; init?: RequestInit }

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function mockFetch(handler: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = []
  const fn = async (url: string, init?: RequestInit): Promise<Response> => {
    const call = { url, init }
    calls.push(call)
    return handler(call)
  }
  return { fn, calls }
}

const TOKEN = { access_token: 'tok_test', token_type: 'Bearer', expires_in: 3600 }

function orderBody(over: Record<string, unknown> = {}) {
  return {
    id: 'ORDER-1',
    status: 'COMPLETED',
    purchase_units: [
      {
        custom_id: 'sub-1',
        reference_id: 'sub-1',
        amount: { currency_code: 'USD', value: '29.00' },
        payments: { captures: [{ id: 'CAP-1', status: 'COMPLETED', amount: { currency_code: 'USD', value: '29.00' } }] },
      },
    ],
    links: [{ href: 'https://paypal.test/approve', rel: 'payer-action' }],
    ...over,
  }
}

describe('PayPal hosted buttons (confirmed owner mapping)', () => {
  it('maps each plan to the correct button, including lifetime $1,000', () => {
    assert.equal(paypalHostedButtonForPlan('3months'), '8XQXCWEJUY2L2')
    assert.equal(paypalHostedButtonForPlan('6months'), '6LA7N4L2N83CY')
    assert.equal(paypalHostedButtonForPlan('12months'), '8FW4QJVRK838E')
    assert.equal(paypalHostedButtonForPlan('24months'), 'DHAX4UAWBA3ZE')
    assert.equal(paypalHostedButtonForPlan('lifetime'), 'FRVTDV5QRWTJY')
    assert.equal(paypalHostedButtonForPlan('nope'), null)
  })
  it('reverse maps and amount maps are unique + consistent with plans', () => {
    assert.equal(paypalPlanForHostedButton('FRVTDV5QRWTJY'), 'lifetime')
    assert.equal(paypalPlanForHostedButton('unknown'), null)
    assert.deepEqual(paypalHostedButtonForAmountMinor(100000), { planId: 'lifetime', buttonId: 'FRVTDV5QRWTJY' })
    assert.deepEqual(paypalHostedButtonForAmountMinor(10500), { planId: '3months', buttonId: '8XQXCWEJUY2L2' })
    assert.deepEqual(paypalHostedButtonForAmountMinor(42000), { planId: '12months', buttonId: '8FW4QJVRK838E' })
    assert.equal(paypalHostedButtonForAmountMinor(1234), null)
    for (const plan of SUBSCRIPTION_PLANS) {
      assert.equal(PAYPAL_HOSTED_BUTTON_PRICES_MINOR[plan.id], plan.amountMinor)
    }
  })
})

describe('PayPal money conversion (integer minor units, no floats)', () => {
  it('parses decimal strings safely', () => {
    assert.equal(paypalAmountToMinor('29.00'), 2900)
    assert.equal(paypalAmountToMinor('500'), 50000)
    assert.equal(paypalAmountToMinor('0.01'), 1)
    assert.equal(paypalAmountToMinor('199.99'), 19999)
    assert.equal(paypalAmountToMinor('1.999'), null)
    assert.equal(paypalAmountToMinor('-1'), null)
    assert.equal(paypalAmountToMinor(''), null)
    assert.equal(paypalAmountToMinor(null), null)
    assert.equal(paypalAmountToMinor('29.005'), null)
  })
  it('formats minor units', () => {
    assert.equal(minorToPaypalAmount(2900), '29.00')
    assert.equal(minorToPaypalAmount(50000), '500.00')
    assert.equal(minorToPaypalAmount(1), '0.01')
    assert.throws(() => minorToPaypalAmount(1.5))
    assert.throws(() => minorToPaypalAmount(-1))
  })
})

describe('PayPal config (public client id; secret server-only; sandbox)', () => {
  it('defaults to hosted_button mode with no secret', () => {
    const c = payPalConfig({} as NodeJS.ProcessEnv)
    assert.equal(c.name, PAYPAL_NAME)
    assert.equal(c.clientId, DEFAULT_PAYPAL_PUBLIC_CLIENT_ID)
    assert.equal(c.clientSecret, '')
    assert.equal(c.mode, 'hosted_button')
    assert.equal(c.sandbox, true)
    assert.equal(c.apiBase, 'https://api-m.sandbox.paypal.com')
  })
  it('live + REST when secret set; never reads NEXT_PUBLIC_* secrets', () => {
    const c = payPalConfig({
      PAYMENT_SANDBOX: 'false',
      PAYPAL_CLIENT_SECRET: 'server-secret',
      PAYPAL_CLIENT_ID: 'client-x',
      APP_URL: 'https://app.test',
    } as unknown as NodeJS.ProcessEnv)
    assert.equal(c.mode, 'rest')
    assert.equal(c.sandbox, false)
    assert.equal(c.apiBase, 'https://api-m.paypal.com')
    assert.equal(c.returnUrl, 'https://app.test/api/payments/paypal/return')
    const leak = payPalConfig({ NEXT_PUBLIC_PAYPAL_CLIENT_SECRET: 'leak' } as unknown as NodeJS.ProcessEnv)
    assert.equal(leak.clientSecret, '')
    assert.equal(leak.mode, 'hosted_button')
  })
})

describe('PayPal Orders v2 (server-created order; exact amount + custom_id)', () => {
  it('creates an order with the exact price and subscription reference', async () => {
    const mock = mockFetch(call => {
      if (call.url.endsWith('/v1/oauth2/token')) return json(TOKEN)
      if (call.url.endsWith('/v2/checkout/orders')) return json(orderBody({ status: 'CREATED' }), 201)
      return json({}, 404)
    })
    const cfg = payPalConfig({ PAYPAL_CLIENT_SECRET: 's', PAYPAL_CLIENT_ID: 'c' } as unknown as NodeJS.ProcessEnv)
    const r = await createPayPalOrder(cfg, {
      subscriptionId: 'sub-1',
      companyId: 'company-a',
      amountMinor: 50000,
      currency: 'USD',
    }, mock.fn)
    assert.equal(r.orderId, 'ORDER-1')
    assert.equal(r.approveUrl, 'https://paypal.test/approve')
    const orderCall = mock.calls.find(c => c.url.endsWith('/v2/checkout/orders'))
    assert.ok(orderCall)
    const body = JSON.parse(String(orderCall!.init?.body)) as {
      intent: string
      purchase_units: Array<{ custom_id: string; amount: { value: string; currency_code: string } }>
    }
    assert.equal(body.intent, 'CAPTURE')
    assert.equal(body.purchase_units[0].custom_id, 'sub-1')
    assert.equal(body.purchase_units[0].amount.value, '500.00')
    assert.equal(body.purchase_units[0].amount.currency_code, 'USD')
    const headers = orderCall!.init?.headers as Record<string, string>
    assert.equal(headers['PayPal-Request-Id'], 'checkout-sub-1')
  })

  it('capture returns the order; already-captured 422 falls back to GET', async () => {
    const mock = mockFetch(call => {
      if (call.url.endsWith('/v1/oauth2/token')) return json(TOKEN)
      if (call.url.endsWith('/capture')) return json({ name: 'ORDER_ALREADY_CAPTURED' }, 422)
      if (call.url.endsWith('/v2/checkout/orders/ORDER-1')) return json(orderBody())
      return json({}, 404)
    })
    const cfg = payPalConfig({ PAYPAL_CLIENT_SECRET: 's' } as unknown as NodeJS.ProcessEnv)
    const order = await capturePayPalOrder(cfg, 'ORDER-1', mock.fn)
    assert.equal(order.status, 'COMPLETED')
  })
})

describe('PayPal webhook verification (API, not HMAC)', () => {
  const body = JSON.stringify({
    id: 'WH-1',
    event_type: 'PAYMENT.CAPTURE.COMPLETED',
    resource: {
      id: 'CAP-1',
      amount: { value: '29.00', currency_code: 'USD' },
      custom_id: 'sub-1',
      supplementary_data: { related_ids: { order_id: 'ORDER-1' } },
    },
  })
  const headers = {
    'paypal-transmission-id': 't1',
    'paypal-transmission-time': '2026-01-01T00:00:00Z',
    'paypal-transmission-sig': 'sig',
    'paypal-cert-url': 'https://paypal.test/cert',
    'paypal-auth-algo': 'SHA256withRSA',
  }

  it('returns true only when verification_status=SUCCESS', async () => {
    const mock = mockFetch(call => {
      if (call.url.endsWith('/v1/oauth2/token')) return json(TOKEN)
      if (call.url.endsWith('/verify-webhook-signature')) return json({ verification_status: 'SUCCESS' })
      return json({}, 404)
    })
    const cfg = payPalConfig({ PAYPAL_CLIENT_SECRET: 's', PAYPAL_WEBHOOK_ID: 'WH' } as unknown as NodeJS.ProcessEnv)
    assert.equal(await verifyPayPalWebhook(cfg, headers, body, mock.fn), true)
    const verifyCall = mock.calls.find(c => c.url.endsWith('/verify-webhook-signature'))
    const sent = JSON.parse(String(verifyCall!.init?.body)) as { webhook_id: string; webhook_event: { id: string } }
    assert.equal(sent.webhook_id, 'WH')
    assert.equal(sent.webhook_event.id, 'WH-1')

    const fail = mockFetch(call => {
      if (call.url.endsWith('/v1/oauth2/token')) return json(TOKEN)
      return json({ verification_status: 'FAILURE' })
    })
    assert.equal(await verifyPayPalWebhook(cfg, headers, body, fail.fn), false)
  })

  it('rejects missing headers or body without calling PayPal', async () => {
    const mock = mockFetch(() => json(TOKEN))
    const cfg = payPalConfig({ PAYPAL_CLIENT_SECRET: 's', PAYPAL_WEBHOOK_ID: 'WH' } as unknown as NodeJS.ProcessEnv)
    assert.equal(await verifyPayPalWebhook(cfg, {}, body, mock.fn), false)
    assert.equal(await verifyPayPalWebhook(cfg, headers, 'not json', mock.fn), false)
    assert.equal(mock.calls.length, 0)
  })
})

describe('PayPal canonical events', () => {
  it('maps capture completed / failed / refunded; ignores unknown', () => {
    assert.equal(paypalWebhookStatus('PAYMENT.CAPTURE.COMPLETED'), 'succeeded')
    assert.equal(paypalWebhookStatus('PAYMENT.CAPTURE.DENIED'), 'failed')
    assert.equal(paypalWebhookStatus('PAYMENT.CAPTURE.REFUNDED'), 'refunded')
    assert.equal(paypalWebhookStatus('BILLING.SUBSCRIPTION.CREATED'), null)
  })
  it('extracts amount, order id, capture id, custom id', () => {
    const e = paypalResourceToEvent({
      id: 'WH-1',
      event_type: 'PAYMENT.CAPTURE.COMPLETED',
      resource: {
        id: 'CAP-1',
        custom_id: 'sub-1',
        amount: { value: '99.00', currency_code: 'USD' },
        supplementary_data: { related_ids: { order_id: 'ORDER-1' } },
      },
    })!
    assert.equal(e.amountMinor, 9900)
    assert.equal(e.currency, 'USD')
    assert.equal(e.status, 'succeeded')
    assert.equal(e.orderId, 'ORDER-1')
    assert.equal(e.captureId, 'CAP-1')
    assert.equal(e.subscriptionId, 'sub-1')
  })
  it('order -> event; malformed webhook -> null', () => {
    const e = paypalOrderToEvent(orderBody() as never, 'WH-2')!
    assert.equal(e.status, 'succeeded')
    assert.equal(e.amountMinor, 2900)
    assert.equal(e.subscriptionId, 'sub-1')
    assert.equal(e.captureId, 'CAP-1')
    assert.equal(parsePayPalWebhook('nope'), null)
    assert.equal(parsePayPalWebhook('{"id":"x"}')?.id, 'x')
  })
})

describe('paypalProvider', () => {
  it('REST mode returns the approval URL with autoActivation', async () => {
    const mock = mockFetch(call => {
      if (call.url.endsWith('/v1/oauth2/token')) return json(TOKEN)
      if (call.url.endsWith('/v2/checkout/orders')) return json(orderBody({ status: 'CREATED' }), 201)
      return json({}, 404)
    })
    const cfg = payPalConfig({ PAYPAL_CLIENT_SECRET: 's' } as unknown as NodeJS.ProcessEnv)
    const p = paypalProvider(cfg, mock.fn)
    const r = await p.createCheckout({ subscriptionId: 'sub-1', companyId: 'c', amountMinor: 2900, currency: 'USD' })
    assert.equal(r.status, 'ok')
    if (r.status === 'ok') {
      assert.equal(r.mode, 'rest_order')
      assert.equal(r.autoActivation, true)
      assert.equal(r.checkoutSessionId, 'ORDER-1')
    }
  })

  it('hosted fallback returns the fixed-price button and never claims auto activation', async () => {
    const cfg = payPalConfig({} as NodeJS.ProcessEnv)
    const p = paypalProvider(cfg)
    const r = await p.createCheckout({ subscriptionId: 'sub-1', companyId: 'c', amountMinor: 10500, currency: 'USD' })
    assert.equal(r.status, 'ok')
    if (r.status === 'ok') {
      assert.equal(r.mode, 'hosted_button')
      assert.equal(r.hostedButtonId, '8XQXCWEJUY2L2')
      assert.equal(r.autoActivation, false)
    }
    const bad = await p.createCheckout({ subscriptionId: 'sub-1', companyId: 'c', amountMinor: 1234, currency: 'USD' })
    assert.equal(bad.status, 'not_implemented')
  })

  it('webhook returns null without REST credentials; retrieve/refund not available', async () => {
    const p = paypalProvider(payPalConfig({} as NodeJS.ProcessEnv))
    assert.equal(await p.verifyWebhook('{}', {}), null)
    assert.equal(await p.retrieveTransaction('ORDER-1'), null)
    assert.equal((await p.refund('CAP-1')).status, 'not_implemented')
  })
})
