import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { List, ListItem } from '@/shared/ui/List'
import { useLeaveTypes } from '@/domain/leave/leaveStore'
import { Note } from '@/shared/ui/Layout'

export function LeaveTypesCard() {
  const types = useLeaveTypes()
  return (
    <Card top={18}>
      <CardHead title="How each type behaves" />
      <List bare>
        {types.map((t) => (
          <ListItem
            key={t.k}
            title={
              <span className="flex flex-wrap items-center justify-between gap-2">
                <Chip kind={t.c}>{t.n}</Chip>
                <span className="tabular-nums font-semibold text-13">{t.annual ? `${t.annual} a year` : t.k === 'co' ? 'as earned' : 'no limit'}</span>
              </span>
            }
            detail={t.d}
          />
        ))}
      </List>
      <CardBody>
        <Note>
          Anything taken beyond the balance becomes unpaid leave, and shows on the payslip as a
          deduction rather than disappearing.
        </Note>
      </CardBody>
    </Card>
  )
}
