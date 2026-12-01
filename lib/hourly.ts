/**
 * Hourly on-post monitoring — pure helpers (no server-only imports) so they
 * can be tested and shared by the guard app, API and portal.
 *
 * Botswana (Africa/Gaborone) is CAT UTC+2 and does not currently use DST, but
 * every bucket stores local time AND UTC so night shifts and future timezone
 * changes cannot silently move an hour.
 */

import type { Rec } from './modules'
import type { Data } from './seed'

export const DEFAULT_TZ = 'Africa/Gaborone'
export const DEFAULT_GRACE_MINUTES = 10

export type HourBucket = {
  timezone: string
  dateLocal: string // YYYY-MM-DD
  hourLocal: number // 0-23
  hourStartLocal: string // ISO-like local wall time
  hourEndLocal: string
  hourStartUtc: string // ISO UTC
  hourEndUtc: string
  hourKeyParts: { dateLocal: string; hourLocal: number; timezone: string }
}

const pad = (n: number, len = 2) => String(n).padStart(len, '0')

function partsInZone(instant: Date, timeZone: string): { year: number; month: number; day: number; hour: number; minute: number; second: number } {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  })
  const out: Record<string, string> = {}
  for (const p of dtf.formatToParts(instant)) if (p.type !== 'literal') out[p.type] = p.value
  return {
    year: Number(out.year), month: Number(out.month), day: Number(out.day),
    hour: Number(out.hour), minute: Number(out.minute), second: Number(out.second),
  }
}

/** Offset of `timeZone` at `instant`, in minutes ahead of UTC. */
function offsetMinutes(timeZone: string, instant: Date): number {
  const p = partsInZone(instant, timeZone)
  const asUTC = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
  return Math.round((asUTC - instant.getTime()) / 60000)
}

/** Convert a local wall-clock hour in `timeZone` to UTC. */
export function zonedHourToUtc(dateLocal: string, hourLocal: number, timeZone: string): Date {
  const [y, m, d] = dateLocal.split('-').map(Number)
  const naive = Date.UTC(y, m - 1, d, hourLocal, 0, 0)
  // Two passes handle a one-time offset change at the target instant.
  let guess = naive
  for (let i = 0; i < 2; i++) {
    const off = offsetMinutes(timeZone, new Date(guess))
    guess = naive - off * 60000
  }
  return new Date(guess)
}

export function hourBucket(now: Date, timeZone = DEFAULT_TZ): HourBucket {
  const p = partsInZone(now, timeZone)
  const dateLocal = `${p.year}-${pad(p.month)}-${pad(p.day)}`
  const hourLocal = p.hour
  const hourStartUtc = zonedHourToUtc(dateLocal, hourLocal, timeZone)
  const hourEndUtc = new Date(hourStartUtc.getTime() + 3600_000)
  const endLocal = partsInZone(hourEndUtc, timeZone)
  return {
    timezone: timeZone,
    dateLocal,
    hourLocal,
    hourStartLocal: `${dateLocal}T${pad(hourLocal)}:00:00`,
    hourEndLocal: `${endLocal.year}-${pad(endLocal.month)}-${pad(endLocal.day)}T${pad(endLocal.hour)}:00:00`,
    hourStartUtc: hourStartUtc.toISOString(),
    hourEndUtc: hourEndUtc.toISOString(),
    hourKeyParts: { dateLocal, hourLocal, timezone: timeZone },
  }
}

export function hourKeyFor(siteId: string, post: string, guardId: string, hourStartUtc: string): string {
  return [siteId, post, guardId, hourStartUtc].map(s => String(s ?? '').trim()).join('|')
}

export function isLate(submittedAtUtc: string, hourEndUtc: string, graceMinutes = DEFAULT_GRACE_MINUTES): boolean {
  const sub = Date.parse(submittedAtUtc)
  const end = Date.parse(hourEndUtc)
  if (!Number.isFinite(sub) || !Number.isFinite(end)) return false
  return sub > end + graceMinutes * 60_000
}

/** Minutes after midnight for "HH:MM"; null when unparseable. */
function timeToMinutes(value: unknown): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(value ?? '').trim())
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (!Number.isInteger(h) || !Number.isInteger(min) || h > 23 || min > 59) return null
  return h * 60 + min
}

/** Whole days since 1970-01-01 for a YYYY-MM-DD string. */
function dayNumber(dateLocal: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateLocal || '').slice(0, 10))
  if (!m) return null
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000
}

type ShiftWindow = { start: number; end: number } // minutes after midnight

/**
 * Shift window for a deployment/roster pattern. Handles:
 *   "Day" → 06:00–18:00, "Night" → 18:00–06:00,
 *   "Morning 06:00–18:00", "18:00-06:00", etc.
 * Returns null for a rotating pattern with no fixed hours ("Rotating 12h").
 */
function shiftWindow(pattern: unknown): ShiftWindow | null {
  const s = String(pattern ?? '').trim().toLowerCase()
  if (!s) return null
  const times = /(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})/.exec(s)
  if (times) {
    return { start: Number(times[1]) * 60 + Number(times[2]), end: Number(times[3]) * 60 + Number(times[4]) }
  }
  if (/^day\b/.test(s) || /\bday shift\b/.test(s)) return { start: 6 * 60, end: 18 * 60 }
  if (/^night\b/.test(s) || /\bnight shift\b/.test(s)) return { start: 18 * 60, end: 6 * 60 }
  return null
}

function inWindow(w: ShiftWindow, hourLocal: number): boolean {
  const cur = hourLocal * 60
  return w.end > w.start ? cur >= w.start && cur < w.end : cur >= w.start || cur < w.end
}

/**
 * Whether a guard's attendance row puts them on duty for the queried hour.
 * Covers cross-midnight shifts and open (not yet clocked out) rows.
 * Returns null when the guard has no usable attendance for that day/night.
 */
function attendanceCovers(rows: Rec[], guard: string, dateLocal: string, hourLocal: number): boolean | null {
  const today = dayNumber(dateLocal)
  if (today == null) return null
  const cur = today * 24 * 60 + hourLocal * 60
  let saw = false

  for (const a of rows) {
    if (String(a.guard || '').trim() !== guard) continue
    const dNum = dayNumber(String(a.date || ''))
    if (dNum == null) continue
    // A night shift started yesterday still covers the small hours of today.
    if (dNum !== today && dNum !== today - 1) continue
    const startMin = timeToMinutes(a.clockIn)
    if (startMin == null) continue
    saw = true
    const start = dNum * 24 * 60 + startMin
    const outMin = timeToMinutes(a.clockOut)
    let end: number
    if (outMin == null) {
      // Still clocked in. A 12-hour rotation is the longest single post
      // shift, so a forgotten clock-out cannot claim duty indefinitely.
      end = start + 12 * 60
    } else {
      const outDay = dayNumber(String(a.clockOutDate || a.date || '')) ?? dNum
      end = outDay * 24 * 60 + outMin
      if (end <= start) end += 24 * 60 // clocked out after midnight
    }
    if (cur >= start && cur < end) return true
  }

  return saw ? false : null
}

/** Whether a per-guard roster entry schedules them for the queried hour. */
function rosterCovers(rows: Rec[], guard: string, siteName: string, dateLocal: string, hourLocal: number): boolean | null {
  let saw = false
  for (const r of rows) {
    if (String(r.guard || r.name || '').trim() !== guard) continue
    if (String(r.site || '').trim().toLowerCase() !== siteName.trim().toLowerCase()) continue
    if (String(r.date || '').slice(0, 10) !== dateLocal) continue
    const w = shiftWindow(r.shift || r.shiftPattern)
    if (!w) continue
    saw = true
    if (inWindow(w, hourLocal)) return true
  }
  return saw ? false : null
}

/**
 * Active staff expected to report for a site at a local date/hour.
 *
 * A post normally runs two guards on a 12-hour rotation, so not everyone
 * deployed to a site is on duty at once. A guard is expected only when:
 *   - their attendance row covers this hour (clocked in, incl. night shifts),
 *   - a roster entry schedules them for this hour, or
 *   - their deployment shift pattern is Day/Night or has explicit hours.
 *
 * When a site has no clock-in/roster information at all yet, nobody is named
 * as expected; the monitoring row shows "unstaffed" instead of blaming every
 * deployed guard.
 */
export function expectedGuards(data: Data, siteName: string, dateLocal: string, hourLocal: number): string[] {
  const staff = (data.staff || []) as Rec[]
  const activeNames = new Set(staff.filter(s => String(s.status || 'Active') === 'Active').map(s => String(s.name).trim()))
  const out = new Set<string>()

  const deployments = ((data.deployment || []) as Rec[]).filter(d =>
    String(d.status || 'Deployed') === 'Deployed' &&
    String(d.site || '').trim().toLowerCase() === siteName.trim().toLowerCase() &&
    activeNames.has(String(d.guard || d.name || '').trim())
  )
  if (!deployments.length) return []

  const attendanceRows = (data.attendance || []) as Rec[]
  const rosterRows = (data.rosters || []) as Rec[]

  for (const d of deployments) {
    const name = String(d.guard || d.name || '').trim()
    if (!name) continue

    const byAttendance = attendanceCovers(attendanceRows, name, dateLocal, hourLocal)
    if (byAttendance === true) { out.add(name); continue }
    if (byAttendance === false) continue

    const byRoster = rosterCovers(rosterRows, name, siteName, dateLocal, hourLocal)
    if (byRoster === true) { out.add(name); continue }
    if (byRoster === false) continue

    const w = shiftWindow(d.shiftPattern)
    if (w) {
      if (inWindow(w, hourLocal)) out.add(name)
      continue
    }

    // Rotating pattern with no fixed hours and no clock-in: nobody can be
    // named as "on duty" for this hour, so it is not treated as expected.
    // (Expecting every deployed guard caused 4–5 false "missing" rows when
    // posts run two guards on a 12-hour rotation.)
  }

  return [...out].sort()
}

export type MonitoringRow = {
  siteId: string
  siteName: string
  post: string
  hourStartUtc: string
  hourEndUtc: string
  hourStartLocal: string
  expected: string[]
  reported: string[]
  missing: string[]
  late: string[]
  expectedCount: number
  reportedCount: number
  lateCount: number
  missedCount: number
  coveragePct: number
  lastReportAt: string
  status: 'ok' | 'late' | 'missed' | 'critical' | 'empty' | 'unstaffed'
}

export function buildSiteMonitoring(
  data: Data,
  hourStartUtc: string,
  timeZone = DEFAULT_TZ,
  graceMinutes = DEFAULT_GRACE_MINUTES,
): MonitoringRow[] {
  const bucket = hourBucket(new Date(hourStartUtc), timeZone)
  // Re-anchor to the exact hour if caller passed a non-top-of-hour timestamp.
  const anchored = hourBucket(zonedHourToUtc(bucket.dateLocal, bucket.hourLocal, timeZone), timeZone)
  const hStart = anchored.hourStartUtc
  const hEnd = anchored.hourEndUtc

  const sites = (data.sites || []) as Rec[]
  const reports = ((data['hourly-reports'] || []) as Rec[]).filter(r => String(r.hourStartUtc || '') === hStart)
  const rows: MonitoringRow[] = []

  const siteNames = sites.length ? sites.map(s => String(s.name)) : ['All sites']
  const deployments = (data.deployment || []) as Rec[]
  for (const siteName of siteNames) {
    const site = sites.find(s => String(s.name) === siteName)
    const siteId = String(site?.id || siteName)
    const hasDeployedGuards = deployments.some(d =>
      String(d.status || 'Deployed') === 'Deployed' &&
      String(d.site || '').trim().toLowerCase() === siteName.trim().toLowerCase()
    )
    const posts = [siteName] // site == post unless a posts module is added later
    for (const post of posts) {
      const expected = expectedGuards(data, siteName, anchored.dateLocal, anchored.hourLocal)
      const siteReports = reports.filter(r => String(r.siteName || '').toLowerCase() === siteName.toLowerCase() && String(r.post || siteName).toLowerCase() === post.toLowerCase())
      const reported = [...new Set(siteReports.filter(r => String(r.status) !== 'missed').map(r => String(r.guardName || '')))].filter(Boolean).sort()
      const late = [...new Set(siteReports.filter(r => String(r.status) === 'late').map(r => String(r.guardName || '')))].filter(Boolean).sort()
      const missedRecords = [...new Set(siteReports.filter(r => String(r.status) === 'missed').map(r => String(r.guardName || '')))].filter(Boolean).sort()
      const missing = expected.filter(g => !reported.includes(g))
      const missed = [...new Set([...missedRecords, ...missing])].sort()
      const lastReportAt = siteReports.reduce((max, r) => {
        const t = String(r.serverReceivedAt || r.submittedAtClient || '')
        return t > max ? t : max
      }, '')
      const expectedCount = expected.length
      const reportedCount = reported.length
      const coveragePct = expectedCount ? Math.min(100, Math.round((reportedCount / expectedCount) * 100)) : (reportedCount ? 100 : 0)
      const lateCount = late.length
      const missedCount = missed.length
      const status: MonitoringRow['status'] = expectedCount === 0 && reportedCount === 0
        ? (hasDeployedGuards ? 'unstaffed' : 'empty')
        : missedCount > 0 ? (coveragePct < 50 ? 'critical' : 'missed')
        : lateCount > 0 ? 'late' : 'ok'

      rows.push({
        siteId, siteName, post, hourStartUtc: hStart, hourEndUtc: hEnd, hourStartLocal: anchored.hourStartLocal,
        expected, reported, missing: missed, late, expectedCount, reportedCount, lateCount, missedCount,
        coveragePct, lastReportAt, status,
      })
    }
  }

  return rows
}
