import { useState } from 'react'
import { Btn } from '@/shared/ui/Button'
import { Banner } from '@/shared/ui/Banner'
import { Card } from '@/shared/ui/Card'
import { Field } from '@/shared/ui/Form'
import { Input } from '@/shared/ui/Input'
import { Inline, Note } from '@/shared/ui/Layout'
import { RequireCap } from '@/shared/ui/RequireCap'
import { SettingsSection } from '@/shared/ui/SettingsLayout'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Fault } from '@/shared/ui/Fault'
import { useUi } from '@/shared/ui/UiProvider'
import { dayLabel, holidayYearRefusal, holidayYears, holidaysFrom } from '@/domain/sla/sla.map'
import { now } from '@/shared/lib/clock'
import { dayGap, fmtDate, parseUsDate } from '@/shared/lib/format'
import { HOLIDAYS } from '@/data/people'
import { List, ListItem } from '@/shared/ui/List'
import { slaRefusal, useSlaBook } from '@/domain/sla/slaBook'
import { useSlaWrites } from '@/domain/sla/useSlaServer'

type Calendar = 'client' | 'staff'

const LISTS: { calendar: Calendar; title: string; note: string; label: string }[] = [
  {
    calendar: 'client',
    title: 'US client holidays',
    label: 'US client holiday',
    note: 'The clock does not run on these days in business hours mode, so deadlines move past them.',
  },
  {
    calendar: 'staff',
    title: 'India staff holidays',
    label: 'India staff holiday',
    note: 'Staff are away. These days affect who is available, never when an order is due.',
  },
]

function HolidayList({ calendar, title, note, label }: (typeof LISTS)[number]) {
  const sla = useSlaBook()
  const writes = useSlaWrites()
  const [fault, refuse] = useRefusal()
  const { toast } = useUi()
  const [day, setDay] = useState('')
  const [name, setName] = useState('')
  const rows = holidaysFrom(sla.holidays, calendar)
  const years = holidayYears(now().getFullYear())
  const mayManage = () => slaRefusal('manageHolidays', 'company.manage', 'Changing holidays')

  const add = async () => {
    if (!day || !name.trim()) return refuse('A holiday needs a date and a name.')
    const refused = mayManage() ?? holidayYearRefusal(day, now().getFullYear()) ?? (await writes.addHoliday(day, name.trim(), calendar))
    refuse(refused)
    if (!refused) {
      setDay('')
      setName('')
      toast({ title: 'Holiday added', rec: name.trim() })
    }
  }

  const remove = async (id: string, what: string) => {
    const refused = mayManage() ?? (await writes.removeHoliday(id))
    refuse(refused)
    if (!refused) toast({ title: 'Holiday removed', rec: what })
  }

  return (
    <SettingsSection title={title} sub={note}>
      <Card padded>
        <Fault text={fault} />
        {rows.length ? (
          <ul className="m-0 mb-3 grid list-none gap-1.5 p-0">
            {rows.map((h) => (
              <li key={h.id} className="flex items-center gap-2.5 rounded-ctl border border-border px-3 py-2 text-sm">
                <span className="font-mono tabular-nums">{dayLabel(h.day)}</span>
                <b>{h.name}</b>
                <Btn variant="outline" size="sm" className="ml-auto" aria-label={`Remove ${h.name}, ${dayLabel(h.day)}`} onClick={() => void remove(h.id, h.name)}>
                  Remove
                </Btn>
              </li>
            ))}
          </ul>
        ) : (
          <Note margin="0 0 12px">No {label}s are set.</Note>
        )}
        <Inline gap={8} wrap align="end">
          <Field layout="bare" label={`${label} date`}>
            <Input field type="date" min={`${years[0]}-01-01`} max={`${years[years.length - 1]}-12-31`} value={day} onChange={(e) => setDay(e.target.value)} />
          </Field>
          <Field layout="bare" label={`${label} name`}>
            <Input field value={name} placeholder="Name" onChange={(e) => setName(e.target.value)} />
          </Field>
          <Btn size="sm" aria-label={`Add a ${label}`} onClick={() => void add()}>
            ＋ Add
          </Btn>
        </Inline>
      </Card>
    </SettingsSection>
  )
}

const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const fmtDay = (d: Date): string => `${WEEK[d.getDay()] ?? ''} ${fmtDate(d)}`

function SeedHolidays() {
  const today = now()
  const days = HOLIDAYS.map((h) => ({ ...h, on: parseUsDate(h.d) }))
  const next = days.find((h) => dayGap(today, h.on) >= 0)
  const away = next ? dayGap(today, next.on) : 0
  return (
    <>
      <Note margin={0}>Fixed on demo data. They can be changed once the company is on the server.</Note>
      {next ? (
        <Card padded>
          <p className="m-0">
            Next: <b>{next.n}</b>, {fmtDay(next.on)} · {away === 0 ? 'today' : away === 1 ? 'tomorrow' : `in ${away} days`}
          </p>
        </Card>
      ) : null}
      <SettingsSection title="India staff holidays" sub={LISTS[1]?.note}>
        <Card>
          <List bare>
            {days.map((h) => (
              <ListItem key={h.d} title={h.n} detail={h.opt ? 'Optional' : undefined} right={<span className="tabular-nums">{fmtDay(h.on)}</span>} />
            ))}
          </List>
        </Card>
      </SettingsSection>
      <SettingsSection title="US client holidays" sub={LISTS[0]?.note}>
        <Note margin={0}>None on the demo data, so deadlines run on every weekday.</Note>
      </SettingsSection>
    </>
  )
}

function Holidays() {
  const sla = useSlaBook()
  if (!sla.server) return <SeedHolidays />
  if (!sla.caps.viewHolidays || sla.unread.includes('holidays'))
    return (
      <Banner tone="warning" title="The holidays could not be read from the server">
        {sla.caps.viewHolidays ? 'Reload to try again.' : 'Your account cannot view holidays. Ask a company admin for access if you need it.'}
      </Banner>
    )
  return (
    <>
      {LISTS.map((l) => (
        <HolidayList key={l.calendar} {...l} />
      ))}
    </>
  )
}

export default function HolidaysSection() {
  return (
    <RequireCap cap="people">
      <Holidays />
    </RequireCap>
  )
}
