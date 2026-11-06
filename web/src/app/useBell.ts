import { useEffect } from 'react'
import { useCoverage } from '@/domain/counties/counties'
import { useDepartments } from '@/domain/company/departments'
import { useStaff } from '@/domain/people/roster'
import { alerts } from '@/domain/alerts/alerts'
import { useOrders } from '@/domain/orders/orders'
import { useLeads } from '@/domain/leads/leads'
import { useReportsBook } from '@/domain/reports/reportsBook'
import { useNotificationBook } from '@/domain/notifications/notificationsBook'
import { bellLabel } from '@/domain/notifications/notifications.map'
import { inboxOf, noteSeen, useInbox } from '@/domain/notifications/seedInbox'
import { now } from '@/shared/lib/clock'
import { useSession } from '@/domain/auth/SessionProvider'
import { useStoreSlice } from '@/shared/lib/store'
import { companyStore } from '@/domain/company/companyStore'

export function useBell() {
  useCoverage()
  useStaff()
  useDepartments()
  useOrders()
  useLeads()
  useReportsBook()
  const { me } = useSession()
  const notices = useNotificationBook()
  useStoreSlice(companyStore, (c) => c.second)
  const list = alerts(me)
  const seen = list.map((a) => `${a.k}:${a.t}`).join('|')
  useEffect(() => noteSeen(alerts(me), now()), [seen, me])
  const inbox = inboxOf(list, useInbox())
  const messages = notices.server ? notices.unread : 0
  const count = messages + inbox.unread
  const tone = inbox.items.some((a) => a.unread && a.sev === 'bad') ? 'danger' : 'warning'
  return { list, inbox, count, tone, label: bellLabel(messages, inbox.unread), server: notices.server }
}
