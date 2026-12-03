import { SubscriptionStatusClient } from './SubscriptionStatusClient'

export const dynamic = 'force-dynamic'

export default async function SubscriptionStatusPage({
  searchParams,
}: {
  searchParams: Promise<{ subscriptionId?: string; companyId?: string; state?: string; reason?: string }>
}) {
  const p = await searchParams
  return (
    <SubscriptionStatusClient
      subscriptionId={String(p.subscriptionId ?? '')}
      companyId={String(p.companyId ?? '')}
      stateHint={String(p.state ?? '')}
      reason={String(p.reason ?? '')}
    />
  )
}
