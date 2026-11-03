import { Card, Label } from '@/shared/ui/Card'
import { Note } from '@/shared/ui/Layout'
import { fmtDate } from '@/shared/lib/format'
import type { LateDay } from '@/domain/orders/metrics'

const dayName = (d: Date) => fmtDate(d).slice(0, 5)

export function DeliveryColumns({ title, days }: { title: string; days: LateDay[] }) {
  const peak = Math.max(1, ...days.map((d) => d.total))
  const late = days.reduce((n, d) => n + d.late, 0)
  const total = days.reduce((n, d) => n + d.total, 0)
  const dense = days.length > 45
  const gap = dense ? 1 : 4
  const every = Math.max(2, Math.ceil(days.length / 8))
  const first = days[0]
  const last = days[days.length - 1]
  return (
    <Card padded>
      <Label>{title}</Label>
      <div
        role="img"
        aria-label={`Orders delivered each day, ${first ? fmtDate(first.day) : ''} to ${last ? fmtDate(last.day) : ''}. ${late} of ${total} were late. ${days
          .filter((d) => d.late)
          .map((d) => `${dayName(d.day)}: ${d.late} late of ${d.total}`)
          .join('. ')}`}
        className="grid h-40 items-end overflow-hidden"
        style={{ gap, gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}
      >
        {days.map((d) => (
          <div key={+d.day} className="flex h-full flex-col justify-end" title={`${dayName(d.day)}: ${d.late} late of ${d.total}`}>
            <span className="mb-0.5 text-center text-label font-mono tabular-nums">{dense ? '' : d.late || ''}</span>
            <div className="flex flex-col justify-end" style={{ height: `${(d.total / peak) * 100}%` }}>
              <i className="block w-full rounded-t-sm bg-chart-5" style={{ flex: d.late }} />
              <i className="block w-full bg-chart-1" style={{ flex: d.total - d.late }} />
            </div>
          </div>
        ))}
      </div>
      <div className="mt-1 grid overflow-hidden" style={{ gap, gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }} aria-hidden="true">
        {days.map((d, i) => (
          <span key={+d.day} className="text-center text-label">
            {(days.length - 1 - i) % every === 0 ? dayName(d.day) : ''}
          </span>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-4 text-label">
        <span className="inline-flex items-center gap-1.5">
          <i className="size-3 rounded-sm bg-chart-1" /> On time
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="size-3 rounded-sm bg-chart-5" /> Late
        </span>
      </div>
      <Note top={8}>The number above a column is how many that day were late.</Note>
    </Card>
  )
}
