import { Children, type CSSProperties, type ReactNode } from 'react'
import { Glyph } from './IntentIcon'
import { Tip } from './Tip'
import { cx, toneText } from './style'

const ICONS = {
  alert: <path d="M8 2 14.5 13.5h-13ZM8 6.5v3M8 11.6v.1" />,
  clock: (
    <>
      <circle cx="8" cy="8" r="6.2" />
      <path d="M8 4.6V8l2.4 1.6" />
    </>
  ),
  list: <path d="M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4v.1M2.5 8v.1M2.5 12v.1" />,
  swap: <path d="M2.5 5h10l-2.4-2.4M13.5 11h-10l2.4 2.4" />,
  check: (
    <>
      <circle cx="8" cy="8" r="6.2" />
      <path d="m5.4 8.2 1.8 1.8 3.4-3.6" />
    </>
  ),
  inbox: <path d="M2 9.5 4 3h8l2 6.5V13H2ZM2 9.5h3.5a2.5 2.5 0 0 0 5 0H14" />,
  target: (
    <>
      <circle cx="8" cy="8" r="6.2" />
      <circle cx="8" cy="8" r="2.6" />
    </>
  ),
  star: <path d="m8 2 1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.8l-3.8 2 .7-4.3-3.1-3 4.3-.6Z" />,
  eye: (
    <>
      <path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8Z" />
      <circle cx="8" cy="8" r="1.8" />
    </>
  ),
  shield: <path d="M8 1.5 13.5 3.5v4c0 3.2-2.3 5.7-5.5 7-3.2-1.3-5.5-3.8-5.5-7v-4Z" />,
  repeat: <path d="M13 8a5 5 0 1 1-1.5-3.6M13.5 2.5v3h-3" />,
}

export type KpiIcon = keyof typeof ICONS

const drawn = (icon: string) => (icon in ICONS ? <Glyph>{ICONS[icon as KpiIcon]}</Glyph> : icon)

const ODD = 'tf-kpis--odd [&>*:last-child]:col-span-2'

const GRID = [
  'grid-cols-1',
  'grid-cols-1',
  'grid-cols-2',
  `grid-cols-2 ${ODD} @2xl:grid-cols-3 @2xl:[&>*:last-child]:col-span-1`,
  'grid-cols-2 @3xl:grid-cols-4',
  `grid-cols-2 ${ODD} @2xl:grid-cols-3 @2xl:[&>*:last-child]:col-span-1 @4xl:grid-cols-5`,
  'grid-cols-2 @2xl:grid-cols-3',
] as const

export function Kpis({ children, style, strip, label = 'Figures, scrolls sideways' }: { children: ReactNode; style?: CSSProperties; strip?: boolean; label?: string }) {
  const n = Children.toArray(children).length
  return (
    <div className="@container/kpis">
      <div
        className={strip ? 'tf-kpis--strip grid grid-flow-col' : `grid gap-3 ${GRID[n] ?? 'grid-cols-2 @3xl:grid-cols-4'}`}
        style={style}
        {...(strip ? { tabIndex: 0, role: 'region', 'aria-label': label } : {})}
      >
        {children}
      </div>
    </div>
  )
}

export function Kpi({
  title,
  value,
  valueTone,
  valueSize,
  detail,
  detailTone,
  tone,
  icon,
  hint,
  onClick,
  pressed,
  cap,
}: {
  title: string
  value: ReactNode
  valueTone?: 'ok' | 'warn' | 'bad' | undefined
  valueSize?: number | string
  detail?: ReactNode
  detailTone?: 'ok' | 'warn' | 'bad' | undefined
  tone?: 'warn' | 'bad' | 'ok' | undefined
  icon?: KpiIcon | (string & {})
  hint?: string
  onClick?: (() => void) | undefined
  pressed?: boolean
  cap?: string | undefined
}) {
  const body = (
    <>
      <span className="tf-metric__label">
        {title}
        {icon ? <span className="tf-metric__icon">{drawn(icon)}</span> : null}
      </span>
      <span
        className={cx('tf-metric__value', valueSize !== undefined && 'tf-metric__value--fit', valueTone && toneText[valueTone])}
        style={valueSize === undefined ? undefined : ({ '--kpi-v': typeof valueSize === 'number' ? `${valueSize}px` : valueSize } as CSSProperties)}
      >
        {value}
      </span>
      {detail ? <span className={cx('tf-metric__hint', detailTone && toneText[detailTone])}>{detail}</span> : null}
    </>
  )
  const cls = `tf-metric tf-kpi${tone ? ` tf-kpi--${tone}` : ''}`
  const capStyle = cap ? ({ '--kpi-cap': cap } as CSSProperties) : undefined
  return onClick ? (
    <Tip text={hint}>
      <button type="button" className={cls} style={capStyle} onClick={onClick} {...(pressed === undefined ? {} : { 'aria-pressed': pressed })}>
        {body}
      </button>
    </Tip>
  ) : (
    <div className={cls} style={capStyle}>{body}</div>
  )
}

export function Hero({
  eyebrow,
  title,
  text,
  actions,
}: {
  eyebrow?: ReactNode
  title: string
  text: ReactNode
  actions?: ReactNode
}) {
  return (
    <section className="tf-hero">
      {eyebrow ? <span className="tf-eyebrow opacity-85">{eyebrow}</span> : null}
      <h2 className="tf-hero__title">{title}</h2>
      {text ? <p className="m-0 opacity-85">{text}</p> : null}
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </section>
  )
}
