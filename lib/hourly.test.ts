import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { buildSiteMonitoring, expectedGuards, hourBucket, hourKeyFor, isLate } from './hourly.ts'
import type { Data } from './seed.ts'

const TZ = 'Africa/Gaborone'

describe('hourBucket', () => {
  it('anchors to local site time and stores UTC (Botswana UTC+2)', () => {
    const b = hourBucket(new Date('2026-11-30T09:45:00.000Z'), TZ)
    assert.equal(b.dateLocal, '2026-11-30')
    assert.equal(b.hourLocal, 11)
    assert.equal(b.hourStartLocal, '2026-11-30T11:00:00')
    assert.equal(b.hourStartUtc, '2026-11-30T09:00:00.000Z')
    assert.equal(b.hourEndUtc, '2026-11-30T10:00:00.000Z')
  })

  it('supports night shifts crossing midnight', () => {
    const b = hourBucket(new Date('2026-11-30T22:30:00.000Z'), TZ) // 00:30 local next day
    assert.equal(b.dateLocal, '2026-12-01')
    assert.equal(b.hourLocal, 0)
    assert.equal(b.hourStartUtc, '2026-11-30T22:00:00.000Z')
    assert.equal(b.hourEndUtc, '2026-11-30T23:00:00.000Z')
  })
})

describe('hourKeyFor', () => {
  it('is stable and collision-safe', () => {
    assert.equal(hourKeyFor('site-1', 'Jwaneng TX', 'g1', '2026-11-30T09:00:00.000Z'), 'site-1|Jwaneng TX|g1|2026-11-30T09:00:00.000Z')
  })
})

describe('isLate', () => {
  it('applies grace after hour end', () => {
    const end = '2026-11-30T10:00:00.000Z'
    assert.equal(isLate('2026-11-30T10:05:00.000Z', end, 10), false)
    assert.equal(isLate('2026-11-30T10:10:00.000Z', end, 10), false)
    assert.equal(isLate('2026-11-30T10:11:00.000Z', end, 10), true)
  })
})

const base: Data = {
  sites: [{ id: 'site-1', name: 'Jwaneng TX', status: 'Covered' }],
  staff: [
    { id: 'g1', name: 'Guard One', empNo: 'P1', role: 'Security Guard', status: 'Active', site: 'Jwaneng TX' },
    { id: 'g2', name: 'Guard Two', empNo: 'P2', role: 'Security Guard', status: 'Active', site: 'Jwaneng TX' },
    { id: 'x', name: 'Suspended', empNo: 'P3', role: 'Security Guard', status: 'Suspended', site: 'Jwaneng TX' },
  ],
  deployment: [
    { id: 'd1', guard: 'Guard One', site: 'Jwaneng TX', status: 'Deployed', shiftPattern: 'Day' },
    { id: 'd2', guard: 'Guard Two', site: 'Jwaneng TX', status: 'Deployed', shiftPattern: 'Day' },
  ],
  rosters: [], attendance: [], incidents: [], patrols: [], leave: [], services: [], towns: [], why: [], steps: [], contacts: [], slides: [], cameras: [], chat: [], audit: [],
} as unknown as Data

describe('expectedGuards', () => {
  it('counts active deployed guards, excludes suspended', () => {
    const names = expectedGuards(base, 'Jwaneng TX', '2026-11-30', 11)
    assert.deepEqual(names, ['Guard One', 'Guard Two'])
  })

  it('splits a 12-hour rotation into day and night guards', () => {
    const data = {
      ...base,
      deployment: [
        { id: 'd1', guard: 'Guard One', site: 'Jwaneng TX', status: 'Deployed', shiftPattern: 'Day' },
        { id: 'd2', guard: 'Guard Two', site: 'Jwaneng TX', status: 'Deployed', shiftPattern: 'Night' },
      ],
    } as unknown as Data
    assert.deepEqual(expectedGuards(data, 'Jwaneng TX', '2026-11-30', 11), ['Guard One'])
    assert.deepEqual(expectedGuards(data, 'Jwaneng TX', '2026-11-30', 23), ['Guard Two'])
    // Night shift crosses midnight into the next day.
    assert.deepEqual(expectedGuards(data, 'Jwaneng TX', '2026-12-01', 2), ['Guard Two'])
  })

  it('expects only the guards actually clocked in', () => {
    const data = {
      ...base,
      deployment: [
        { id: 'd1', guard: 'Guard One', site: 'Jwaneng TX', status: 'Deployed', shiftPattern: 'Rotating 12h' },
        { id: 'd2', guard: 'Guard Two', site: 'Jwaneng TX', status: 'Deployed', shiftPattern: 'Rotating 12h' },
      ],
      attendance: [
        { id: 'a1', guard: 'Guard One', date: '2026-11-30', clockIn: '06:02', clockOut: '', state: 'Open', shift: 'Day' },
      ],
    } as unknown as Data
    assert.deepEqual(expectedGuards(data, 'Jwaneng TX', '2026-11-30', 11), ['Guard One'])
  })

  it('keeps a night shift from yesterday expected after midnight', () => {
    const data = {
      ...base,
      deployment: [
        { id: 'd1', guard: 'Guard One', site: 'Jwaneng TX', status: 'Deployed', shiftPattern: 'Rotating 12h' },
        { id: 'd2', guard: 'Guard Two', site: 'Jwaneng TX', status: 'Deployed', shiftPattern: 'Rotating 12h' },
      ],
      attendance: [
        { id: 'a1', guard: 'Guard Two', date: '2026-11-29', clockIn: '18:01', clockOut: '', state: 'Open', shift: 'Night' },
      ],
    } as unknown as Data
    assert.deepEqual(expectedGuards(data, 'Jwaneng TX', '2026-11-30', 2), ['Guard Two'])
  })

  it('drops a guard whose shift ended earlier that morning', () => {
    const data = {
      ...base,
      deployment: [
        { id: 'd1', guard: 'Guard One', site: 'Jwaneng TX', status: 'Deployed', shiftPattern: 'Rotating 12h' },
        { id: 'd2', guard: 'Guard Two', site: 'Jwaneng TX', status: 'Deployed', shiftPattern: 'Rotating 12h' },
      ],
      attendance: [
        { id: 'a1', guard: 'Guard Two', date: '2026-11-29', clockIn: '18:01', clockOut: '06:00', clockOutDate: '2026-11-30', state: 'Confirmed', shift: 'Night' },
      ],
    } as unknown as Data
    assert.deepEqual(expectedGuards(data, 'Jwaneng TX', '2026-11-30', 10), [])
  })

  it('uses a per-guard roster entry with explicit hours', () => {
    const data = {
      ...base,
      rosters: [
        { id: 'r1', date: '2026-11-30', site: 'Jwaneng TX', guard: 'Guard One', shift: 'Morning 06:00–18:00', status: 'Scheduled' },
        { id: 'r2', date: '2026-11-30', site: 'Jwaneng TX', guard: 'Guard Two', shift: 'Night 18:00–06:00', status: 'Scheduled' },
      ],
    } as unknown as Data
    assert.deepEqual(expectedGuards(data, 'Jwaneng TX', '2026-11-30', 7), ['Guard One'])
    assert.deepEqual(expectedGuards(data, 'Jwaneng TX', '2026-11-30', 19), ['Guard Two'])
  })

  it('does not expect every rotating guard when nobody has clocked in', () => {
    const data = {
      ...base,
      deployment: [
        { id: 'd1', guard: 'Guard One', site: 'Jwaneng TX', status: 'Deployed', shiftPattern: 'Rotating 12h' },
        { id: 'd2', guard: 'Guard Two', site: 'Jwaneng TX', status: 'Deployed', shiftPattern: 'Rotating 12h' },
        { id: 'd3', guard: 'Suspended', site: 'Jwaneng TX', status: 'Deployed', shiftPattern: 'Rotating 12h' },
      ],
    } as unknown as Data
    assert.deepEqual(expectedGuards(data, 'Jwaneng TX', '2026-11-30', 11), [])
  })
})

describe('buildSiteMonitoring', () => {
  it('marks reported/missing/late per site/post/hour', () => {
    const hourStartUtc = '2026-11-30T09:00:00.000Z'
    const data = {
      ...base,
      'hourly-reports': [
        { id: 'r1', guardName: 'Guard One', guardId: 'g1', siteName: 'Jwaneng TX', post: 'Jwaneng TX', hourStartUtc, status: 'on-post', serverReceivedAt: '2026-11-30T09:05:00.000Z' },
        { id: 'r2', guardName: 'Guard Two', guardId: 'g2', siteName: 'Jwaneng TX', post: 'Jwaneng TX', hourStartUtc, status: 'late', serverReceivedAt: '2026-11-30T10:12:00.000Z' },
      ],
    } as unknown as Data
    const rows = buildSiteMonitoring(data, hourStartUtc, TZ, 10)
    const row = rows.find(r => r.siteName === 'Jwaneng TX')!
    assert.equal(row.expectedCount, 2)
    assert.equal(row.reportedCount, 2)
    assert.equal(row.coveragePct, 100)
    assert.deepEqual(row.reported, ['Guard One', 'Guard Two'])
    assert.equal(row.lateCount, 1)
    assert.deepEqual(row.late, ['Guard Two'])
  })

  it('marks on-duty guards with no report as missing', () => {
    const hourStartUtc = '2026-11-30T09:00:00.000Z'
    const rows = buildSiteMonitoring(base, hourStartUtc, TZ, 10)
    const row = rows.find(r => r.siteName === 'Jwaneng TX')!
    assert.equal(row.reportedCount, 0)
    assert.equal(row.missedCount, 2)
    assert.deepEqual(row.missing, ['Guard One', 'Guard Two'])
    assert.equal(row.status, 'critical')
  })

  it('flags a deployed site with nobody clocked in as unstaffed, not missing', () => {
    const data = {
      ...base,
      deployment: [
        { id: 'd1', guard: 'Guard One', site: 'Jwaneng TX', status: 'Deployed', shiftPattern: 'Rotating 12h' },
        { id: 'd2', guard: 'Guard Two', site: 'Jwaneng TX', status: 'Deployed', shiftPattern: 'Rotating 12h' },
      ],
    } as unknown as Data
    const rows = buildSiteMonitoring(data, '2026-11-30T09:00:00.000Z', TZ, 10)
    const row = rows.find(r => r.siteName === 'Jwaneng TX')!
    assert.equal(row.expectedCount, 0)
    assert.equal(row.missedCount, 0)
    assert.equal(row.status, 'unstaffed')
  })
})
