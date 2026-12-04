import { readData } from '@/lib/fileStore'
import { platformOverview } from '@/lib/platformOverview'
import { readPlatformSession } from '@/lib/session.server'
import { SUBSCRIPTION_PLANS } from '@/lib/subscription'
import PlatformConsole from './PlatformConsole'

export const dynamic = 'force-dynamic'

export default async function PlatformDashboardPage() {
  const session = await readPlatformSession()
  const data = await readData()
  const {
    rows, summary, activity, recentNotifications, stats,
    eventsByCompany, paymentsByCompany, subscriptionsByCompany,
  } = platformOverview(data)

  return (
    <PlatformConsole
      ownerName={session?.name || 'Platform owner'}
      ownerEmail={session?.email || ''}
      rows={rows}
      summary={summary}
      stats={stats}
      activity={activity}
      notifications={recentNotifications}
      plans={SUBSCRIPTION_PLANS}
      updatedAt={new Date().toISOString()}
      eventsByCompany={eventsByCompany}
      paymentsByCompany={paymentsByCompany}
      subscriptionsByCompany={subscriptionsByCompany}
    />
  )
}
