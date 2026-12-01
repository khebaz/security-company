/**
 * Minimal in-memory sliding-window rate limiter.
 *
 * Suitable for a single-instance deployment. If the app is later scaled
 * horizontally, replace the backing Map with a shared store (Redis, etc.).
 */

const hits = new Map<string, number[]>()

export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now()
  const recent = (hits.get(key) || []).filter(t => now - t < windowMs)
  if (recent.length >= limit) {
    hits.set(key, recent)
    return false
  }
  recent.push(now)
  hits.set(key, recent)

  // Opportunistic cleanup so the map cannot grow without bound.
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (!v.some(t => now - t < windowMs)) hits.delete(k)
  }
  return true
}

export function clientKey(request: Request, scope: string): string {
  const fwd = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  const real = request.headers.get('x-real-ip')?.trim()
  return `${scope}:${fwd || real || 'local'}`
}
