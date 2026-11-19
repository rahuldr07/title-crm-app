import type { ReactNode } from 'react'
import { useStageName } from '@/domain/company/naming'
import { Banner } from '@/shared/ui/Banner'
import { LinkButton } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { KeyValues } from '@/shared/ui/DetailList'
import { CopyButton } from '@/shared/ui/CopyButton'
import { Note } from '@/shared/ui/Layout'
import type { Person } from '@/data/types'
import { COVSTAGES } from '@/data/org'
import type { useLevels } from '@/domain/assignment/levels'
import { shiftHours, shiftOf } from '@/domain/attendance/workingDay'
import { roleName } from '@/domain/auth/permissions'
import { heldRoles } from '@/domain/auth/areaAccess'
import { managerOf } from '@/domain/leave/leave'
import { useStaffBook } from '@/domain/people/staffBook'
import { statusText } from '@/domain/people/staff.map'
import { fmtUsDate } from '@/shared/lib/format'
import { PersonStatutory } from './PersonStatutory'
import { PersonPay } from './PersonPay'
import { PersonLevelCard } from './PersonLevelCard'
import { PersonRecord } from './PersonOnboarding'
import { contactRows, emergencyView } from './personDetail'

type Rows = [ReactNode, ReactNode][]

const filled = (rows: [string, ReactNode][]): Rows => rows.filter(([, v]) => v !== '' && v !== null && v !== undefined)

function Box({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <Card>
      <CardHead title={title} actions={aside} />
      <CardBody>{children}</CardBody>
    </Card>
  )
}

export function PersonOverview({
  person,
  isMe,
  personal,
  levelsApi,
  onOpenLevel,
  onRole,
  links,
}: {
  person: Person
  isMe: boolean
  personal: boolean
  levelsApi: ReturnType<typeof useLevels>
  onOpenLevel: ((levelId: string) => void) | undefined
  onRole: (() => void) | undefined
  links: { label: string; go: () => void }[]
}) {
  const stageName = useStageName()
  const server = useStaffBook().server
  const emergency = emergencyView(person, personal)
  const second = server ? null : heldRoles(person).second
  const lead = server ? null : managerOf(person)
  const sh = shiftOf(person)

  const work = filled([
    ['Department', person.dep.map((d) => stageName(d)).join(', ') || '—'],
    [
      'Role',
      <span className="inline-flex flex-wrap items-center gap-2">
        {roleName(person.r)}
        {onRole ? <LinkButton className="pointer-coarse:min-h-11 max-sm:min-h-11" onClick={onRole}>see what it allows</LinkButton> : null}
      </span>,
    ],
    ['Shift', server && !person.shift ? '' : `${sh.n} · ${shiftHours(sh)}`],
    ['Daily target', person.cap ? `${person.cap} stages` : ''],
    ['Joined', person.doj ? fmtUsDate(person.doj) : ''],
    ['Employment', statusText(person)],
    ['Work email', person.e],
    ['Reports to', lead && lead.id !== person.id ? lead.n : ''],
  ])

  const contact = filled([
    ...contactRows(person, personal)
      .filter(([k]) => k !== 'Email')
      .map(([k, v]): [string, ReactNode] => [
        k,
        <span className="inline-flex items-center gap-1 wrap-anywhere">
          {v}
          {k === 'Mobile' ? <CopyButton value={v} what="mobile number" /> : null}
        </span>,
      ]),
    ...(emergency.kind === 'known'
      ? ([
          ['In an emergency, call', `${emergency.emg.n}, ${emergency.emg.rel}`],
          [
            'Their number',
            <span className="inline-flex items-center gap-1 tabular-nums">
              {emergency.emg.mob}
              <CopyButton value={emergency.emg.mob} what="emergency number" />
            </span>,
          ],
        ] as [string, ReactNode][])
      : []),
  ])

  return (
    <div className="mt-4 grid items-start gap-(--stack) min-[1081px]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <div className="grid gap-(--stack)">
        <Box title="Work">
          <KeyValues rows={work} />
        </Box>
        {person.dep.some((d) => COVSTAGES.includes(d)) ? <PersonLevelCard person={person} isMe={isMe} levelsApi={levelsApi} onOpenLevel={onOpenLevel} /> : null}
        {server ? <PersonPay personId={person.id} maySeePersonal /> : <PersonStatutory person={person} />}
        <Box title="Contact">
          {contact.length ? <KeyValues rows={contact} /> : <Note margin={0}>No phone or address on record.</Note>}
          {emergency.kind === 'none' ? (
            <Banner tone="warning" top={12}>
              <b>No emergency contact on record.</b> {isMe ? 'Ask a company admin to add one, so somebody is called if something happens here.' : 'Add one so somebody is called if something happens.'}
            </Banner>
          ) : null}
        </Box>
      </div>
      <div className="grid gap-(--stack)">
        <PersonRecord person={person} />
        <Box title="Access">
          <KeyValues rows={filled([['Role', roleName(person.r)], ['Second role', server ? '' : second ? second.n : 'None']])} />
        </Box>
        {links.length ? (
          <Box title="Elsewhere">
            <ul className="grid gap-1">
              {links.map((l) => (
                <li key={l.label}>
                  <LinkButton className="pointer-coarse:min-h-11 max-sm:min-h-11" onClick={l.go}>{l.label}</LinkButton>
                </li>
              ))}
            </ul>
          </Box>
        ) : null}
      </div>
    </div>
  )
}
