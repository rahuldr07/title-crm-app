import type { ReactNode } from 'react'
import type { Person } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { menuFor, whoOf } from '@/domain/auth/menu'
import { OWNER_ROLE, roleName, STAFF_CAPABILITY } from '@/domain/auth/permissions'
import { shiftHours, shiftOf } from '@/domain/attendance/workingDay'
import { useStageName } from '@/domain/company/naming'
import { useStaff } from '@/domain/people/roster'
import { useStaffBook } from '@/domain/people/staffBook'
import { useGo } from '@/shared/hooks/useGo'
import { fmtUsDate } from '@/shared/lib/format'
import { Avatar } from '@/shared/ui/Avatar'
import { Banner } from '@/shared/ui/Banner'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { KeyValues } from '@/shared/ui/DetailList'
import { Inline } from '@/shared/ui/Layout'
import { List, ListItem } from '@/shared/ui/List'
import { useTitlePart } from '@/shared/hooks/useTitlePart'
import { contactRows } from './detail/personDetail'

type Row = [string, ReactNode]

const LINKS: { to: string; label: string; detail: string }[] = [
  { to: '/me/time', label: 'My time', detail: 'Punches, leave and your week' },
  { to: '/me/pay', label: 'My pay', detail: 'Payslips, claims and loans' },
  { to: '/security', label: 'Security', detail: 'Where you are signed in' },
  { to: '/settings/appearance', label: 'Appearance', detail: 'Theme, text size and density' },
]

function about(person: Person, stages: string, role: string): Row[] {
  return [
    ...(stages ? [['Department', stages] as Row] : []),
    ['Role', role],
    ...(person.srv && !person.shift ? [] : [['Shift', `${shiftOf(person).n} · ${shiftHours(shiftOf(person))}`] as Row]),
    ...(person.doj ? [['Joined', fmtUsDate(person.doj)] as Row] : []),
    ...(person.e ? [['Work email', person.e] as Row] : []),
  ]
}

function contact(person: Person): Row[] {
  const emg = person.emg?.n ? `${person.emg.n}${person.emg.rel ? `, ${person.emg.rel}` : ''}${person.emg.mob ? ` · ${person.emg.mob}` : ''}` : ''
  return [...contactRows(person, true).filter(([k]) => k !== 'Email'), ...(emg ? [['Emergency contact', emg] as Row] : [])]
}

export default function MyProfilePage() {
  const { me, account, can, roleLabel } = useSession()
  const go = useGo()
  const staff = useStaff()
  const book = useStaffBook()
  const stageName = useStageName()
  useTitlePart('page', 'My profile')

  const person = account ? staff.find((s) => s.srv?.accountId === account.account_id) : me
  const unlinked = !!account && !person && book.caps.viewStaff && !book.unread.includes('staff')
  const admin = can(STAFF_CAPABILITY)
  const owner = staff.find((s) => s.r === OWNER_ROLE && s.active !== false && s.id !== me.id)
  const ask = admin ? 'To change a detail, open your record in People.' : `To change a detail, ask ${owner?.n ?? 'a company admin'}.`
  const shown = new Set(menuFor(whoOf(me)).flatMap((g) => g.t.map((t) => t.to)))
  const links = LINKS.filter((l) => (l.to === '/security' ? !!account : l.to === '/settings/appearance' || shown.has(l.to)))
  const name = person?.n ?? account?.name ?? me.n
  const rows = person ? contact(person) : []

  return (
    <div className="grid gap-4">
      <Inline gap={16} align="center">
        <Avatar name={name} big />
        <div className="min-w-0">
          <h1 className="tf-page-title">{name}</h1>
          <p className="tf-pagehead__sub">{person ? ask : (account?.email ?? me.e)}</p>
        </div>
      </Inline>

      {unlinked ? (
        <Banner tone="info" title="Your account is not linked to a staff record yet.">
          {ask}
        </Banner>
      ) : null}

      <div className="grid items-start gap-4 min-[1081px]:grid-cols-2">
        <Card>
          <CardHead title="About me" />
          <CardBody>
            <KeyValues
              rows={
                person
                  ? about(person, person.dep.map(stageName).join(' · '), roleName(person.r))
                  : [
                      ['Role', roleLabel],
                      ['Work email', account?.email ?? me.e],
                    ]
              }
            />
          </CardBody>
        </Card>
        {rows.length ? (
          <Card>
            <CardHead title="Contact" />
            <CardBody>
              <KeyValues rows={rows} />
            </CardBody>
          </Card>
        ) : null}
      </div>

      <Card>
        <CardHead title="Elsewhere" />
        <List bare>
          {admin && person ? (
            <ListItem title="My record in People" detail="Change your own details" onClick={() => go({ to: '/people/$personId', params: { personId: person.id } })} />
          ) : null}
          {links.map((l) => (
            <ListItem key={l.to} title={l.label} detail={l.detail} onClick={() => go({ to: l.to })} />
          ))}
        </List>
      </Card>
    </div>
  )
}
