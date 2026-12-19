import type { CSSProperties, ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'
import { useVariant } from '@/shared/lib/appearance'
import { Banner } from '@/shared/ui/Banner'
import { Press } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Kpi, Kpis } from '@/shared/ui/Kpi'

export type Tone = 'blue' | 'good' | 'warn' | 'bad'

export const MAIN_COLOURS = {
  '--wm-soft': 'var(--surface2)',
  '--wm-line2': 'var(--border)',
  '--wm-track': 'var(--surface3)',
  '--wm-tile': 'var(--accent-soft)',
  '--wm-tile-ink': 'var(--accent-text)',
  '--wm-good': 'var(--success-soft)',
  '--wm-good-ink': 'var(--success-text)',
  '--wm-warn': 'var(--warning-soft)',
  '--wm-warn-ink': 'var(--warning-text)',
  '--wm-bad': 'var(--danger-soft)',
  '--wm-bad-ink': 'var(--danger-text)',
  '--wm-done': 'var(--primary)',
  '--wm-safe': 'var(--info-soft)',
  '--wm-risk': 'var(--warning-solid)',
  '--wm-late': 'var(--danger-solid)',
  '--wm-h1': 'var(--warning-solid)',
  '--wm-soon': 'var(--hue-amber-soft)',
  '--wm-h12': 'var(--info-solid)',
  '--wm-later': 'var(--success-solid)',
  '--wm-note': 'var(--warning-soft)',
  '--wm-note-line': 'var(--border)',
  '--wm-note-ink': 'var(--warning-text)',
  '--wm-clear': 'var(--success-soft)',
  '--wm-clear-line': 'var(--border)',
  '--wm-clear-ink': 'var(--success-text)',
} as CSSProperties

const TILE: Record<Tone, string> = {
  blue: 'bg-(--wm-tile) text-(--wm-tile-ink)',
  good: 'bg-(--wm-good) text-(--wm-good-ink)',
  warn: 'bg-(--wm-warn) text-(--wm-warn-ink)',
  bad: 'bg-(--wm-bad) text-(--wm-bad-ink)',
}

const CARD: Record<Tone, string> = {
  blue: 'bg-(--wm-tile)',
  good: 'bg-(--wm-good)',
  warn: 'bg-(--wm-warn)',
  bad: 'bg-(--wm-bad)',
}

const FILL: Record<Tone, string> = {
  blue: 'bg-(--wm-done)',
  good: 'bg-(--wm-later)',
  warn: 'bg-(--wm-risk)',
  bad: 'bg-(--wm-late)',
}

const ICON: Record<string, ReactNode> = {
  tasks: (
    <>
      <rect x="5" y="4" width="14" height="17" rx="2" />
      <path d="M9 4V2h6v2M9 10h6m-6 4h6m-6 4h4" />
    </>
  ),
  check: (
    <>
      <path d="M20 11a8 8 0 1 1-5-7" />
      <path d="m8 11 3 3 7-7" />
    </>
  ),
  risk: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  late: (
    <>
      <path d="M12 3 2.5 20h19L12 3Z" />
      <path d="M12 9v4m0 3v.25" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 10v6m0-9v.25" />
    </>
  ),
}

export type IconName = keyof typeof ICON

export const Icon = ({ name, size = 18 }: { name: IconName; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {ICON[name]}
  </svg>
)

export const Tile = ({ tone, name, small, card }: { tone: Tone; name: IconName; small?: boolean; card?: boolean }) => (
  <span className={cn('grid shrink-0 place-items-center rounded-ctl', small ? 'h-7 w-7' : 'h-9 w-9', TILE[tone], card && 'bg-card')}>
    <Icon name={name} size={small ? 16 : 19} />
  </span>
)

export const Track = ({ pct, tone = 'blue' }: { pct: number; tone?: Tone }) => (
  <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-(--wm-track)" aria-hidden>
    <span className={cn('block h-full rounded-full', FILL[tone])} style={{ width: `${Math.min(100, pct)}%` }} />
  </span>
)

const Tag = ({ children }: { children: string }) => <span className="rounded-xs border border-(--wm-line2) bg-(--wm-soft) px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-ink2">{children}</span>

export const ROW_BTN = 'border border-border bg-card text-foreground hover:bg-(--wm-soft)'

export const PICKED = 'bg-(--wm-soft) inset-ring inset-ring-(--wm-line2)'

export function Panel({ title, sub, tag, children, foot }: { title: string; sub?: string; tag?: string; children: ReactNode; foot?: ReactNode }) {
  const reference = useVariant() === 'reference'
  if (!reference) {
    return (
      <Card className="min-w-0" bottom={0}>
        <CardHead title={title} actions={tag ? <Chip kind="n" plain>{tag}</Chip> : undefined} />
        <CardBody>
          {sub ? <p className="text-13 text-ink2">{sub}</p> : null}
          {children}
          {foot ? <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-13 text-ink2">{foot}</div> : null}
        </CardBody>
      </Card>
    )
  }
  return (
    <section className="min-w-0 rounded-card border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="tf-heading">{title}</h2>
          {sub ? <p className="mt-1 text-13 text-ink2">{sub}</p> : null}
        </div>
        {tag ? <Tag>{tag}</Tag> : null}
      </div>
      {children}
      {foot ? <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-(--wm-line2) pt-3 text-13 text-ink2">{foot}</div> : null}
    </section>
  )
}

export function Metrics({ children }: { children: ReactNode }) {
  return useVariant() === 'reference' ? (
    <div className="grid grid-cols-2 gap-3 @min-[48rem]:grid-cols-4" role="group" aria-label="Today’s stage work">
      {children}
    </div>
  ) : (
    <Kpis label="Today’s stage work" style={{ margin: 0 }}>{children}</Kpis>
  )
}

const KPI_TONE: Record<Tone, 'warn' | 'bad' | undefined> = { blue: undefined, good: undefined, warn: 'warn', bad: 'bad' }

export function Metric({ title, value, sub, pct, tone, icon, onClick, pressed }: { title: string; value: ReactNode; sub: string; pct: number; tone: Tone; icon: IconName; onClick?: () => void; pressed?: boolean }) {
  const reference = useVariant() === 'reference'
  if (!reference) return <Kpi title={title} value={value} detail={sub} tone={KPI_TONE[tone]} onClick={onClick} {...(onClick ? { pressed: !!pressed } : {})} />
  const body = (
    <>
      <span className="flex items-center justify-between gap-2">
        <span className="text-13 font-semibold text-ink2">{title}</span>
        <Tile tone={tone} name={icon} card />
      </span>
      <strong className="font-mono text-title leading-none font-semibold tabular-nums">{value}</strong>
      <span className="text-xs text-ink2">{sub}</span>
      <Track pct={pct} tone={tone} />
    </>
  )
  const box = cn('flex min-h-32 min-w-0 flex-col justify-between gap-1.5 rounded-card border border-border p-4 text-left', CARD[tone])
  return onClick ? (
    <Press label={`${title}: ${String(value)}. ${sub}`} aria-pressed={!!pressed} className={cn(box, 'hover:brightness-95', pressed && 'border-primary ring-1 ring-primary')} onClick={onClick}>
      {body}
    </Press>
  ) : (
    <div className={box}>{body}</div>
  )
}

export function Notice({ clear, title, children, action }: { clear: boolean; title: string; children: ReactNode; action?: ReactNode }) {
  const reference = useVariant() === 'reference'
  if (!reference) {
    return (
      <Banner role="status" tone={clear ? 'success' : 'warning'} title={title} action={action} bottom={0}>
        {children}
      </Banner>
    )
  }
  return (
    <div role="status" className={cn('flex flex-wrap items-center gap-3 rounded-card border px-4 py-3', clear ? 'border-(--wm-clear-line) bg-(--wm-clear) text-(--wm-clear-ink)' : 'border-(--wm-note-line) bg-(--wm-note) text-(--wm-note-ink)')}>
      <Tile tone={clear ? 'good' : 'warn'} name={clear ? 'check' : 'late'} />
      <div className="min-w-0 flex-1">
        <b className="block text-13">{title}</b>
        <p className="mt-0.5 text-13">{children}</p>
      </div>
      {action}
    </div>
  )
}
