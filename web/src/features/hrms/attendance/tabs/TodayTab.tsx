import { useState, type ReactNode } from 'react'
import { Fault } from '@/shared/ui/Fault'
import { Refusal } from '@/shared/lib/refusal'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useMediaQuery } from '@/shared/hooks/useMediaQuery'
import { useStageName } from '@/domain/company/naming'
import { whoName } from '@/domain/people/roster'
import { Chip } from '@/shared/ui/Chip'
import { Btn, Press } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Avatar } from '@/shared/ui/Avatar'
import { List, ListItem } from '@/shared/ui/List'
import { SectionHead } from '@/shared/ui/PageHead'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { focusSection } from '@/shared/ui/focus'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { shiftHours, shiftOf } from '@/domain/attendance/workingDay'
import { decidesOwn } from '@/domain/auth/permissions'
import { useSession } from '@/domain/auth/SessionProvider'
import { fmtDate, fmtUsDate, pad } from '@/shared/lib/format'
import type { Person } from '@/data/types'
import { swapClash } from '@/features/hrms/attendance/swapClash'
import { Inline, Note } from '@/shared/ui/Layout'

type Verdict = 'approved' | 'rejected'

interface Ask {
  id: string
  parties: string[]
  rec: string
  clash?: string | null
}

function Queue({
  title,
  note,
  noun,
  asks,
  decide,
  children,
}: {
  title: string
  note: string
  noun: string
  asks: Ask[]
  decide: (a: Ask, st: Verdict) => string | null
  children: ReactNode
}) {
  const { me } = useSession()
  const ask = useConfirm()
  const { toast } = useUi()
  const mayDecide = asks.filter((a) => !decidesOwn(a.parties, me.id))
  if (!asks.length) return null
  const clashes = mayDecide.flatMap((a) => (a.clash ? [a.clash] : []))
  const approveAll = () =>
    ask({
      intent: clashes.length ? 'override' : 'check',
      title: `Approve all ${mayDecide.length} ${noun.toLowerCase()} requests?`,
      body: [mayDecide.map((a) => a.rec).join(', '), ...clashes].join('. '),
      confirm: `Approve ${mayDecide.length}`,
      cancel: 'Cancel',
      onConfirm: () => {
        const refused = mayDecide.map((a) => decide(a, 'approved')).filter((x): x is string => !!x)
        if (refused[0]) throw new Refusal(refused[0])
        toast({ title: `${mayDecide.length} ${noun.toLowerCase()} requests approved` })
      },
    })
  return (
    <>
      <Inline justify="space-between" wrap className="mt-6 mb-3">
        <h2 className="flex items-center gap-2 text-base font-bold">
          {title} <Chip kind="n" plain>{asks.length}</Chip>
        </h2>
        {mayDecide.length > 1 ? (
          <Btn variant="outline" onClick={approveAll}>
            Approve all {mayDecide.length}
          </Btn>
        ) : null}
      </Inline>
      <Note bottom={8}>{note}</Note>
      <List>{children}</List>
    </>
  )
}

function Decide({ parties, onDecide, clash }: { parties: string[]; onDecide: (st: Verdict) => unknown; clash?: string | null }) {
  const { me } = useSession()
  const ask = useConfirm()
  if (decidesOwn(parties, me.id)) {
    return <span className="text-13">Yours, so someone else decides</span>
  }
  const approve = () =>
    clash
      ? ask({
          intent: 'override',
          title: 'Approve this swap anyway?',
          body: `${clash} Approving it still records the swap for that day.`,
          confirm: 'Approve anyway',
          cancel: 'Cancel',
          onConfirm: () => {
            const refused = onDecide('approved')
            if (typeof refused === 'string') throw new Refusal(refused)
          },
        })
      : onDecide('approved')
  return (
    <span className="flex gap-1.5">
      <Btn variant="outline" onClick={() => onDecide('rejected')}>
        Decline
      </Btn>
      <Btn onClick={approve}>
        Approve
      </Btn>
    </span>
  )
}

export function TodayTab({
  list,
  inNow,
  onLeave,
  flagged,
  stateOf,
  openPerson,
}: {
  list: Person[]
  inNow: number
  onLeave: number
  flagged: number
  stateOf: (p: Person) => [string, 'v' | 'b' | 'r' | 'n']
  openPerson: (id: string) => void
}) {
  const { toast } = useUi()
  const [fault, refuse] = useRefusal()
  const stageName = useStageName()
  const clock = useTimeclock()
  const phone = useMediaQuery('(max-width: 639px)')
  const [open, setOpen] = useState<string[]>([])

  const groups = new Map<string, Person[]>()
  list.forEach((p) => {
    const d = p.dep[0] ?? '—'
    groups.set(d, [...(groups.get(d) ?? []), p])
  })

  const pendingCorrections = clock.corrections.filter((r) => r.st === 'pending')
  const pendingOt = clock.overtime.filter((o) => o.st === 'pending')
  const pendingSwaps = clock.swaps.filter((s) => s.st === 'pending')

  const decide =
    (fn: (id: string, st: Verdict) => string | null, noun: string) =>
    (a: Ask, st: Verdict): string | null => {
      const refused = fn(a.id, st)
      if (refuse(refused)) toast({ title: `${noun} ${st === 'approved' ? 'approved' : 'declined'}`, rec: a.rec })
      return refused
    }
  const correction = decide(clock.decideCorrection, 'Correction')
  const overtime = decide(clock.decideOvertime, 'Overtime')
  const swap = decide(clock.decideSwap, 'Swap')

  const corrAsks = pendingCorrections.map((r) => ({ id: r.id, parties: [r.who], rec: whoName(r.who) }))
  const otAsks = pendingOt.map((o) => ({ id: o.id, parties: [o.who], rec: whoName(o.who) }))
  const clashes = pendingSwaps.map(swapClash)
  const swapAsks = pendingSwaps.map((x, i) => ({ id: x.id, parties: [x.from, x.to], rec: `${whoName(x.from)} and ${whoName(x.to)}`, clash: clashes[i] ?? null }))

  return (
    <>
      <Kpis>
        <Kpi
          title="Waiting on you"
          value={clock.waiting}
          valueTone={clock.waiting ? 'bad' : 'ok'}
          tone={clock.waiting ? 'bad' : undefined}
          detail={`${pendingCorrections.length} correction${pendingCorrections.length === 1 ? '' : 's'} · ${pendingOt.length} overtime · ${pendingSwaps.length} swap${pendingSwaps.length === 1 ? '' : 's'}`}
          hint="Go to the requests"
          onClick={clock.waiting ? () => focusSection('attQueue') : undefined}
        />
        <Kpi title="Working now" value={inNow} valueTone={inNow ? 'ok' : undefined} detail={`of ${list.length} on the team`} />
        <Kpi
          title="Away today"
          value={onLeave + flagged}
          detail={`${onLeave} on approved leave${flagged ? ` · ${flagged} marked unavailable or off shift on their record` : ''}`}
        />
      </Kpis>

      <Fault text={fault} />
      <div id="attQueue" tabIndex={-1}>
        <Queue
          title="Corrections waiting on you"
          noun="Correction"
          note="Approving a correction records their account of the day beside the punches and waives that day’s late mark. A day recorded with no punch then counts as worked, in a month payroll has not locked yet."
          asks={corrAsks}
          decide={correction}
        >
          {pendingCorrections.map((r, i) => (
            <ListItem
              wrap
              key={r.id}
              icon={<span className="text-warning-strong text-base">◷</span>}
              title={`${whoName(r.who)} · ${fmtDate(r.d)}`}
              detail={
                <>
                  System recorded: <i>{r.was}</i>. They say: <i>{r.ask}</i>.
                </>
              }
              right={<Decide parties={[r.who]} onDecide={(st) => void correction(corrAsks[i] as Ask, st)} />}
            />
          ))}
        </Queue>

        <Queue
          title="Overtime to approve"
          noun="Overtime"
          note="Approving overtime adds the hours to their next payslip at the ordinary rate."
          asks={otAsks}
          decide={overtime}
        >
          {pendingOt.map((o, i) => (
            <ListItem
              wrap
              key={o.id}
              icon={<span className="text-warning-strong text-base">◷</span>}
              title={`${whoName(o.who)} · ${Math.floor(o.mins / 60)}h ${pad(o.mins % 60)}m on ${fmtUsDate(o.d)}`}
              detail={o.why}
              right={<Decide parties={[o.who]} onDecide={(st) => void overtime(otAsks[i] as Ask, st)} />}
            />
          ))}
        </Queue>

        <Queue
          title="Shift swaps"
          noun="Swap"
          note="The colleague taking the shift has agreed. A swap needs you because it changes who is covering that day."
          asks={swapAsks}
          decide={swap}
        >
          {pendingSwaps.map((x, i) => (
            <ListItem
              wrap
              key={x.id}
              icon={<span className="text-warning-strong text-base">⇄</span>}
              title={`${whoName(x.from)} wants ${whoName(x.to)} to take ${fmtUsDate(x.d)}`}
              detail={
                <>
                  {x.why}
                  {clashes[i] ? <span className="block text-warning-strong">⚑ {clashes[i]}</span> : null}
                </>
              }
              right={<Decide parties={[x.from, x.to]} clash={clashes[i] ?? null} onDecide={(st) => swap(swapAsks[i] as Ask, st)} />}
            />
          ))}
        </Queue>

        {clock.waiting ? null : <Note top={14}>Nothing is waiting on you.</Note>}
      </div>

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
                <span className={`font-mono tabular-nums ${din === 0 && unmarked ? 'text-destructive-strong' : ''} text-13`}>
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
                            <span className="text-13 font-semibold block whitespace-nowrap overflow-hidden text-ellipsis">{p.n}</span>
                            {label === common ? null : <span className="text-13">{label}</span>}
                          </span>
                        </Press>
                      )
                    })}
                  </Inline>
                ) : null}
                {shown && din === 0 && unmarked ? <div className="text-destructive-strong text-13 mt-2">Nobody in yet</div> : null}
              </div>
            )
          })}
        </div>
        <Note top={12}>Live, by department. A department at 0 in, once its shift has started, needs cover.</Note>
      </Card>
    </>
  )
}
