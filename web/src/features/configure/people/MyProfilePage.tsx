import type { ReactNode } from 'react'
import type { Person } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { mayVisit, OWNER_ROLE, roleName, STAFF_CAPABILITY } from '@/domain/auth/permissions'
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
import { List, ListItem } from '@/shared/ui/List'
import { ProfileHero } from './ProfileHero'
import { heroChips } from './profileHub'
import { contactRows } from './detail/personDetail'

type Row = [string, ReactNode]

const placeholder = (v: ReactNode) => typeof v === 'string' && /^\+?\d{0,3}[\s-]*0[\s0-]*$/.test(v)

const mail = (email: string) => {
  const at = email.indexOf('@')
  return at < 0 ? email : (
    <span className="break-normal">
      {email.slice(0, at)}
      <wbr />
      {email.slice(at)}
    </span>
  )
}

function aboutRows(person: Person | undefined, email: string): Row[] {
  if (!person) return [['Work email', mail(email)]]
  const emg = person.emg?.n ? `${person.emg.n}${person.emg.rel ? ` · ${person.emg.rel}` : ''}` : ''
  const rows: Row[] = [...contactRows(person, true).filter(([k]) => k !== 'Email'), ...(emg ? [['Emergency', emg] as Row] : [])]
  return [['Work email', mail(person.e || email)], ...rows.filter(([, v]) => !placeholder(v))]
}

export default function MyProfilePage() {
  const { me, account, can, roleLabel } = useSession()
  const staff = useStaff()
  const book = useStaffBook()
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
  const pages = [
    ...(work ? [{ title: 'How I’m doing', detail: 'Stages finished, quality and time on orders', to: '/mywork', search: { part: 'doing' } }] : []),
    { title: 'My time', detail: 'Check-ins, leave, requests and your month', to: '/me/time', search: undefined },
    ...(mayVisit(person ?? me, 'me/pay') ? [{ title: 'My pay', detail: 'Payslips, claims and advances', to: '/me/pay', search: undefined }] : []),
  ]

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
      <ProfileHero name={name} chips={account || person ? chips : []} />
      {unlinked ? (
        <Banner tone="info" title="Your account is not linked to a staff record yet." margin={0}>
          {ask}
        </Banner>
      ) : null}
      <div className="grid items-start gap-(--stack) min-[821px]:grid-cols-2">
        {about}
        <Card>
          <CardHead title="Your pages" />
          <List bare>
            {pages.map((p) => (
              <ListItem key={p.to} title={p.title} detail={p.detail} onClick={() => go({ to: p.to, search: p.search ?? {} })} right={<span aria-hidden="true">›</span>} />
            ))}
          </List>
        </Card>
      </div>
    </div>
  )
}
