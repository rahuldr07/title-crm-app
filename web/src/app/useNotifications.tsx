import { useGo } from '@/shared/hooks/useGo'
import { useUi } from '@/shared/ui/UiProvider'
import { useCoverage } from '@/domain/counties/counties'
import { useDepartments } from '@/domain/company/departments'
import { useStaff } from '@/domain/people/roster'
import { alerts } from '@/domain/alerts/alerts'
import { useOrders } from '@/domain/orders/orders'
import { useReportsBook } from '@/domain/reports/reportsBook'
import { Empty } from '@/shared/ui/Banner'
import { Row, Rows } from '@/shared/ui/DetailList'
import { Note } from '@/shared/ui/Layout'
import { cx } from '@/shared/ui/style'

export function useNotifications() {
  const { openModal, closeModal } = useUi()
  const navigate = useGo()
  const { check } = useCoverage()
  useStaff()
  useDepartments()
  useOrders()
  const server = useReportsBook().server
  const list = alerts()

  const open = () =>
    openModal({
      title: 'Notifications',
      body: list.length ? (
        <>
          <Rows>
            {list.map((a) => (
              <Row
                key={a.k}
                icon={
                  <span className={cx(a.sev === 'bad' ? 'bad' : 'warn', 'text-lead')}>
                    {a.sev === 'bad' ? '⚑' : '◷'}
                  </span>
                }
                title={a.t}
                detail={a.d}
                right={<span className="gr">→</span>}
                onClick={() => {
                  closeModal()
                  navigate({ to: `/${a.go}` })
                }}
              />
            ))}
          </Rows>
          {server ? null : (
            <Note size="label" top={12}>
              Going to {check.notify === 'admins' ? 'company admins' : check.notify}. Change who under
              Link monitor.
            </Note>
          )}
        </>
      ) : (
        <div className="empty py-6.5 px-2.5">
          <Empty icon="✓">Nothing needs your attention.</Empty>
        </div>
      ),
    })

  return { list, open }
}
