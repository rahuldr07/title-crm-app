import type { CSSProperties, ReactNode } from 'react'
import { Tip } from './Tip'

function fill(value: number, max: number) {
  return max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0
}

type MeterTone = 'ok' | 'warn' | 'bad'

function Fill({ value, max, tone, budget }: { value: number; max: number; tone?: MeterTone | undefined; budget?: boolean }) {
  return <i className={budget ? 'is-budget' : tone ? `is-${tone}` : undefined} style={{ width: `${fill(value, max)}%` }} />
}

export function Meter({ value, max, tone }: { value: number; max: number; tone?: MeterTone | undefined }) {
  return (
    <span className="tf-meter">
      <Fill value={value} max={max} tone={tone} />
    </span>
  )
}

export function BarGrid({
  cols,
  gap = 12,
  padding = '6px 0',
  fontSize,
  children,
}: {
  cols: string
  gap?: number
  padding?: string
  fontSize?: string
  children: ReactNode
}) {
  return (
    <div
      className="barrow"
      style={{ '--barrow-cols': cols, '--barrow-gap': `${gap}px`, padding, ...(fontSize ? { fontSize } : {}) } as CSSProperties}
    >
      {children}
    </div>
  )
}

export function BarRow({
  cols,
  gap = 12,
  padding = '6px 0',
  label,
  labelClass = '',
  value,
  max,
  tone,
  title,
  budget,
  split,
  right,
  rightClass = 'font-mono tabular-nums',
  rightStyle,
}: {
  cols: string
  gap?: number
  padding?: string
  label: ReactNode
  labelClass?: string
  value: number
  max: number
  tone?: MeterTone | undefined
  title?: string
  budget?: { value: number; max: number }
  split?: { carried: number; added: number }
  right: ReactNode
  rightClass?: string
  rightStyle?: CSSProperties
}) {
  return (
    <BarGrid cols={cols} gap={gap} padding={padding}>
      <span className={labelClass || undefined}>{label}</span>
      {budget ? (
        <span className="tf-meter">
          <Fill value={budget.value} max={budget.max} budget />
          <i className={tone ? `is-${tone}` : undefined} style={{ width: `${fill(value, max)}%`, top: '25%', bottom: '25%' }} />
        </span>
      ) : (
        <Tip text={title}>
          <span
            className="tf-meter"
            {...(split && tone === 'bad' ? { 'data-over': '' } : {})}
            {...(title ? { tabIndex: 0, role: 'img', 'aria-label': title } : {})}
          >
            {split ? (
              <>
                <i className="is-carried" style={{ width: `${fill(split.carried, max)}%` }} />
                <i className="is-added" style={{ left: `${fill(split.carried, max)}%`, width: `${Math.min(fill(split.added, max), 100 - fill(split.carried, max))}%` }} />
              </>
            ) : (
              <Fill value={value} max={max} tone={tone} />
            )}
          </span>
        </Tip>
      )}
      <span className={rightClass || undefined} style={{ textAlign: 'right', ...rightStyle }}>
        {right}
      </span>
    </BarGrid>
  )
}

export function Split({ pct, label }: { pct: number; label?: string }) {
  return (
    <span className="tf-meter" role="img" aria-label={label ?? `${pct}% complete`}>
      <i className="is-ok" style={{ width: `${pct}%` }} />
      <i className="is-warn" style={{ left: `${pct}%`, width: `${100 - pct}%` }} />
    </span>
  )
}
