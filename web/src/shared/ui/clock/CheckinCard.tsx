import type { ReactNode } from 'react'
import { clockAt, greeting, shiftDone, span, type In, type NotIn, type ShiftRule } from '@/domain/attendance/checkin'
import { hm } from '@/domain/attendance/workingDay'
import { otherPlace, placeName, type Place } from '@/domain/attendance/place'
import type { Gate } from '@/shared/lib/buttonProps'
import { Meter } from '@/shared/ui/Bar'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Glyph } from '@/shared/ui/IntentIcon'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { PlacePick } from './PlacePick'

const RING = {
  idle: <path d="M8 2v5.5M4.6 4.3a5 5 0 1 0 6.8 0" />,
  on: <circle cx="8" cy="8" r="3.5" fill="currentColor" stroke="none" />,
  break: <path d="M2.5 6h8.5v3a4 4 0 0 1-4 4h-.5a4 4 0 0 1-4-4ZM11 7h.8a1.8 1.8 0 0 1 0 3.6H11M5.5 2.5v1.5M8 2.5v1.5" />,
  done: <path d="m3.5 8.5 3 3 6-6.5" />,
}

interface CheckinShift {
  name: string
  from: string
  to: string
  rule: ShiftRule
}

export interface CheckinProps {
  first: string
  clock: number
  zone: string
  shift: CheckinShift | null
  state: NotIn | In | null
  inAt?: string | undefined
  outAt?: string | undefined
  late?: number
  place: Place | null
  chosen: Place
  gate?: Gate
  busy?: boolean
  note?: ReactNode
  onChoose: (p: Place) => void
  onIn: () => void
  onOut: () => void
  onBreak?: (() => void) | undefined
  onEndBreak?: () => void
  onSwitch: (to: Place) => void
  onFix: () => void
  onAgain?: (() => void) | undefined
  figures?: boolean | undefined
}

const Facts = ({ items, children }: { items: (readonly [string, string | undefined])[]; children?: ReactNode }) => (
  <p className="tf-checkin__facts">
    {items.map(([k, v]) => (
      <span key={k}>
        {k} <b>{v ?? '—'}</b>
      </span>
    ))}
    {children}
  </p>
)

export function CheckinCard(p: CheckinProps) {
  const s = p.state ?? { kind: 'before', startsIn: -1 }
  const sh = p.shift
  const lateAfter = sh ? clockAt(sh.rule.start + sh.rule.grace) : ''
  const out = s.kind === 'before' || s.kind === 'late'
  const ring = out ? 'idle' : s.kind === 'working' ? 'on' : s.kind
  const head = (
    <>
      {sh ? `${sh.name} ` : null}
      {sh ? <b>{`${sh.from}–${sh.to} ${p.zone}`}</b> : null}
    </>
  )
  let body: ReactNode
  let acts: ReactNode
  if (out) {
    body =
      s.kind === 'late' && sh ? (
        <>
          <h2 className="tf-checkin__title">{`Your shift started at ${sh.from}`}</h2>
          <p className={s.marked ? 'text-warning-text' : undefined}>{s.marked ? `You’re ${span(s.late)} late · it will show as a late mark` : `${span(s.late)} in · check in by ${lateAfter} to be on time`}</p>
        </>
      ) : (
        <>
          <h2 className="tf-checkin__title">{`${greeting(Math.floor(p.clock / 60))}, ${p.first}`}</h2>
          <p hidden={p.figures && !!sh && s.kind === 'before'}>
            {sh && s.kind === 'before' ? (
              <>
                {head} · starts {s.startsIn ? <>in <b>{span(s.startsIn)}</b></> : 'now'} · late after {lateAfter}
              </>
            ) : (
              'No shift on your roster today'
            )}
          </p>
        </>
      )
    acts = (
      <>
        <PlacePick value={p.chosen} onChange={p.onChoose} />
        <Btn {...p.gate} busy={p.busy ?? false} onClick={p.onIn}>
          Check in
        </Btn>
      </>
    )
  } else if (s.kind === 'working') {
    const place = p.place ?? p.chosen
    body = (
      <>
        <p className="tf-checkin__fig">
          {hm(s.worked)} <small>worked today</small>
        </p>
        <Facts items={[['In', p.inAt], ['Breaks', span(s.breaks)], ...(sh ? [['Shift ends', sh.to] as const] : [])]}>
          <Btn size="sm" variant="secondary" busy={p.busy ?? false} aria-label={`Working from ${placeName(place)}. Change to ${placeName(otherPlace(place))}`} onClick={() => p.onSwitch(otherPlace(place))}>
            {`${placeName(place)} · change`}
          </Btn>
        </Facts>
        {sh ? <Meter value={Math.round(shiftDone(sh.rule, p.clock) * 100)} max={100} tone="ok" /> : null}
      </>
    )
    acts = (
      <>
        {p.onBreak ? (
          <Btn variant="outline" busy={p.busy ?? false} onClick={p.onBreak}>
            Take a break
          </Btn>
        ) : null}
        <Btn variant="outline" busy={p.busy ?? false} onClick={p.onOut}>
          Check out
        </Btn>
      </>
    )
  } else if (s.kind === 'break') {
    body = (
      <>
        <h2 className="tf-checkin__title">{`On a break · ${span(s.breakFor)}`}</h2>
        <p>{`Worked ${hm(s.worked)} so far · the clock is paused`}</p>
      </>
    )
    acts = (
      <Btn busy={p.busy ?? false} onClick={p.onEndBreak}>
        End break
      </Btn>
    )
  } else {
    body = (
      <>
        <h2 className="tf-checkin__title">{`Done for today · ${hm(s.worked)} worked`}</h2>
        <Facts items={[['In', p.inAt], ['Out', p.outAt], ['Breaks', span(s.breaks)]]}>
          {p.place ? (
            <Chip plain>{placeName(p.place)}</Chip>
          ) : null}
          <span className={p.late ? 'text-warning-text' : 'text-success-text'}>{p.late ? `Late ${span(p.late)}` : 'On time'}</span>
        </Facts>
      </>
    )
    acts = (
      <>
        {p.onAgain ? (
          <Btn variant="outline" busy={p.busy ?? false} onClick={p.onAgain}>
            Check in again
          </Btn>
        ) : null}
        <Btn variant="outline" onClick={p.onFix}>
          Something wrong? Ask for a correction
        </Btn>
      </>
    )
  }
  const tiles =
    p.figures && sh && out ? (
      <Kpis label="Today’s shift" style={{ marginTop: 'var(--gap)' }}>
        <Kpi title="Today’s shift" icon="clock" value={`${sh.from}–${sh.to}`} detail={`${p.zone} · ${sh.name}`} />
        <Kpi title="Starts in" icon="target" value={s.kind === 'before' ? (s.startsIn ? span(s.startsIn) : 'Now') : 'Started'} detail={`at ${sh.from} ${p.zone}`} />
        <Kpi title="Late after" icon="alert" value={lateAfter} tone={s.kind === 'late' ? 'warn' : undefined} detail={p.zone} />
      </Kpis>
    ) : null
  return (
    <>
      <Card padded className="tf-checkin">
        <section className="tf-checkin__row" aria-label="Your day">
          <span className="tf-checkin__ring" data-ring={ring}>
            <Glyph>{RING[ring]}</Glyph>
          </span>
          <div className="tf-checkin__text">
            {body}
            {p.note}
          </div>
          <div className="tf-checkin__acts">{acts}</div>
        </section>
      </Card>
      {tiles}
    </>
  )
}
