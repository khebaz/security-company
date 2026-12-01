/**
 * Password hashing and verification for the admin portal.
 *
 * Authentication is security-critical, so this module is deliberately small,
 * dependency-free (Web Crypto only, so it runs in the browser and on Node ≥ 20)
 * and fully unit-tested.
 *
 * Stored format: `pbkdf2-sha256$<iterations>$<saltBase64>$<hashBase64>`
 *
 * Design notes:
 * - PBKDF2-HMAC-SHA-256 with a per-password random salt.
 * - The salt and parameters are stored alongside the hash so a hash can be
 *   verified years later, and so parameters can be raised over time
 *   (see `needsRehash`).
 * - Verification returns `false` for anything malformed or legacy (e.g. the
 *   plaintext passwords shipped in the demo seed) instead of throwing, so
 *   callers can migrate safely.
 */

export const HASH_PREFIX = 'pbkdf2-sha256'
export const HASH_ALGORITHM = 'SHA-256'

/** OWASP 2023 recommended iteration count for PBKDF2-HMAC-SHA-256. */
export const DEFAULT_ITERATIONS = 210_000
/** Derived key length in bytes (32 bytes = 256 bits). */
export const DEFAULT_KEY_LENGTH = 32
/** Random salt length in bytes (16 bytes = 128 bits). */
export const DEFAULT_SALT_LENGTH = 16

export type PasswordHashOptions = {
  /** PBKDF2 iteration count. Higher is slower to brute-force. */
  iterations?: number
  /** Derived key length in bytes. */
  keyLength?: number
  /** Random salt length in bytes. */
  saltLength?: number
}

type ParsedHash = {
  iterations: number
  salt: Uint8Array
  hash: Uint8Array
}

const encoder = new TextEncoder()

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/** Parse `pbkdf2-sha256$iterations$salt$hash`; returns null if invalid. */
function parseHash(stored: unknown): ParsedHash | null {
  if (typeof stored !== 'string') return null

  const parts = stored.split('$')
  if (parts.length !== 4) return null

  const [prefix, iterationsText, saltText, hashText] = parts as [string, string, string, string]
  if (prefix !== HASH_PREFIX) return null

  const iterations = Number(iterationsText)
  if (!Number.isInteger(iterations) || iterations <= 0) return null

  try {
    const salt = base64ToBytes(saltText)
    const hash = base64ToBytes(hashText)
    if (salt.length === 0 || hash.length === 0) return null
    return { iterations, salt, hash }
  } catch {
    return null
  }
}

async function derive(
  password: string,
  salt: Uint8Array,
  iterations: number,
  lengthBits: number,
): Promise<Uint8Array> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: HASH_ALGORITHM },
    keyMaterial,
    lengthBits,
  )
  return new Uint8Array(bits)
}

/**
 * Hash a plaintext password into an encoded, self-describing string.
 * @throws {TypeError} if `password` is not a non-empty string.
 */
export async function hashPassword(
  password: string,
  options: PasswordHashOptions = {},
): Promise<string> {
  if (typeof password !== 'string') throw new TypeError('Password must be a string')
  if (password.length === 0) throw new TypeError('Password must not be empty')

  const iterations = options.iterations ?? DEFAULT_ITERATIONS
  const keyLength = options.keyLength ?? DEFAULT_KEY_LENGTH
  const saltLength = options.saltLength ?? DEFAULT_SALT_LENGTH

  const salt = crypto.getRandomValues(new Uint8Array(saltLength))
  const hash = await derive(password, salt, iterations, keyLength * 8)
  return `${HASH_PREFIX}$${iterations}$${bytesToBase64(salt)}$${bytesToBase64(hash)}`
}

/**
 * Verify a plaintext password against a stored encoded hash.
 * Returns `false` (never throws) for malformed or legacy stored values.
 * @throws {TypeError} if `password` is not a string.
 */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (typeof password !== 'string') throw new TypeError('Password must be a string')

  const parsed = parseHash(stored)
  if (!parsed) return false

  const candidate = await derive(password, parsed.salt, parsed.iterations, parsed.hash.length * 8)
  return timingSafeEqual(candidate, parsed.hash)
}

/** True when `value` is a structurally valid encoded password hash. */
export function isPasswordHash(value: unknown): boolean {
  return parseHash(value) !== null
}

/**
 * True when a stored value is not a hash, or was produced with weaker
 * parameters than `options` (so it should be re-hashed on next sign-in).
 */
export function needsRehash(stored: string, options: PasswordHashOptions = {}): boolean {
  const parsed = parseHash(stored)
  if (!parsed) return true

  const iterations = options.iterations ?? DEFAULT_ITERATIONS
  const keyLength = options.keyLength ?? DEFAULT_KEY_LENGTH
  return parsed.iterations < iterations || parsed.hash.length !== keyLength
}

/** Constant-time comparison of two byte arrays (length-aware). */
export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!
  return diff === 0
}
