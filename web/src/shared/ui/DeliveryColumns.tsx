import { useRef, useState, type KeyboardEvent } from 'react'
import { Card, Label } from '@/shared/ui/Card'
import { Note } from '@/shared/ui/Layout'
import { Seg } from '@/shared/ui/Tabs'
import { Tip } from '@/shared/ui/Tip'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { fmtDate } from '@/shared/lib/format'
import type { LateDay } from '@/domain/orders/metrics'
import { dayName, dayTip, xTicks, yTicks } from './deliveryScale'

type View = 'chart' | 'table'

const STEP: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, Home: -Infinity, End: Infinity }

function Plot({ days, summary }: { days: LateDay[]; summary: string }) {
  const ticks = yTicks(Math.max(0, ...days.map((d) => d.total)))
  const top = ticks[ticks.length - 1] ?? 1
  const labelled = xTicks(days.length)
  const dense = days.length > 45
  const counts = days.length <= 31
  const gap = dense ? 1 : 4
  const [active, setActive] = useState(days.length - 1)
  const cols = useRef<HTMLDivElement>(null)
  const pct = (v: number) => `${(v / top) * 100}%`

  const onKey = (e: KeyboardEvent) => {
    const step = STEP[e.key]
    if (step === undefined) return
    e.preventDefault()
    const next = Math.min(days.length - 1, Math.max(0, active + step))
    setActive(next)
    cols.current?.querySelectorAll<HTMLElement>('[data-col]')[next]?.focus()
  }

  return (
    <div className="mt-3 grid gap-x-2" style={{ gridTemplateColumns: 'auto minmax(0, 1fr)' }}>
      <div className="relative h-40 min-w-6" aria-hidden="true">
        {ticks.map((t) => (
          <span key={t} className="absolute right-0 translate-y-1/2 font-mono text-xs tabular-nums" style={{ bottom: pct(t) }}>
            {t}
          </span>
        ))}
      </div>
      <div className="relative h-40">
        {ticks.map((t) => (
          <i key={t} aria-hidden="true" className="absolute inset-x-0 border-t border-border" style={{ bottom: pct(t) }} />
        ))}
        <div
          ref={cols}
          role="group"
          aria-label={`${summary} Use the arrow keys to read each day.`}
          onKeyDown={onKey}
          className="relative grid h-full items-end"
          style={{ gap, gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}
        >
          {days.map((d, i) => (
            <Tip key={+d.day} text={dayTip(d)}>
              <span
                data-col=""
                role="img"
                aria-label={dayTip(d)}
                tabIndex={i === active ? 0 : -1}
                onFocus={() => setActive(i)}
                className="flex h-full flex-col justify-end rounded-xs outline-none hover:bg-muted focus-visible:bg-muted focus-visible:outline-2 focus-visible:outline-primary"
              >
                {counts && d.late ? (
                  <span className="mb-0.5 text-center font-mono text-xs tabular-nums max-sm:hidden" aria-hidden="true">
                    {d.late}
                  </span>
                ) : null}
                <span className="flex flex-col justify-end gap-0.5" style={{ height: pct(d.total) }}>
                  {d.late ? <i className="block w-full rounded-t-xs bg-chart-5" style={{ flex: d.late }} /> : null}
                  {d.total - d.late ? (
                    <i className={`block w-full bg-chart-1 ${d.late ? '' : 'rounded-t-xs'}`} style={{ flex: d.total - d.late }} />
                  ) : null}
                </span>
              </span>
            </Tip>
          ))}
        </div>
      </div>
      <span />
      <div className="relative mt-1 h-5" aria-hidden="true">
        {labelled.map((i, k) => {
          const d = days[i]
          if (!d) return null
          const last = i === days.length - 1
          const first = i === 0
          return (
            <span
              key={i}
              className={`absolute top-0 text-xs whitespace-nowrap ${last || first ? '' : '-translate-x-1/2'} ${
                labelled.length > 4 && (labelled.length - 1 - k) % 2 ? 'max-sm:hidden' : ''
              }`}
              style={last ? { right: 0 } : { left: first ? 0 : `${((i + 0.5) / days.length) * 100}%` }}
            >
              {dayName(d.day)}
            </span>
          )
        })}
      </div>
    </div>
  )
}

function Rows({ days, title }: { days: LateDay[]; title: string }) {
  const late = days.reduce((n, d) => n + d.late, 0)
  const total = days.reduce((n, d) => n + d.total, 0)
  return (
    <div className="mt-3">
      <MatrixTable label={title} density="compact" footer={['Total', total, total - late, late]}>
        <thead>
          <tr>
            <Th>Day</Th>
            <Th num>Delivered</Th>
            <Th num>On time</Th>
            <Th num>Late</Th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={+d.day}>
              <Th scope="row">{fmtDate(d.day)}</Th>
              <td className="text-right font-mono tabular-nums">{d.total}</td>
              <td className="text-right font-mono tabular-nums">{d.total - d.late}</td>
              <td className="text-right font-mono tabular-nums">{d.late}</td>
            </tr>
          ))}
        </tbody>
      </MatrixTable>
    </div>
  )
}

export function DeliveryColumns({ title, days }: { title: string; days: LateDay[] }) {
  const [view, setView] = useState<View>('chart')
  const late = days.reduce((n, d) => n + d.late, 0)
  const total = days.reduce((n, d) => n + d.total, 0)
  const first = days[0]
  const last = days[days.length - 1]
  const summary = `Orders delivered each day, ${first ? fmtDate(first.day) : ''} to ${last ? fmtDate(last.day) : ''}: ${total} delivered, ${late} late.`
  return (
    <Card padded>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <Label>{title}</Label>
        <Seg
          label={`${title}: show as`}
          options={[
            ['chart', 'Chart'],
            ['table', 'Table'],
          ]}
          value={view}
          onChange={setView}
        />
      </div>
      {view === 'chart' ? (
        <>
          <Plot days={days} summary={summary} />
          <div className="mt-3 flex flex-wrap items-center gap-4 text-13">
            <span className="inline-flex items-center gap-1.5">
              <i className="size-3 rounded-xs bg-chart-1" aria-hidden="true" /> On time
            </span>
            <span className="inline-flex items-center gap-1.5">
              <i className="size-3 rounded-xs bg-chart-5" aria-hidden="true" /> Late
            </span>
            <span className="font-mono tabular-nums">
              {total} delivered · {late} late
            </span>
          </div>
          <Note top={8}>
            {days.length <= 31 ? 'The number above a column is how many were late that day. ' : ''}Point at or tab to a column
            for its figures, or switch to Table.
          </Note>
        </>
      ) : (
        <Rows days={days} title={title} />
      )}
    </Card>
  )
}
