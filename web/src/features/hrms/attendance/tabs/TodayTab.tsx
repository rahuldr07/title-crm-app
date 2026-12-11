import { useState } from 'react'
import { useMediaQuery } from '@/shared/hooks/useMediaQuery'
import { useGo } from '@/shared/hooks/useGo'
import { useStageName } from '@/domain/company/naming'
import { Banner } from '@/shared/ui/Banner'
import { Btn, Press } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Chip } from '@/shared/ui/Chip'
import { Avatar } from '@/shared/ui/Avatar'
import { SectionHead } from '@/shared/ui/PageHead'
import { shiftHours, shiftOf } from '@/domain/attendance/workingDay'
import type { Person } from '@/data/types'
import { Inline, Note } from '@/shared/ui/Layout'
import { PRESENCE, PRESENCE_TERMS, type Headcount } from '@/domain/attendance/presence'

export function TodayTab({
  list,
  heads,
  starts,
  waiting,
  stateOf,
  atHome,
  openPerson,
}: {
  list: Person[]
  heads: Headcount
  starts: string | null
  waiting: number
  stateOf: (p: Person) => [string, 'v' | 'b' | 'r' | 'n']
  atHome: (p: Person) => boolean
  openPerson: (id: string) => void
}) {
  const stageName = useStageName()
  const go = useGo()
  const phone = useMediaQuery('(max-width: 639px)')
  const [open, setOpen] = useState<string[]>([])

  const groups = new Map<string, Person[]>()
  list.forEach((p) => {
    const d = p.dep[0] ?? '—'
    groups.set(d, [...(groups.get(d) ?? []), p])
  })

  return (
    <>
      {waiting ? (
        <Banner
          tone="info"
          title={`${waiting} available time request${waiting === 1 ? '' : 's'} in Approvals`}
          action={
            <Btn variant="outline" size="sm" onClick={() => go({ to: '/approvals' })}>
              Open Approvals
            </Btn>
          }
          bottom={16}
        >
          Attendance corrections, overtime and shift swaps are decided there.
        </Banner>
      ) : null}
      <Kpis>
        <Kpi title="Checked in now" value={heads.checkedIn} valueTone={heads.checkedIn ? 'ok' : undefined} detail={starts ?? `of ${heads.available} available${list.some(atHome) ? ` · ${list.filter(atHome).length} at home` : ''}`} />
        <Kpi title="Available today" tone="ok" value={heads.available} detail={`of ${heads.team} with a shift`} />
        <Kpi title="Away today" tone="warn" value={heads.leave + heads.off} detail={`${heads.leave} on leave${heads.off ? ` · ${heads.off} off shift` : ''}`} />
      </Kpis>
      <SectionHead>Today’s staff attendance</SectionHead>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] items-start gap-4">
          {[...groups].map(([dept, people]) => {
            const din = people.filter((p) => stateOf(p)[1] === 'v').length
            const off = people.filter((p) => stateOf(p)[0] === PRESENCE.leave).length
            const unmarked = people.some((p) => stateOf(p)[0] === PRESENCE.missing)
            const shown = !phone || open.includes(dept)
            const begins = [...new Set(people.map((p) => stateOf(p)[0]).filter((l) => l.startsWith('Starts ')))]
            const common = begins.length === 1 ? begins[0] : null
            const head = (
              <span className="grid w-full min-w-0 gap-0.5">
                <b className="-mx-(--card-pad) -mt-(--card-pad) mb-2 rounded-t-card border-b border-border bg-surface3 px-(--card-pad) py-2.5 text-sm font-semibold text-heading">{stageName(dept)}</b>
                <span className={`tabular-nums ${din === 0 && unmarked ? 'text-danger-text' : 'text-ink2'} text-13`}>
                  {din} of {people.length} checked in{off ? ` · ${off} on leave` : ''}
                  {phone ? (shown ? ' ▴' : ' ▾') : ''}
                </span>
                {common ? <span className="text-13 text-ink2">{common}</span> : null}
              </span>
            )
            return (
              <Card key={dept} padded className="min-w-0">
                {phone ? (
                  <Press
                    label={`${stageName(dept)}, ${din} of ${people.length} checked in`}
                    aria-expanded={shown}
                    onClick={() => setOpen((o) => (o.includes(dept) ? o.filter((x) => x !== dept) : [...o, dept]))}
                    className="w-full min-h-11 text-left"
                  >
                    {head}
                  </Press>
                ) : (
                  head
                )}
                {shown ? (
                  <Inline align={false} gap={0} className="mt-3 flex-col">
                    {people.map((p) => {
                      const [label, tone] = stateOf(p)
                      const sh = shiftOf(p)
                      return (
                        <Press
                          key={p.id}
                          onClick={() => openPerson(p.id)}
                          label={`${p.n}, ${label}`}
                          title={`${sh.n} · ${shiftHours(sh)}`}
                          className="flex w-full items-center gap-2 border-b border-border/60 px-1 py-2 text-left last:border-b-0 hover:bg-surface2"
                        >
                          <Avatar name={p.n} small state={tone === 'v' ? 'in' : tone === 'r' ? 'off' : undefined} />
                          <span className="flex-1 min-w-0">
                            <span className="block overflow-hidden text-13 text-ellipsis whitespace-nowrap text-ink2">
                              {p.n}
                              {atHome(p) ? (
                                <>
                                  {' '}
                                  <Chip kind="b">Home</Chip>
                                </>
                              ) : null}
                            </span>
                            {label === common ? null : (
                              <>
                                {' '}
                                <Chip kind={tone}>{label}</Chip>
                              </>
                            )}
                          </span>
                        </Press>
                      )
                    })}
                  </Inline>
                ) : null}
                {shown && din === 0 && unmarked ? <div className="text-danger-text text-13 mt-2">Nobody checked in yet</div> : null}
              </Card>
            )
          })}
      </div>
      <Note top={12}>{PRESENCE_TERMS}</Note>
    </>
  )
}
