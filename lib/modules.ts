export type Tone = 'good' | 'warn' | 'bad' | 'info' | 'muted'
export type Rec = { id: string; [k: string]: string | number }

export type Field = {
  key: string
  label: string
  type?: 'text' | 'number' | 'date' | 'select' | 'textarea' | 'email' | 'tel' | 'password' | 'image'
  options?: string[]
  source?: 'staff' | 'sites' | 'clients'
  prepend?: string
  required?: boolean
  placeholder?: string
  full?: boolean
}

export type QuickAction = { label: string; value: string; tone: Tone }

export type ModuleDef = {
  slug: string
  label: string
  group: 'Operations' | 'People' | 'Finance' | 'Inbox' | 'Admin'
  icon: string
  blurb: string
  noun: string
  columns: string[]
  fields: Field[]
  statusKey?: string
  money?: string[]
  quick?: { when: string; actions: QuickAction[] }
  whatsapp?: boolean
  viewer?: boolean
  compute?: (r: Record<string, string | number>) => Record<string, string | number>
  seed: Record<string, string | number>[]
}

const TONES: Record<string, Tone> = {}
const put = (t: Tone, list: string[]) => list.forEach(s => (TONES[s] = t))
put('good', ['Active', 'Covered', 'Paid', 'Approved', 'Resolved', 'Closed', 'Completed', 'Valid', 'Present', 'Deployed', 'Good', 'Won', 'Replied', 'Reimbursed', 'Reviewed', 'Returned', 'Issued', 'In stock', 'In', 'On site'])
put('warn', ['On leave', 'Pending', 'Needs cover', 'Renewal due', 'Investigating', 'In progress', 'Late', 'Expiring', 'Fair', 'Due for replacement', 'Standby', 'In service', 'Under repair', 'Scheduled', 'Medium', 'Quoted', 'Prospect', 'Transferred', 'Expected'])
put('bad', ['Open', 'Overdue', 'Expired', 'Absent', 'Rejected', 'Critical', 'High', 'Lost', 'Suspended', 'Faulty', 'Missed', 'Out of service', 'Cancelled', 'Denied'])
put('info', ['Sent', 'New', 'Draft', 'Logged', 'Off duty', 'Low', 'Pending review', 'Out', 'Checked out'])
put('good', ['Confirmed'])
export const toneOf = (s: string): Tone => TONES[s] ?? 'muted'

export const money = (n: number | string) => `P ${Number(n || 0).toLocaleString('en-GB', { maximumFractionDigits: 0 })}`

const daysBetween = (a: string, b: string) => {
  const d = (new Date(b).getTime() - new Date(a).getTime()) / 86400000
  return isFinite(d) ? Math.max(1, Math.round(d) + 1) : 1
}

const SHIFTS = ['Morning 06:00–18:00', 'Night 18:00–06:00']

export const MODULES: ModuleDef[] = [
  {
    slug: 'staff', label: 'Staff', group: 'People', icon: 'Users', noun: 'staff member', blurb: 'Guards, supervisors and office staff.',
    columns: ['name', 'empNo', 'role', 'site', 'phone', 'status'], statusKey: 'status',
    fields: [
      { key: 'name', label: 'Full name', required: true }, { key: 'empNo', label: 'Employee no.', required: true, placeholder: 'PS-1001' },
      { key: 'role', label: 'Role', type: 'select', options: ['Security Guard', 'Site Supervisor', 'Control Room', 'Driver', 'Administration'] },
      { key: 'site', label: 'Assigned site', type: 'select', source: 'sites' }, { key: 'phone', label: 'Phone', type: 'tel' },
      { key: 'bankAccount', label: 'Bank account no.' }, { key: 'dailyRate', label: 'Daily rate (P)', type: 'number' },
      { key: 'payrollActive', label: 'On payroll', type: 'select', options: ['Yes', 'No'] },
      { key: 'startDate', label: 'Start date', type: 'date' },
      { key: 'status', label: 'Status', type: 'select', options: ['Active', 'On leave', 'Suspended', 'Pending review'] },
    ],
    seed: [
      { name: 'Kabelo Rantlhwa', empNo: 'PS-1001', role: 'Site Supervisor', site: '', phone: '+267 71 234 501', startDate: '2022-03-14', status: 'Active' },
      { name: 'Neo Mothibi', empNo: 'PS-1014', role: 'Security Guard', site: '', phone: '+267 72 118 440', startDate: '2023-01-09', status: 'Active' },
      { name: 'Godiraone Mabeo', empNo: 'PS-1022', role: 'Security Guard', site: '', phone: '+267 74 903 227', startDate: '2023-06-19', status: 'On leave' },
      { name: 'Boitumelo Simako', empNo: 'PS-1031', role: 'Control Room', site: 'Head Office', phone: '+267 75 660 318', startDate: '2021-11-01', status: 'Active' },
      { name: 'Tshepo Sedirwa', empNo: 'PS-1047', role: 'Security Guard', site: '', phone: '+267 76 412 905', startDate: '2024-02-05', status: 'Active' },
      { name: 'Kabo Kgosi', empNo: 'PS-1052', role: 'Security Guard', site: '', phone: '+267 73 580 126', startDate: '2024-08-12', status: 'Pending review' },
      { name: 'Mabe', empNo: 'PS-1060', role: 'Driver', site: 'Head Office', phone: '+267 71 777 062', startDate: '2022-09-26', status: 'Active' },
      { name: 'Thabiso Rantshese', empNo: 'PS-1066', role: 'Security Guard', site: '', phone: '+267 72 345 870', startDate: '2025-01-20', status: 'Active' },
    ],
  },
  {
    slug: 'clients', label: 'Clients', group: 'Operations', icon: 'Building2', noun: 'client', blurb: 'Companies and households we protect.',
    columns: ['name', 'contact', 'phone', 'sites', 'status'], statusKey: 'status',
    fields: [
      { key: 'name', label: 'Client name', required: true }, { key: 'contact', label: 'Contact person' },
      { key: 'phone', label: 'Phone', type: 'tel' }, { key: 'email', label: 'Email', type: 'email' },
      { key: 'sites', label: 'Number of sites', type: 'number' },
      { key: 'status', label: 'Status', type: 'select', options: ['Active', 'Renewal due', 'Prospect', 'Suspended'] },
    ],
    seed: [],
  },
  {
    slug: 'contracts', label: 'Contracts', group: 'Operations', icon: 'FileText', noun: 'contract', blurb: 'Service agreements, values and renewal dates.',
    columns: ['ref', 'client', 'service', 'end', 'monthlyValue', 'status'], statusKey: 'status', money: ['monthlyValue'],
    fields: [
      { key: 'ref', label: 'Contract ref', required: true, placeholder: 'CT-2026-001' }, { key: 'client', label: 'Client', type: 'select', source: 'clients', required: true },
      { key: 'service', label: 'Service', type: 'select', options: ['Static guarding', 'Mobile patrol', 'Alarm response', 'Event security', 'Cash-in-transit escort'] },
      { key: 'start', label: 'Start date', type: 'date' }, { key: 'end', label: 'End date', type: 'date' },
      { key: 'monthlyValue', label: 'Monthly value (P)', type: 'number' },
      { key: 'status', label: 'Status', type: 'select', options: ['Active', 'Renewal due', 'Expired', 'Draft'] },
    ],
    seed: [
      { ref: 'CT-2025-014', client: '', service: 'Static guarding', start: '2025-02-01', end: '2027-01-31', monthlyValue: 42800, status: 'Active' },
      { ref: 'CT-2025-021', client: '', service: 'Static guarding', start: '2025-05-01', end: '2026-10-31', monthlyValue: 78500, status: 'Renewal due' },
      { ref: 'CT-2026-003', client: '', service: 'Mobile patrol', start: '2026-01-15', end: '2027-01-14', monthlyValue: 31200, status: 'Active' },
      { ref: 'CT-2026-007', client: '', service: 'Alarm response', start: '2026-03-01', end: '2027-02-28', monthlyValue: 18900, status: 'Active' },
    ],
  },
  {
    slug: 'sites', label: 'Sites / Posts', group: 'Operations', icon: 'MapPin', noun: 'site', blurb: 'Every post we cover and how many guards it needs.',
    columns: ['name', 'client', 'location', 'supervisor', 'guardsAssigned', 'coverage', 'status'], statusKey: 'status',
    fields: [
      { key: 'name', label: 'Site / post name', required: true }, { key: 'client', label: 'Client', type: 'select', source: 'clients' },
      { key: 'location', label: 'Town / area', placeholder: 'Gaborone' },
      { key: 'supervisor', label: 'Site supervisor', type: 'select', source: 'staff' },
      { key: 'lat', label: 'Latitude', type: 'number', placeholder: '-24.6280' }, { key: 'lng', label: 'Longitude', type: 'number', placeholder: '25.9180' },
      { key: 'geofenceRadius', label: 'Geofence radius (m)', type: 'number', placeholder: '300' },
      { key: 'guardsAssigned', label: 'Guards assigned', type: 'number' },
      { key: 'coverage', label: 'Coverage', type: 'select', options: ['24 hours', 'Day only', 'Night only'] },
      { key: 'status', label: 'Status', type: 'select', options: ['Covered', 'Needs cover', 'Inactive'] },
    ],
    seed: [
      { name: 'Mabutsane TX', client: '', location: 'Mabutsane', supervisor: 'Kabelo Rantlhwa', lat: -24.389279, lng: 23.57503, geofenceRadius: 500, guardsAssigned: 5, coverage: '24 hours', status: 'Covered' },
      { name: 'Jwaneng TX', client: '', location: 'Jwaneng', supervisor: 'Kabelo Rantlhwa', lat: -24.600417, lng: 24.730277, geofenceRadius: 500, guardsAssigned: 5, coverage: '24 hours', status: 'Covered' },
      { name: 'Senyamadi TX', client: '', location: 'Senyamadi', supervisor: 'Kabelo Rantlhwa', lat: -24.763889, lng: 24.758333, geofenceRadius: 500, guardsAssigned: 5, coverage: '24 hours', status: 'Covered' },
    ],
  },
  {
    slug: 'deployment', label: 'Guards Deployment', group: 'Operations', icon: 'UserCheck', noun: 'deployment', blurb: 'Which guard is posted where, and since when.',
    columns: ['guard', 'site', 'shiftPattern', 'from', 'status'], statusKey: 'status',
    fields: [
      { key: 'guard', label: 'Guard', required: true, type: 'select', source: 'staff' }, { key: 'site', label: 'Site', type: 'select', source: 'sites' },
      { key: 'shiftPattern', label: 'Shift pattern', type: 'select', options: ['Day', 'Night', 'Rotating 12h', '24h on / 24h off'] },
      { key: 'from', label: 'Deployed from', type: 'date' },
      { key: 'status', label: 'Status', type: 'select', options: ['Deployed', 'Standby', 'Transferred'] },
    ],
    seed: [
      { guard: 'Tshoganetso Gakeolore', site: 'Mabutsane TX', shiftPattern: 'Rotating 12h', from: '2025-05-01', status: 'Deployed' },
      { guard: 'Joseph M. Tlhaping', site: 'Mabutsane TX', shiftPattern: 'Rotating 12h', from: '2025-05-01', status: 'Deployed' },
      { guard: 'Elvis K. Konobole', site: 'Mabutsane TX', shiftPattern: 'Rotating 12h', from: '2025-05-01', status: 'Deployed' },
      { guard: 'Donald Sekana', site: 'Mabutsane TX', shiftPattern: 'Rotating 12h', from: '2025-05-01', status: 'Deployed' },
      { guard: 'Thabang Bagwasi', site: 'Mabutsane TX', shiftPattern: 'Rotating 12h', from: '2025-05-01', status: 'Deployed' },
      { guard: 'Goratamang Pancho', site: 'Jwaneng TX', shiftPattern: 'Rotating 12h', from: '2025-05-01', status: 'Deployed' },
      { guard: 'I. Tsheko', site: 'Jwaneng TX', shiftPattern: 'Rotating 12h', from: '2025-05-01', status: 'Deployed' },
      { guard: 'Oduetse Mabe', site: 'Jwaneng TX', shiftPattern: 'Rotating 12h', from: '2025-05-01', status: 'Deployed' },
      { guard: 'Willie O. Kenosi', site: 'Jwaneng TX', shiftPattern: 'Rotating 12h', from: '2025-05-01', status: 'Deployed' },
      { guard: 'Bosele Kotsedi', site: 'Jwaneng TX', shiftPattern: 'Rotating 12h', from: '2025-05-01', status: 'Deployed' },
      { guard: 'Thabiso Rantshese', site: 'Jwaneng TX', shiftPattern: 'Day', from: '2025-12-01', status: 'Deployed' },
      { guard: 'Tshwarelo keitelamang', site: 'Jwaneng TX', shiftPattern: 'Rotating 12h', from: '2025-12-01', status: 'Deployed' },
      { guard: 'Mosimanekgotla Banyaditse', site: 'Senyamadi TX', shiftPattern: 'Rotating 12h', from: '2025-05-01', status: 'Deployed' },
      { guard: 'Boiki Petlwana', site: 'Senyamadi TX', shiftPattern: 'Rotating 12h', from: '2025-05-01', status: 'Deployed' },
      { guard: 'Wadipuo Lereka', site: 'Senyamadi TX', shiftPattern: 'Rotating 12h', from: '2025-05-01', status: 'Deployed' },
      { guard: 'Mpusang Mminakgabo', site: 'Senyamadi TX', shiftPattern: 'Rotating 12h', from: '2025-05-01', status: 'Deployed' },
      { guard: 'Thabiso Sonny K. Madile', site: 'Senyamadi TX', shiftPattern: 'Rotating 12h', from: '2025-05-01', status: 'Deployed' },
      { guard: 'Neo Mothibi', site: '', shiftPattern: 'Rotating 12h', from: '2026-06-01', status: 'Deployed' },
      { guard: 'Tshepo Sedirwa', site: '', shiftPattern: 'Night', from: '2026-07-15', status: 'Deployed' },
      { guard: 'Kabo Kgosi', site: '', shiftPattern: 'Day', from: '2026-09-21', status: 'Standby' },
    ],
  },
  {
    slug: 'rosters', label: 'Duty Rosters', group: 'Operations', icon: 'CalendarDays', noun: 'shift', blurb: 'Plan shifts by day, site and supervisor.',
    columns: ['date', 'shift', 'site', 'guards', 'supervisor', 'status'], statusKey: 'status',
    fields: [
      { key: 'date', label: 'Date', type: 'date', required: true }, { key: 'shift', label: 'Shift', type: 'select', options: SHIFTS },
      { key: 'site', label: 'Site', type: 'select', source: 'sites' }, { key: 'guards', label: 'Guards on shift', type: 'number' },
      { key: 'supervisor', label: 'Supervisor', type: 'select', source: 'staff' },
      { key: 'status', label: 'Status', type: 'select', options: ['Scheduled', 'Completed', 'Cancelled'] },
    ],
    seed: [
      { date: '2026-10-14', shift: SHIFTS[0], site: '', guards: 3, supervisor: 'Kabelo Rantlhwa', status: 'Completed' },
      { date: '2026-10-14', shift: SHIFTS[1], site: '', guards: 4, supervisor: 'Kabelo Rantlhwa', status: 'Scheduled' },
      { date: '2026-10-14', shift: SHIFTS[2], site: '', guards: 2, supervisor: 'Neo Mothibi', status: 'Scheduled' },
      { date: '2026-10-15', shift: SHIFTS[0], site: '', guards: 3, supervisor: 'Thabiso Rantshese', status: 'Scheduled' },
    ],
  },
  {
    slug: 'attendance', label: 'Attendance', group: 'Operations', icon: 'ClipboardCheck', noun: 'attendance entry', blurb: 'Clock-ins and clock-outs by guard.',
    columns: ['date', 'guard', 'site', 'clockIn', 'clockOut', 'hours', 'state'], statusKey: 'state',
    compute: r => {
      // Worked hours are derived straight from the check-in/check-out times
      // across their actual dates — the clockOutDate field (written when a
      // guard checks out) lets multi-day spans be counted honestly; rows
      // without it that end before midnight are same-day.
      const t = (v: unknown) => (/^\d{1,2}:\d{2}$/.test(String(v || '')) ? String(v).split(':').map(Number) : null)
      const a = t(r.clockIn), b = t(r.clockOut)
      if (!a || !b) return r
      const inDate = String(r.date || '')
      const outDate = String(r.clockOutDate || '') || inDate
      let days = 0
      if (/^\d{4}-\d{2}-\d{2}$/.test(inDate) && /^\d{4}-\d{2}-\d{2}$/.test(outDate)) {
        days = Math.round((Date.parse(outDate + 'T00:00:00') - Date.parse(inDate + 'T00:00:00')) / 86400000)
      }
      let m = days * 1440 + b[0] * 60 + b[1] - (a[0] * 60 + a[1])
      if (m < 0 && outDate === inDate) m += 1440 // night shift past midnight
      if (m < 0) m = 0
      return { ...r, hours: `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` }
    },
    fields: [
      { key: 'date', label: 'Date', type: 'date', required: true }, { key: 'guard', label: 'Guard', type: 'select', source: 'staff' },
      { key: 'site', label: 'Site', type: 'select', source: 'sites' }, { key: 'clockIn', label: 'Clock in', placeholder: '06:02' }, { key: 'clockOut', label: 'Clock out', placeholder: '14:05' },
      { key: 'clockOutDate', label: 'Check-out date', type: 'date' },
      { key: 'shift', label: 'Shift', type: 'select', options: SHIFTS },
      { key: 'state', label: 'Shift state', type: 'select', options: ['Open', 'Closed', 'Confirmed', 'Rejected'] },
      { key: 'confirmedBy', label: 'Confirmed by' },
      { key: 'status', label: 'Status', type: 'select', options: ['Present', 'Late', 'Absent', 'Off duty'] },
      { key: 'location', label: 'GPS location', placeholder: '-24.6280, 25.9180' },
      { key: 'verified', label: 'At site', type: 'select', options: ['Within site', 'Outside site', 'Unverified'] },
    ],
    seed: [
      { date: '2026-10-14', guard: 'Thabiso Rantshese', site: 'Jwaneng TX', clockIn: '05:58', clockOut: '', shift: SHIFTS[0], state: 'Open', status: 'Present' },
      { date: '2026-10-14', guard: 'Neo Mothibi', site: '', clockIn: '06:21', clockOut: '', shift: SHIFTS[0], state: 'Open', status: 'Late' },
      { date: '2026-10-14', guard: 'Tshepo Sedirwa', site: '', clockIn: '', clockOut: '', shift: SHIFTS[0], state: '', status: 'Absent' },
      { date: '2026-10-13', guard: 'Thabiso Rantshese', site: 'Jwaneng TX', clockIn: '06:01', clockOut: '14:04', shift: SHIFTS[0], state: 'Confirmed', confirmedBy: 'Control Room', status: 'Present' },
      { date: '2026-10-13', guard: 'Neo Mothibi', site: '', clockIn: '05:55', clockOut: '14:00', shift: SHIFTS[0], state: 'Confirmed', confirmedBy: 'Control Room', status: 'Present' },
    ],
  },
  {
    slug: 'shift-swaps', label: 'Shift Swaps', group: 'Operations', icon: 'ArrowLeftRight', noun: 'shift swap', blurb: 'Guards asking to swap a duty with a colleague.',
    columns: ['guard', 'date', 'shift', 'swapWith', 'status'], statusKey: 'status',
    quick: { when: 'Pending', actions: [{ label: 'Approve', value: 'Approved', tone: 'good' }, { label: 'Reject', value: 'Rejected', tone: 'bad' }] },
    fields: [
      { key: 'guard', label: 'Requesting guard', type: 'select', source: 'staff', required: true },
      { key: 'date', label: 'Shift date', type: 'date', required: true },
      { key: 'shift', label: 'Shift', type: 'select', options: SHIFTS },
      { key: 'swapWith', label: 'Swap with', type: 'select', source: 'staff' },
      { key: 'status', label: 'Status', type: 'select', options: ['Pending', 'Approved', 'Rejected'] },
      { key: 'reason', label: 'Reason', type: 'textarea', full: true },
    ],
    seed: [],
  },
  {
    slug: 'timesheets', label: 'Timesheets', group: 'People', icon: 'Clock3', noun: 'timesheet', blurb: 'Hours worked, ready for approval and payroll.',
    columns: ['guard', 'period', 'hours', 'overtime', 'status'], statusKey: 'status', quick: { when: 'Pending', actions: [{ label: 'Approve', value: 'Approved', tone: 'good' }, { label: 'Reject', value: 'Rejected', tone: 'bad' }] },
    fields: [
      { key: 'guard', label: 'Guard', type: 'select', source: 'staff', required: true }, { key: 'period', label: 'Period', placeholder: 'Oct 2026 – Week 2' },
      { key: 'hours', label: 'Regular hours', type: 'number' }, { key: 'overtime', label: 'Overtime hours', type: 'number' },
      { key: 'status', label: 'Status', type: 'select', options: ['Pending', 'Approved', 'Rejected'] },
    ],
    seed: [
      { guard: 'Thabiso Rantshese', period: 'Oct 2026 – Week 1', hours: 48, overtime: 4, status: 'Approved' },
      { guard: 'Neo Mothibi', period: 'Oct 2026 – Week 1', hours: 48, overtime: 8, status: 'Pending' },
      { guard: 'Tshepo Sedirwa', period: 'Oct 2026 – Week 1', hours: 44, overtime: 0, status: 'Pending' },
    ],
  },
  {
    slug: 'leave', label: 'Leave', group: 'People', icon: 'Plane', noun: 'leave request', blurb: 'Requests, approvals and balances.',
    columns: ['guard', 'type', 'from', 'to', 'days', 'status'], statusKey: 'status', quick: { when: 'Pending', actions: [{ label: 'Approve', value: 'Approved', tone: 'good' }, { label: 'Reject', value: 'Rejected', tone: 'bad' }] },
    compute: r => ({ ...r, days: r.from && r.to ? daysBetween(String(r.from), String(r.to)) : r.days || 1 }),
    fields: [
      { key: 'guard', label: 'Employee', type: 'select', source: 'staff', required: true },
      { key: 'type', label: 'Leave type', type: 'select', options: ['Annual', 'Sick', 'Maternity / Paternity', 'Compassionate', 'Study'] },
      { key: 'from', label: 'From', type: 'date', required: true }, { key: 'to', label: 'To', type: 'date', required: true },
      { key: 'status', label: 'Status', type: 'select', options: ['Pending', 'Approved', 'Rejected'] },
    ],
    seed: [
      { guard: 'Godiraone Mabeo', type: 'Annual', from: '2026-10-05', to: '2026-10-23', days: 19, status: 'Approved' },
      { guard: 'Kabo Kgosi', type: 'Sick', from: '2026-10-15', to: '2026-10-17', days: 3, status: 'Pending' },
      { guard: 'Thabiso Rantshese', type: 'Compassionate', from: '2026-10-20', to: '2026-10-22', days: 3, status: 'Pending' },
    ],
  },
  {
    slug: 'holidays', label: 'Public Holidays', group: 'People', icon: 'CalendarDays', noun: 'public holiday', blurb: 'Paid public holidays used by the payroll run.',
    columns: ['date', 'name', 'status'], statusKey: 'status',
    fields: [
      { key: 'date', label: 'Date', type: 'date', required: true }, { key: 'name', label: 'Holiday', required: true },
      { key: 'status', label: 'Status', type: 'select', options: ['Active', 'Inactive'] },
    ],
    seed: [
      { date: '2026-01-01', name: 'New Year’s Day', status: 'Active' },
      { date: '2026-05-01', name: 'Labour Day', status: 'Active' },
      { date: '2026-07-01', name: 'Sir Seretse Khama Day', status: 'Active' },
      { date: '2026-09-30', name: 'Botswana Day', status: 'Active' },
      { date: '2026-12-25', name: 'Christmas Day', status: 'Active' },
    ],
  },
  {
    slug: 'incidents', label: 'Incidents', group: 'Operations', icon: 'AlertTriangle', noun: 'incident', blurb: 'Reported incidents and their follow-up.',
    columns: ['ref', 'title', 'site', 'severity', 'date', 'status'], statusKey: 'status',
    fields: [
      { key: 'ref', label: 'Reference', required: true, placeholder: 'INC-0001' }, { key: 'title', label: 'Title', required: true },
      { key: 'site', label: 'Site', type: 'select', source: 'sites' }, { key: 'severity', label: 'Severity', type: 'select', options: ['Low', 'Medium', 'High', 'Critical'] },
      { key: 'date', label: 'Date', type: 'date' }, { key: 'reportedBy', label: 'Reported by', type: 'select', source: 'staff' },
      { key: 'status', label: 'Status', type: 'select', options: ['Open', 'Investigating', 'Resolved', 'Closed'] },
      { key: 'details', label: 'What happened', type: 'textarea', full: true },
    ],
    seed: [
      { ref: 'INC-0048', title: 'Gate forced after hours', site: '', severity: 'High', date: '2026-10-14', reportedBy: 'Tshepo Sedirwa', status: 'Open', details: 'Side gate padlock found cut at 02:40 patrol. Nothing reported missing. Police informed.' },
      { ref: 'INC-0047', title: 'Visitor taken ill at reception', site: '', severity: 'Low', date: '2026-10-13', reportedBy: 'Thabiso Rantshese', status: 'Investigating', details: 'First aid given, ambulance called, visitor taken to hospital.' },
      { ref: 'INC-0044', title: 'Vehicle damage in car park', site: '', severity: 'Medium', date: '2026-10-09', reportedBy: 'Kabo Kgosi', status: 'Resolved', details: 'Minor damage reported by customer. CCTV reviewed and footage given to the owner.' },
      { ref: 'INC-0041', title: 'Lost property handed in', site: '', severity: 'Low', date: '2026-10-02', reportedBy: 'Neo Mothibi', status: 'Closed', details: 'Wallet handed in at the gate and returned to owner.' },
    ],
  },
  {
    slug: 'occurrence-book', label: 'Occurrence Book', group: 'Operations', icon: 'BookOpen', noun: 'entry', blurb: 'Daily log of everything noteworthy at each post.',
    columns: ['date', 'time', 'site', 'entry', 'officer', 'status'], statusKey: 'status',
    fields: [
      { key: 'date', label: 'Date', type: 'date', required: true }, { key: 'time', label: 'Time', placeholder: '22:15' },
      { key: 'site', label: 'Site', type: 'select', source: 'sites' }, { key: 'officer', label: 'Officer on duty', type: 'select', source: 'staff' },
      { key: 'status', label: 'Status', type: 'select', options: ['Logged', 'Reviewed'] },
      { key: 'entry', label: 'Entry', type: 'textarea', full: true, required: true },
    ],
    seed: [
      { date: '2026-10-14', time: '02:40', site: '', entry: 'Padlock on side gate found cut during patrol. Supervisor and control room informed.', officer: 'Tshepo Sedirwa', status: 'Logged' },
      { date: '2026-10-13', time: '18:05', site: '', entry: 'Delivery truck cleared at main gate. Driver details recorded.', officer: 'Thabiso Rantshese', status: 'Reviewed' },
      { date: '2026-10-13', time: '06:00', site: '', entry: 'Shift handover done. All keys and radios accounted for.', officer: 'Neo Mothibi', status: 'Reviewed' },
    ],
  },
  {
    slug: 'visitors', label: 'Visitor Control', group: 'Operations', icon: 'UserCheck', noun: 'visitor', blurb: 'Check visitors in and out, badge them and see who is on site.',
    columns: ['name', 'company', 'site', 'host', 'timeIn', 'timeOut', 'status'], statusKey: 'status',
    quick: { when: 'On site', actions: [{ label: 'Check out', value: 'Checked out', tone: 'good' }, { label: 'Deny', value: 'Denied', tone: 'bad' }] },
    fields: [
      { key: 'name', label: 'Visitor name', required: true }, { key: 'company', label: 'Company / organisation' },
      { key: 'date', label: 'Date', type: 'date' },
      { key: 'phone', label: 'Phone', type: 'tel' }, { key: 'idNo', label: 'ID / passport no.' },
      { key: 'site', label: 'Site', type: 'select', source: 'sites' }, { key: 'host', label: 'Host / person visited', type: 'select', source: 'staff' },
      { key: 'purpose', label: 'Purpose of visit', type: 'select', options: ['Meeting', 'Delivery', 'Maintenance', 'Contractor', 'Interview', 'Other'] },
      { key: 'badge', label: 'Badge no.', placeholder: 'V-014' },
      { key: 'timeIn', label: 'Time in', placeholder: '09:15' }, { key: 'timeOut', label: 'Time out', placeholder: '10:40' },
      { key: 'vehicle', label: 'Vehicle reg.', placeholder: 'B 123 ABC' },
      { key: 'status', label: 'Status', type: 'select', options: ['Expected', 'On site', 'Checked out', 'Denied'] },
      { key: 'notes', label: 'Notes', type: 'textarea', full: true },
    ],
    seed: [
      { name: 'Lorato Pule', company: 'Botswana Power', phone: '+267 71 552 118', idNo: 'ID-884210', site: '', host: 'Kabelo Rantlhwa', purpose: 'Maintenance', badge: 'V-014', timeIn: '09:15', timeOut: '10:40', vehicle: 'B 442 KLM', status: 'Checked out', notes: 'Serviced the generator room.' },
      { name: 'Tumelo Sekgoma', company: 'Water Utilities', phone: '+267 72 907 331', idNo: 'ID-771905', site: '', host: 'Neo Mothibi', purpose: 'Meeting', badge: 'V-015', timeIn: '11:02', timeOut: '', vehicle: '', status: 'On site', notes: 'Meter reading with the site supervisor.' },
      { name: 'Aobakwe Dintwa', company: 'Dintwa Couriers', phone: '+267 74 118 006', idNo: 'ID-633147', site: '', host: 'Thabiso Rantshese', purpose: 'Delivery', badge: 'V-016', timeIn: '07:45', timeOut: '08:10', vehicle: 'B 901 QRS', status: 'Checked out', notes: 'Parcel delivered to reception.' },
      { name: 'Mpho Kgwefane', company: 'Unknown', phone: '', idNo: '', site: '', host: '', purpose: 'Other', badge: '', timeIn: '19:48', timeOut: '', vehicle: 'B 118 TUV', status: 'Denied', notes: 'No appointment and no identification — refused entry.' },
    ],
  },
  {
    slug: 'gate-log', label: 'Gate Log', group: 'Operations', icon: 'DoorOpen', noun: 'gate entry', blurb: 'Every person, vehicle and delivery that passes through the gate.',
    columns: ['date', 'time', 'site', 'direction', 'person', 'company', 'vehicle', 'officer'], statusKey: 'direction',
    fields: [
      { key: 'date', label: 'Date', type: 'date', required: true }, { key: 'time', label: 'Time', placeholder: '14:32' },
      { key: 'site', label: 'Gate / site', type: 'select', source: 'sites' },
      { key: 'direction', label: 'Direction', type: 'select', options: ['In', 'Out'] },
      { key: 'person', label: 'Person / party', required: true, placeholder: 'Name on the ID' },
      { key: 'company', label: 'Company' }, { key: 'vehicle', label: 'Vehicle reg.', placeholder: 'B 123 ABC' },
      { key: 'purpose', label: 'Reason', type: 'select', options: ['Visitor', 'Delivery', 'Contractor', 'Staff', 'Vehicle', 'Other'] },
      { key: 'officer', label: 'Officer on gate', type: 'select', source: 'staff' },
      { key: 'notes', label: 'Notes', type: 'textarea', full: true },
    ],
    seed: [
      { date: '2026-10-14', time: '06:05', site: '', direction: 'In', person: 'Thabiso Rantshese', company: 'Port Sahara', vehicle: '', purpose: 'Staff', officer: 'Tshepo Sedirwa', notes: 'Day shift reporting for duty.' },
      { date: '2026-10-14', time: '07:45', site: '', direction: 'In', person: 'Aobakwe Dintwa', company: 'Dintwa Couriers', vehicle: 'B 901 QRS', purpose: 'Delivery', officer: 'Tshepo Sedirwa', notes: 'Parcel logged and delivered to reception.' },
      { date: '2026-10-14', time: '08:10', site: '', direction: 'Out', person: 'Aobakwe Dintwa', company: 'Dintwa Couriers', vehicle: 'B 901 QRS', purpose: 'Delivery', officer: 'Tshepo Sedirwa', notes: 'Departed after delivery.' },
      { date: '2026-10-14', time: '09:15', site: '', direction: 'In', person: 'Lorato Pule', company: 'Botswana Power', vehicle: 'B 442 KLM', purpose: 'Contractor', officer: 'Tshepo Sedirwa', notes: 'Generator maintenance, escorted to plant room.' },
      { date: '2026-10-13', time: '18:05', site: '', direction: 'Out', person: 'Neo Mothibi', company: 'Port Sahara', vehicle: '', purpose: 'Staff', officer: 'Thabiso Rantshese', notes: 'Shift handover complete.' },
    ],
  },
  {
    slug: 'patrols', label: 'Patrols', group: 'Operations', icon: 'Route', noun: 'patrol', blurb: 'Patrol routes and checkpoint completion.',
    columns: ['route', 'guard', 'site', 'date', 'checkpoints', 'status'], statusKey: 'status',
    fields: [
      { key: 'route', label: 'Route', required: true, placeholder: 'Perimeter loop A' }, { key: 'guard', label: 'Guard', type: 'select', source: 'staff' },
      { key: 'site', label: 'Site', type: 'select', source: 'sites' }, { key: 'date', label: 'Date', type: 'date' },
      { key: 'checkpoints', label: 'Checkpoints done', placeholder: '8 / 10' },
      { key: 'status', label: 'Status', type: 'select', options: ['Scheduled', 'In progress', 'Completed', 'Missed'] },
    ],
    seed: [
      { route: 'Perimeter loop A', guard: 'Tshepo Sedirwa', site: '', date: '2026-10-14', checkpoints: '10 / 10', status: 'Completed' },
      { route: 'Warehouse bays', guard: 'Neo Mothibi', site: '', date: '2026-10-14', checkpoints: '4 / 8', status: 'In progress' },
      { route: 'Estate roads', guard: 'Thabiso Rantshese', site: '', date: '2026-10-13', checkpoints: '6 / 12', status: 'Missed' },
    ],
  },
  {
    slug: 'equipment', label: 'Equipment', group: 'People', icon: 'Radio', noun: 'item', blurb: 'Radios, torches, batons and other issued kit.',
    columns: ['item', 'serial', 'assignedTo', 'condition', 'status'], statusKey: 'status',
    fields: [
      { key: 'item', label: 'Item', required: true, placeholder: 'Handheld radio' }, { key: 'serial', label: 'Serial / tag' },
      { key: 'assignedTo', label: 'Assigned to', type: 'select', source: 'staff', prepend: '—' },
      { key: 'condition', label: 'Condition', type: 'select', options: ['Good', 'Fair', 'Faulty'] },
      { key: 'status', label: 'Status', type: 'select', options: ['Issued', 'In stock', 'Under repair', 'Lost'] },
    ],
    seed: [
      { item: 'Handheld radio', serial: 'RD-0112', assignedTo: 'Neo Mothibi', condition: 'Good', status: 'Issued' },
      { item: 'Handheld radio', serial: 'RD-0113', assignedTo: 'Thabiso Rantshese', condition: 'Fair', status: 'Issued' },
      { item: 'Torch (rechargeable)', serial: 'TC-0045', assignedTo: '—', condition: 'Good', status: 'In stock' },
      { item: 'Metal detector wand', serial: 'MD-0007', assignedTo: '—', condition: 'Faulty', status: 'Under repair' },
    ],
  },
  {
    slug: 'uniforms', label: 'Uniforms', group: 'People', icon: 'Shirt', noun: 'uniform issue', blurb: 'Uniform issue and replacement tracking.',
    columns: ['item', 'size', 'guard', 'issued', 'status'], statusKey: 'status',
    fields: [
      { key: 'item', label: 'Item', type: 'select', options: ['Shirt', 'Trousers', 'Jacket', 'Boots', 'Cap', 'Reflective vest', 'Raincoat'] },
      { key: 'size', label: 'Size' }, { key: 'guard', label: 'Issued to', type: 'select', source: 'staff' }, { key: 'issued', label: 'Date issued', type: 'date' },
      { key: 'status', label: 'Status', type: 'select', options: ['Issued', 'Returned', 'Due for replacement'] },
    ],
    seed: [
      { item: 'Jacket', size: 'L', guard: 'Thabiso Rantshese', issued: '2025-04-02', status: 'Due for replacement' },
      { item: 'Boots', size: '9', guard: 'Neo Mothibi', issued: '2026-02-11', status: 'Issued' },
      { item: 'Reflective vest', size: 'M', guard: 'Tshepo Sedirwa', issued: '2026-07-15', status: 'Issued' },
    ],
  },
  {
    slug: 'licences', label: 'Licences & Certifications', group: 'People', icon: 'BadgeCheck', noun: 'licence', blurb: 'Track expiry dates before they become a problem.',
    columns: ['holder', 'type', 'number', 'expires', 'status'], statusKey: 'status',
    fields: [
      { key: 'holder', label: 'Holder', type: 'select', source: 'staff', required: true },
      { key: 'type', label: 'Type', type: 'select', options: ['Security licence', 'Firearm competency', 'First aid', 'Fire safety', "Driver's licence"] },
      { key: 'number', label: 'Certificate no.' }, { key: 'expires', label: 'Expiry date', type: 'date' },
      { key: 'status', label: 'Status', type: 'select', options: ['Valid', 'Expiring', 'Expired'] },
    ],
    seed: [
      { holder: 'Neo Mothibi', type: 'First aid', number: 'FA-22841', expires: '2026-10-28', status: 'Expiring' },
      { holder: 'Kabelo Rantlhwa', type: 'Security licence', number: 'SL-10442', expires: '2027-03-31', status: 'Valid' },
      { holder: 'Mabe', type: "Driver's licence", number: 'DL-77120', expires: '2026-09-30', status: 'Expired' },
      { holder: 'Thabiso Rantshese', type: 'Fire safety', number: 'FS-09313', expires: '2026-10-31', status: 'Expiring' },
    ],
  },
  {
    slug: 'training', label: 'Training', group: 'People', icon: 'GraduationCap', noun: 'training session', blurb: 'Courses, attendees and completion.',
    columns: ['course', 'attendees', 'date', 'provider', 'status'], statusKey: 'status',
    fields: [
      { key: 'course', label: 'Course', required: true, placeholder: 'First aid refresher' }, { key: 'attendees', label: 'Attendees', type: 'number' },
      { key: 'date', label: 'Date', type: 'date' }, { key: 'provider', label: 'Provider' },
      { key: 'status', label: 'Status', type: 'select', options: ['Scheduled', 'Completed', 'Cancelled'] },
    ],
    seed: [
      { course: 'First aid refresher', attendees: 12, date: '2026-10-22', provider: 'In-house', status: 'Scheduled' },
      { course: 'Conflict de-escalation', attendees: 18, date: '2026-09-17', provider: 'External trainer', status: 'Completed' },
      { course: 'Fire marshal basics', attendees: 9, date: '2026-11-05', provider: 'External trainer', status: 'Scheduled' },
    ],
  },
  {
    slug: 'vehicles', label: 'Vehicles', group: 'Operations', icon: 'Car', noun: 'vehicle', blurb: 'Patrol vehicles, services and assignments.',
    columns: ['reg', 'type', 'assignedTo', 'serviceDue', 'status'], statusKey: 'status',
    fields: [
      { key: 'reg', label: 'Registration', required: true, placeholder: 'B 123 ABC' }, { key: 'type', label: 'Type', placeholder: 'Pickup / Sedan' },
      { key: 'assignedTo', label: 'Assigned to', type: 'select', source: 'staff', prepend: 'Pool' }, { key: 'serviceDue', label: 'Next service', type: 'date' },
      { key: 'status', label: 'Status', type: 'select', options: ['Active', 'In service', 'Out of service'] },
    ],
    seed: [
      { reg: 'B 482 KLM', type: 'Pickup – patrol', assignedTo: 'Kabelo Rantlhwa', serviceDue: '2026-11-12', status: 'Active' },
      { reg: 'B 915 TRW', type: 'Sedan – response', assignedTo: 'Pool', serviceDue: '2026-10-20', status: 'In service' },
      { reg: 'B 207 NPQ', type: 'Pickup – patrol', assignedTo: 'Mabe', serviceDue: '2027-01-08', status: 'Active' },
    ],
  },
  {
    slug: 'payroll', label: 'Payroll', group: 'Finance', icon: 'Wallet', noun: 'pay record', blurb: 'Attendance-driven pay per guard and period.',
    columns: ['employee', 'period', 'site', 'days', 'net', 'status'], statusKey: 'status', money: ['rate', 'ph', 'rest', 'sick', 'annual', 'deductions', 'net'],
    quick: { when: 'Draft', actions: [{ label: 'Approve', value: 'Approved', tone: 'good' }] },
    compute: r => ({
      ...r,
      net: Math.round((Number(r.days || 0) * Number(r.rate || 0) + Number(r.ph || 0) + Number(r.rest || 0) + Number(r.sick || 0) + Number(r.annual || 0) - Number(r.deductions || 0)) * 100) / 100,
    }),
    fields: [
      { key: 'employee', label: 'Employee', type: 'select', source: 'staff', required: true }, { key: 'period', label: 'Pay period', placeholder: '2026-10' },
      { key: 'site', label: 'Site', type: 'select', source: 'sites' },
      { key: 'days', label: 'Confirmed days', type: 'number' }, { key: 'rate', label: 'Daily rate (P)', type: 'number' },
      { key: 'ph', label: 'Public holiday pay (P)', type: 'number' }, { key: 'rest', label: 'Rest day pay (P)', type: 'number' },
      { key: 'sick', label: 'Sick leave pay (P)', type: 'number' }, { key: 'annual', label: 'Annual leave pay (P)', type: 'number' },
      { key: 'deductions', label: 'Deductions (P)', type: 'number' },
      { key: 'status', label: 'Status', type: 'select', options: ['Draft', 'Approved', 'Paid'] },
    ],
    seed: [
      { employee: 'Thabiso Rantshese', period: '2026-09', site: 'Jwaneng TX', days: 26, rate: 122.31, ph: 0, rest: 0, sick: 0, annual: 0, deductions: 520, net: 2660.06, status: 'Paid', source: 'manual' },
      { employee: 'Neo Mothibi', period: '2026-09', site: '', days: 26, rate: 122.31, ph: 0, rest: 0, sick: 0, annual: 0, deductions: 610, net: 2570.06, status: 'Paid', source: 'manual' },
      { employee: 'Kabelo Rantlhwa', period: '2026-10', site: '', days: 26, rate: 122.31, ph: 0, rest: 0, sick: 0, annual: 0, deductions: 1150, net: 2030.06, status: 'Draft', source: 'manual' },
      { employee: 'Tshepo Sedirwa', period: '2026-10', site: '', days: 20, rate: 122.31, ph: 0, rest: 0, sick: 0, annual: 0, deductions: 540, net: 1906.2, status: 'Draft', source: 'manual' },
    ],
  },
  {
    slug: 'invoices', label: 'Invoices', group: 'Finance', icon: 'Receipt', noun: 'invoice', blurb: 'Bill clients and track what is outstanding.',
    columns: ['ref', 'client', 'amount', 'due', 'status'], statusKey: 'status', money: ['amount'], quick: { when: 'Sent', actions: [{ label: 'Mark paid', value: 'Paid', tone: 'good' }] },
    fields: [
      { key: 'ref', label: 'Invoice no.', required: true, placeholder: 'INV-2026-100' }, { key: 'client', label: 'Client', type: 'select', source: 'clients' },
      { key: 'amount', label: 'Amount (P)', type: 'number', required: true }, { key: 'due', label: 'Due date', type: 'date' },
      { key: 'status', label: 'Status', type: 'select', options: ['Draft', 'Sent', 'Paid', 'Overdue'] },
    ],
    seed: [
      { ref: 'INV-2026-094', client: '', amount: 78500, due: '2026-10-31', status: 'Sent' },
      { ref: 'INV-2026-093', client: '', amount: 42800, due: '2026-10-25', status: 'Sent' },
      { ref: 'INV-2026-089', client: '', amount: 31200, due: '2026-10-05', status: 'Overdue' },
      { ref: 'INV-2026-088', client: '', amount: 18900, due: '2026-10-10', status: 'Paid' },
    ],
  },
  {
    slug: 'expenses', label: 'Expenses', group: 'Finance', icon: 'CreditCard', noun: 'expense', blurb: 'Fuel, repairs, supplies and other costs.',
    columns: ['description', 'category', 'amount', 'date', 'status'], statusKey: 'status', money: ['amount'], quick: { when: 'Pending', actions: [{ label: 'Approve', value: 'Approved', tone: 'good' }, { label: 'Reject', value: 'Rejected', tone: 'bad' }] },
    fields: [
      { key: 'description', label: 'Description', required: true }, { key: 'category', label: 'Category', type: 'select', options: ['Fuel', 'Uniforms', 'Equipment', 'Maintenance', 'Admin', 'Training'] },
      { key: 'amount', label: 'Amount (P)', type: 'number', required: true }, { key: 'date', label: 'Date', type: 'date' },
      { key: 'status', label: 'Status', type: 'select', options: ['Pending', 'Approved', 'Reimbursed', 'Rejected'] },
    ],
    seed: [
      { description: 'Patrol vehicle fuel – week 41', category: 'Fuel', amount: 1850, date: '2026-10-12', status: 'Approved' },
      { description: 'Replacement radio batteries', category: 'Equipment', amount: 960, date: '2026-10-09', status: 'Pending' },
      { description: 'Boots x 6', category: 'Uniforms', amount: 3300, date: '2026-10-03', status: 'Reimbursed' },
    ],
  },
  {
    slug: 'messages', label: 'Contact Messages', group: 'Inbox', icon: 'MessageSquare', noun: 'message', blurb: 'Messages sent from the website contact form.',
    columns: ['name', 'subject', 'phone', 'received', 'status'], statusKey: 'status', whatsapp: true,
    quick: { when: 'New', actions: [{ label: 'Mark replied', value: 'Replied', tone: 'good' }] },
    fields: [
      { key: 'name', label: 'Name', required: true }, { key: 'email', label: 'Email', type: 'email' }, { key: 'phone', label: 'Phone / WhatsApp', type: 'tel' },
      { key: 'subject', label: 'Subject' }, { key: 'received', label: 'Received', type: 'date' },
      { key: 'status', label: 'Status', type: 'select', options: ['New', 'Replied', 'Archived'] },
      { key: 'message', label: 'Message', type: 'textarea', full: true },
    ],
    seed: [
      { name: 'Keitumetse Ntshole', email: 'keitu@example.com', phone: '+267 71 555 019', subject: 'Night guard for guest house', received: '2026-10-13', status: 'New', message: 'We run a guest house in Gaborone West and need a night guard from Monday. Please call me.' },
      { name: 'Ranko Motsumi', email: 'ranko@example.com', phone: '+267 74 090 332', subject: 'Event security enquiry', received: '2026-10-10', status: 'Replied', message: 'Looking for 6 guards for a wedding on 31 October in Mogoditshane.' },
    ],
  },
  {
    slug: 'quotes', label: 'Quote Requests', group: 'Inbox', icon: 'FileQuestion', noun: 'quote request', blurb: 'Quote requests from the website, from new to won.',
    columns: ['name', 'company', 'town', 'service', 'guards', 'channel', 'received', 'status'], statusKey: 'status', whatsapp: true,
    quick: { when: 'New', actions: [{ label: 'Mark quoted', value: 'Quoted', tone: 'good' }] },
    fields: [
      { key: 'name', label: 'Name', required: true }, { key: 'company', label: 'Company / property' }, { key: 'town', label: 'Town / area' }, { key: 'phone', label: 'Phone / WhatsApp', type: 'tel' }, { key: 'email', label: 'Email', type: 'email' },
      { key: 'service', label: 'Service', type: 'select', options: ['Static guarding', 'Mobile patrol', 'Alarm response', 'Event security', 'Cash-in-transit escort', 'Other'] },
      { key: 'guards', label: 'Guards needed', type: 'number' }, { key: 'received', label: 'Received', type: 'date' },
      { key: 'channel', label: 'Received via', type: 'select', options: ['Email', 'WhatsApp', 'Website', 'Walk-in', 'Phone'] },
      { key: 'status', label: 'Status', type: 'select', options: ['New', 'Quoted', 'Won', 'Lost'] },
      { key: 'details', label: 'Details', type: 'textarea', full: true },
    ],
    seed: [
      { name: 'Segolame Bolokwe', company: 'Mogoditshane Self-Storage', phone: '+267 72 880 417', email: 'ops@mogo-storage.example', service: 'Static guarding', guards: 4, received: '2026-10-12', status: 'New', details: '24-hour cover for a fenced storage yard.' },
      { name: 'Dineo Marumo', company: 'Marumo Family Compound', phone: '+267 75 321 904', email: '', service: 'Alarm response', guards: 0, received: '2026-10-07', status: 'Quoted', details: 'Alarm monitoring and response for a home in Block 8.' },
    ],
  },
  {
    slug: 'calls', label: 'Call Log', group: 'Inbox', icon: 'Phone', noun: 'call', blurb: 'Calls from clients and staff, logged by the control room.',
    columns: ['time', 'caller', 'number', 'topic', 'status'], statusKey: 'status',
    quick: { when: 'New', actions: [{ label: 'Resolved', value: 'Resolved', tone: 'good' }] },
    fields: [
      { key: 'caller', label: 'Caller', required: true }, { key: 'number', label: 'Phone', type: 'tel' },
      { key: 'topic', label: 'Topic', required: true }, { key: 'time', label: 'Time', placeholder: '14:32' },
      { key: 'from', label: 'Caller type', type: 'select', options: ['Client', 'Staff', 'Guard', 'Vendor', 'Other'] },
      { key: 'status', label: 'Status', type: 'select', options: ['New', 'In progress', 'Resolved', 'Escalated'] },
      { key: 'notes', label: 'Notes', type: 'textarea', full: true },
    ],
    seed: [
      { caller: 'Masego Dube', number: '+267 71 300 114', topic: 'Extra guard for Saturday event', time: '09:12', from: 'Client', status: 'Resolved', notes: 'Wants 2 extra guards for a function on 25 Oct. Quoted.' },
      { caller: 'Neo Mothibi', number: '+267 72 118 440', topic: 'Radio not working on Gate B', time: '22:40', from: 'Guard', status: 'Escalated', notes: 'Battery dead. Spares requested from stores.' },
      { caller: 'Tumelo Rapula', number: '+267 72 450 882', topic: 'Invoice query', time: '11:05', from: 'Client', status: 'In progress', notes: 'Asked about INV-2026-094. Finance to call back.' },
    ],
  },
  {
    slug: 'users', label: 'Users & Permissions', group: 'Admin', icon: 'KeyRound', noun: 'user', blurb: 'Who can sign in and what they can do.',
    columns: ['name', 'email', 'role', 'status'], statusKey: 'status',
    fields: [
      { key: 'name', label: 'Full name', required: true }, { key: 'email', label: 'Email', type: 'email', required: true },
      { key: 'role', label: 'Role', type: 'select', options: ['Administrator', 'Operations Manager', 'HR', 'Finance', 'Control Room'] },
      { key: 'password', label: 'Password', type: 'password', required: true, placeholder: 'Leave blank to keep the current password' },
      { key: 'status', label: 'Status', type: 'select', options: ['Active', 'Suspended'] },
    ],
    // Credentials are stored as PBKDF2-SHA256 hashes, never plaintext. The
    // password form field above is write-only: leaving it blank on an edit
    // keeps the existing hash (see app/api/data/route.ts). The demo accounts
    // ship with `mustChangePassword` so the seeded passwords cannot be used
    // indefinitely — the user is forced to set their own on first sign-in.
    seed: [
      { name: 'Admin', email: 'admin@portsahara.co.bw', role: 'Administrator', status: 'Active', mustChangePassword: 'true', passwordHash: 'pbkdf2-sha256$210000$FljFk79DnvXWbwob+yH12Q==$ndIepPWrgtpcDdAylYLdNqzE3sad8dFA99UCMWTXmA0=' },
      { name: 'Godiraone Tshuba', email: 'opm@portsahara.co.bw', role: 'Operations Manager', status: 'Active', mustChangePassword: 'true', passwordHash: 'pbkdf2-sha256$210000$66JTQrkdTm0CEUmXQ+4CHA==$ZIb53aY+dP05upWrIJEWU+dn3E6q87nRaf0E5OGmFIc=' },
      { name: 'Kabelo Ramapulana', email: 'control@portsahara.co.bw', role: 'Control Room', status: 'Active', mustChangePassword: 'true', passwordHash: 'pbkdf2-sha256$210000$j1kcfzkgOJLqIQnYiqxQzA==$LmMWv72Arjyw1R/K/Kzav/A64MjxVueOPE3odiQYVZ0=' },
    ],
  },
]

export const MODULE_MAP: Record<string, ModuleDef> = Object.fromEntries(MODULES.map(m => [m.slug, m]))

export const TREND = [
  { m: 'May', on: 24, sched: 26 }, { m: 'Jun', on: 26, sched: 28 }, { m: 'Jul', on: 27, sched: 29 },
  { m: 'Aug', on: 29, sched: 31 }, { m: 'Sep', on: 31, sched: 32 }, { m: 'Oct', on: 33, sched: 34 },
]

export const DEFAULT_SETTINGS = {
  id: 'company', companyName: 'Port Sahara Security', tagline: 'Private security for homes and businesses across Botswana',
  phone: '+267 76712536', email: 'info@portsahara.co.bw', whatsapp: '26776712536', address: 'Gaborone, Botswana', hours: 'Control room open 24 hours', currency: 'BWP (Pula)', logo: '',
  dailyRate: '122.31', standardDays: '26', phFactor: '0.6667', restFactor: '1', sickFactor: '1.3333', annualFactor: '1.3333', shiftHours: '12',
  timezone: 'Africa/Gaborone', hourlyGraceMinutes: '10',
}

/* ---------- public website content (editable from the portal) ---------- */

export const SERVICE_ICONS = ['ShieldCheck', 'Car', 'Siren', 'PartyPopper', 'House', 'Building2', 'MapPin', 'Eye', 'UserCheck', 'Users', 'Radio', 'Route', 'Clock', 'Lock', 'Camera', 'Dog', 'Phone', 'Briefcase'] as const

export const DEFAULT_CONTENT = {
  heroTitle: 'Security you can *count on*, day and night.',
  heroLead: 'Guards, patrols and alarm response, with a control room that answers the phone.',
  heroCta: 'Get a free quote',
  heroExpect: [
    'A written quote that spells out guards, shifts and price',
    'Guards briefed on your site and your rules before day one',
    'A daily occurrence book kept at every post',
    'One number to call if something goes wrong',
  ].join('\n'),
  servicesEyebrow: 'Services', servicesTitle: 'What we do',
  servicesIntro: 'Pick one service or combine them. We start with a site visit and put the plan in writing.',
  whyEyebrow: 'Why clients stay', whyTitle: 'Simple things, done every day',
  whyIntro: 'Most security problems come from missed basics. We build the work around them.',
  coverageEyebrow: 'Coverage', coverageTitle: 'Where we work',
  coverageIntro: 'Based in Gaborone and serving clients across the south-east and beyond. If your town is not listed, ask us.',
  howEyebrow: 'How it works', howTitle: 'From first call to first shift',
  quoteEyebrow: 'Get a quote', quoteTitle: 'Tell us what you need protected',
  quoteIntro: 'We will reply by phone or WhatsApp, usually the same working day.',
  galleryEyebrow: 'On the ground', galleryTitle: 'Our guards at work',
  galleryIntro: 'A look at the teams and posts behind the service, from the gate to the control room.',
  statsBand: [    '15+|Officers on active duty',
    '3|Company sites under 24-hour guard',
    '24/7|Control room on the phones',
    '365|Days a year on post',
  ].join('\n'),
  pricingHotline: 'Guarding, patrols and response in one agreement',
  pricingHint: 'Every quote starts with a free walk of your site — guards, shift times and one clear monthly figure, in writing. No obligation.',
  updatesEyebrow: 'Latest update', updatesTitle: 'From our control room',
  updatesIntro: 'News from the operation — new deployments, system improvements and what we are doing day to day.',
  updatesBand: [
    '01 November 2026|Digital attendance is live|Guards now check in and out on their phones, verified against the site. Hours are recorded and confirmed automatically, so the office can see every shift the moment it closes.',
    '28 October 2026|Overnight shift handled across midnight|The Jwaneng night shift ran past midnight and was confirmed the next morning with the full worked hours — the system counts a shift from its true start, not just the clock time.',
    '24 October 2026|Weekly occurrence review|Entries from every occurrence book are reviewed each week and followed up as patrol checks or incident reports — nothing logged at a gate gets lost.',
  ].join('\n'),
  faqEyebrow: 'Questions', faqTitle: 'What people ask us',
  faqIntro: 'Straight answers to the things every new client asks before signing.',
  faqBand: [
    'Which areas do you cover?|We are based in Gaborone and post guards at company sites around Mabutsane, Jwaneng and Senyamadi. We quote for other towns across Botswana — if yours is not on the map above, just ask.',
    'How soon can guards start?|After the free site walk, we can usually post guards within a week. Emergencies can often be covered sooner — call the control room.',
    'Who keeps an eye on the guards on duty?|Every guard checks in and out from their phone at the post, and the control room sees every shift live. Hours are recorded automatically for payroll, and a supervisor reviews the attendance register.',
    'Is everything written down?|Yes. Occurrence books, gate logs, visitor badges, patrol checkpoints and incident reports are kept at every post — and highlights are shared with you.',
    'Do you work through public holidays?|Yes. Duty continues through holidays and weekends; the roster plans for it in advance so posts are never left open.',
  ].join('\n'),
}

export const DEFAULT_SERVICES: Record<string, string | number>[] = [
  { icon: 'ShieldCheck', title: 'Static guarding', text: 'Trained guards posted at your gate, reception, yard or warehouse, on day, night or 24-hour shifts.' },
  { icon: 'Car', title: 'Mobile patrols', text: 'Marked vehicles checking your property at set times and at random, with a logged report each round.' },
  { icon: 'Siren', title: 'Alarm response', text: 'When your alarm trips, a response vehicle is sent to check the property and call for help if needed.' },
  { icon: 'PartyPopper', title: 'Event security', text: 'Door control, parking and crowd management for weddings, funerals, launches and community events.' },
  { icon: 'House', title: 'Residential security', text: 'Guards for homes, flats, guest houses and estates, with gate logs and visitor control.' },
  { icon: 'Building2', title: 'Commercial sites', text: 'Shops, offices, storage yards and construction sites protected with clear post instructions.' },
]

export const DEFAULT_TOWNS: Record<string, string | number>[] = ['Kasane', 'Tutume', 'Bobonong', 'Palapye', 'Mahalapye', 'Hukuntsi', 'Kang', 'Ghanzi', 'Shakawe', 'Maun', 'Jwaneng', 'Sekoma', 'Mabutsane', 'Gaborone', 'Tlokweng', 'Mogoditshane', 'Phakalane', 'Lobatse', 'Francistown', 'Kanye', 'Molepolole'].map(name => ({ name }))

export const DEFAULT_WHY: Record<string, string | number>[] = [
  { title: 'Guards who turn up', text: 'Rosters are planned in advance, attendance is logged, and a supervisor checks every shift.' },
  { title: 'Everything is written down', text: 'Occurrence books, patrol checkpoints and incident reports are kept, so you can see what happened.' },
  { title: 'Quick to reach', text: 'Call or WhatsApp us. {hours}.' },
  { title: 'Priced clearly', text: 'You get one monthly figure with the post hours behind it. No surprises on the invoice.' },
]

export const DEFAULT_STEPS: Record<string, string | number>[] = [
  { title: 'You tell us what you need', text: 'Call, WhatsApp or send the form below.' },
  { title: 'We visit your site', text: 'We walk the property and note gates, blind spots and risks.' },
  { title: 'You get a written quote', text: 'Guards, hours, duties and price in one document.' },
  { title: 'We start', text: 'Guards are briefed and posted on the agreed date.' },
]

export const DEFAULT_SLIDES: Record<string, string | number>[] = [
  { image: '/parade.jpg', title: 'Our team', text: 'Uniformed, vetted and trained officers ready for every post.' },
  { image: '/officer1.jpg', title: 'On patrol', text: 'Officers on the ground, checking gates, fences and access points.' },
  { image: '/officer2.jpg', title: 'Access control', text: 'Every visitor logged and every delivery checked before it goes through.' },
  { image: '/officer3.jpg', title: 'Site security', text: 'A visible, professional presence that keeps your premises safe.' },
  { image: '/officer4.jpg', title: 'Control room', text: 'A 24-hour control room that answers the phone and sends response.' },
  { image: '/guard.jpg', title: 'Static guarding', text: 'Dependable guards on site, day and night, in all weather.' },
  { image: '/cctv.jpg', title: 'CCTV & monitoring', text: 'Camera coverage and monitoring backed by a written incident record.' },
]

export const CONTACT_ICONS = ['Phone', 'MessageCircle', 'Mail', 'Clock', 'MapPin', 'Building2', 'Users', 'UserCheck', 'ShieldCheck', 'Briefcase'] as const

export const DEFAULT_CONTACTS: Record<string, string | number>[] = [
  { icon: 'Phone', label: 'Call us', value: 'Call now', link: 'tel:{phone}', accent: 'Default' },
  { icon: 'MessageCircle', label: 'WhatsApp', value: 'Message us now', link: 'https://wa.me/{whatsapp}', accent: 'Green' },
  { icon: 'Mail', label: 'Email', value: '{email}', link: 'mailto:{email}', accent: 'Default' },
  { icon: 'Clock', label: 'Hours', value: '{hours}', link: '', accent: 'Default' },
  { icon: 'MapPin', label: 'Based in', value: '{address}', link: '', accent: 'Default' },
]

/* ---------- control room: cameras & chat ---------- */

export const DEFAULT_CAMERAS: Record<string, string | number>[] = [
  { name: 'Main Gate', site: '', ip: '', rtsp: '', status: 'Online' },
  { name: 'Reception', site: '', ip: '', rtsp: '', status: 'Online' },
  { name: 'Cold Store Bays', site: '', ip: '', rtsp: '', status: 'Online' },
  { name: 'Perimeter Fence A', site: '', ip: '', rtsp: '', status: 'Online' },
  { name: 'Estate Entrance', site: '', ip: '', rtsp: '', status: 'Online' },
  { name: 'Logistics Yard', site: '', ip: '', rtsp: '', status: 'Online' },
  { name: 'Car Park', site: '', ip: '', rtsp: '', status: 'Online' },
  { name: 'Rear Exit', site: '', ip: '', rtsp: '', status: 'Online' },
]

export const DEFAULT_CHAT: Record<string, string | number>[] = [
  { from: 'Control Room', text: 'All posts reporting in. Gate B radio down, spare requested.', time: '09:05' },
  { from: 'Kabelo Rantlhwa', text: 'Perimeter sweep complete at Cold Storage. All clear.', time: '09:22' },
]

