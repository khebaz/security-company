'use client'
import { use } from 'react'
import { notFound, redirect } from 'next/navigation'
import { MODULE_MAP } from '@/lib/modules'
import { can } from '@/lib/access'
import { useStore } from '@/lib/store'
import ModuleView from '@/components/portal/ModuleView'
import ControlDashboard from '@/components/portal/ControlDashboard'
import PayrollView from '@/components/portal/PayrollView'
import { AuditLogs, Notifications, Reports, SettingsView, Cctv, Calls } from '@/components/portal/Special'
import WebsiteView from '@/components/portal/WebsiteView'

export default function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params)
  const { session, ready } = useStore()

  if (!ready || !session) return null
  const role = session.role || ''
  if (!can(role, slug)) redirect('/portal')

  if (slug === 'control-room') return <ControlDashboard />
  if (slug === 'payroll') return <PayrollView />
  if (slug === 'reports') return <Reports />
  if (slug === 'notifications') return <Notifications />
  if (slug === 'audit-logs') return <AuditLogs />
  if (slug === 'settings') return <SettingsView />
  if (slug === 'website') return <WebsiteView />
  if (slug === 'cctv') return <Cctv />
  if (slug === 'calls') return <Calls />
  const m = MODULE_MAP[slug]
  if (!m) notFound()
  return <ModuleView m={m} key={slug} />
}
