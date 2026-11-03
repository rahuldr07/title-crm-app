import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useStageName } from '@/domain/company/naming'
import { whoName } from '@/domain/people/roster'
import { Btn, Press } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Avatar } from '@/shared/ui/Avatar'
import { List, ListItem } from '@/shared/ui/List'
import { SectionHead } from '@/shared/ui/PageHead'
import { useUi } from '@/shared/ui/UiProvider'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { shiftHours, shiftOf } from '@/domain/attendance/workingDay'
import { decidesOwn } from '@/domain/auth/permissions'
import { useSession } from '@/domain/auth/SessionProvider'
import { fmtDate, fmtUsDate, pad, usDate } from '@/shared/lib/format'
import type { Person } from '@/data/types'
import { Inline, Note } from '@/shared/ui/Layout'

export function TodayTab({
  list,
  today,
  inNow,
  awayToday,
  stateOf,
  openPerson,
}: {
  list: Person[]
  today: Date
  inNow: number
  awayToday: number
  stateOf: (p: Person) => [string, 'v' | 'b' | 'r' | 'n']
  openPerson: (id: string) => void
}) {
  const { toast } = useUi()
  const [fault, refuse] = useRefusal()
  const stageName = useStageName()
  const clock = useTimeclock()

  const groups = new Map<string, Person[]>()
  list.forEach((p) => {
    const d = p.dep[0] ?? '—'
    groups.set(d, [...(groups.get(d) ?? []), p])
  })

  const pendingCorrections = clock.corrections.filter((r) => r.st === 'pending')
  const pendingOt = clock.overtime.filter((o) => o.st === 'pending')
  const pendingSwaps = clock.swaps.filter((s) => s.st === 'pending')

  const punchesToday = clock.punches.filter((l) => l.d === usDate(today)).length

  const decide =
    (fn: (id: string, st: 'approved' | 'rejected') => string | null, id: string, noun: string, rec: string) =>
    (st: 'approved' | 'rejected') => {
      if (refuse(fn(id, st))) toast({ title: `${noun} ${st === 'approved' ? 'approved' : 'declined'}`, rec })
    }

  return (
    <>
      <Kpis>
        <Kpi title="Working now" value={inNow} valueTone="ok" detail={`of ${list.length} on the team`} />
        <Kpi title="On leave today" value={awayToday} detail="approved and away" />
        <Kpi
          title="Waiting on you"
          value={clock.waiting}
          valueTone={clock.waiting ? 'bad' : 'ok'}
          tone={clock.waiting ? 'bad' : undefined}
          detail={`${pendingCorrections.length} correction${pendingCorrections.length === 1 ? '' : 's'} · ${pendingOt.length} overtime · ${pendingSwaps.length} swap${pendingSwaps.length === 1 ? '' : 's'}`}
        />
        <Kpi title="Punches today" value={punchesToday} detail="in, out and breaks" />
      </Kpis>

      <SectionHead>Today — who is in</SectionHead>
      <Card padded>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3">
          {[...groups].map(([dept, people]) => {
            const din = people.filter((p) => stateOf(p)[1] === 'v').length
            const off = people.filter((p) => stateOf(p)[0] === 'On leave').length
            return (
              <div key={dept} className="min-w-0">
                <Inline justify="space-between" className="mb-2">
                  <b className="text-sm">{stageName(dept)}</b>
                  <span className={`font-mono tabular-nums ${din === 0 ? 'text-destructive-strong' : off ? 'text-warning-strong' : 'tf-muted'} text-13`}>
                    {din}/{people.length} in
                  </span>
                </Inline>
                <Inline align={false} gap={6} className="flex-col">
                  {people.map((p) => {
                    const [label] = stateOf(p)
                    const sh = shiftOf(p)
                    return (
                      <Press
                        key={p.id}
                        onClick={() => openPerson(p.id)}
                        label={`${p.n}, ${label}`}
                        title={`${sh.n} · ${shiftHours(sh)}`}
                        className="flex items-center gap-2 text-left rounded-md p-2 w-full bg-muted border border-border"
                      >
                        <Avatar name={p.n} small />
                        <span className="flex-1 min-w-0">
                          <span
                            className="text-13 font-semibold block whitespace-nowrap overflow-hidden text-ellipsis"
                          >
                            {p.n}
                          </span>
                          <span className="tf-muted text-13">{label}</span>
                        </span>
                      </Press>
                    )
                  })}
                </Inline>
                {din === 0 ? (
                  <div className="text-destructive-strong text-13 mt-2">Nobody in yet</div>
                ) : null}
              </div>
            )
          })}
        </div>
        <Note top={12}>
          Live, and grouped by department because that is the unit that has to be covered. A
          department showing 0 in is the one worth acting on before the queue backs up.
        </Note>
      </Card>

      <Fault text={fault} />
      {pendingCorrections.length ? (
        <>
          <SectionHead>Corrections waiting on you — {pendingCorrections.length}</SectionHead>
          <List>
            {pendingCorrections.map((r) => (
              <ListItem
                wrap
                key={r.id}
                icon={<span className="text-warning-strong text-base">◷</span>}
                title={`${whoName(r.who)} — ${fmtDate(r.d)}`}
                detail={
                  <>
                    <span className="block">
                      System recorded: <i>{r.was}</i>. They say: <i>{r.ask}</i>.
                    </span>
                    <span className="block">
                      Approving this records their account of the day beside the punches. It does not
                      change the month’s attendance totals, which are what the payslip is built from.
                    </span>
                  </>
                }
                right={<Decide parties={[r.who]} onDecide={decide(clock.decideCorrection, r.id, 'Correction', whoName(r.who))} />}
              />
            ))}
          </List>
        </>
      ) : null}

      {pendingOt.length ? (
        <>
          <SectionHead>Overtime to approve — {pendingOt.length}</SectionHead>
          <List>
            {pendingOt.map((o) => (
              <ListItem
                wrap
                key={o.id}
                icon={<span className="text-warning-strong text-base">◷</span>}
                title={`${whoName(o.who)} — ${Math.floor(o.mins / 60)}h ${pad(o.mins % 60)}m on ${fmtUsDate(o.d)}`}
                detail={
                  <>
                    <span className="block">{o.why}</span>
                    <span className="block">Approving this adds the hours to their next payslip at the ordinary rate.</span>
                  </>
                }
                right={<Decide parties={[o.who]} onDecide={decide(clock.decideOvertime, o.id, 'Overtime', whoName(o.who))} />}
              />
            ))}
          </List>
        </>
      ) : null}

      {pendingSwaps.length ? (
        <>
          <SectionHead>Shift swaps — {pendingSwaps.length}</SectionHead>
          <List>
            {pendingSwaps.map((x) => (
              <ListItem
                wrap
                key={x.id}
                icon={<span className="text-warning-strong text-base">⇄</span>}
                title={`${whoName(x.from)} wants ${whoName(x.to)} to take ${fmtUsDate(x.d)}`}
                detail={
                  <>
                    <span className="block">{x.why}</span>
                    <span className="block">
                      {whoName(x.to)} has agreed. It needs you because it changes who is covering that day.
                    </span>
                  </>
                }
                right={<Decide parties={[x.from, x.to]} onDecide={decide(clock.decideSwap, x.id, 'Swap', `${whoName(x.from)} and ${whoName(x.to)}`)} />}
              />
            ))}
          </List>
        </>
      ) : null}

      {clock.waiting ? null : (
        <Note top={14}>
          Nothing is waiting on you. Corrections, overtime claims and shift swaps all arrive here when
          they are raised.
        </Note>
      )}
    </>
  )
}

function Decide({ parties, onDecide }: { parties: string[]; onDecide: (st: 'approved' | 'rejected') => void }) {
  const { me } = useSession()
  if (decidesOwn(parties, me.id)) {
    return <span className="text-13">Yours — someone else decides</span>
  }
  return (
    <span className="flex gap-1.5">
      <Btn variant="outline" size="sm" onClick={() => onDecide('rejected')}>
        Decline
      </Btn>
      <Btn size="sm" onClick={() => onDecide('approved')}>
        Approve
      </Btn>
    </span>
  )
}
