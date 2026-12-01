import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  hashPassword,
  verifyPassword,
  isPasswordHash,
  needsRehash,
  timingSafeEqual,
  HASH_PREFIX,
  DEFAULT_ITERATIONS,
  DEFAULT_KEY_LENGTH,
} from './password.ts'
import type { PasswordHashOptions } from './password.ts'

/* Low iteration count keeps the suite fast. The default path is covered by a
   dedicated test below. */
const FAST: PasswordHashOptions = { iterations: 1000, keyLength: 32, saltLength: 16 }

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/

/* ------------------------------- happy path ------------------------------ */

test('hashPassword returns an encoded pbkdf2 hash with four parts', async () => {
  const hash = await hashPassword('correct horse battery staple', FAST)
  const parts = hash.split('$')

  assert.equal(parts.length, 4)
  assert.equal(parts[0], HASH_PREFIX)
  assert.equal(parts[1], String(FAST.iterations))
  assert.match(parts[2]!, BASE64) // salt
  assert.match(parts[3]!, BASE64) // derived key
})

test('hashPassword uses the documented defaults when no options are given', async () => {
  const hash = await hashPassword('defaults please')
  const parts = hash.split('$')

  assert.equal(parts[1], String(DEFAULT_ITERATIONS))
  assert.equal(Buffer.from(parts[3]!, 'base64').length, DEFAULT_KEY_LENGTH)
  assert.equal(await verifyPassword('defaults please', hash), true)
})

test('two hashes of the same password differ (unique random salt)', async () => {
  const a = await hashPassword('same-password', FAST)
  const b = await hashPassword('same-password', FAST)

  assert.notEqual(a, b)
  assert.equal(await verifyPassword('same-password', a), true)
  assert.equal(await verifyPassword('same-password', b), true)
})

test('verifyPassword accepts the correct password', async () => {
  const hash = await hashPassword('S3cret!', FAST)
  assert.equal(await verifyPassword('S3cret!', hash), true)
})

test('verifyPassword rejects an incorrect password', async () => {
  const hash = await hashPassword('S3cret!', FAST)

  assert.equal(await verifyPassword('s3cret!', hash), false) // wrong case
  assert.equal(await verifyPassword('S3cret', hash), false) // truncated
  assert.equal(await verifyPassword('S3cret!!', hash), false) // extended
  assert.equal(await verifyPassword('', hash), false) // empty
})

test('round-trips unicode and emoji passwords', async () => {
  const password = 'pässwörd-🔐-密码'
  const hash = await hashPassword(password, FAST)

  assert.equal(await verifyPassword(password, hash), true)
  assert.equal(await verifyPassword('password', hash), false)
})

/* ------------------------------ error handling --------------------------- */

test('hashPassword rejects an empty password', async () => {
  await assert.rejects(() => hashPassword(''), { name: 'TypeError' })
})

test('hashPassword rejects non-string passwords', async () => {
  await assert.rejects(() => hashPassword(12345 as unknown as string), { name: 'TypeError' })
  await assert.rejects(() => hashPassword(null as unknown as string), { name: 'TypeError' })
  await assert.rejects(() => hashPassword(undefined as unknown as string), { name: 'TypeError' })
})

test('verifyPassword rejects a non-string password', async () => {
  const hash = await hashPassword('x', FAST)
  await assert.rejects(() => verifyPassword(undefined as unknown as string, hash), { name: 'TypeError' })
  await assert.rejects(() => verifyPassword(42 as unknown as string, hash), { name: 'TypeError' })
})

/* --------------------------- malformed / legacy -------------------------- */

test('verifyPassword returns false for malformed or legacy stored values', async () => {
  const malformed = [
    '',
    'plaintext-password',
    'pbkdf2-sha256$1000$onlythreeparts',
    'pbkdf2-sha256$notanumber$c2FsdA==$aGFzaA==',
    'pbkdf2-sha256$0$c2FsdA==$aGFzaA==',
    'pbkdf2-sha256$-5$c2FsdA==$aGFzaA==',
    'pbkdf2-sha256$1000$!!!notbase64!!!$aGFzaA==',
    'pbkdf2-sha256$1000$$aGFzaA==',
    'pbkdf2-sha256$1000$c2FsdA==$',
    'scrypt$1000$c2FsdA==$aGFzaA==',
  ]

  for (const stored of malformed) {
    assert.equal(
      await verifyPassword('anything', stored),
      false,
      `expected false for ${JSON.stringify(stored)}`,
    )
  }
})

test('verifyPassword returns false when the stored value is not a string', async () => {
  assert.equal(await verifyPassword('x', null as unknown as string), false)
  assert.equal(await verifyPassword('x', undefined as unknown as string), false)
  assert.equal(await verifyPassword('x', 42 as unknown as string), false)
})

/* ------------------------------ isPasswordHash --------------------------- */

test('isPasswordHash distinguishes hashes from plaintext and junk', async () => {
  const hash = await hashPassword('value', FAST)

  assert.equal(isPasswordHash(hash), true)
  assert.equal(isPasswordHash('pbkdf2-sha256$1000$c2FsdA==$aGFzaA=='), true)
  assert.equal(isPasswordHash('Admin@2026'), false)
  assert.equal(isPasswordHash(''), false)
  assert.equal(isPasswordHash('scrypt$1000$c2FsdA==$aGFzaA=='), false)
  assert.equal(isPasswordHash(null), false)
  assert.equal(isPasswordHash(42), false)
  assert.equal(isPasswordHash({}), false)
})

/* ------------------------------- needsRehash ----------------------------- */

test('needsRehash flags legacy plaintext and malformed values', async () => {
  assert.equal(needsRehash('Admin@2026', FAST), true)
  assert.equal(needsRehash('', FAST), true)
  const fresh = await hashPassword('pw', FAST)
  assert.equal(needsRehash(fresh, FAST), false)
})

test('needsRehash flags hashes produced with weaker parameters', async () => {
  const weak = await hashPassword('pw', { iterations: 1000, keyLength: 32 })
  const stronger = await hashPassword('pw', { iterations: 9000, keyLength: 32 })

  assert.equal(needsRehash(weak, { iterations: 5000, keyLength: 32 }), true)
  assert.equal(needsRehash(stronger, { iterations: 5000, keyLength: 32 }), false)
})

test('needsRehash flags a changed derived key length', async () => {
  const hash = await hashPassword('pw', { iterations: 1000, keyLength: 16 })
  assert.equal(needsRehash(hash, { iterations: 1000, keyLength: 32 }), true)
  assert.equal(needsRehash(hash, { iterations: 1000, keyLength: 16 }), false)
})

test('needsRehash treats the defaults as the target', async () => {
  const atDefault = await hashPassword('pw')
  const weak = await hashPassword('pw', { iterations: 1000 })

  assert.equal(needsRehash(atDefault), false)
  assert.equal(needsRehash(weak), true)
})

/* ----------------------------- timingSafeEqual --------------------------- */

test('timingSafeEqual compares byte arrays safely', () => {
  assert.equal(timingSafeEqual(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 3])), true)
  assert.equal(timingSafeEqual(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 4])), false)
  assert.equal(timingSafeEqual(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2])), false)
  assert.equal(timingSafeEqual(new Uint8Array([]), new Uint8Array([])), true)
})
