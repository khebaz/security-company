/**
 * First-time company onboarding.
 *
 * A new company receives a licence key from the platform team. Before it has
 * any users, the key holder opens /activate and creates the company's first
 * Administrator (plus optional Operations Manager and Control Room accounts).
 * The key is a bearer token for this ONE-TIME setup only:
 * - setup is refused unless the subscription is actually active;
 * - setup is refused once an Administrator exists or `setupCompletedAt` is set;
 * - passwords are hashed server-side, never stored in plain text;
 * - generated passwords are returned ONCE and never retained.
 *
 * Nothing here changes subscription status, dates or access.
 */
import { randomBytes, randomUUID } from 'node:crypto'
import type { Data } from './seed'
import type { Rec } from './modules'
import { hashPassword } from './password.ts'
import { licenseKeyMatches } from './licenseKeys.ts'
import { companyIdOf, normalizeCompanyId } from './tenant.ts'
import { licenceAllowsLogin, planById, subscriptionEvent, type Subscription } from './subscription.ts'

export type Claim = {
  companyId: string
  companyName: string
  subscription: Subscription
  planName: string
  alreadySetup: boolean
  /** True once the paid licence period has ended (or is not yet active). */
  expired: boolean
}

export type AccountInput = { name: string; email: string; password?: string }

export type CreatedAccount = {
  name: string
  email: string
  role: string
  password?: string
}

function rows(data: Data, key: string): Rec[] {
  const v = (data as unknown as Record<string, unknown>)[key]
  return Array.isArray(v) ? (v as Rec[]) : []
}

export function claimByKey(data: Data, key: unknown, nowIso: string = new Date().toISOString()): Claim | null {
  const raw = String(key ?? '').trim()
  if (!raw || raw.length > 80) return null
  const match = rows(data, 'subscriptions').find(s => licenseKeyMatches(raw, String(s.licenseKey ?? '')))
  if (!match) return null
  const sub = match as unknown as Subscription
  if (!sub.id) return null
  const cid = normalizeCompanyId(sub.companyId)
  const company = rows(data, 'companies').find(
    c => normalizeCompanyId(String(c.companyId ?? c.id ?? '')) === cid,
  )
  const users = [...rows(data, 'company_users'), ...rows(data, 'users')]
  const adminExists = users.some(u =>
    normalizeCompanyId(companyIdOf(u)) === cid &&
    String(u.role ?? '') === 'Administrator' &&
    String(u.status ?? 'Active') === 'Active',
  )
  return {
    companyId: cid,
    companyName: String(company?.name ?? cid),
    subscription: sub,
    planName: planById(sub.planId)?.name ?? String(sub.planId),
    alreadySetup: !!sub.setupCompletedAt || adminExists,
    expired: !licenceAllowsLogin(sub, nowIso),
  }
}

/** Strong, random initial password for OPM / Control accounts; shown once. */
export function generatedPassword(): string {
  return `Ssm@${randomBytes(12).toString('base64url')}A1`
}

function cleanEmail(v: unknown): string {
  return String(v ?? '').trim().toLowerCase().slice(0, 160)
}

function cleanName(v: unknown): string {
  return String(v ?? '').trim().slice(0, 100)
}

/**
 * Create the initial company users. Throws a human-readable Error on bad
 * input or a second setup attempt. Mutates `data` for use inside writeData.
 */
export async function createCompanyAccounts(
  data: Data,
  claim: Claim,
  input: { admin: AccountInput; opm?: AccountInput | null; control?: AccountInput | null },
  nowIso: string = new Date().toISOString(),
): Promise<CreatedAccount[]> {
  if (claim.expired) throw new Error('This licence has expired. Upgrade the subscription before creating accounts.')
  if (claim.alreadySetup) throw new Error('This company already has an Administrator. Sign in or use password reset.')
  const where = (u: Rec) => normalizeCompanyId(companyIdOf(u)) === claim.companyId
  const existing = [...rows(data, 'company_users'), ...rows(data, 'users')].filter(where)
  if (existing.some(u => String(u.role ?? '') === 'Administrator')) {
    throw new Error('This company already has an Administrator. Sign in or use password reset.')
  }

  const wanted: { account: AccountInput; role: string; generated: boolean }[] = []
  const admin = input.admin
  if (!cleanName(admin?.name) || !cleanEmail(admin?.email) || String(admin?.password ?? '').length < 10) {
    throw new Error('Enter the Administrator name, email and a password of at least 10 characters.')
  }
  wanted.push({ account: admin, role: 'Administrator', generated: false })
  for (const [key, role] of [['opm', 'Operations Manager'], ['control', 'Control Room']] as const) {
    const acc = input[key]
    if (!acc) continue
    if (!cleanName(acc.name) || !cleanEmail(acc.email)) throw new Error(`Enter the name and email for ${role}, or leave it blank.`)
    wanted.push({ account: acc, role, generated: true })
  }

  const seen = new Set(existing.map(u => cleanEmail(u.email)))
  for (const { account } of wanted) {
    const email = cleanEmail(account.email)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid email address.')
    if (seen.has(email)) throw new Error('That email is already in use for this company.')
    seen.add(email)
  }

  const created: CreatedAccount[] = []
  for (const { account, role, generated } of wanted) {
    const password = generated ? generatedPassword() : String(account.password)
    const rec: Rec = {
      id: `u-${randomUUID()}`,
      companyId: claim.companyId,
      name: cleanName(account.name),
      email: cleanEmail(account.email),
      role,
      status: 'Active',
      passwordHash: await hashPassword(password),
      mustChangePassword: 'true',
      sessionVersion: 1,
      createdAt: nowIso,
      createdBy: 'licence-key-setup',
    } as Rec
    for (const key of ['company_users', 'users']) {
      const v = (data as unknown as Record<string, unknown>)[key]
      if (Array.isArray(v)) (v as Rec[]).push(rec)
      else (data as unknown as Record<string, Rec[]>)[key] = [rec]
    }
    created.push({ name: String(rec.name), email: String(rec.email), role, password: generated ? password : undefined })
  }

  const subs = rows(data, 'subscriptions')
  const idx = subs.findIndex(s => String(s.id) === claim.subscription.id)
  if (idx >= 0) subs[idx] = { ...subs[idx], setupCompletedAt: nowIso, updatedAt: nowIso } as Rec
  rows(data, 'subscription_events').push(subscriptionEvent({
    id: `evt-${randomUUID()}`,
    subscriptionId: claim.subscription.id,
    companyId: claim.companyId,
    type: 'company_login_setup',
    actor: 'company_admin',
    detail: `Initial company accounts created after licence-key setup: ${created.map(c => c.role).join(', ')}.`,
    at: nowIso,
  }))

  return created
}
