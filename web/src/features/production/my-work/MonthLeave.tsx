import { useGo } from '@/shared/hooks/useGo'
import { Meter, BarGrid } from '@/shared/ui/Bar'
import { Btn } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { DetailRow } from '@/shared/ui/DetailList'
import { Note } from '@/shared/ui/Layout'
import { HOLIDAYS } from '@/data/people'
import type { Person } from '@/data/types'
import { useLeaveBalance } from '@/domain/leave/balance'
import { useLeave, useLeaveTypes } from '@/domain/leave/leaveStore'
import { useLedger } from '@/domain/attendance/timeclock'
import { LATEST_PAY_MONTH, attendanceOf, useRuns } from '@/domain/payroll/payruns'
import { now } from '@/shared/lib/clock'
import { fmtDate } from '@/shared/lib/format'
import { ServerLeaveLeft } from './ServerLeaveLeft'
import { ServerMyMonth } from './ServerMyMonth'
import { nextHolidayFrom } from './myDay'

export function MonthCard({ me, server }: { me: Pick<Person, 'id' | 'doj'>; server: boolean }) {
  return server ? <ServerMyMonth /> : <SeedMonth me={me} />
}

function SeedMonth({ me }: { me: Pick<Person, 'id' | 'doj'> }) {
  useLeave()
  useLedger()
  useRuns()
  const att = attendanceOf(LATEST_PAY_MONTH, me) ?? { present: 0, working: 0, paidLeave: 0, lop: 0, hol: 0 }
  const next = nextHolidayFrom(HOLIDAYS, now())
  return (
    <Card padded>
      <Label>Your {LATEST_PAY_MONTH}</Label>
      {(
        [
          ['Days present', `${att.present} of ${att.working} working days`],
          ['Paid leave taken', att.paidLeave],
          ['Unpaid days', att.lop],
          ['Holidays in the month', att.hol],
        ] as [string, string | number][]
      ).map((r) => (
        <DetailRow key={r[0]} label={r[0]} value={<b className="font-mono tabular-nums">{r[1]}</b>} />
      ))}
      {next ? (
        <Note top={12}>
          Next holiday: <b>{next.h.n}</b> on {fmtDate(next.dt)}
          {next.h.opt ? ' — optional' : ''}.
        </Note>
      ) : null}
    </Card>
  )
}

export function LeaveCard({ me, server }: { me: Pick<Person, 'id'>; server: boolean }) {
  const navigate = useGo()
  const balances = useLeaveBalance(me.id)
  const types = useLeaveTypes()
  if (server) return <ServerLeaveLeft />
  return (
    <Card padded>
      <Label>Leave you have left</Label>
      {types
        .filter((t) => t.annual > 0)
        .map((t) => {
          const b = balances[t.k]
          if (!b) return null
          return (
            <BarGrid key={t.k} cols="110px 1fr 70px" gap={10} padding="6px 0" fontSize="var(--text-sm)">
              <span>{t.n}</span>
              <Meter value={b.left} max={Math.max(1, b.earned)} />
              <span className="font-mono tabular-nums text-right">
                {b.left} of {b.earned}
              </span>
            </BarGrid>
          )
        })}
      <div className="mt-3">
        <Btn variant="outline" size="sm" onClick={() => navigate({ to: '/me/time', search: { part: 'leave' } })}>
          Apply for leave
        </Btn>
      </div>
    </Card>
  )
}
