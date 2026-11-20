import type { ReactNode } from 'react'
import type { Person } from '@/data/types'
import { useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { placeName } from '@/domain/attendance/place'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { useServerMyWork } from '@/domain/assignment/useAssignmentServer'
import { summarise } from '@/domain/assignment/serverQueue'
import { dayLoadOf } from '@/domain/orders/dayLoad'
import { dueMeta } from '@/domain/orders/orderState'
import { useOrders } from '@/domain/orders/orders'
import { wallNow } from '@/shared/lib/clock'
import { istClock, zoneLabel } from '@/shared/lib/ist'
import { Avatar } from '@/shared/ui/Avatar'
import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { workLine } from './profileHub'

function HeroFrame({ name, chips, status, work }: { name: string; chips: readonly string[]; status: ReactNode; work: string | null }) {
  return (
    <Card padded>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <Avatar name={name} big />
        <div className="grid min-w-0 flex-1 basis-64 gap-2">
          <h1 className="tf-page-title">{name}</h1>
          {chips.length ? (
            <div className="flex flex-wrap gap-2">
              {chips.map((c) => (
                <Chip key={c} plain>
                  {c}
                </Chip>
              ))}
            </div>
          ) : null}
        </div>
        <div className="grid justify-items-start gap-1.5 min-[821px]:justify-items-end">
          {status}
          {work ? <span className="text-sm text-ink2">{work}</span> : null}
        </div>
      </div>
    </Card>
  )
}

const checkedIn = (at: string, zone: string, place: string | null) => <Chip kind="v">{`Checked in ${at} ${zone}${place ? ` · ${place}` : ''}`}</Chip>

const notIn = <Chip>Not checked in</Chip>

export function SeedHero({ person, chips }: { person: Person; chips: readonly string[] }) {
  const clock = useTimeclock()
  const orders = useOrders()
  const mark = clock.markOf(person.id)
  const place = clock.placeToday(person.id)
  const open = dayLoadOf(person, orders).items.filter((i) => !i.fin)
  const dues = open.map((i) => i.o.due).sort((a, b) => +a - +b)
  return (
    <HeroFrame
      name={person.n}
      chips={chips}
      status={mark ? checkedIn(mark.in, 'IST', place ? placeName(place) : null) : notIn}
      work={person.dep.length ? workLine(new Set(open.map((i) => i.o.id)).size, dues[0] ? dueMeta(dues[0]) : null) : null}
    />
  )
}

export function ServerHero({ name, chips }: { name: string; chips: readonly string[] }) {
  const book = useAttendanceBook()
  const work = useServerMyWork()
  const day = book.today?.day
  const q = summarise(work.data?.items ?? [], wallNow())
  const due = [...q.open].sort((a, b) => a.due_at.localeCompare(b.due_at))[0]
  return (
    <HeroFrame
      name={name}
      chips={chips}
      status={day?.first_in ? checkedIn(istClock(day.first_in), zoneLabel(), day.location ? placeName(day.location) : null) : book.server && !book.noRecord ? notIn : null}
      work={work.data ? workLine(new Set(q.open.map((i) => i.number)).size, due ? dueMeta(new Date(due.due_at), undefined, undefined, wallNow()) : null) : null}
    />
  )
}
