#!/usr/bin/env node
/**
 * Grant platform-owner access to an email from the server console.
 *
 * Usage:
 *   npm run grant-platform-admin -- owner@example.com "Owner Name"
 *
 * Adds/activates a row in `platform_admins`. This is what unlocks /platform
 * (subscription control across every company). It is NOT a company role and it
 * does not modify the company portal.
 *
 * If the row has no `passwordHash`, sign-in verifies the password against that
 * email's existing company user, so the owner can bootstrap with a credential
 * they already know. Add a dedicated `passwordHash` later to decouple them.
 *
 * Stop the app before running if it is actively writing data.
 */
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const [emailArg, nameArg] = process.argv.slice(2)
if (!emailArg) {
  console.error('Usage: npm run grant-platform-admin -- <email> ["Name"]')
  process.exit(1)
}

const email = emailArg.trim().toLowerCase()
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error(`Not a valid email: ${email}`)
  process.exit(1)
}

const storePath = process.env.STORE_PATH || path.join(process.cwd(), 'data', 'store.json')
if (!fs.existsSync(storePath)) {
  console.error(`Store not found: ${storePath}`)
  console.error('Set STORE_PATH to the live store, e.g. STORE_PATH=.next/standalone/data/store.json')
  process.exit(1)
}

const data = JSON.parse(fs.readFileSync(storePath, 'utf8'))
const admins = Array.isArray(data.platform_admins) ? data.platform_admins : []
const existing = admins.find(a => String(a.email || '').trim().toLowerCase() === email)
const name = String(nameArg || existing?.name || email)

if (existing) {
  existing.name = name
  existing.role = String(existing.role || 'owner')
  existing.status = 'Active'
  existing.sessionVersion = Number(existing.sessionVersion || 0)
} else {
  admins.push({
    id: `pa-${randomBytes(4).toString('hex')}`,
    email,
    name,
    role: 'owner',
    status: 'Active',
    sessionVersion: 0,
    createdAt: new Date().toISOString(),
  })
}
data.platform_admins = admins

const backup = `${storePath}.bak-${new Date().toISOString().replace(/[:.]/g, '-')}`
fs.copyFileSync(storePath, backup)
fs.writeFileSync(storePath, JSON.stringify(data))

console.log(`Platform access granted to ${email} (${existing ? 'updated' : 'added'}).`)
console.log(`Backup: ${backup}`)
console.log('Sign in at /platform/login. Existing platform sessions for this account keep working; bump sessionVersion to revoke them.')
