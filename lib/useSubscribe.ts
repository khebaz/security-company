'use client'
import { useCallback, useState } from 'react'

export type SubscribePlan = {
  id: string
  name: string
  amountMinor: number
  currency: string
  lifetime: boolean
  durationMonths: number
}

export type SubscribePayPal = {
  provider: 'paypal'
  clientId: string
  mode: 'rest' | 'hosted_button' | 'none'
  sandbox: boolean
  autoActivation: boolean
  buttons: Record<string, string>
  note: string
  hostedButtonId: string | null
  amountMinor: number
  currency: string
}

export type SubscribeResult = {
  ok: boolean
  status?: string
  activated?: boolean
  paid?: boolean
  paymentVerified?: boolean
  subscriptionId?: string
  companyId?: string
  companySlug?: string
  plan?: SubscribePlan
  paypal?: SubscribePayPal
  legal?: { requiredDocs: Array<{ id: string; title: string; version: string }>; acceptEndpoint: string }
  reference?: string
  hooks?: Record<string, string>
  message?: string
  error?: string
}

export type CheckoutResult =
  | { ok: true; mode: 'rest_order'; orderId: string; approveUrl: string; amountMinor: number; currency: string; autoActivation: true }
  | { ok: true; mode: 'hosted_button'; hostedButtonId: string; amountMinor: number; currency: string; reference: string; autoActivation: false; message: string }
  | { ok: false; code: string; message: string; hostedButtonId?: string; amountMinor?: number; currency?: string }

/** Create a `pending` subscription (never active; no payment taken here). */
export function useSubscribe() {
  const [pending, setPending] = useState(false)
  const [result, setResult] = useState<SubscribeResult | null>(null)
  const [error, setError] = useState('')

  const subscribe = useCallback(async (payload: {
    planId: string
    companySlug: string
    companyName?: string
    suiteOnly?: boolean
    websiteEnabled?: boolean
  }): Promise<SubscribeResult> => {
    setPending(true); setError(''); setResult(null)
    try {
      const res = await fetch('/api/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const body = (await res.json().catch(() => ({}))) as SubscribeResult
      if (!res.ok) {
        setError(body.error || 'Could not start subscription.')
        return { ok: false, error: body.error }
      }
      setResult(body)
      return body
    } catch {
      setError('Could not reach the server.')
      return { ok: false, error: 'Could not reach the server.' }
    } finally {
      setPending(false)
    }
  }, [])

  return { subscribe, pending, result, error }
}

/** Accept all required legal drafts for a pending subscription (append-only). */
export async function acceptPublicLegal(input: {
  subscriptionId: string
  companyId: string
  email: string
}): Promise<{ ok: boolean; accepted?: string[]; pending?: string[]; activated?: boolean; error?: string }> {
  try {
    const res = await fetch('/api/legal/accept-public', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...input, docs: undefined }),
    })
    const body = (await res.json().catch(() => ({}))) as { ok?: boolean; accepted?: string[]; pending?: string[]; activated?: boolean; error?: string }
    if (!res.ok) return { ok: false, error: body.error || 'Could not record legal acceptance.' }
    return { ok: true, accepted: body.accepted, pending: body.pending, activated: body.activated }
  } catch {
    return { ok: false, error: 'Could not reach the server.' }
  }
}

/** Start the server-created PayPal order for an existing pending subscription. */
export async function startPayPalCheckout(input: {
  subscriptionId: string
  companyId: string
}): Promise<CheckoutResult> {
  try {
    const res = await fetch('/api/payments/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
    const body = (await res.json().catch(() => ({}))) as CheckoutResult & { error?: string }
    if (res.ok && (body as { ok?: boolean }).ok) return body
    return {
      ok: false,
      code: String((body as { code?: string }).code ?? 'error'),
      message: String((body as { message?: string; error?: string }).message ?? (body as { error?: string }).error ?? 'Could not start PayPal checkout.'),
      hostedButtonId: (body as { hostedButtonId?: string }).hostedButtonId,
      amountMinor: (body as { amountMinor?: number }).amountMinor,
      currency: (body as { currency?: string }).currency,
    }
  } catch {
    return { ok: false, code: 'error', message: 'Could not reach the server.' }
  }
}
