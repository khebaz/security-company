import { NextResponse } from 'next/server'
import { completePayPalOrder } from '@/lib/paymentsService.server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * PayPal return URL (browser redirect after approval).
 *
 * IMPORTANT: the query string is NOT trusted as proof of payment. We only read
 * the PayPal order id, then capture + re-fetch the order server-side, check the
 * exact amount/currency/subscription, and activate idempotently if legal is
 * accepted. The browser is then redirected to the status page, which reads
 * server state.
 */
/**
 * Redirect with a RELATIVE Location header.
 *
 * `NextResponse.redirect` needs an absolute URL, and `request.url` is built from
 * the server's bind address (e.g. `0.0.0.0:3100`), not the public host. Behind a
 * tunnel/proxy that would bounce users to an unreachable address. A relative
 * Location keeps the browser on whatever host it already used.
 */
function seeOther(path: string) {
  return new NextResponse(null, { status: 303, headers: { location: path } })
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  const orderId = (url.searchParams.get('token') || url.searchParams.get('orderId') || '').trim()
  const fallbackSubscriptionId = (url.searchParams.get('subscription_id') || '').trim()
  const fallbackCompanyId = (url.searchParams.get('company_id') || '').trim()

  const params = new URLSearchParams()
  if (fallbackSubscriptionId) params.set('subscriptionId', fallbackSubscriptionId)
  if (fallbackCompanyId) params.set('companyId', fallbackCompanyId)

  if (!orderId) {
    params.set('state', 'error')
    params.set('reason', 'missing_order')
    return seeOther(`/subscribe/status?${params.toString()}`)
  }

  try {
    const result = await completePayPalOrder({ orderId })
    if (result.ok && !('notPaid' in result)) {
      params.set('subscriptionId', result.subscriptionId)
      params.set('companyId', result.companyId)
      params.set('state', result.activated ? 'active' : result.legalRequired ? 'legal' : 'paid')
      if (!result.activated && result.legalRequired) {
        params.set('reason', 'legal_required')
      }
    } else if ('notPaid' in result) { params.set('state', result.cancelled ? 'cancelled' : 'pending'); params.set('reason', result.cancelled ? 'cancelled' : 'not_completed'); return seeOther('/subscribe/status?' + params.toString()) } else {
      params.set('state', 'error')
      params.set('reason', result.code)
    }
  } catch {
    params.set('state', 'error')
    params.set('reason', 'server_error')
  }

  return seeOther(`/subscribe/status?${params.toString()}`)
}
