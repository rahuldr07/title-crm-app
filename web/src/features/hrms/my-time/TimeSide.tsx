import { useState } from 'react'
import type { Person } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { useStageName } from '@/domain/company/naming'
import { useLeaveBalance } from '@/domain/leave/balance'
import { useLeave, useLeaveTypes } from '@/domain/leave/leaveStore'
import { useStaff } from '@/domain/people/roster'
import { balanceLine, hasQuota } from '@/shared/editors/requests/leaveText'
import { now } from '@/shared/lib/clock'
import { iso, midnight, monthLabel, r2, toIst } from '@/shared/lib/format'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Note } from '@/shared/ui/Layout'
import { List, ListItem } from '@/shared/ui/List'
import { MonthCalendar } from '@/shared/ui/MonthCalendar'
import { Zone } from '@/shared/ui/Zone'
import { monthCells } from './myTime'

export function TimeSide({ me }: { me: Person }) {
  const { can } = useSession()
  const stageName = useStageName()
  const staff = useStaff()
  const leave = useLeave()
  const types = useLeaveTypes()
  const balances = useLeaveBalance(me.id)
  const today = midnight(toIst(now()))
  const [picked, setPicked] = useState(iso(today))
  const month = new Date(today.getFullYear(), today.getMonth(), 1)
  const cells = monthCells({ month, today, picked, me, staff, leave, types, names: can('leave.view') })
  const holidays = cells.filter((c) => c.holiday && !c.out)
  const mine = leave.filter((l) => l.who === me.id)
  const kinds = types.filter(hasQuota)
  return (
    <>
      <Card>
        <CardHead title="Leave left this year" />
        {kinds.length ? (
          <List bare>
            {kinds.map((t) => {
              const b = balances[t.k]
              return b ? (
                <ListItem key={t.k} wrap title={t.n} detail={balanceLine(b, t, mine, now())} right={<b className="tabular-nums">{`${r2(b.left)} day${b.left === 1 ? '' : 's'}`}</b>} />
              ) : null
            })}
          </List>
        ) : (
          <CardBody>
            <Note>No kind of leave has a yearly quota.</Note>
          </CardBody>
        )}
      </Card>
      <Card>
        <CardHead title={`${monthLabel(month)} in ${me.dep.map(stageName).join(' · ') || 'your company'}`} />
        <CardBody>
          <MonthCalendar compact cells={cells} onPick={setPicked} />
          <Note top={12}>
            {cells.find((c) => c.key === picked)?.label ?? 'Pick a day to see who is off'}. A dot is approved leave and a square a holiday, India dates <Zone z="IST" />.
          </Note>
          {holidays.length ? <Note top={8}>Holidays: {holidays.map((c) => `${c.n} ${c.holiday}`).join(', ')}.</Note> : null}
        </CardBody>
      </Card>
    </>
  )
}
