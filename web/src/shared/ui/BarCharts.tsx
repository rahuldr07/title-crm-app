import type { CSSProperties, ReactNode } from 'react'
import { HUES, type HueName } from '@/shared/lib/hue'
import { share } from '@/shared/lib/share'
import { useVariant } from '@/shared/lib/appearance'

export type BarTone = 'accent' | 'carry' | 'rest' | HueName
export interface BarSeg { tone: BarTone; value: number }
export interface BarListRow { id: string; label: ReactNode; sub?: ReactNode; segs: BarSeg[]; mark?: number; value: ReactNode; valueSub?: ReactNode }

const real = (v: number | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

const ONE_BLUE: readonly string[] = ['violet', 'teal', 'pink']

function Bar({ tone, style }: { tone: BarTone | 'mark'; style?: CSSProperties }) {
  const one = useVariant() === 'reference' && ONE_BLUE.includes(tone)
  const hue = (HUES as readonly string[]).includes(tone) ? { '--bt': `var(--hue-${one ? 'blue' : tone}-solid)` } : null
  return <i data-tone={tone} style={{ ...hue, ...style }} />
}

export function Legend({ items }: { items: readonly { name: string; tone: BarTone | 'mark' }[] }) {
  return (
    <div className="tf-legend">
      {items.map((x) => (
        <span key={x.name}>
          <Bar tone={x.tone} />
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
              {r.segs.map((s, i) => (share(s.value, max) ? <Bar key={i} tone={s.tone} style={{ width: `${share(s.value, max)}%` }} /> : null))}
            </span>
            {r.mark === undefined ? null : (
              <u style={{ left: `${share(r.mark, max)}%` }}>
                <span className="tf-sr-only">Marked at {real(r.mark)}</span>
              </u>
            )}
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
  spoken = format,
  peaks,
  short,
}: {
  label: string
  series: readonly { name: string; tone: BarTone }[]
  groups: readonly { x: string; values: number[] }[]
  format?: (v: number) => string
  spoken?: (v: number) => string
  peaks?: boolean
  short?: boolean
}) {
  const max = Math.max(0, ...groups.flatMap((g) => g.values.map(real)))
  const said = groups.map((g) => `${g.x} ${series.map((s, i) => `${s.name} ${spoken(real(g.values[i]))}`).join(', ')}`).join('; ')
  const top = (g: { values: number[] }) => g.values.map(real).indexOf(Math.max(...g.values.map(real)))
  return (
    <div className="tf-vbars" role="img" aria-label={`${label}: ${said}`} data-short={short ? '' : undefined}>
      {series.length > 1 ? <Legend items={series} /> : null}
      <div>
        {groups.map((g, at) => (
          <div key={g.x}>
            <div>
              {series.map((s, i) => (
                <span key={s.name}>
                  <b data-keep={at === groups.length - 1 || (max > 0 && real(g.values[i]) === max) ? '' : undefined}>{(peaks && i !== top(g)) || real(g.values[i]) === 0 ? '' : format(real(g.values[i]))}</b>
                  <Bar tone={s.tone} style={{ height: `${share(real(g.values[i]), max) * 0.82}%` }} />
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
  return (
    <div className="tf-stackbar" role="img" aria-label={`${label}: ${parts.map((p) => `${p.name} ${p.text}`).join(', ')}`}>
      <div>
        {parts.map((p) => (real(p.value) > 0 ? <Bar key={p.name} tone={p.tone} style={{ flex: `${real(p.value)} 0 0` }} /> : null))}
      </div>
      <ul>
        {parts.map((p) => (
          <li key={p.name}>
            <Bar tone={p.tone} />
            <b>{p.text}</b>
            <span>{p.name}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
