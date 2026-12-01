import history from './payrollHistory.json'
import type { Rec } from './modules'
import type { Data } from './seed'
import { DEFAULT_RATE, PAY_SITES, slug } from './payroll'
import { companyIdOf, DEFAULT_COMPANY_ID, normalizeCompanyId } from './tenant'

type HistoryRow = { period: string; employee: string; bankAccount: string; site: string; days: number; rate: number; ph: number; rest: number; sick: number; annual: number; deductions: number; net: number }

const PAY_DEFAULTS: Record<string, string> = {
  dailyRate: String(DEFAULT_RATE), standardDays: '26', phFactor: '0.6667', restFactor: '1', sickFactor: '1.3333', annualFactor: '1.3333',
}

/** One-time payroll bootstrap: payroll settings, the three sites, the salary-sheet
 *  staff + bank accounts + deployment, and the May 2025–Sep 2026 paid history.
 *
 *  IMPORTANT: this runs only until the paid history has been imported once.
 *  Afterwards the users own the records — a guard or site they delete through
 *  the app must stay deleted. (Before this guard existed, deleting "Willie
 *  O. Kenosi" or "Bosele Kotsedi" did nothing: every GET re-created their
 *  staff and deployment rows from the pay history.)
 *
 *  MULTI-TENANT: scoped to `companyId` (default `port-sahara`). Port Sahara's
 *  paid history + sites are imported ONLY for `port-sahara`. It never touches
 *  another company's rows, never injects Port Sahara staff/payroll into other
 *  tenants, and never wipes other companies' `settings`. */
export function ensurePayrollSetup(data: Data, companyId: string = DEFAULT_COMPANY_ID): boolean {
  let changed = false
  const C = normalizeCompanyId(companyId)
  const isPortSahara = C === DEFAULT_COMPANY_ID

  const settingsList = (data.settings ||= [])
  let settings = settingsList.find(s => companyIdOf(s) === C)
  if (!settings) {
    settings = { id: 'company', companyId: C }
    settingsList.push(settings)
    changed = true
  }
  for (const [k, v] of Object.entries(PAY_DEFAULTS)) {
    if (settings[k] === undefined || settings[k] === '') { settings[k] = v; changed = true }
  }
  // do NOT replace data.settings wholesale; other companies' settings are kept.

  // The bootstrap is one-time. `payrollSetupDone` is the durable marker; the
  // imported-rows check keeps older stores working before the flag is written.
  if (settings.payrollSetupDone === 'true') return changed
  if ((data.payroll || []).some(r => String(r.source) === 'import' && companyIdOf(r) === C)) {
    settings.payrollSetupDone = 'true'
    return true
  }
  if (!isPortSahara) {
    settings.payrollSetupDone = 'true'
    return true
  }

  const sites = (data.sites ||= [])
  for (const name of PAY_SITES) {
    if (!sites.some(s => String(s.name) === name && companyIdOf(s) === C)) {
      sites.push({ id: `site-pay-${slug(name)}`, name, client: '', location: '', guardsAssigned: 5, coverage: '24 hours', status: 'Covered', companyId: C })
      changed = true
    }
  }

  const staff = (data.staff ||= [])
  const ownStaff = staff.filter(s => companyIdOf(s) === C)
  const nums = ownStaff.map(s => Number(/^PS-(\d+)/.exec(String(s.empNo))?.[1])).filter(Boolean)
  let nextEmp = (nums.length ? Math.max(...nums) : 1000) + 1
  const people = new Map<string, { site: string; account: string }>()
  for (const h of history as HistoryRow[]) {
    const cur = people.get(h.employee) || { site: h.site, account: '' }
    if (!cur.account && h.bankAccount) cur.account = h.bankAccount
    if (!cur.site && h.site) cur.site = h.site
    people.set(h.employee, cur)
  }
  for (const [name, info] of people) {
    let rec = ownStaff.find(s => String(s.name) === name)
    if (!rec) {
      rec = { id: `staff-pay-${slug(name)}`, name, empNo: `PS-${nextEmp++}`, role: 'Security Guard', site: info.site, phone: '', startDate: '2025-05-01', status: 'Active', bankAccount: info.account, dailyRate: DEFAULT_RATE, payrollActive: 'Yes', companyId: C }
      staff.push(rec)
      changed = true
    } else {
      if (!rec.bankAccount && info.account) { rec.bankAccount = info.account; changed = true }
      if (!rec.site && info.site) { rec.site = info.site; changed = true }
      if (rec.dailyRate === undefined || rec.dailyRate === '') { rec.dailyRate = DEFAULT_RATE; changed = true }
    }
  }

  const dep = (data.deployment ||= [])
  for (const [name, info] of people) {
    const rows = dep.filter(d => String(d.guard) === name && companyIdOf(d) === C)
    if (!rows.length) {
      dep.push({ id: `dep-pay-${slug(name)}`, guard: name, site: info.site, shiftPattern: 'Rotating 12h', from: '2025-05-01', status: 'Deployed', companyId: C })
      changed = true
    } else if (rows.every(d => !d.site)) {
      rows[0].site = info.site; changed = true
    }
  }

  const payroll = (data.payroll ||= [])
  const ownPayroll = payroll.filter(r => companyIdOf(r) === C)
  const seen = new Set(ownPayroll.map(r => `${r.source || 'manual'}|${r.period}|${r.employee}`))
  for (const h of history as HistoryRow[]) {
    const key = `import|${h.period}|${h.employee}`
    if (seen.has(key)) continue
    payroll.push({ id: `pay-${slug(h.employee)}-${h.period}`, ...h, hours: 0, sites: h.site, status: 'Paid', source: 'import', companyId: C })
    seen.add(key)
    changed = true
  }

  settings.payrollSetupDone = 'true'
  return true
}
