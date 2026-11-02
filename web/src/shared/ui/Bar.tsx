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
  labelClass = 'gr',
  value,
  max,
  tone,
  title,
  budget,
  right,
  rightClass = 'mono',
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
          <span className="tf-meter" {...(title ? { tabIndex: 0, role: 'img', 'aria-label': title } : {})}>
            <Fill value={value} max={max} tone={tone} />
          </span>
        </Tip>
      )}
      <span className={rightClass || undefined} style={{ textAlign: 'right', ...rightStyle }}>
        {right}
      </span>
    </BarGrid>
  )
}
