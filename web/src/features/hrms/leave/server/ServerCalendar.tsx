import { useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { Btn, Press } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Avatar } from '@/shared/ui/Avatar'
import { PageHead } from '@/shared/ui/PageHead'
import { Rows } from '@/shared/ui/DetailList'
import { Note } from '@/shared/ui/Layout'
import { useUi } from '@/shared/ui/UiProvider'
import { wallNow } from '@/shared/lib/clock'
import { dayDate, dayLabel, istDay } from '@/shared/lib/ist'
import { useLeaveBook } from '@/domain/leave/leaveBook'
import { useLeaveCalendar } from '@/domain/leave/useLeaveServer'
import { dayMap, daysText, monthGrid, spanText, stepMonth } from '@/domain/leave/leave.map'
import { ApplyForm } from './ApplyForm'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const WEEKDAY_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTH = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' })

const shortName = (n: string) => {
  const [first, ...rest] = n.split(' ')
  const last = rest[rest.length - 1]
  return last ? `${first} ${last[0]}` : (first ?? '')
}

export function ServerCalendar() {
  const navigate = useGo()
  const book = useLeaveBook()
  const { openModal, closeModal, toast } = useUi()
  const { d } = useSearch({ from: '/leave/calendar' })
  const today = istDay(wallNow())
  const selected = d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : today
  const first = `${selected.slice(0, 8)}01`
  const grid = monthGrid(first)
  const from = grid[0] ?? first
  const to = grid[grid.length - 1] ?? first
  const cal = useLeaveCalendar(from, to, book.caps.request)
  const select = (day: string) => navigate({ to: '/leave/calendar', search: { d: day }, replace: true })
  const mine = book.balances?.staff_member_id

  const apply = (start?: string) =>
    openModal({
      title: 'Apply for leave',
      body: (
        <ApplyForm
          {...(start ? { start } : {})}
          onDone={(m) => {
            closeModal()
            toast(m)
          }}
          onCancel={closeModal}
        />
      ),
    })

  if (cal.isPending) {
    return (
      <>
        <PageHead parent={{ to: '/leave', label: 'Leave' }} title="Leave calendar" />
        <Note>Loading the calendar.</Note>
      </>
    )
  }
  if (cal.isError || !cal.data) {
    return (
      <>
        <PageHead parent={{ to: '/leave', label: 'Leave' }} title="Leave calendar" />
        <Banner kind="d" icon="⚑" title="The calendar could not be read from the server">
          Reload to try again.
        </Banner>
      </>
    )
  }

  const by = dayMap(cal.data)
  const holidays = new Set(cal.data.holidays)
  const approved = cal.data.entries.filter((e) => e.status === 'approved')
  const there = by.get(selected) ?? []
  const upcoming = approved.filter((e) => e.starts_on > today).slice(0, 6)
  const mineThatDay = there.some((e) => e.staff_member_id === mine)
  const picked = dayDate(selected)

  return (
    <>
      <PageHead
        parent={{ to: '/leave', label: 'Leave' }}
        title="Leave calendar"
        sub={book.caps.view ? `Who is off, across the company · ${approved.length} approved this view` : `Your approved leave · ${approved.length}`}
        actions={<Btn onClick={() => apply()}>Apply for leave</Btn>}
      />
      <div className="lcal">
        <Card padded>
          <div className="lcal-head">
            <div className="lcal-nav">
              <Btn variant="outline" size="sm" aria-label="Previous month" onClick={() => select(stepMonth(first, -1))}>
                ‹
              </Btn>
              <b className="text-lead">{MONTH.format(dayDate(first))}</b>
              <Btn variant="outline" size="sm" aria-label="Next month" onClick={() => select(stepMonth(first, 1))}>
                ›
              </Btn>
              {first === `${today.slice(0, 8)}01` ? null : (
                <Btn variant="outline" size="sm" onClick={() => select(today)}>
                  Today
                </Btn>
              )}
            </div>
          </div>
          <div className="lcal-grid">
            {WEEKDAYS.map((w) => (
              <div key={w} className="lcal-wd">
                {w}
              </div>
            ))}
            {grid.map((day) => {
              const off = by.get(day) ?? []
              const out = day.slice(0, 7) !== first.slice(0, 7)
              const wd = dayDate(day).getDay()
              const names = [...new Set(off.map((e) => shortName(e.full_name)))]
              const label = names.length === 1 ? names[0] : names.length === 2 ? `${names[0]} +1` : `${names.length} people`
              return (
                <Press
                  key={day}
                  className={`lcal-day${out ? ' out' : ''}${day === selected ? ' on' : ''}${wd === 0 || wd === 6 ? ' wk' : ''}`}
                  aria-pressed={day === selected}
                  label={`${dayLabel(day)} — ${off.length ? `${off.length} on leave` : 'nobody on leave'}${holidays.has(day) ? ', holiday' : ''}`}
                  onClick={() => select(day)}
                >
                  <span className="lcal-n">
                    {Number(day.slice(8))}
                    {day === today ? <i className="lcal-today" /> : null}
                  </span>
                  {holidays.has(day) ? <span className="lcal-hol">Holiday</span> : null}
                  {off.length ? (
                    <>
                      <span className="lcal-dots">
                        {off.slice(0, 5).map((e) => (
                          <i key={e.request_id} style={{ background: 'var(--brand)' }} />
                        ))}
                      </span>
                      <span className="lcal-chip">{label}</span>
                    </>
                  ) : null}
                </Press>
              )
            })}
          </div>
          <Note top={12}>Approved leave only. A request still waiting on a decision is not leave yet. Dates are India dates.</Note>
        </Card>
        <div className="lcal-side">
          <Card padded>
            <Label>
              {WEEKDAY_FULL[picked.getDay()]} {dayLabel(selected)}
            </Label>
            {holidays.has(selected) ? <Chip kind="n">Holiday</Chip> : null}
            {there.length ? (
              <Rows bare>
                {there.map((e) => (
                  <div className="rw" key={e.request_id}>
                    <span>
                      <Avatar name={e.full_name} />
                    </span>
                    <span>
                      <b className="text-body">
                        {e.full_name}
                        {e.staff_member_id === mine ? ' · you' : ''}
                      </b>
                      <div className="sd">
                        {e.type_name} · {daysText(e.days)} day{Number(e.days) === 1 ? '' : 's'}
                      </div>
                    </span>
                    <span />
                  </div>
                ))}
              </Rows>
            ) : (
              <Note>Nobody is off.</Note>
            )}
            {mineThatDay ? null : (
              <div className="mt-3">
                <Btn size="sm" onClick={() => apply(selected)}>
                  Apply for this date
                </Btn>
              </div>
            )}
          </Card>
          <Card padded>
            <div className="ch border-none pt-0 pb-2.5 px-0">
              <Label>Upcoming leave</Label>
              <div className="r">
                <Btn variant="outline" size="sm" onClick={() => navigate({ to: '/leave' })}>
                  All requests →
                </Btn>
              </div>
            </div>
            {upcoming.length ? (
              <Rows bare>
                {upcoming.map((e) => (
                  <Press key={e.request_id} className="rw tagged w-full text-left" label={`${e.full_name}, ${e.type_name}, ${spanText(e)} — show ${dayLabel(e.starts_on)}`} onClick={() => select(e.starts_on)}>
                    <span>
                      <Avatar name={e.full_name} />
                    </span>
                    <span>
                      <b className="text-body">{e.full_name}</b>
                      <div className="sd">{spanText(e)}</div>
                    </span>
                    <span>
                      <Chip kind="b">{e.type_name}</Chip>
                    </span>
                  </Press>
                ))}
              </Rows>
            ) : (
              <Note>Nothing approved ahead of today.</Note>
            )}
          </Card>
        </div>
      </div>
    </>
  )
}
