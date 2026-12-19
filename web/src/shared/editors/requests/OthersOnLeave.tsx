import type { Leave } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { useLeaveBook } from '@/domain/leave/leaveBook'
import { useLeave } from '@/domain/leave/leaveStore'
import { useStaff, whoName } from '@/domain/people/roster'
import { cn } from '@/shared/lib/cn'
import { fmtDate, iso, monthLabel } from '@/shared/lib/format'
import { Chip } from '@/shared/ui/Chip'
import { monthsBetween, othersOff } from './othersOff'

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

const first = (name: string) => name.split(' ')[0] ?? name

export function OthersOnLeave({ personId, start, end }: { personId: string; start: Date; end: Date }) {
  const { me, can } = useSession()
  const book = useLeaveBook()
  const leave = useLeave()
  const staff = useStaff()
  if (book.server) return null
  const all = can('leave.view')
  const mine = staff.find((p) => p.id === personId)?.dep ?? me.dep
  const near = new Set(staff.filter((p) => p.active !== false && p.dep.some((x) => mine.includes(x))).map((p) => p.id))
  const seen = (l: Leave) => (all ? true : l.st === 'approved' && near.has(l.who))
  return (
    <>
      {monthsBetween(start, end).map((m) => (
        <Month key={iso(m)} leave={leave} personId={personId} month={m} start={start} end={end} seen={seen} />
      ))}
    </>
  )
}

function Month({ leave, personId, month, start, end, seen }: { leave: readonly Leave[]; personId: string; month: Date; start: Date; end: Date; seen: (l: Leave) => boolean }) {
  const { days, list } = othersOff(leave, personId, month, seen)
  const from = iso(start)
  const to = iso(end)
  return (
    <section aria-label={`Who else is on leave in ${monthLabel(month)}`} className="mb-4 rounded-card border border-border p-3">
      <h3 className="tf-heading mb-2">Who else is on leave in {monthLabel(month)}</h3>
      <div aria-hidden="true" className="grid grid-cols-7 gap-1 text-center text-xs">
        {WEEK.map((w) => (
          <span key={w} className="font-semibold text-ink2">
            {w}
          </span>
        ))}
        {days.map((d, i) =>
          d ? (
            <span
              key={d.key}
              className={cn('flex min-h-12 flex-col items-center gap-0.5 rounded-xs border border-border p-1', d.key >= from && d.key <= to && 'border-primary bg-accent-soft', d.off.length > 0 && 'bg-warning-soft')}
            >
              <span className="font-semibold">{d.day}</span>
              {d.off.slice(0, 2).map((o) => (
                <span key={o.who} className={cn('w-full truncate', o.st === 'pending' && 'italic')}>
                  {first(whoName(o.who))}
                </span>
              ))}
              {d.off.length > 2 ? <span className="text-ink2">+{d.off.length - 2}</span> : null}
            </span>
          ) : (
            <span key={`gap-${i}`} />
          ),
        )}
      </div>
      {list.length ? (
        <ul className="mt-3 grid gap-1 text-13">
          {list.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{whoName(l.who)}</span>
              <span className="text-ink2">
                {fmtDate(l.from)}
                {iso(l.from) === iso(l.to) ? '' : ` to ${fmtDate(l.to)}`}
              </span>
              <Chip kind={l.st === 'approved' ? 'v' : 'r'}>{l.st === 'approved' ? 'Approved' : 'Waiting for approval'}</Chip>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-13 text-ink2">Nobody else has asked for leave this month.</p>
      )}
      <p className="mt-2 text-xs text-ink2">Your days are outlined in blue. Names in italics are still waiting for approval.</p>
    </section>
  )
}
