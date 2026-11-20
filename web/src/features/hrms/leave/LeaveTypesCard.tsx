import { Card, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { List, ListItem } from '@/shared/ui/List'
import { useSession } from '@/domain/auth/SessionProvider'
import { annualOf, daysPerMonthOf } from '@/domain/leave/balance'
import { useLeavePolicy, useLeaveRates, useLeaveTypes } from '@/domain/leave/leaveStore'

export function LeaveTypesCard() {
  const types = useLeaveTypes()
  const { me } = useSession()
  const rate = daysPerMonthOf(me.id, useLeavePolicy(), useLeaveRates())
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
                <span className="tabular-nums font-semibold text-13">{annualOf(t, rate + 1) !== annualOf(t, rate) ? `${rate} day${rate === 1 ? '' : 's'} a month` : annualOf(t, rate) ? `${annualOf(t, rate)} a year` : t.k === 'co' ? 'as earned' : 'no limit'}</span>
              </span>
            }
            detail={t.d}
          />
        ))}
      </List>
    </Card>
  )
}
