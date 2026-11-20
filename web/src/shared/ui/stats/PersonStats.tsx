import { useState, type ReactNode } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import { useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { istToday } from '@/domain/attendance/useAttendanceServer'
import { findPerson, useStaff } from '@/domain/people/roster'
import { monthLabel, monthsFor } from '@/domain/stats/personStats'
import { statsRefusal } from '@/domain/stats/statsAccess'
import { now } from '@/shared/lib/clock'
import { iso, midnight, parseUsDate, toIst } from '@/shared/lib/format'
import { Banner } from '@/shared/ui/Banner'
import { Pill } from '@/shared/ui/Button'
import { useSelectedInView } from '@/shared/hooks/useSelectedInView'
import { Note } from '@/shared/ui/Layout'
import { StatsSkeleton } from '@/shared/ui/stats/StatsSkeleton'
import { SeedStats } from '@/shared/ui/stats/SeedStats'
import { ServerStats } from '@/shared/ui/stats/ServerStats'

const MONTHS_SHOWN = 12

export function useBookGate(): ReactNode {
  const { account } = useSession()
  const book = useAttendanceBook()
  if (account && !book.server && account.capabilities.includes('attendance.punch')) return <StatsSkeleton />
  if (book.server && !book.today && book.unread.includes('today'))
    return (
      <Banner tone="danger" title="Couldn’t load your time" top={16}>
        Reload to try again.
      </Banner>
    )
  return null
}

function PersonStats({ personId, month }: { personId: string; month: string }) {
  const { me, account, can } = useSession()
  const book = useAttendanceBook()
  const staff = useStaff()
  const person = findPerson(staff, personId)
  const server = book.server || account !== null
  const myId = account ? book.today?.day.staff_member_id : me.id
  const refused = statsRefusal({
    viewerId: myId ?? '',
    personId,
    can,
    sameDepartment: person ? person.dep.some((d) => me.dep.includes(d)) : false,
    server,
  })
  const gate = useBookGate()
  if (gate) return gate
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

const joinedDay = (v: string | undefined): string | null => {
  if (!v) return null
  if (v.includes('/')) {
    const d = parseUsDate(v)
    return Number.isNaN(d.getTime()) ? null : iso(d)
  }
  return v
}

export function StatsPanel({ personId }: { personId: string }) {
  const book = useAttendanceBook()
  const person = findPerson(useStaff(), personId)
  const today = book.server ? istToday() : iso(midnight(toIst(now())))
  const months = monthsFor(today, joinedDay(person?.srv?.joined ?? person?.doj), MONTHS_SHOWN)
  const [asked, setMonth] = useState<string | null>(null)
  const month = asked && months.includes(asked) ? asked : (months.at(-1) ?? today.slice(0, 7))
  const strip = useSelectedInView<HTMLDivElement>(month)
  return (
    <>
      <div ref={strip} role="group" aria-label="Month" className="mb-3 flex gap-2 overflow-x-auto [scrollbar-width:none] *:flex-none">
        {months.map((m) => (
          <Pill key={m} on={month === m} onClick={() => setMonth(m)}>
            {monthLabel(m)}
          </Pill>
        ))}
      </div>
      <PersonStats personId={personId} month={month} />
    </>
  )
}
