/* Role-based access for the admin portal.
   Lists which module/page slugs each role may open.
   Subscription control is NOT here: it lives at /platform and is gated by a
   separate platform-owner session, never by a company Administrator role. */
export type Role = 'Administrator' | 'Operations Manager' | 'Control Room' | 'HR' | 'Finance' | ''

const PAGES = ['control-room', 'site-monitoring', 'website', 'reports', 'users', 'settings', 'audit-logs', 'notifications', 'cctv'] as const
type Page = typeof PAGES[number]

const MODULES = ['staff', 'clients', 'contracts', 'sites', 'deployment', 'rosters', 'attendance', 'shift-swaps', 'incidents', 'occurrence-book', 'visitors', 'gate-log', 'patrols', 'vehicles', 'timesheets', 'leave', 'holidays', 'equipment', 'uniforms', 'licences', 'training', 'payroll', 'invoices', 'expenses', 'messages', 'quotes', 'calls'] as const
type ModuleSlug = typeof MODULES[number]

export const ALL_SLUGS = [...MODULES, ...PAGES] as string[]

const MATRIX: Record<Role, string[]> = {
  Administrator: ALL_SLUGS,
  'Operations Manager': [
    'control-room', 'clients', 'contracts', 'sites', 'deployment', 'rosters', 'attendance', 'shift-swaps', 'incidents',
    'occurrence-book', 'visitors', 'gate-log', 'patrols', 'vehicles', 'staff', 'timesheets', 'leave', 'holidays', 'equipment',
    'uniforms', 'licences', 'training', 'messages', 'quotes', 'calls', 'reports', 'notifications', 'site-monitoring',
  ],
  'Control Room': [
    'control-room', 'site-monitoring', 'incidents', 'occurrence-book', 'visitors', 'gate-log', 'sites', 'deployment', 'staff', 'rosters', 'attendance', 'shift-swaps',
    'patrols', 'messages', 'quotes', 'calls', 'notifications', 'cctv', 'website', 'settings', 'holidays',
  ],
  HR: ['staff', 'timesheets', 'leave', 'holidays', 'licences', 'training', 'uniforms', 'equipment', 'messages', 'quotes', 'notifications', 'reports'],
  Finance: ['payroll', 'holidays', 'invoices', 'expenses', 'contracts', 'clients', 'messages', 'quotes', 'notifications', 'reports'],
  '': ['notifications'],
}

export const can = (role: string | undefined, slug: string): boolean => {
  const list = MATRIX[(role || '') as Role]
  if (!list) return false
  return list.includes(slug)
}

export const allowed = (role: string | undefined): string[] => MATRIX[(role || '') as Role] || []

export const canAny = (role: string | undefined): boolean => allowed(role).length > 0
