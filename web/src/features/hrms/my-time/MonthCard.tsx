import { useState } from 'react'
import { PAYMONTHS } from '@/data/hrms'
import type { Person } from '@/data/types'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { homeInMonth } from '@/domain/attendance/place'
import { monthPrefix } from '@/domain/attendance/month'
import { useLeave } from '@/domain/leave/leaveStore'
import { LATEST_PAY_MONTH, attendanceOf, monthNote, runIn, useRuns } from '@/domain/payroll/payruns'
import { useSelectedInView } from '@/shared/hooks/useSelectedInView'
import { now } from '@/shared/lib/clock'
import { fmtDate, midnight, toIst } from '@/shared/lib/format'
import { Btn, Pill } from '@/shared/ui/Button'
import { Card, CardHead } from '@/shared/ui/Card'
import { DataTable } from '@/shared/ui/DataTable'
import { FilterBar } from '@/shared/ui/FilterBar'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Note } from '@/shared/ui/Layout'
import { SectionHead } from '@/shared/ui/PageHead'
import { MyWeek } from './MyWeek'

export function MonthCard({ me, onCorrect }: { me: Person; onCorrect: (day: Date) => void }) {
  const clock = useTimeclock()
  const runs = useRuns()
  useLeave()
  const [month, setMonth] = useState(LATEST_PAY_MONTH)
  const strip = useSelectedInView<HTMLDivElement>(month)
  const day = attendanceOf(month, me)
  const late = clock.late.filter((x) => x.who === me.id)
  return (
    <>
      <SectionHead>Your month</SectionHead>
      <div ref={strip}>
        <FilterBar
          label="Month"
          compact
          views={
            <>
              {PAYMONTHS.map((m) => (
                <Pill key={m} on={month === m} onClick={() => setMonth(m)}>
                  {m}
                </Pill>
              ))}
            </>
          }
        />
      </div>
      <Kpis>
        <Kpi title="Days worked" value={day?.present ?? 0} detail={`of ${day?.working ?? 0} working days`} />
        <Kpi title="Days at home" value={homeInMonth(clock.places[me.id], monthPrefix(month))} detail="worked from home" />
        <Kpi title="Paid leave" value={day?.paidLeave ?? 0} detail="taken from your balance" />
        <Kpi title="Unpaid days" value={day?.lop ?? 0} valueTone={day?.lop ? 'warn' : undefined} detail={day?.lop ? 'deducted on the payslip' : 'none this month'} />
        <Kpi title="Late marks" value={late.filter((x) => !x.waived).length} detail="last 30 days" />
      </Kpis>
      <Note top={10}>{monthNote(month, runIn(runs, month).state)}</Note>
      <MyWeek me={me} today={midnight(toIst(now()))} />
      <Card collapsible defaultOpen={false}>
        <CardHead title={`Late marks · ${late.length}`} />
        <DataTable
          noun="late marks"
          frame={false}
          mobile="cards"
          cols={[
            { l: 'Date', w: 120, f: 0, card: 'primary' },
            { l: 'Due in (IST)', w: 120, f: 0, card: 'secondary' },
            { l: 'Punched (IST)', w: 120, f: 0, card: 'secondary' },
            { l: 'Late by', w: 90, f: 0, num: true, card: 'secondary' },
            { l: 'Reason' },
            { l: '', w: 110, f: 0, pin: 'end', sort: false },
          ]}
          rows={late.map((x) => ({
            id: x.id,
            c: [
              { v: fmtDate(x.d), sort: +x.d },
              { v: x.due },
              { v: x.at },
              { v: `${x.mins}m`, mono: true, sort: x.mins },
              { v: x.waived ? `Waived · ${x.why ?? 'no reason given'}` : (x.why ?? 'no reason given'), small: true },
              {
                raw: (
                  <Btn variant="outline" size="sm" onClick={() => onCorrect(x.d)} aria-label={`Correct ${fmtDate(x.d)}`}>
                    Correct
                  </Btn>
                ),
              },
            ],
          }))}
          emptyText="No late marks in the last 30 days. A punch after your shift start and its grace shows up here."
        />
      </Card>
    </>
  )
}
