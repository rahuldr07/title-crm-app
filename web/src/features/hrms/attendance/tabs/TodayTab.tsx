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
import { Inline } from '@/shared/ui/Layout'

export function TodayTab({
  list,
  inNow,
  onLeave,
  flagged,
  waiting,
  stateOf,
  atHome,
  openPerson,
}: {
  list: Person[]
  inNow: number
  onLeave: number
  flagged: number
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
          title={`${waiting} waiting in Approvals`}
          action={
            <Btn variant="outline" size="sm" onClick={() => go({ to: '/approvals' })}>
              Open Approvals
            </Btn>
          }
          bottom={16}
        >
          Corrections, overtime and swaps are decided there.
        </Banner>
      ) : null}
      <Kpis>
        <Kpi title="Working now" value={inNow} valueTone={inNow ? 'ok' : undefined} detail={`of ${list.length} on the team`} />
        <Kpi title="Working from home" value={list.filter(atHome).length} detail={`of ${list.length} on the team`} />
        <Kpi title="Away today" value={onLeave + flagged} detail={`${onLeave} leave${flagged ? ` · ${flagged} off` : ''}`} />
      </Kpis>

      <SectionHead>Who is in today</SectionHead>
      <Card padded>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3">
          {[...groups].map(([dept, people]) => {
            const din = people.filter((p) => stateOf(p)[1] === 'v').length
            const off = people.filter((p) => stateOf(p)[0] === 'On leave').length
            const unmarked = people.some((p) => stateOf(p)[0] === 'Not marked')
            const shown = !phone || open.includes(dept)
            const starts = [...new Set(people.map((p) => stateOf(p)[0]).filter((l) => l.startsWith('Shift starts')))]
            const common = starts.length === 1 ? starts[0] : null
            const head = (
              <span className="mb-2 grid w-full min-w-0 gap-0.5">
                <b className="text-sm">{stageName(dept)}</b>
                <span className={`font-mono tabular-nums ${din === 0 && unmarked ? 'text-danger-text' : ''} text-13`}>
                  {din}/{people.length} in{off ? ` · ${off} on leave` : ''}
                  {phone ? (shown ? ' ▴' : ' ▾') : ''}
                </span>
                {common ? <span className="text-13">{common}</span> : null}
              </span>
            )
            return (
              <div key={dept} className="min-w-0">
                {phone ? (
                  <Press
                    label={`${stageName(dept)}, ${din} of ${people.length} in`}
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
                  <Inline align={false} gap={6} className="flex-col">
                    {people.map((p) => {
                      const [label, tone] = stateOf(p)
                      const sh = shiftOf(p)
                      return (
                        <Press
                          key={p.id}
                          onClick={() => openPerson(p.id)}
                          label={`${p.n}, ${label}`}
                          title={`${sh.n} · ${shiftHours(sh)}`}
                          className="flex items-center gap-2 text-left rounded-ctl p-2 w-full bg-surface2 border border-border"
                        >
                          <Avatar name={p.n} small state={tone === 'v' ? 'in' : tone === 'r' ? 'off' : undefined} />
                          <span className="flex-1 min-w-0">
                            <span className="text-13 font-semibold block whitespace-nowrap overflow-hidden text-ellipsis">
                              {p.n}
                              {atHome(p) ? (
                                <>
                                  {' '}
                                  <Chip kind="b">Home</Chip>
                                </>
                              ) : null}
                            </span>
                            {label === common ? null : <span className="text-13">{label}</span>}
                          </span>
                        </Press>
                      )
                    })}
                  </Inline>
                ) : null}
                {shown && din === 0 && unmarked ? <div className="text-danger-text text-13 mt-2">Nobody in yet</div> : null}
              </div>
            )
          })}
        </div>
      </Card>
    </>
  )
}
