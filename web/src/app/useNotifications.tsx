import { useGo } from '@/shared/hooks/useGo'
import { useCoverage } from '@/domain/counties/counties'
import { useDepartments } from '@/domain/company/departments'
import { useStaff } from '@/domain/people/roster'
import { alerts } from '@/domain/alerts/alerts'
import { useOrders } from '@/domain/orders/orders'
import { useReportsBook } from '@/domain/reports/reportsBook'
import { useNotificationBook } from '@/domain/notifications/notificationsBook'
import { Empty } from '@/shared/ui/Banner'
import { List, ListItem } from '@/shared/ui/List'
import { Note } from '@/shared/ui/Layout'
import { cx } from '@/shared/ui/style'
import { NoticePanel } from './NoticePanel'

export function useNotifications(close: () => void) {
  const navigate = useGo()
  const { check } = useCoverage()
  useStaff()
  useDepartments()
  useOrders()
  useReportsBook()
  const notices = useNotificationBook()
  const list = alerts()
  const unread = notices.server ? notices.unread : 0

  const go = (route: string) => {
    close()
    navigate({ to: `/${route}` })
  }

  const seed = list.length ? (
    <>
      <List>
        {list.map((a) => (
          <ListItem
            key={a.k}
            icon={<span className={cx(a.sev === 'bad' ? 'text-destructive-strong' : 'text-warning-strong', 'text-lead')}>{a.sev === 'bad' ? '⚑' : '◷'}</span>}
            title={a.t}
            detail={a.d}
            right="→"
            onClick={() => go(a.go)}
          />
        ))}
      </List>
      <Note size="label" top={12}>
        Going to {check.notify === 'admins' ? 'company admins' : check.notify}. Change who under Link monitor.
      </Note>
    </>
  ) : (
    <Empty icon="✓">Nothing needs your attention.</Empty>
  )

  return { list, unread, body: notices.server ? <NoticePanel alerts={list} go={go} /> : seed }
}
