import { MAILBOX } from '@/data/intake'
import type { MailItem } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { useIntakeCaps, useWaitingCount } from '@/domain/intake/useIntakeServer'
import { useMailHandled } from '@/domain/orders/intakeMail'
import { now } from '@/shared/lib/clock'

export const mailKey = (m: MailItem): string => m.x.find(([k]) => k === 'Order no')?.[1] ?? m.s

export const waitingMail = (handled: Record<string, unknown>): MailItem[] => MAILBOX(now()).filter((m) => !handled[mailKey(m)])

export function useInboxCount(): number | null {
  const { can, account } = useSession()
  const handled = useMailHandled()
  const onServer = useIntakeCaps().view
  const waiting = useWaitingCount().data?.count
  if (!can('all')) return null
  if (account) return onServer ? (waiting ?? 0) : null
  return waitingMail(handled).length
}
