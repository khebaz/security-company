import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { hourlyPayDays, runPayroll } from './payroll.ts'
import type { Data } from './seed.ts'

const RATE = 122.31
const SITE = 'Jwaneng TX'

function makeData(opts: {
  reports?: { date: string; hour: number; guard?: string; status?: string; site?: string }[]
  attendance?: Record<string, string | number>[]
}): Data {
  const hourly = (opts.reports || []).map((r, i) => ({
    id: `hr-${i}`,
    guardName: r.guard || 'Guard One',
    guard: r.guard || 'Guard One',
    siteName: r.site || SITE,
    post: r.site || SITE,
    dateLocal: r.date,
    hourLocal: r.hour,
    hourStartUtc: `${r.date}T${String(r.hour).padStart(2, '0')}:00:00.000Z`,
    status: r.status || 'on-post',
  }))
  return {
    settings: [{ id: 'company', dailyRate: String(RATE), shiftHours: '12', standardDays: '26', phFactor: '0.6667', restFactor: '1', sickFactor: '1.3333', annualFactor: '1.3333' }],
    staff: [{ id: 'g1', name: 'Guard One', empNo: 'P1', role: 'Security Guard', status: 'Active', site: SITE, dailyRate: RATE }],
    deployment: [{ id: 'd1', guard: 'Guard One', site: SITE, status: 'Deployed', shiftPattern: 'Rotating 12h' }],
    attendance: opts.attendance || [
      { id: 'a1', guard: 'Guard One', date: '2026-11-30', site: SITE, clockIn: '06:00', clockOut: '18:00', state: 'Confirmed' },
    ],
    'hourly-reports': hourly,
    sites: [{ id: 's1', name: SITE }],
    leave: [], holidays: [], payroll: [],
    incidents: [], patrols: [], services: [], towns: [], why: [], steps: [], contacts: [], slides: [], cameras: [], chat: [], audit: [],
  } as unknown as Data
}

const twelve = (status = 'on-post') =>
  Array.from({ length: 12 }, (_, i) => ({ date: '2026-11-30', hour: i + 6, status }))

describe('hourlyPayDays', () => {
  it('credits one hour per accepted report', () => {
    const days = hourlyPayDays(makeData({ reports: twelve() }), 'Guard One', '2026-11', 12)
    assert.equal(days.length, 1)
    assert.equal(days[0]!.expectedHours, 12)
    assert.equal(days[0]!.reportedHours, 12)
  })

  it('counts a missed hour as an hour off duty', () => {
    const days = hourlyPayDays(makeData({ reports: twelve().slice(0, 10) }), 'Guard One', '2026-11', 12)
    assert.equal(days[0]!.reportedHours, 10)
  })

  it('ignores missed/cron rows and duplicate hours', () => {
    const reports = [...twelve(), { date: '2026-11-30', hour: 10 }, { date: '2026-11-30', hour: 11, status: 'missed' }]
    const days = hourlyPayDays(makeData({ reports }), 'Guard One', '2026-11', 12)
    assert.equal(days[0]!.reportedHours, 12)
  })

  it('leaves a day with no hourly data at all un-monitored', () => {
    const days = hourlyPayDays(makeData({ reports: [] }), 'Guard One', '2026-11', 12)
    assert.equal(days[0]!.expectedHours, 12)
    assert.equal(days[0]!.reportedHours, 12)
  })

  it('credits a night shift past midnight to the day it started', () => {
    const data = makeData({
      attendance: [
        { id: 'a1', guard: 'Guard One', date: '2026-11-30', site: SITE, clockIn: '18:00', clockOut: '06:00', clockOutDate: '2026-12-01', state: 'Confirmed' },
      ],
      reports: [
        ...[18, 19, 20, 21, 22, 23].map(hour => ({ date: '2026-11-30', hour })),
        ...[0, 1, 2, 3, 4, 5].map(hour => ({ date: '2026-12-01', hour })),
      ],
    })
    const days = hourlyPayDays(data, 'Guard One', '2026-11', 12)
    assert.equal(days.length, 1)
    assert.equal(days[0]!.date, '2026-11-30')
    assert.equal(days[0]!.expectedHours, 12)
    assert.equal(days[0]!.reportedHours, 12)
  })

  it('counts the after-midnight half as missing hours on the same shift', () => {
    const data = makeData({
      attendance: [
        { id: 'a1', guard: 'Guard One', date: '2026-11-30', site: SITE, clockIn: '18:00', clockOut: '06:00', clockOutDate: '2026-12-01', state: 'Confirmed' },
      ],
      reports: [18, 19, 20, 21, 22, 23].map(hour => ({ date: '2026-11-30', hour })),
    })
    const days = hourlyPayDays(data, 'Guard One', '2026-11', 12)
    assert.equal(days.length, 1)
    assert.equal(days[0]!.expectedHours, 12)
    assert.equal(days[0]!.reportedHours, 6)
  })

  it('still monitors a night shift that only reported after midnight', () => {
    const data = makeData({
      attendance: [
        { id: 'a1', guard: 'Guard One', date: '2026-11-30', site: SITE, clockIn: '18:00', clockOut: '06:00', clockOutDate: '2026-12-01', state: 'Confirmed' },
      ],
      reports: [0, 1, 2, 3, 4, 5].map(hour => ({ date: '2026-12-01', hour })),
    })
    const days = hourlyPayDays(data, 'Guard One', '2026-11', 12)
    assert.equal(days.length, 1)
    assert.equal(days[0]!.expectedHours, 12)
    assert.equal(days[0]!.reportedHours, 6)
  })
})

describe('runPayroll hourly deduction', () => {
  it('pays a full day when every hour was reported', () => {
    const [line] = runPayroll(makeData({ reports: twelve() }), '2026-11')
    assert.equal(line!.days, 1)
    assert.equal(line!.hours, 12)
    assert.equal(line!.hourlyDeduction, 0)
    assert.equal(line!.net, RATE)
  })

  it('deducts the hourly share for each missing report', () => {
    const [line] = runPayroll(makeData({ reports: twelve().slice(0, 10) }), '2026-11')
    assert.equal(line!.hours, 10)
    assert.ok(Math.abs(Number(line!.hourlyDeduction) - 2 * (RATE / 12)) < 0.01)
    assert.ok(Math.abs(Number(line!.net) - (RATE - 2 * (RATE / 12))) < 0.01)
  })

  it('deducts a whole day when a monitored guard reported no hours', () => {
    const data = makeData({
      reports: twelve().map(r => ({ ...r, guard: 'Someone Else' })),
    })
    const [line] = runPayroll(data, '2026-11')
    assert.equal(line!.days, 1)
    assert.equal(line!.hours, 0)
    assert.equal(line!.hourlyDeduction, RATE)
    assert.equal(line!.net, 0)
  })

  it('does not wipe out historic days that have no hourly reporting', () => {
    const [line] = runPayroll(makeData({ reports: [] }), '2026-11')
    assert.equal(line!.days, 1)
    assert.equal(line!.hourlyDeduction, 0)
    assert.equal(line!.net, RATE)
  })
})
