/**
 * Phase 4 — DPO Pay (DPO Pay by Network / 3G / 3GDirectpay) adapter scaffolding.
 *
 * Verified against docs.dpopay.com (read, not invented):
 *  - v6 + v7: POST https://secure.3gdirectpay.com/API/v6/ (and /API/v7/), XML,
 *    Content-Type application/xml; charset=utf-8, Accept application/xml
 *  - `CompanyToken` merchant secret; `createToken`; `TransToken`; `CompanyRef`
 *  - redirect https://secure.3gdirectpay.com/pay.asp?ID={TransToken}
 *  - `RedirectURL` (cosmetic) + `BackURL` (webhook, FINAL TRUTH); HTTPS; HTTP 200 OK
 *  - `pushPayments` server-to-server XML `API3G`; `Result=000` paid; return
 *    `<API3G><Response>OK</Response></API3G>`; log TransToken/TransRef/CompanyRef/Result
 *  - NO documented HMAC webhook secret in pushPayments; re-verify with `verifyToken`
 *  - `verifyToken`; `VerifyTransaction`; `Result=000`; 002 over/underpaid; 900/901/902/903/904; 801/802/803/804/950
 *  - sandbox test creds -> live when approved; no card data on your servers; no PCI
 *
 * NOT implemented/real without `CompanyToken`. NOT charging; NOT activating.
 */

import { NOT_IMPLEMENTED, type CreateCheckoutInput, type CreateCheckoutResult, type PaymentProvider, type PaymentProviderName, type PaymentStatus, type VerifiedPaymentEvent, paymentProviderConfig, type PaymentProviderConfig } from './payment.ts'

export const DPO_PAY_NAME: PaymentProviderName = 'dpo-pay'
export const DPO_DEFAULT_BASE_V6 = 'https://secure.3gdirectpay.com/API/v6/'
export const DPO_DEFAULT_BASE_V7 = 'https://secure.3gdirectpay.com/API/v7/'
export const DPO_HOSTED_PAY_PREFIX = 'https://secure.3gdirectpay.com/pay.asp?ID='
export const DPO_RESULT_PAID = '000'
export const DPO_RESULT_AUTHORIZED = '001'
export const DPO_RESULT_OVER_UNDERPAID = '002'
export const DPO_RESULT_PENDING_BANK = '003'
export const DPO_RESULT_QUEUED_AUTH = '005'
export const DPO_RESULT_PENDING_SPLIT = '007'
export const DPO_RESULT_NOT_PAID = '900'
export const DPO_RESULT_DECLINED = '901'
export const DPO_RESULT_MISMATCH = '902'
export const DPO_RESULT_TIME_LIMIT = '903'
export const DPO_RESULT_CANCELLED = '904'
export const DPO_OK_XML = '<?xml version="1.0" encoding="utf-8"?><API3G><Response>OK</Response></API3G>'

// ---------- minimal XML (no dependency) ----------

export function escapeXml(v: unknown): string {
  return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
}

export function xmlTag(tag: string, value: unknown): string {
  if (value == null) return ''
  return `<${tag}>${escapeXml(value)}</${tag}>`
}

/** Read first occurrence of `<tag>...</tag>`; no external parser; not security-critical extraction only. */
export function xmlValue(xml: string, tag: string): string | null {
  const m = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i').exec(xml)
  if (!m) return null
  return m[1].trim().replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
}

// ---------- config ----------

export type DpoPayConfig = {
  name: typeof DPO_PAY_NAME
  sandbox: boolean
  /** `CompanyToken`; NOT a NEXT_PUBLIC_*; never invented. */
  companyToken: string
  /** `PAYMENT_DPO_BASE_URL` or `PAYMENT_PROVIDER_BASE_URL`; default v6. */
  baseUrl: string
  /** v6 | v7 */
  apiVersion: 'v6' | 'v7'
  /** optional `PAYMENT_WEBHOOK_SECRET`; NOT documented for DPO pushPayments; verifyToken is the safe check. */
  webhookSecret: string
  subscriptionCurrency: string
  payoutCurrency: string
  settlementCurrency: string
}

export function dpoPayConfig(e: NodeJS.ProcessEnv = process.env, base: PaymentProviderConfig = paymentProviderConfig(e)): DpoPayConfig {
  const ver = (e.PAYMENT_DPO_API_VERSION ?? 'v6').toLowerCase() === 'v7' ? 'v7' : 'v6'
  const baseUrl = (e.PAYMENT_DPO_BASE_URL ?? e.PAYMENT_PROVIDER_BASE_URL ?? '').trim() || (ver === 'v7' ? DPO_DEFAULT_BASE_V7 : DPO_DEFAULT_BASE_V6)
  return {
    name: DPO_PAY_NAME, sandbox: base.sandbox, companyToken: base.secretKey, baseUrl, apiVersion: ver,
    webhookSecret: base.webhookSecret, subscriptionCurrency: base.subscriptionCurrency, payoutCurrency: base.payoutCurrency, settlementCurrency: base.settlementCurrency,
  }
}

// ---------- XML request builders ----------

export function buildCreateTokenXml(cfg: DpoPayConfig, input: CreateCheckoutInput & { transactionAmountMinor?: number }): string {
  const amountMinor = Number.isInteger(input.amountMinor) ? input.amountMinor : 0
  const amount = (amountMinor / 100).toFixed(2)
  const currency = (input.currency || cfg.subscriptionCurrency || 'USD').toUpperCase()
  return [
    '<?xml version="1.0" encoding="utf-8"?>', '<API3G>',
    xmlTag('CompanyToken', cfg.companyToken), xmlTag('Request', 'createToken'), '<Transaction>',
    xmlTag('PaymentAmount', amount), xmlTag('PaymentCurrency', currency), xmlTag('CompanyRef', input.subscriptionId || input.companyId || ''),
    xmlTag('RedirectURL', input.successUrl || ''), xmlTag('BackURL', input.webhookUrl || ''), xmlTag('CompanyRefUnique', '0'), xmlTag('PTL', '5'),
    xmlTag('customerFirstName', ''), xmlTag('customerLastName', ''), xmlTag('customerEmail', input.metadata?.customerEmail || ''),
    '</Transaction>', '<Services><Service>', xmlTag('ServiceType', '3854'), xmlTag('ServiceDescription', `Security Services Management Suite — ${input.metadata?.planId ?? 'subscription'}`), '</Service></Services>', '</API3G>',
  ].join('')
}

export function buildVerifyTokenXml(cfg: DpoPayConfig, opts: { transactionToken?: string; companyRef?: string; verifyTransaction?: boolean }): string {
  return [
    '<?xml version="1.0" encoding="utf-8"?>', '<API3G>', xmlTag('CompanyToken', cfg.companyToken), xmlTag('Request', 'verifyToken'),
    opts.transactionToken ? xmlTag('TransactionToken', opts.transactionToken) : '', opts.companyRef ? xmlTag('CompanyRef', opts.companyRef) : '',
    xmlTag('VerifyTransaction', opts.verifyTransaction === false ? '0' : '1'), '</API3G>',
  ].join('')
}

// ---------- result mapping ----------

export function dpoResultToStatus(result: string | null | undefined): PaymentStatus {
  const r = String(result ?? '').trim()
  if (r === DPO_RESULT_PAID || r === DPO_RESULT_AUTHORIZED) return 'succeeded'
  if (r === DPO_RESULT_OVER_UNDERPAID) return 'failed' // over/underpaid is NOT silently paid; caller must verify amount match
  if (r === DPO_RESULT_CANCELLED) return 'cancelled'
  if (r === DPO_RESULT_NOT_PAID || r === DPO_RESULT_DECLINED || r === DPO_RESULT_MISMATCH || r === DPO_RESULT_TIME_LIMIT || r === DPO_RESULT_PENDING_BANK || r === DPO_RESULT_QUEUED_AUTH || r === DPO_RESULT_PENDING_SPLIT) return r === DPO_RESULT_NOT_PAID ? 'pending' : 'failed'
  return 'pending'
}

/** Parse a pushPayments `API3G` XML into a canonical event (still NOT activating; caller must verifyToken + match amount). */
export function parsePushPayments(xml: string): (VerifiedPaymentEvent & { result: string; transactionRef?: string; transactionToken?: string; companyRef?: string }) | null {
  if (!xml || !xml.includes('API3G')) return null
  const result = xmlValue(xml, 'Result') ?? ''
  const transactionToken = xmlValue(xml, 'TransactionToken') ?? xmlValue(xml, 'TransToken') ?? ''
  const transactionRef = xmlValue(xml, 'TransactionRef') ?? xmlValue(xml, 'TransRef') ?? ''
  const companyRef = xmlValue(xml, 'CompanyRef') ?? ''
  const amountStr = xmlValue(xml, 'TransactionAmount') ?? xmlValue(xml, 'PaymentAmount') ?? '0'
  const currency = (xmlValue(xml, 'TransactionCurrency') ?? xmlValue(xml, 'PaymentCurrency') ?? 'USD').toUpperCase()
  const amountMinor = Math.round((Number(amountStr) || 0) * 100)
  return {
    eventId: transactionToken || transactionRef || companyRef || `dpo-${Date.now()}`,
    type: 'pushPayments', transactionId: transactionToken || transactionRef || companyRef, amountMinor, currency, status: dpoResultToStatus(result), companyId: companyRef, result, transactionRef, transactionToken, companyRef, raw: xml,
  }
}

// ---------- provider ----------

export function dpoPayProvider(cfg: DpoPayConfig = dpoPayConfig()): PaymentProvider {
  return {
    name: DPO_PAY_NAME, sandbox: cfg.sandbox,

    async createCheckout(input: CreateCheckoutInput): Promise<CreateCheckoutResult> {
      if (!Number.isInteger(input.amountMinor) || input.amountMinor < 0) return { status: NOT_IMPLEMENTED, reason: 'amountMinor must be non-negative integer minor units' }
      if (!cfg.companyToken) return { status: NOT_IMPLEMENTED, reason: 'DPO `CompanyToken` not configured (PAYMENT_SECRET_KEY); no real token; nothing charged.' }
      const xml = buildCreateTokenXml(cfg, input)
      try {
        const res = await fetch(cfg.baseUrl, { method: 'POST', headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Accept': 'application/xml' }, body: xml })
        const text = await res.text()
        if (!res.ok) return { status: NOT_IMPLEMENTED, reason: `DPO createToken HTTP ${res.status}` }
        const transToken = xmlValue(text, 'TransToken') ?? xmlValue(text, 'TransactionToken')
        if (!transToken) return { status: NOT_IMPLEMENTED, reason: `DPO createToken no TransToken; Result=${xmlValue(text, 'Result') ?? '?'}` }
        return { status: 'ok', checkoutUrl: `${DPO_HOSTED_PAY_PREFIX}${encodeURIComponent(transToken)}`, checkoutSessionId: transToken }
      } catch { return { status: NOT_IMPLEMENTED, reason: 'DPO createToken network error; nothing charged.' } }
    },

    async verifyWebhook(rawBody: string): Promise<VerifiedPaymentEvent | null> {
      // DPO pushPayments is NOT documented as HMAC-signed. We parse, then re-verifyToken server-side. NO activation here.
      const parsed = parsePushPayments(rawBody)
      if (!parsed) return null
      if (!cfg.companyToken) return null
      try {
        const verifyXml = buildVerifyTokenXml(cfg, { transactionToken: parsed.transactionToken, companyRef: parsed.companyRef, verifyTransaction: true })
        const res = await fetch(cfg.baseUrl, { method: 'POST', headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Accept': 'application/xml' }, body: verifyXml })
        const text = await res.text()
        if (!res.ok) return null
        const verifiedResult = xmlValue(text, 'Result') ?? ''
        if (verifiedResult !== DPO_RESULT_PAID) return null // not paid after re-verify
        const verifiedAmountMinor = Math.round((Number(xmlValue(text, 'TransactionAmount') ?? parsed.amountMinor / 100 ?? 0)) * 100)
        // caller must ALSO match expected amount + currency + idempotency; NOT activating.
        return { eventId: parsed.eventId, type: 'verified', transactionId: parsed.transactionId, amountMinor: Number.isFinite(verifiedAmountMinor) ? verifiedAmountMinor : parsed.amountMinor, currency: (xmlValue(text, 'TransactionCurrency') ?? parsed.currency).toUpperCase(), status: 'succeeded', companyId: parsed.companyId, raw: { pushed: rawBody, verified: text } }
      } catch { return null }
    },

    async retrieveTransaction(transactionId: string): Promise<VerifiedPaymentEvent | null> {
      if (!cfg.companyToken) return null
      try {
        const xml = buildVerifyTokenXml(cfg, { transactionToken: transactionId, verifyTransaction: false })
        const res = await fetch(cfg.baseUrl, { method: 'POST', headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Accept': 'application/xml' }, body: xml })
        if (!res.ok) return null
        const text = await res.text(); const result = xmlValue(text, 'Result') ?? ''
        return { eventId: transactionId, type: 'verifyToken', transactionId, amountMinor: Math.round((Number(xmlValue(text, 'TransactionAmount') ?? 0)) * 100), currency: (xmlValue(text, 'TransactionCurrency') ?? 'USD').toUpperCase(), status: dpoResultToStatus(result), raw: text }
      } catch { return null }
    },

    async refund(): Promise<{ status: typeof NOT_IMPLEMENTED } | { status: 'ok' }> { return { status: NOT_IMPLEMENTED } }, // DPO Refund/Void not wired
  }
}

export { NOT_IMPLEMENTED }
