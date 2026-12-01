#!/usr/bin/env node
/**
 * Reset a portal user's password from the server console.
 *
 * Usage:
 *   npm run reset-password -- admin@portsahara.co.bw 'NewPass123!'
 *
 * Writes the same PBKDF2 format used by lib/password.ts and forces a password
 * change at next sign-in. Stop the app before running if it is writing data.
 */
import { pbkdf2, randomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const [emailArg, password] = process.argv.slice(2)
if (!emailArg || !password) {
  console.error("Usage: npm run reset-password -- <email> '<new-password>'")
  process.exit(1)
}
if (password.length < 8) {
  console.error('Password must be at least 8 characters.')
  process.exit(1)
}
if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
  console.error('Password must include at least one letter and one number.')
  process.exit(1)
}

const email = emailArg.trim().toLowerCase()
const storePath = process.env.STORE_PATH || path.join(process.cwd(), 'data', 'store.json')
if (!fs.existsSync(storePath)) {
  console.error(`Store not found: ${storePath}`)
  process.exit(1)
}

const data = JSON.parse(fs.readFileSync(storePath, 'utf8'))
const users = Array.isArray(data.users) ? data.users : []
const user = users.find(u => String(u.email || '').trim().toLowerCase() === email)
if (!user) {
  console.error(`No portal user with email: ${email}`)
  console.error('Known users: ' + users.map(u => u.email).join(', '))
  process.exit(1)
}

const iterations = 210_000
const salt = randomBytes(16)
const hash = await new Promise((resolve, reject) => {
  pbkdf2(password, salt, iterations, 32, 'sha256', (err, key) => (err ? reject(err) : resolve(key)))
})

user.passwordHash = `pbkdf2-sha256$${iterations}$${salt.toString('base64')}$${hash.toString('base64')}`
user.mustChangePassword = 'true'
user.status = 'Active'
delete user.password

const backup = `${storePath}.bak-${new Date().toISOString().replace(/[:.]/g, '-')}`
fs.copyFileSync(storePath, backup)
fs.writeFileSync(storePath, JSON.stringify(data))

console.log(`Password reset for ${email}.`)
console.log(`Backup: ${backup}`)
console.log('The user must change this password at next sign-in.')
