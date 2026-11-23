import { useSession } from '@/domain/auth/SessionProvider'
import { seedWaiting } from '@/domain/intake/seedWaiting'
import { useIntakeCaps, useWaitingCount } from '@/domain/intake/useIntakeServer'
import { useMailHandled } from '@/domain/orders/intakeMail'

export function useInboxCount(): number | null {
  const { can, account } = useSession()
  const handled = useMailHandled()
  const onServer = useIntakeCaps().view
  const waiting = useWaitingCount().data?.count
  if (!can('all')) return null
  if (account) return onServer ? (waiting ?? 0) : null
  return seedWaiting(handled)
}
