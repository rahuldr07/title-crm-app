import type { ReactNode } from 'react'
import type { HueName } from '@/shared/lib/hue'
import { share } from '@/shared/lib/share'

export type BarTone = 'accent' | 'carry' | 'rest' | HueName
export interface BarSeg { tone: BarTone; value: number }
export interface BarListRow { id: string; label: ReactNode; sub?: ReactNode; segs: BarSeg[]; mark?: number; value: ReactNode; valueSub?: ReactNode }

const real = (v: number | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

export function Legend({ items }: { items: readonly { name: string; tone: BarTone | 'mark' }[] }) {
  return (
    <div className="tf-legend">
      {items.map((x) => (
        <span key={x.name}>
          <i data-tone={x.tone} />
          {x.name}
        </span>
      ))}
    </div>
  )
}

export function BarList({ label, rows, max }: { label: string; rows: BarListRow[]; max: number }) {
  return (
    <div className="tf-hbars" role="list" aria-label={label}>
      {rows.map((r) => (
        <div key={r.id} role="listitem">
          <span>
            {r.label}
            {r.sub ? <small>{r.sub}</small> : null}
          </span>
          <span className="tf-hbars__track">
            <span>
              {r.segs.map((s, i) => (
                <i key={i} data-tone={s.tone} style={{ width: `${share(s.value, max)}%` }} />
              ))}
            </span>
            {r.mark === undefined ? null : <u style={{ left: `${share(r.mark, max)}%` }} />}
          </span>
          <span className="tf-hbars__value">
            {r.value}
            {r.valueSub ? <small>{r.valueSub}</small> : null}
          </span>
        </div>
      ))}
    </div>
  )
}

export function ColumnChart({
  label,
  series,
  groups,
  format = String,
  short,
}: {
  label: string
  series: readonly { name: string; tone: BarTone }[]
  groups: readonly { x: string; values: number[] }[]
  format?: (v: number) => string
  short?: boolean
}) {
  const max = Math.max(0, ...groups.flatMap((g) => g.values.map(real)))
  const said = groups.map((g) => `${g.x} ${series.map((s, i) => `${s.name} ${format(real(g.values[i]))}`).join(', ')}`).join('; ')
  return (
    <div className="tf-vbars" role="img" aria-label={`${label}: ${said}`} data-short={short ? '' : undefined} data-many={groups.length > 6 ? '' : undefined}>
      {series.length > 1 ? <Legend items={series} /> : null}
      <div>
        {groups.map((g) => (
          <div key={g.x}>
            <div>
              {series.map((s, i) => (
                <span key={s.name}>
                  <b>{format(real(g.values[i]))}</b>
                  <i data-tone={s.tone} style={{ height: `${share(real(g.values[i]), max) * 0.82}%` }} />
                </span>
              ))}
            </div>
            <span>{g.x}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

export function StackBar({ label, parts }: { label: string; parts: readonly { name: string; tone: BarTone; value: number; text: string }[] }) {
  const total = parts.reduce((sum, p) => sum + Math.max(0, real(p.value)), 0)
  return (
    <div className="tf-stackbar" role="img" aria-label={`${label}: ${parts.map((p) => `${p.name} ${p.text}`).join(', ')}`}>
      <div>
        {parts.map((p) => (
          <i key={p.name} data-tone={p.tone} style={{ width: `${share(p.value, total)}%` }} />
        ))}
      </div>
      <ul>
        {parts.map((p) => (
          <li key={p.name}>
            <i data-tone={p.tone} />
            <b>{p.text}</b>
            <span>{p.name}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
