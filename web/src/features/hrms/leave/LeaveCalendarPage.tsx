import { useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import { useStageName } from '@/domain/company/naming'
import { Select } from '@/shared/ui/Controls'
import { useGo } from '@/shared/hooks/useGo'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { Card, CardBody, CardHead, Label } from '@/shared/ui/Card'
import { Banner } from '@/shared/ui/Banner'
import { List, ListItem } from '@/shared/ui/List'
import { Zone } from '@/shared/ui/Zone'
import { MonthCalendar, type CalCell } from './MonthCalendar'
import { Chip } from '@/shared/ui/Chip'
import { Avatar } from '@/shared/ui/Avatar'
import { PageHead } from '@/shared/ui/PageHead'
import { Note } from '@/shared/ui/Layout'
import { useSession } from '@/domain/auth/SessionProvider'
import { useUi } from '@/shared/ui/UiProvider'
import { useLeave, useLeaveTypes } from '@/domain/leave/leaveStore'
import { useStaff, whoName } from '@/domain/people/roster'
import { HOLIDAYS } from '@/data/people'
import { restDay } from '@/domain/attendance/month'
import { fmtDate, iso, midnight, monthLabel, parseIso, toIst, usDate } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { LeaveForm } from './forms/LeaveForm'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { useLeaveBook } from '@/domain/leave/leaveBook'
import { ServerCalendar } from './server/ServerCalendar'
import type { ChipKind, Leave, LeaveType, Person } from '@/data/types'

const WEEKDAY_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const DOTS_SHOWN = 5
const UPCOMING_SHOWN = 6

const TINT: Record<ChipKind, string> = {
  v: 'var(--success-text)',
  b: 'var(--primary)',
  r: 'var(--warning-text)',
  d: 'var(--danger-text)',
  n: 'var(--foreground)',
}

const shortName = (n: string) => {
  const [first, ...rest] = n.split(' ')
  const last = rest[rest.length - 1]
  return last ? `${first} ${last[0]}` : (first ?? n)
}

const sameDay = (a: Date, b: Date) => midnight(a).getTime() === midnight(b).getTime()
const covers = (l: Leave, d: Date) =>
  midnight(l.from).getTime() <= midnight(d).getTime() && midnight(l.to).getTime() >= midnight(d).getTime()

const stepMonth = (d: Date, n: number) => {
  const first = new Date(d.getFullYear(), d.getMonth() + n, 1)
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  return new Date(first.getFullYear(), first.getMonth(), Math.min(d.getDate(), days))
}

function monthGrid(month: Date): Date[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1)
  const start = new Date(first.getFullYear(), first.getMonth(), 1 - first.getDay())
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0)
  const cells = Math.ceil((last.getDate() + first.getDay()) / 7) * 7
  return Array.from(
    { length: cells },
    (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i),
  )
}

function SeedCalendar() {
  const { me, can } = useSession()
  const { openModal, closeModal, toast } = useUi()
  const navigate = useGo()
  const stageName = useStageName()
  const { d } = useSearch({ from: '/me/time' })
  const staff = useStaff()
  const requests = useLeave()
  const types = useLeaveTypes()

  const typeOf = (k: string): LeaveType | undefined => types.find((t) => t.k === k)
  const colourOf = (k: string) => TINT[typeOf(k)?.c ?? 'n']

  const today = midnight(toIst(now()))
  const picked = d ? midnight(parseIso(d)) : today
  const selected = Number.isNaN(picked.getTime()) ? today : picked
  const month = new Date(selected.getFullYear(), selected.getMonth(), 1)

  const [dep, setDep] = useState('all')
  const [allUpcoming, setAllUpcoming] = useState(false)
  const reach: Person[] = can('leave.view')
    ? staff.filter((p) => p.active !== false)
    : staff.filter(
        (p) => p.active !== false && (p.id === me.id || p.dep.some((x) => me.dep.includes(x))),
      )
  const deps = [...new Set(reach.flatMap((p) => p.dep))]
  const team = dep === 'all' ? reach : reach.filter((p) => p.dep.includes(dep))
  const ids = new Set(team.map((p) => p.id))
  const taken = requests.filter((l) => l.st === 'approved' && ids.has(l.who))

  const onDay = (date: Date) => (restDay(date) ? [] : taken.filter((l) => covers(l, date)))
  const holidayOn = (date: Date) => HOLIDAYS.find((h) => h.d === usDate(date))

  const select = (date: Date) =>
    navigate({ to: '/me/time', search: { part: 'calendar', d: iso(date) }, replace: true })

  const selectedLeave = onDay(selected)
  const mineThatDay = selectedLeave.some((l) => l.who === me.id)
  const holiday = holidayOn(selected)

  const ahead = taken.filter((l) => midnight(l.from).getTime() > today.getTime()).sort((a, b) => +a.from - +b.from)
  const upcoming = allUpcoming ? ahead : ahead.slice(0, UPCOMING_SHOWN)

  const apply = (start?: Date) =>
    openModal({
      title: 'Apply for leave',
      body: (
        <LeaveForm
          personId={me.id}
          {...(start ? { startOn: iso(start) } : {})}
          onSent={(spec) => {
            closeModal()
            toast(spec)
          }}
          onCancel={closeModal}
        />
      ),
    })

  const span = (l: Leave) =>
    sameDay(l.from, l.to) ? fmtDate(l.from) : `${fmtDate(l.from)} – ${fmtDate(l.to)}`

  const personItem = (l: Leave) => {
    const t = typeOf(l.type)
    const who = staff.find((p) => p.id === l.who)
    const name = whoName(l.who)
    return (
      <ListItem
        key={l.id}
        icon={<Avatar name={name} />}
        title={`${name}${l.who === me.id ? ' · you' : ''}`}
        detail={`${span(l)}${who?.dep.length ? ` · ${who.dep.map(stageName).join(', ')}` : ''}`}
        right={<Chip kind={t?.c ?? 'n'}>{t?.n ?? l.type}</Chip>}
        onClick={() => select(l.from)}
      />
    )
  }

  const cells: CalCell[] = monthGrid(month).map((date) => {
    const off = onDay(date)
    const hol = holidayOn(date)
    const events = off.map((l) => ({ key: l.id, name: shortName(whoName(l.who)), kind: typeOf(l.type)?.c ?? ('n' as const) }))
    const weekend = date.getDay() === 0 || date.getDay() === 6
    return {
      key: iso(date),
      n: date.getDate(),
      out: date.getMonth() !== month.getMonth(),
      off: weekend,
      today: sameDay(date, today),
      selected: sameDay(date, selected),
      label: `${fmtDate(date)}: ${off.length ? off.map((l) => `${whoName(l.who)}, ${(typeOf(l.type)?.n ?? l.type).toLowerCase()}`).join('; ') : 'nobody on leave'}${hol ? `; ${hol.n}` : ''}`,
      holiday: hol?.n,
      events: events.slice(0, 2),
      more: Math.max(0, events.length - 2),
      dots: off.slice(0, DOTS_SHOWN).map((l) => ({ key: l.id, colour: colourOf(l.type) })),
    }
  })

  return (
    <>
      <PageHead
        band
        parent={{ to: '/me/time', search: { part: 'leave' }, label: 'Leave' }}
        title="Leave calendar"
        sub={
          can('leave.view')
            ? `Who is off, across the company · ${taken.length} approved`
            : `Who is off in ${me.dep.map(stageName).join(' · ') || 'your department'} · ${taken.length} approved`
        }
        actions={<Btn onClick={() => apply()}>Apply for leave</Btn>}
      />

      <div className="grid items-start gap-5 min-[1081px]:grid-cols-[minmax(0,1fr)_380px]">
        <Card padded>
          <div className="mb-3.5 flex flex-wrap items-center gap-3.5">
            <div className="flex items-center gap-2">
              <Btn variant="outline" size="sm" aria-label="Previous month" onClick={() => select(stepMonth(selected, -1))}>
                ‹
              </Btn>
              <b className="text-base">{monthLabel(month)}</b>
              <Btn variant="outline" size="sm" aria-label="Next month" onClick={() => select(stepMonth(selected, 1))}>
                ›
              </Btn>
              {sameDay(month, new Date(today.getFullYear(), today.getMonth(), 1)) ? null : (
                <Btn variant="outline" size="sm" onClick={() => select(today)}>
                  Today
                </Btn>
              )}
            </div>
            <div className="ml-auto flex flex-wrap items-center gap-3.5 text-13">
              {types.map((t) => (
                <span key={t.k} className="inline-flex items-center gap-1.5">
                  <i className="size-2 rounded-full" style={{ background: TINT[t.c] }} />
                  {t.n}
                </span>
              ))}
              <span className="inline-flex items-center gap-1.5">
                <i className="size-2 rounded-xs bg-warning-text" />
                Holiday
              </span>
            </div>
            {deps.length > 1 ? (
              <div className="w-full min-[640px]:w-56">
              <Select
                label="Department"
                value={dep}
                onChange={setDep}
                options={[['all', can('leave.view') ? 'Every department' : 'All my departments'] as const, ...deps.map((x) => [x, stageName(x)] as const)]}
              />
              </div>
            ) : null}
          </div>

          <MonthCalendar cells={cells} onPick={(key) => select(parseIso(key))} />

          <Note top={12}>
            Approved leave only. A rest day inside a leave stays a rest day, though the balance still charges it. India dates <Zone z="IST" />.
          </Note>
        </Card>

        <div className="grid gap-5">
          <Card padded>
            <Label>
              {WEEKDAY_FULL[selected.getDay()]} · {fmtDate(selected)} <Zone z="IST" />
            </Label>
            {holiday ? (
              <Banner tone="warning" title={holiday.n}>
                {holiday.opt ? 'An optional holiday' : 'A company holiday'}
              </Banner>
            ) : null}
            <p className="mt-0 mb-2.5 mx-0 text-sm">
              {selectedLeave.length
                ? `${selectedLeave.length} ${selectedLeave.length === 1 ? 'person is' : 'people are'} on leave`
                : restDay(selected) ? 'A rest day, so nobody is counted on leave' : 'Nobody is on leave'}
            </p>
            {selectedLeave.length ? <List bare>{selectedLeave.map(personItem)}</List> : null}
            <Banner
              tone="info"
              top={12}
              title={mineThatDay ? 'You are already off that day' : 'Planning to apply for this date?'}
            >
              {mineThatDay
                ? 'It is in the list above. Canceling is on the Leave page.'
                : selectedLeave.length
                  ? `${selectedLeave.length} ${selectedLeave.length === 1 ? 'colleague is' : 'colleagues are'} already away, which is what your manager weighs against cover.`
                  : 'Nobody from your department is away, so cover is not the thing in the way.'}
            </Banner>
            {mineThatDay ? null : (
              <Btn size="sm" onClick={() => apply(selected)}>
                Apply for this date
              </Btn>
            )}
          </Card>

          <Card>
            <CardHead
              title="Upcoming leave"
              actions={
                <Btn variant="outline" size="sm" onClick={() => navigate({ to: '/me/time', search: { part: 'leave' } })}>
                  All requests →
                </Btn>
              }
            />
            {upcoming.length ? <List bare>{upcoming.map(personItem)}</List> : <CardBody><Note>Nothing approved ahead of today.</Note></CardBody>}
            {ahead.length > UPCOMING_SHOWN ? (
              <CardBody>
                <LinkButton onClick={() => setAllUpcoming(!allUpcoming)}>
                  {allUpcoming ? 'Show fewer' : `Show ${ahead.length - UPCOMING_SHOWN} more`}
                </LinkButton>
              </CardBody>
            ) : null}
          </Card>
        </div>
      </div>
    </>
  )
}

export default function LeaveCalendarPage() {
  const book = useLeaveBook()
  return <ServerScreen title="Leave calendar" needs={['leave.request']} connected={book.server} server={<ServerCalendar />} seed={<SeedCalendar />} />
}
