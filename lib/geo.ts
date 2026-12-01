/**
 * Shared geospatial helpers.
 *
 * Site coordinates arrive from spreadsheets, map links and phone GPS, so they
 * are messy: unicode minus signs, "lat, lng" pasted as one cell, degree
 * symbols, or a positive latitude typed by hand. Normalising them in one place
 * keeps the admin portal, the API and the guard check-in fence in agreement.
 */

export type Coord = { lat: number; lng: number }

/** Parse a single coordinate, tolerating common paste artefacts. */
export function parseCoord(raw: unknown): number | null {
  const original = String(raw ?? '').trim()
  if (!original) return null
  // Degrees/minutes/seconds are ambiguous to us — reject rather than guess.
  if (/[°′″]/.test(original)) return null
  const s = original.replace(/[()'"]/g, '').replace(/\u2212|[\u2013\u2014]/g, '-')
  // A cell containing both coordinates cannot be split safely here.
  if (s.includes(',')) return null
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

/** Normalise a site row's lat/lng, deleting values that cannot be real. */
export function sanitizeSite<T extends Record<string, unknown>>(site: T): T {
  const out: Record<string, unknown> = { ...site }
  if ('lat' in out) {
    let lat = parseCoord(out.lat)
    // Botswana is in the southern hemisphere; a positive value is a typo.
    if (lat != null && lat > 0 && lat < 35) lat = -lat
    if (lat == null || Math.abs(lat) > 90) delete out.lat
    else out.lat = lat
  }
  if ('lng' in out) {
    const lng = parseCoord(out.lng)
    if (lng == null || Math.abs(lng) > 180) delete out.lng
    else out.lng = lng
  }
  return out as T
}

/** Great-circle distance in metres. */
export function distanceMetres(a: Coord, b: Coord): number {
  const R = 6_371_000
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** A site has a usable fence only when both coordinates are finite numbers. */
export function siteCoord(site: Record<string, unknown> | null | undefined): Coord | null {
  if (!site) return null
  const lat = parseCoord(site.lat)
  const lng = parseCoord(site.lng)
  if (lat == null || lng == null) return null
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null
  return { lat, lng }
}

/** Radius in metres for a site, falling back when it is unset or nonsense. */
export function fenceRadius(site: Record<string, unknown> | null | undefined, fallback = 500): number {
  const n = Number(site?.geofenceRadius)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

export type FenceVerdict =
  | { status: 'unknown' }
  | { status: 'inside'; distance: number; radius: number }
  | { status: 'outside'; distance: number; radius: number }

/** Decide whether a GPS fix is inside a site's fence. */
export function checkFence(
  fix: Coord | null | undefined,
  site: Record<string, unknown> | null | undefined,
  fallback = 500,
): FenceVerdict {
  const target = siteCoord(site)
  if (!fix || !target) return { status: 'unknown' }
  const distance = distanceMetres(fix, target)
  const radius = fenceRadius(site, fallback)
  return { status: distance <= radius ? 'inside' : 'outside', distance, radius }
}
