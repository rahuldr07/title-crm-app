import type { ReactNode } from 'react'
import type { Person } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { OWNER_ROLE, roleName, STAFF_CAPABILITY } from '@/domain/auth/permissions'
import { useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { istToday } from '@/domain/attendance/useAttendanceServer'
import { shiftHours, shiftOf } from '@/domain/attendance/workingDay'
import { useStageName } from '@/domain/company/naming'
import { managerOf } from '@/domain/leave/leave'
import { useStaff } from '@/domain/people/roster'
import { useStaffBook } from '@/domain/people/staffBook'
import { joinedDay, tenureText } from '@/domain/stats/profile'
import { dayLabel } from '@/shared/lib/ist'
import { useGo } from '@/shared/hooks/useGo'
import { seedToday } from '@/shared/hooks/useDayFacts'
import { useTitlePart } from '@/shared/hooks/useTitlePart'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { KeyValues } from '@/shared/ui/DetailList'
import { ComingUp } from './ComingUp'
import { ServerHero, SeedHero } from './ProfileHero'
import { SeedInsights } from './SeedInsights'
import { ServerInsights } from './ServerInsights'
import { heroChips } from './profileHub'
import { contactRows } from './detail/personDetail'

type Row = [string, ReactNode]

function aboutRows(person: Person | undefined, email: string): Row[] {
  if (!person) return [['Work email', email]]
  const emg = person.emg?.n ? `${person.emg.n}${person.emg.rel ? ` · ${person.emg.rel}` : ''}` : ''
  return [['Work email', person.e || email], ...contactRows(person, true).filter(([k]) => k !== 'Email'), ...(emg ? [['Emergency', emg] as Row] : [])]
}

export default function MyProfilePage() {
  const { me, account, can, roleLabel } = useSession()
  const staff = useStaff()
  const book = useStaffBook()
  const attendance = useAttendanceBook()
  const stageName = useStageName()
  const go = useGo()
  useTitlePart('page', 'My profile')

  const person = account ? staff.find((s) => s.srv?.accountId === account.account_id) : me
  const unlinked = !!account && !person && book.caps.viewStaff && !book.unread.includes('staff')
  const admin = can(STAFF_CAPABILITY)
  const owner = staff.find((s) => s.r === OWNER_ROLE && s.active !== false && s.id !== me.id)
  const ask = admin ? 'Change a detail on your record in People.' : `Ask ${owner?.n ?? 'a company admin'} to change a detail.`
  const name = person?.n ?? account?.name ?? me.n
  const today = account ? istToday() : seedToday()
  const joined = joinedDay(person?.srv?.joined ?? person?.doj)
  const manager = person?.dep.length ? managerOf(person) : null
  const chips = heroChips({
    role: person ? roleName(person.r) : roleLabel,
    departments: person ? person.dep.map(stageName).join(', ') : '',
    shift: person && !(person.srv && !person.shift) ? `${shiftOf(person).n} · ${shiftHours(shiftOf(person))}` : null,
    joined: joined ? tenureText(joined, today) : null,
    since: joined ? dayLabel(joined) : null,
    manager: manager && manager.id !== person?.id ? manager.n : null,
  })
  const work = !!person?.dep.length || !!account?.capabilities.includes('assign.own')

  const about = (
    <Card>
      <CardHead title="About me" actions={<span className="text-13 text-ink2">{ask}</span>} />
      <CardBody>
        <KeyValues rows={aboutRows(person, account?.email ?? me.e)} />
        <div className="mt-4 flex flex-wrap gap-2">
          {admin && person ? (
            <Btn variant="outline" size="sm" onClick={() => go({ to: '/people/$personId', params: { personId: person.id } })}>
              My record in People
            </Btn>
          ) : null}
          <Btn
            variant="outline"
            size="sm"
            onClick={() =>
              go({
                to: '/settings/$section',
                params: { section: 'appearance' },
              })
            }
          >
            Appearance
          </Btn>
          {account ? (
            <Btn variant="outline" size="sm" onClick={() => go({ to: '/security' })}>
              Security
            </Btn>
          ) : null}
        </div>
      </CardBody>
    </Card>
  )

  return (
    <div className="grid gap-(--stack)">
      {account ? <ServerHero name={name} chips={chips} /> : person ? <SeedHero person={person} chips={chips} /> : null}
      {unlinked ? (
        <Banner tone="info" title="Your account is not linked to a staff record yet." margin={0}>
          {ask}
        </Banner>
      ) : null}
      {account ? (
        <ServerInsights
          staffId={person?.id ?? attendance.today?.day.staff_member_id ?? null}
          accountId={account.account_id}
          title="How you’re doing"
          self
          work={work}
          time={attendance.server && !attendance.noRecord}
          side={<ComingUp person={person} server />}
          aside={about}
        />
      ) : person ? (
        <SeedInsights person={person} title="How you’re doing" self work={work} time side={<ComingUp person={person} server={false} />} aside={about} />
      ) : (
        about
      )}
    </div>
  )
}
