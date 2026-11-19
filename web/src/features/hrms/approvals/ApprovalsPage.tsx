import { useSession } from '@/domain/auth/SessionProvider'
import { useGo } from '@/shared/hooks/useGo'
import { Empty } from '@/shared/ui/Banner'
import { Card } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import { PageHead } from '@/shared/ui/PageHead'

export default function ApprovalsPage() {
  const { can, authority } = useSession()
  const go = useGo()
  const rows = [
    { title: 'Leave', detail: 'Requests from the people who report to you', held: can('leave.approve'), open: () => go({ to: '/me/time', search: { part: 'leave' } }) },
    { title: 'Corrections, overtime and swaps', detail: 'Changes to a day that need a yes', held: can('attendance.approve'), open: () => go({ to: '/time', search: authority === 'server' ? { tab: 'Approvals' } : {} }) },
    { title: 'Loans and advances', detail: 'Requests waiting for approval', held: can('loans.approve'), open: () => go({ to: '/me/pay', search: { part: 'loans', pill: 'requested' } }) },
    { title: 'Reimbursement claims', detail: 'Claims waiting before the next pay run', held: can('payroll.prepare') || can('payroll.manage'), open: () => go({ to: '/payroll' }) },
  ].filter((r) => r.held)
  return (
    <>
      <PageHead title="Approvals" sub="Requests waiting on your decision." />
      {rows.length ? (
        <Card>
          <List>
            {rows.map((r) => (
              <ListItem key={r.title} title={r.title} detail={r.detail} onClick={r.open} />
            ))}
          </List>
        </Card>
      ) : (
        <Empty>Nothing here is yours to decide. Your own requests are on My time and My pay.</Empty>
      )}
    </>
  )
}
