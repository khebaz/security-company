import type { Rec } from './modules'
import type { Data } from './seed'

export const PAY_SITES = ['Mabutsane TX', 'Jwaneng TX', 'Senyamadi TX']
export const DEFAULT_RATE = 122.31

export type PayConfig = {
  dailyRate: number
  standardDays: number
  phFactor: number
  restFactor: number
  sickFactor: number
  annualFactor: number
  /** Hours in one standard shift; also the divisor for hourly deductions. */
  shiftHours: number
}

export function payConfig(settings?: Rec): PayConfig {
  const n = (v: unknown, d: number) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d)
  return {
    dailyRate: n(settings?.dailyRate, DEFAULT_RATE),
    standardDays: n(settings?.standardDays, 26),
    phFactor: n(settings?.phFactor, 2 / 3),
    restFactor: n(settings?.restFactor, 1),
    sickFactor: n(settings?.sickFactor, 4 / 3),
    annualFactor: n(settings?.annualFactor, 4 / 3),
    shiftHours: n(settings?.shiftHours, 12),
  }
}

export const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100
export const money2 = (n: number | string) => `P ${r2(Number(n)).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export const periodOf = (d: string | Date) => (typeof d === 'string' ? d : d.toISOString()).slice(0, 7)

export function periodLabel(p: string): string {
  const [y, m] = p.split('-').map(Number)
  if (!y || !m) return p
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
}

export function recentPeriods(count = 18, from = new Date()): { value: string; label: string }[] {
  const out: { value: string; label: string }[] = []
  for (let i = 0; i < count; i++) {
    const d = new Date(from.getFullYear(), from.getMonth() - i, 1)
    const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    out.push({ value, label: periodLabel(value) })
  }
  return out
}

export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export function monthBounds(period: string): { start: string; end: string } {
  const [y, m] = period.split('-').map(Number)
  const last = new Date(y, m, 0).getDate()
  return { start: `${period}-01`, end: `${period}-${String(last).padStart(2, '0')}` }
}

export function minutesBetween(a: unknown, b: unknown): number {
  const t = (v: unknown) => (/^\d{1,2}:\d{2}$/.test(String(v || '')) ? String(v).split(':').map(Number) : null)
  const x = t(a), y = t(b)
  if (!x || !y) return 0
  let m = y[0] * 60 + y[1] - (x[0] * 60 + x[1])
  if (m < 0) m += 1440
  return m
}

export function isConfirmed(a: Rec): boolean {
  if (a.state === 'Confirmed' || (a.state === 'Open' && a.clockOut)) return true
  return a.status === 'Present' && Boolean(a.clockOut)
}

export function calcNet(r: Record<string, string | number>): number {
  return r2(
    Number(r.days || 0) * Number(r.rate || 0) +
    Number(r.ph || 0) + Number(r.rest || 0) + Number(r.sick || 0) + Number(r.annual || 0) -
    Number(r.deductions || 0) - Number(r.hourlyDeduction || 0),
  )
}

function leaveDaysIn(l: Rec, period: string): number {
  const { start, end } = monthBounds(period)
  const from = String(l.from || '')
  const to = String(l.to || '')
  if (!from || !to || to < start || from > end) return 0
  const a = new Date((from > start ? from : start) + 'T00:00:00')
  const b = new Date((to < end ? to : end) + 'T00:00:00')
  const days = Math.round((b.getTime() - a.getTime()) / 86400000) + 1
  return Math.max(0, days)
}

export type PayLine = Record<string, string | number>

export type HourlyPayDay = {
  date: string
  /** Hours the guard was clocked in for that shift. */
  expectedHours: number
  /** Hours proven by on-post hourly reports (each report = 1 hour). */
  reportedHours: number
}

const DAY_MS = 86_400_000

function dayNumberOf(value: unknown): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? '').trim())
  if (!m) return null
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DAY_MS
}

function clockMinutes(value: unknown): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(value ?? '').trim())
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (!Number.isInteger(h) || !Number.isInteger(min) || h > 23 || min > 59) return null
  return h * 60 + min
}

type ShiftWindow = { date: string; startAbs: number; endAbs: number }

/**
 * Worked days/hours from the hourly on-post reports.
 *
 * Each accepted hourly report proves one hour on post. A missed hour is
 * treated as one hour off duty. A night shift that runs past midnight is
 * credited to the day it started on, so one 12-hour shift is always one paid
 * day (never two). Days where the site had no hourly reports at all are
 * treated as un-monitored (full shift) so historic months and sites that do
 * not use hourly reporting yet are not wiped out.
 */
export function hourlyPayDays(data: Data, guardName: string, period: string, shiftHours = 12): HourlyPayDay[] {
  const shiftMin = Math.max(1, Math.round(shiftHours * 60))
  const { start, end } = monthBounds(period)
  const startNum = dayNumberOf(start)
  const endNum = dayNumberOf(end)
  // A shift that starts on the last day of the previous month can still be
  // running at the start of this one — and one that starts on the last day of
  // this month can finish in the next one.
  const inScope = (date: string) => {
    const n = dayNumberOf(date)
    return n != null && startNum != null && endNum != null && n >= startNum - 1 && n <= endNum + 1
  }

  const confirmed = ((data.attendance || []) as Rec[]).filter(a =>
    String(a.guard || '') === guardName && isConfirmed(a) && inScope(String(a.date || ''))
  )
  const allRows = ((data['hourly-reports'] || []) as Rec[]).filter(r =>
    String(r.status || '') !== 'voided' && inScope(String(r.dateLocal || ''))
  )
  const mine = allRows.filter(r =>
    String(r.guardName || r.guard || '') === guardName && String(r.status || '') !== 'missed'
  )
  const sites = new Set(confirmed.map(a => String(a.site || '').trim().toLowerCase()).filter(Boolean))
  const monitoredDays = new Set(
    allRows
      .filter(r => !sites.size || sites.has(String(r.siteName || '').trim().toLowerCase()))
      .map(r => String(r.dateLocal || '').slice(0, 10))
      .filter(Boolean),
  )

  type Day = { slots: Set<number>; fallbackMin: number; exactMin: number }
  const byDay = new Map<string, Day>()
  const dayFor = (date: string) => {
    const cur = byDay.get(date) || { slots: new Set<number>(), fallbackMin: 0, exactMin: 0 }
    byDay.set(date, cur)
    return cur
  }

  const shifts: ShiftWindow[] = []
  for (const a of confirmed) {
    const date = String(a.date || '').slice(0, 10)
    const dNum = dayNumberOf(date)
    if (dNum == null) continue
    const day = dayFor(date)
    const startMin = clockMinutes(a.clockIn)
    if (startMin == null) {
      // Clock-in time missing: credit a standard shift on that date.
      day.fallbackMin += shiftMin
      day.exactMin += shiftMin
      continue
    }
    const startAbs = dNum * 1440 + startMin
    const outMin = clockMinutes(a.clockOut)
    let endAbs: number
    if (outMin == null) {
      // Still clocked in: a 12-hour rotation is the longest single shift.
      endAbs = startAbs + shiftMin
    } else {
      const outDay = dayNumberOf(a.clockOutDate || a.date) ?? dNum
      endAbs = outDay * 1440 + outMin
      while (endAbs <= startAbs) endAbs += 1440 // clocked out after midnight
      endAbs = Math.min(endAbs, startAbs + shiftMin)
    }
    shifts.push({ date, startAbs, endAbs })
    day.exactMin += Math.min(shiftMin, Math.max(0, endAbs - startAbs))
    const firstHour = Math.floor(startAbs / 60)
    const lastHour = Math.ceil(endAbs / 60) - 1
    for (let h = firstHour; h <= lastHour; h++) day.slots.add(h % 24)
  }

  // Attribute each report to the shift it falls inside (so a 00:30 report on
  // a night shift counts against the day the shift started).
  const reportedByDay = new Map<string, Set<number>>()
  const monitoredByDay = new Set<string>()
  for (const r of mine) {
    const date = String(r.dateLocal || '').slice(0, 10)
    const hour = Number(r.hourLocal)
    if (!date || !Number.isInteger(hour) || hour < 0 || hour > 23) continue
    const dNum = dayNumberOf(date)
    if (dNum == null) continue
    const blockStart = (dNum * 24 + hour) * 60
    const blockEnd = blockStart + 60
    const shift = shifts.find(s => blockStart < s.endAbs && blockEnd > s.startAbs)
    const target = shift?.date || (byDay.has(date) ? date : null)
    if (!target) continue
    monitoredByDay.add(target)
    const set = reportedByDay.get(target) || new Set<number>()
    set.add(dNum * 24 + hour)
    reportedByDay.set(target, set)
  }

  return [...byDay.keys()]
    .filter(date => date.slice(0, 7) === period)
    .sort()
    .map(date => {
      const day = byDay.get(date)!
      const expectedHours = r2(Math.min(shiftHours, (day.slots.size * 60 + day.fallbackMin) / 60))
      const reportedHours = (monitoredDays.has(date) || monitoredByDay.has(date))
        ? r2(Math.min(expectedHours, reportedByDay.get(date)?.size || 0))
        : r2(Math.min(shiftHours, day.exactMin / 60))
      return { date, expectedHours, reportedHours }
    })
}

export function runPayroll(data: Data, period: string, existing: Rec[] = []): PayLine[] {
  const cfg = payConfig(data.settings?.[0])
  const { start, end } = monthBounds(period)
  const holidays = (data.holidays || []).filter(h => String(h.date || '').slice(0, 7) === period && String(h.status || 'Active') !== 'Inactive')
  const att = (data.attendance || []).filter(a => String(a.date || '').slice(0, 7) === period && isConfirmed(a))
  const leave = (data.leave || []).filter(l => l.status === 'Approved' && leaveDaysIn(l, period) > 0)
  const paySites = new Set(PAY_SITES)
  const deployed = new Map((data.deployment || []).filter(d => d.status === 'Deployed').map(d => [String(d.guard), String(d.site)]))
  const hourlyNames = new Set(((data['hourly-reports'] || []) as Rec[])
    .filter(r => String(r.dateLocal || '').slice(0, 7) === period && String(r.status || '') !== 'voided')
    .map(r => String(r.guardName || r.guard || '')))
  const active = (name: string) => att.some(a => a.guard === name) || leave.some(l => l.guard === name) || hourlyNames.has(name)
  const staff = (data.staff || []).filter(s =>
    (s.role === 'Security Guard' || s.role === 'Site Supervisor') &&
    String(s.status || '') !== 'Suspended' && String(s.payrollActive || 'Yes') !== 'No' &&
    (paySites.has(deployed.get(String(s.name)) || '') || att.some(a => a.guard === s.name) || hourlyNames.has(String(s.name))) &&
    active(String(s.name)))

  return staff.map(s => {
    const name = String(s.name)
    const mine = att.filter(a => a.guard === name)
    const payDays = hourlyPayDays(data, name, period, cfg.shiftHours)
    const days = payDays.filter(d => d.expectedHours > 0).length
    const hours = r2(payDays.reduce((n, d) => n + d.reportedHours, 0))
    const rate = Number(s.dailyRate) > 0 ? Number(s.dailyRate) : cfg.dailyRate
    // One missed hourly report = one hour off duty, priced at the hourly
    // share of the guard's own daily rate.
    const hourlyDeduction = r2(payDays.reduce((n, d) =>
      n + Math.max(0, d.expectedHours - d.reportedHours) * (rate / cfg.shiftHours), 0))
    const bySite = new Map<string, { dates: Set<string>; mins: number }>()
    for (const a of mine) {
      const site = String(a.site || s.site || 'Unassigned')
      const cur = bySite.get(site) || { dates: new Set<string>(), mins: 0 }
      cur.dates.add(String(a.date)); cur.mins += minutesBetween(a.clockIn, a.clockOut)
      bySite.set(site, cur)
    }
    const siteLines = [...bySite.entries()].map(([site, v]) => `${site} ${v.dates.size}d · ${(v.mins / 60).toFixed(1)}h`).join(' / ')
    const primary = [...bySite.entries()].sort((a, b) => b[1].dates.size - a[1].dates.size)[0]?.[0] || String(s.site || '')
    const mineLeave = leave.filter(l => l.guard === name)
    const sickDays = mineLeave.filter(l => l.type === 'Sick').reduce((n, l) => n + leaveDaysIn(l, period), 0)
    const annualDays = mineLeave.filter(l => l.type === 'Annual').reduce((n, l) => n + leaveDaysIn(l, period), 0)
    const ph = holidays.length * rate * cfg.phFactor
    const sick = sickDays * rate * cfg.sickFactor
    const annual = annualDays * rate * cfg.annualFactor
    const prior = existing.find(r => String(r.period) === period && String(r.employee) === name && r.source !== 'import')
    const deductions = Number(prior?.deductions || 0)
    const base: Record<string, string | number> = {
      employee: name,
      period,
      site: primary,
      sites: siteLines,
      days,
      hours,
      hoursExpected: r2(payDays.reduce((n, d) => n + d.expectedHours, 0)),
      hourlyDeduction,
      rate,
      ph: r2(ph),
      rest: Number(prior?.rest || 0),
      sick: r2(sick),
      annual: r2(annual),
      deductions,
      net: 0,
      status: prior?.status === 'Paid' ? 'Paid' : prior?.status === 'Approved' ? 'Approved' : 'Draft',
      source: 'auto',
    }
    base.net = calcNet(base)
    return base
  })
}

/** One-time payroll bootstrap lives in ./payrollSetup so this module stays
 *  importable by the client bundle and by node:test (no JSON import). */

