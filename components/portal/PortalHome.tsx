'use client'
import { useStore } from '@/lib/store'
import Dashboard from './Dashboard'
import ControlDashboard from './ControlDashboard'
import OpsWall from './OpsWall'

export default function PortalHome() {
  const { session } = useStore()
  return session?.role === 'Control Room' ? <ControlDashboard /> : <OpsWall />
}
