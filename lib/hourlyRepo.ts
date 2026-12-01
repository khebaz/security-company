import 'server-only'
import { randomUUID } from 'node:crypto'
import { mutateData } from './fileStore'
import type { Data } from './seed'
import type { Rec } from './modules'
import { checkFence } from './geo'
import { DEFAULT_GRACE_MINUTES, DEFAULT_TZ, expectedGuards, hourBucket, hourKeyFor, isLate } from './hourly'
import { companyIdOf, DEFAULT_COMPANY_ID, normalizeCompanyId, scopeDataToCompany, scopeRowsToCompany } from './tenant'

export type HourlySubmit = {
  guardId: string
  guardName: string
  empNo?: string
  siteName: string
  post?: string
  offlineClientId?: string
  appVersion?: string
  submittedAtClient?: string
  note?: string
  gpsLat?: number
  gpsLng?: number
  gpsAccuracyM?: number
  proofType?: string
  source?: string
}

export type HourlySubmitResult =
  | { ok: true; duplicate: boolean; report: Rec }
  | { ok: false; error: string }

const s = (v: unknown, max = 500) => String(v ?? '').trim().slice(0, max)

function staffFor(data: Data, guardId: string, guardName: string, companyId: string): Rec | null {
  const staff = scopeRowsToCompany(data.staff, companyId)
  return staff.find(x => String(x.id) === guardId)
    || staff.find(x => String(x.name || '').trim().toLowerCase() === guardName.trim().toLowerCase())
    || null
}

export async function appendHourlyReport(input: HourlySubmit, companyId: string = DEFAULT_COMPANY_ID): Promise<HourlySubmitResult> {
  const now = new Date()
  const serverReceivedAt = now.toISOString()
  const tenant = normalizeCompanyId(companyId)

  return mutateData(data => {
    const settings = (scopeRowsToCompany(data.settings, tenant)[0] || {}) as Rec
    const timezone = s(settings.timezone, 80) || DEFAULT_TZ
    const grace = Number(settings.hourlyGraceMinutes ?? DEFAULT_GRACE_MINUTES) >= 0 ? Number(settings.hourlyGraceMinutes ?? DEFAULT_GRACE_MINUTES) : DEFAULT_GRACE_MINUTES
    const guardName = s(input.guardName, 200)
    const staff = staffFor(data, s(input.guardId), guardName, tenant)
    if (!guardName && !staff) return { ok: false, error: 'Unknown guard.' }
    if (staff && String(staff.status || 'Active') !== 'Active') return { ok: false, error: 'This account is suspended.' }

    const siteName = s(input.siteName, 200) || s(staff?.site, 200)
    if (!siteName) return { ok: false, error: 'No site/post assigned.' }
    const sites = scopeRowsToCompany(data.sites, tenant)
    const site = sites.find(x => String(x.name).trim().toLowerCase() === siteName.toLowerCase()) || null
    const siteId = s(site?.id, 80) || siteName
    const post = s(input.post, 200) || siteName
    const siteForFence = site || ({ id: siteName, name: siteName } as unknown as Rec)

    const hour = hourBucket(now, timezone)
    const hourStartUtc = hour.hourStartUtc
    const hourEndUtc = hour.hourEndUtc
    const guardId = s(input.guardId, 80) || s(staff?.id, 80) || guardName
    const hourKey = hourKeyFor(siteId, post, guardId, hourStartUtc)

    const fullHourly = ((data['hourly-reports'] || []) as Rec[]).slice()
    const scopedHourly = scopeRowsToCompany(fullHourly, tenant)
    const existing = scopedHourly.find(r => String(r.hourKey || '') === hourKey && String(r.status || '') !== 'voided')
    if (existing) return { ok: true, duplicate: true, report: existing }

    const lat = Number(input.gpsLat)
    const lng = Number(input.gpsLng)
    const hasGps = Number.isFinite(lat) && Number.isFinite(lng) && String(input.gpsLat ?? '').trim() !== '' && String(input.gpsLng ?? '').trim() !== ''
    const verdict = hasGps ? checkFence({ lat, lng }, siteForFence as Record<string, unknown>, 500) : null
    const withinFence = verdict?.status === 'inside' ? 1 : verdict?.status === 'outside' ? 0 : 0
    const distanceM = verdict && verdict.status !== 'unknown' ? Math.round(verdict.distance) : 0
    const proofType = s(input.proofType, 40) || (hasGps ? 'gps' : 'tap')
    const late = isLate(serverReceivedAt, hourEndUtc, grace) ? 1 : 0

    const rec: Rec = {
      id: `hr-${randomUUID()}`,
      hourKey,
      offlineClientId: s(input.offlineClientId, 120) || hourKey,
      serverSeq: scopedHourly.length + 1,
      companyId: tenant,
      guardId,
      guardName: s(staff?.name, 200) || guardName,
      empNo: s(input.empNo, 80) || s(staff?.empNo, 80),
      siteId,
      siteName,
      post,
      deploymentId: s(scopeRowsToCompany(data.deployment, tenant).find(d => String(d.guard || '') === String(staff?.name || guardName) && String(d.site || '') === siteName)?.id, 80),
      shiftId: '',
      rosterId: '',
      attendanceId: '',
      timezone,
      dateLocal: hour.dateLocal,
      hourLocal: hour.hourLocal,
      hourStartLocal: hour.hourStartLocal,
      hourEndLocal: hour.hourEndLocal,
      hourStartUtc,
      hourEndUtc,
      submittedAtClient: s(input.submittedAtClient, 80),
      serverReceivedAt,
      serverProcessedAt: new Date().toISOString(),
      status: late ? 'late' : 'on-post',
      source: s(input.source, 40) || 'guard-tap',
      proofType,
      gpsLat: hasGps ? lat : 0,
      gpsLng: hasGps ? lng : 0,
      gpsAccuracyM: Number.isFinite(Number(input.gpsAccuracyM)) ? Math.round(Number(input.gpsAccuracyM)) : 0,
      withinFence,
      distanceM,
      hasGps: hasGps ? 1 : 0,
      note: s(input.note, 1000),
      appVersion: s(input.appVersion, 80),
      correctedBy: '',
      correctedAt: '',
      correctionReason: '',
    }

    fullHourly.unshift(rec)
    ;(data as unknown as Record<string, Rec[]>)['hourly-reports'] = fullHourly
    const auditOwn = scopeRowsToCompany(data.audit, tenant)
    const auditOther = (data.audit || []).filter(r => companyIdOf(r) !== tenant)
    data.audit = [{ id: `a-${randomUUID()}`, time: serverReceivedAt, user: rec.guardName, action: 'Hourly on-post report', module: 'Site Monitoring', detail: `${rec.siteName} · ${rec.post} · ${rec.hourStartLocal} · ${rec.status}`, companyId: tenant }, ...auditOwn, ...auditOther].slice(0, 300)

    return { ok: true, duplicate: false, report: rec }
  })
}

/** Cron: close an hour and append `missed` rows for on-duty guards with no report. Company-scoped. */
export async function closeHourlyHour(hourStartUtc: string, timezone = DEFAULT_TZ, graceMinutes = DEFAULT_GRACE_MINUTES, companyId: string = DEFAULT_COMPANY_ID): Promise<{ added: number; rows: Rec[] }> {
  const now = new Date().toISOString()
  const tenant = normalizeCompanyId(companyId)
  return mutateData(data => {
    const tz = timezone || DEFAULT_TZ
    const hour = hourBucket(new Date(hourStartUtc), tz)
    const hStart = hour.hourStartUtc
    const hEnd = hour.hourEndUtc

    const scopedData = scopeDataToCompany(data, tenant)
    const sites = scopedData.sites || []
    const staff = scopedData.staff || []
    const fullHourly = ((data['hourly-reports'] || []) as Rec[]).slice()
    const scopedHourly = scopeRowsToCompany(fullHourly, tenant)
    const added: Rec[] = []

    for (const site of sites.length ? sites : ([{ id: 'all', name: 'All sites' }] as unknown as Rec[])) {
      const siteName = String(site.name || '')
      const siteId = String(site.id || siteName)
      const post = siteName
      const expected = expectedGuards(scopedData, siteName, hour.dateLocal, hour.hourLocal)
      for (const guardName of expected) {
        const st = staff.find(x => String(x.name) === guardName)
        const guardId = String(st?.id || guardName)
        const hourKey = hourKeyFor(siteId, post, guardId, hStart)
        const hasAny = scopedHourly.some(r => String(r.hourKey || '') === hourKey && String(r.status || '') !== 'voided')
        const alreadyMissed = scopedHourly.some(r => String(r.hourKey || '') === hourKey && String(r.status || '') === 'missed')
        if (hasAny || alreadyMissed) continue
        // only mark missed after grace
        if (Date.now() < Date.parse(hEnd) + graceMinutes * 60_000) continue
        const rec: Rec = {
          id: `hr-${randomUUID()}`, hourKey, offlineClientId: `cron-${hourKey}`, serverSeq: scopedHourly.length + 1,
          guardId, guardName, empNo: String(st?.empNo || ''), siteId, siteName, post, deploymentId: '', shiftId: '', rosterId: '', attendanceId: '',
          timezone: tz, dateLocal: hour.dateLocal, hourLocal: hour.hourLocal, hourStartLocal: hour.hourStartLocal, hourEndLocal: hour.hourEndLocal,
          hourStartUtc: hStart, hourEndUtc: hEnd, submittedAtClient: '', serverReceivedAt: now, serverProcessedAt: now,
          status: 'missed', source: 'cron', proofType: 'none', gpsLat: 0, gpsLng: 0, gpsAccuracyM: 0, withinFence: 0, distanceM: 0, hasGps: 0,
          note: 'No hourly on-post report received within grace period.', appVersion: 'server', correctedBy: '', correctedAt: '', correctionReason: '', companyId: tenant,
        }
        fullHourly.unshift(rec)
        scopedHourly.unshift(rec)
        added.push(rec)
      }
    }

    ;(data as unknown as Record<string, Rec[]>)['hourly-reports'] = fullHourly
    if (added.length) {
      const auditOwn = scopeRowsToCompany(data.audit, tenant)
      const auditOther = (data.audit || []).filter(r => companyIdOf(r) !== tenant)
      const entries = added.map(r => ({ id: `a-${randomUUID()}`, time: now, user: 'System', action: 'Missed hourly report', module: 'Site Monitoring', detail: `${r.siteName} · ${r.guardName} · ${r.hourStartLocal}`, companyId: tenant } as Rec))
      data.audit = [...entries, ...auditOwn, ...auditOther].slice(0, 300)
    }
    return { added: added.length, rows: added }
  })
}
