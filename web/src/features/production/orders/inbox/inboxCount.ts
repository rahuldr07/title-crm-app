import { useSession } from '@/domain/auth/SessionProvider'
import { seedWaiting } from '@/domain/intake/seedDrafts'
import { useIntakeCaps, useWaitingCount } from '@/domain/intake/useIntakeServer'
import { useMailHandled } from '@/domain/orders/intakeMail'
import { now } from '@/shared/lib/clock'

export function useInboxCount(): number | null {
  const { can, account } = useSession()
  const handled = useMailHandled()
  const onServer = useIntakeCaps().view
  const waiting = useWaitingCount().data?.count
  if (!can('all')) return null
  if (account) return onServer ? (waiting ?? 0) : null
  return seedWaiting(now(), handled)
}
