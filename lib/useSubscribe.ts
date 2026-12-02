'use client'
import { useCallback, useState } from 'react'

export type SubscribePayload = {
  planId: '3months' | '6months' | '12months' | '24months' | string
  companySlug: string
  suiteOnly?: boolean
  websiteEnabled?: boolean
}
export type SubscribeResult = { ok: boolean; status?: string; activated?: boolean; paid?: boolean; hooks?: Record<string, string>; message?: string; error?: string }

/** Scaffolded `useSubscribe` hook. Creates a `pending` subscription only; no payment; no activation; no source. */
export function useSubscribe() {
  const [pending, setPending] = useState(false)
  const [result, setResult] = useState<SubscribeResult | null>(null)
  const [error, setError] = useState('')

  const subscribe = useCallback(async (payload: SubscribePayload): Promise<SubscribeResult> => {
    setPending(true); setError(''); setResult(null)
    try {
      const res = await fetch('/api/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      const body = (await res.json().catch(() => ({}))) as SubscribeResult
      if (!res.ok) { setError(body.error || 'Could not start subscription.'); return { ok: false, error: body.error } }
      setResult(body); return body
    } catch {
      setError('Could not reach the server.'); return { ok: false, error: 'Could not reach the server.' }
    } finally { setPending(false) }
  }, [])

  return { subscribe, pending, result, error }
}
