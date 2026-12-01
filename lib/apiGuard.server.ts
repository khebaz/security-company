import 'server-only'

/**
 * CSRF hardening for state-changing API requests.
 *
 * Every POST/PUT/DELETE handler calls `originCheck(request)` first. Modern
 * browsers always send `Sec-Fetch-Site`; when they don't, the `Origin` header
 * is compared against the request `Host`. Requests from other websites are
 * rejected with 403. Direct server-to-server calls (curl, native tools) that
 * send neither header are allowed — they cannot be a CSRF vector because the
 * attacker's page is always a browser context.
 */
export function originCheck(request: Request): Response | null {
  const m = request.method.toUpperCase()
  if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return null
  const secSite = (request.headers.get('sec-fetch-site') || '').toLowerCase()
  if (secSite && secSite !== 'same-origin' && secSite !== 'none') {
    return new Response('Cross-site request blocked', { status: 403 })
  }
  const host = (request.headers.get('host') || '').trim().toLowerCase()
  const origin = (request.headers.get('origin') || '').trim()
  if (!origin) return null
  try {
    const oh = new URL(origin).host.trim().toLowerCase()
    if (!oh) return null
    if (!host) return new Response('Cross-site request blocked', { status: 403 })
    if (oh !== host) return new Response('Cross-site request blocked', { status: 403 })
  } catch {
    return new Response('Cross-site request blocked', { status: 403 })
  }
  return null
}
