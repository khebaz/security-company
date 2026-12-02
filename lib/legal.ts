/**
 * Phase 4 scaffolding — LEGAL (no legal advice; placeholders; NOT binding).
 *
 * Honest scope: this implements the *mechanism* (versioned draft docs,
 * append-only acceptance tracking, retention field, no-source rule,
 * activation gate) — NOT actual legal text approved by counsel. Every doc is
 * `status:'draft'`. Real subscription terms / privacy / refund / renewal /
 * tax / retention / no-source wording must be drafted and signed off by
 * qualified counsel in your jurisdiction(s) before any payment. Subscription
 * billing is separate from company payroll.
 */

import type { Rec } from './modules'
import type { Data } from './seed'
import { normalizeCompanyId, DEFAULT_COMPANY_ID } from './tenant.ts'

export const LEGAL_VERSION = '0.1.0-draft'
export const LEGAL_NOTICE = 'NOT LEGAL ADVICE. Draft placeholder only. Have qualified counsel draft and approve the binding text for your jurisdictions before accepting payment.'

export type LegalDocId =
  | 'subscription-terms' | 'privacy' | 'refund' | 'renewal' | 'tax' | 'retention' | 'no-source'

export type LegalDoc = {
  id: LegalDocId
  title: string
  version: string
  effectiveDate: string | null
  status: 'draft' | 'approved'
  requiresAcceptance: boolean
  /** placeholder body; replace with counsel-approved text */
  body: string
  notLegalAdvice: true
}

export const NO_SOURCE_CODE = `No source-code access. This is a centrally hosted multi-tenant SaaS. Customers never receive the application source code, server files, environment variables, secrets, database credentials, or internal business logic. All sensitive processing is server-side. (A browser-based app necessarily sends frontend HTML/JS; that is not source access.)`

export const LEGAL_DOCS: LegalDoc[] = [
  { id: 'subscription-terms', title: 'Subscription Terms', version: LEGAL_VERSION, effectiveDate: null, status: 'draft', requiresAcceptance: true, body: `[Draft placeholder] Four durations: 3 months $29, 6 months $59, 12 months $99, 24 months $199 (USD); identical suite features; optional company-website add-on (price TBD; not included here); no source-code access; server-controlled expiry; grace; no customer self-activation; no customer data shared across tenants. NOT LEGAL ADVICE.`, notLegalAdvice: true },
  { id: 'privacy', title: 'Privacy Policy', version: LEGAL_VERSION, effectiveDate: null, status: 'draft', requiresAcceptance: true, body: `[Draft placeholder] What we collect, why, retention, tenant isolation, no card storage, no source exposure, subprocessors (incl. payment provider TBD), your rights. NOT LEGAL ADVICE.`, notLegalAdvice: true },
  { id: 'refund', title: 'Refund Policy', version: LEGAL_VERSION, effectiveDate: null, status: 'draft', requiresAcceptance: true, body: `[Draft placeholder] Refund eligibility, timing, partial refunds, chargebacks/reversals, manual vs online payments, no auto-extension on refunded payment, retained data. NOT LEGAL ADVICE.`, notLegalAdvice: true },
  { id: 'renewal', title: 'Renewal Policy', version: LEGAL_VERSION, effectiveDate: null, status: 'draft', requiresAcceptance: true, body: `[Draft placeholder] Manual renewal first; no auto-recurring unless you enable; reminders 30/14/7/1; grace; expiry restricts access, never deletes data; renewal resumes. NOT LEGAL ADVICE.`, notLegalAdvice: true },
  { id: 'tax', title: 'Tax', version: LEGAL_VERSION, effectiveDate: null, status: 'draft', requiresAcceptance: true, body: `[Draft placeholder] VAT/GST/sales-tax handling, tax IDs, invoices/receipts, international sales, tax provider TBD; not tax advice. NOT LEGAL ADVICE.`, notLegalAdvice: true },
  { id: 'retention', title: 'Data Retention', version: LEGAL_VERSION, effectiveDate: null, status: 'draft', requiresAcceptance: true, body: `[Draft placeholder] Subscription expiry never auto-deletes tenant data; retained for a defined period; read-only recovery; then controlled export/deletion; immutable payment/audit logs retained. NOT LEGAL ADVICE.`, notLegalAdvice: true },
  { id: 'no-source', title: 'No Source-Code Access', version: LEGAL_VERSION, effectiveDate: null, status: 'draft', requiresAcceptance: true, body: `[Draft placeholder] ${NO_SOURCE_CODE} NOT LEGAL ADVICE.`, notLegalAdvice: true },
]

export type LegalAcceptance = {
  id: string; companyId: string; userId: string; email: string
  doc: LegalDocId; version: string; acceptedAt: string; ip?: string
}

export function legalDoc(id: string): LegalDoc | null {
  return LEGAL_DOCS.find(d => d.id === id) || null
}

export function acceptanceRequired(doc: string): boolean {
  const d = legalDoc(doc); return !!d?.requiresAcceptance
}

function acceptancesOf(data: Data): LegalAcceptance[] {
  const v = (data as unknown as { legal_acceptances?: LegalAcceptance[] }).legal_acceptances
  return Array.isArray(v) ? v : []
}

/** Whether `userId`/`email` in `companyId` accepted `doc` at `version` (default current). */
export function hasAccepted(
  data: Data, doc: LegalDocId, companyId: string, opts: { userId?: string; email?: string; version?: string } = {},
): boolean {
  const C = normalizeCompanyId(companyId)
  const version = opts.version ?? legalDoc(doc)?.version ?? LEGAL_VERSION
  return acceptancesOf(data).some(a =>
    a.doc === doc && a.version === version && a.companyId === C &&
    (!opts.userId || a.userId === opts.userId) &&
    (!opts.email || a.email.toLowerCase() === opts.email.toLowerCase())
  )
}

/** Required docs not yet accepted for this company/user. */
export function pendingLegalAcceptance(data: Data, companyId: string, userId?: string, email?: string): LegalDocId[] {
  return LEGAL_DOCS.filter(d => d.requiresAcceptance).map(d => d.id)
    .filter(id => !hasAccepted(data, id, companyId, { userId, email }))
}

/** Append-only acceptance record. */
export function recordAcceptance(
  data: Data, rec: { id: string; companyId?: string; userId?: string; email?: string; doc: string; version?: string; acceptedAt?: string; ip?: string },
): LegalAcceptance {
  const doc = legalDoc(rec.doc)
  if (!doc) throw new Error('unknown legal doc')
  const acceptance: LegalAcceptance = {
    id: rec.id, companyId: normalizeCompanyId(rec.companyId ?? DEFAULT_COMPANY_ID),
    userId: rec.userId ?? '', email: (rec.email ?? '').trim(),
    doc: doc.id, version: rec.version ?? doc.version, acceptedAt: rec.acceptedAt ?? new Date().toISOString(), ip: rec.ip,
  }
  const list = acceptancesOf(data)
  list.push(acceptance)
  ;(data as unknown as { legal_acceptances: LegalAcceptance[] }).legal_acceptances = list
  return acceptance
}

/** All acceptable docs must be accepted before activation (in ADDITION to verified payment). */
export function legalReady(data: Data, companyId: string, userId?: string, email?: string): boolean {
  return pendingLegalAcceptance(data, companyId, userId, email).length === 0
}

/** No-source rule (always true; never expose source). */
export const sourceExposureProtected = true
