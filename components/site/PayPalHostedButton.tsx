'use client'

import { useEffect, useRef, useState } from 'react'

type PayPalSdk = {
  HostedButtons?: (opts: { hostedButtonId: string }) => { render: (selector: string) => Promise<void> | void }
}

declare global {
  interface Window {
    paypal?: PayPalSdk
  }
}

const SDK_ATTR = 'data-paypal-sdk'

function sdkUrl(clientId: string, currency: string): string {
  const params = new URLSearchParams({
    'client-id': clientId,
    components: 'hosted-buttons',
    'disable-funding': 'venmo',
    currency,
  })
  return `https://www.paypal.com/sdk/js?${params.toString()}`
}

/**
 * Renders one of the owner-provided PayPal hosted buttons.
 *
 * These buttons are fixed-price payment links. They do not carry a
 * `custom_id`, so a payment cannot be automatically tied to a subscription;
 * with this fallback an administrator must match the payment. Real automatic
 * activation uses the server-created PayPal order path instead.
 */
export function PayPalHostedButton({
  clientId,
  hostedButtonId,
  currency = 'USD',
}: {
  clientId: string
  hostedButtonId: string
  currency?: string
}) {
  const containerId = `paypal-container-${hostedButtonId}`
  const [error, setError] = useState('')
  const rendered = useRef(false)

  useEffect(() => {
    let cancelled = false
    rendered.current = false

    const render = () => {
      if (cancelled || rendered.current) return
      const sdk = window.paypal
      if (!sdk?.HostedButtons) return
      try {
        sdk.HostedButtons({ hostedButtonId }).render(`#${containerId}`)
        rendered.current = true
      } catch {
        setError('PayPal could not render this button. Open the PayPal link instead.')
      }
    }

    if (window.paypal?.HostedButtons) {
      render()
      return () => { cancelled = true }
    }

    const existing = document.querySelector<HTMLScriptElement>(`script[${SDK_ATTR}]`)
    if (existing) {
      existing.addEventListener('load', render)
      return () => {
        cancelled = true
        existing.removeEventListener('load', render)
      }
    }

    const script = document.createElement('script')
    script.src = sdkUrl(clientId, currency)
    script.async = true
    script.crossOrigin = 'anonymous'
    script.setAttribute(SDK_ATTR, '1')
    script.addEventListener('load', render)
    script.addEventListener('error', () => setError('Could not load PayPal. Check your connection and try again.'))
    document.head.appendChild(script)

    return () => {
      cancelled = true
      script.removeEventListener('load', render)
    }
  }, [clientId, currency, hostedButtonId, containerId])

  return (
    <div>
      <div id={containerId} />
      {error ? <p style={{ color: '#b91c1c', fontSize: 13 }}>{error}</p> : null}
      <p style={{ fontSize: 12, color: '#666', marginTop: 6 }}>
        Or open{' '}
        <a href={`https://www.paypal.com/ncp/payment/${encodeURIComponent(hostedButtonId)}`} target="_blank" rel="noreferrer">
          the PayPal payment page
        </a>
        .
      </p>
    </div>
  )
}
