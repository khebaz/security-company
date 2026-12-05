/**
 * Tenant licence keys (SSMS).
 *
 * Keys are generated on the SERVER only and are never accepted from a browser.
 * Each subscribed company gets one immutable key when its subscription is
 * activated (manual platform activation or verified payment). Rotating a key
 * issues a new one; the old one is never reused. Rotation writes an audit
 * event through the caller (see platformActions.ts).
 *
 * Format: SSMS-XXXX-XXXX-XXXX-XXXX using an unambiguous alphabet
 * (no 0/O/1/I) so keys can be read aloud and copied reliably.
 */
import { randomBytes } from 'node:crypto'
import type { Data } from './seed'

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const LICENSE_KEY_PREFIX = 'SSMS'

export function formatLicenseKey(key: string): string {
  return key.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

/** Generate a fresh, cryptographically random licence key. */
export function newLicenseKey(): string {
  const bytes = randomBytes(16)
  const groups: string[] = []
  for (let g = 0; g < 4; g++) {
    let group = ''
    for (let i = 0; i < 4; i++) group += ALPHABET[bytes[g * 4 + i] % ALPHABET.length]
    groups.push(group)
  }
  return `${LICENSE_KEY_PREFIX}-${groups.join('-')}`
}

/** Compare two keys ignoring case and separators (the portal entry field is forgiving). */
export function licenseKeyMatches(input: unknown, expected: unknown): boolean {
  const a = formatLicenseKey(String(input ?? ''))
  const b = formatLicenseKey(String(expected ?? ''))
  return a.length > 0 && a === b
}

/** Show a key in a list without exposing the whole value. */
export function maskLicenseKey(key: string | null | undefined): string {
  if (!key) return '—'
  const parts = key.split('-')
  if (parts.length < 2) return '••••'
  return `${parts[0]}-••••-••••-••••-${parts[parts.length - 1]}`
}

/**
 * Give every existing subscription a key if it does not have one yet.
 * Used by the store normaliser so older stores gain keys automatically on
 * the next read, without a manual data migration. Returns true when changed.
 */
export function ensureLicenseKeys(data: Data, nowIso: string = new Date().toISOString()): boolean {
  const subs = (data as unknown as { subscriptions?: Array<Record<string, unknown>> }).subscriptions
  if (!Array.isArray(subs)) return false
  let changed = false
  for (const sub of subs) {
    if (typeof sub.licenseKey === 'string' && sub.licenseKey.trim()) continue
    sub.licenseKey = newLicenseKey()
    sub.licenseKeyIssuedAt = nowIso
    changed = true
  }
  return changed
}
