import { useState } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import { useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { istToday } from '@/domain/attendance/useAttendanceServer'
import { findPerson, useStaff } from '@/domain/people/roster'
import { monthLabel, recentMonths } from '@/domain/stats/personStats'
import { statsRefusal } from '@/domain/stats/statsAccess'
import { now } from '@/shared/lib/clock'
import { iso, midnight, toIst } from '@/shared/lib/format'
import { Banner } from '@/shared/ui/Banner'
import { Pill } from '@/shared/ui/Button'
import { FilterBar } from '@/shared/ui/FilterBar'
import { Note } from '@/shared/ui/Layout'
import { SeedStats } from '@/shared/ui/stats/SeedStats'
import { ServerStats } from '@/shared/ui/stats/ServerStats'

const MONTHS_SHOWN = 6

function PersonStats({ personId, month }: { personId: string; month: string }) {
  const { me, account, can } = useSession()
  const book = useAttendanceBook()
  const staff = useStaff()
  const person = findPerson(staff, personId)
  const server = book.server
  const myId = server ? (book.today?.day.staff_member_id ?? me.id) : me.id
  const refused = statsRefusal({
    viewerId: myId,
    personId,
    can,
    sameDepartment: person ? person.dep.some((d) => me.dep.includes(d)) : server,
    server,
  })
  if (refused)
    return (
      <Banner tone="warning" title="You cannot read this month" top={16}>
        {refused}
      </Banner>
    )
  if (server)
    return <ServerStats personId={personId} accountId={personId === myId ? (account?.account_id ?? null) : (person?.srv?.accountId ?? null)} month={month} />
  if (!person) return <Note top={12}>That person is not on the roster, so there is no month to show.</Note>
  return <SeedStats person={person} month={month} />
}

export function StatsPanel({ personId }: { personId: string }) {
  const book = useAttendanceBook()
  const today = book.server ? istToday() : iso(midnight(toIst(now())))
  const months = recentMonths(today, MONTHS_SHOWN)
  const [month, setMonth] = useState(months.at(-1) ?? today.slice(0, 7))
  return (
    <>
      <FilterBar
        label="Month"
        compact
        views={
          <>
            {months.map((m) => (
              <Pill key={m} on={month === m} onClick={() => setMonth(m)}>
                {monthLabel(m)}
              </Pill>
            ))}
          </>
        }
      />
      <PersonStats personId={personId} month={month} />
    </>
  )
}
