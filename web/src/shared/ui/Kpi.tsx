import type { CSSProperties, ReactNode } from 'react'
import { Tip } from './Tip'

export function Kpis({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div className="kpis" style={style}>
      {children}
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
}: {
  title: string
  value: ReactNode
  valueTone?: 'ok' | 'warn' | 'bad' | undefined
  valueSize?: number | string
  detail?: ReactNode
  detailTone?: 'ok' | 'warn' | 'bad'
  tone?: 'warn' | 'bad' | 'ok' | undefined
  icon?: string
  hint?: string
  onClick?: (() => void) | undefined
  pressed?: boolean
}) {
  const body = (
    <>
      <span className="tf-metric__label">
        {title}
        {icon ? <span className="tf-metric__icon">{icon}</span> : null}
      </span>
      <span
        className={`tf-metric__value${valueTone ? ' ' + valueTone : ''}`}
        style={
          valueSize
            ? { fontSize: `min(${typeof valueSize === 'number' ? `${valueSize}px` : valueSize}, 13cqi)` }
            : undefined
        }
      >
        {value}
      </span>
      {detail ? <span className={`tf-metric__hint ${detailTone ?? ''}`}>{detail}</span> : null}
    </>
  )
  const cls = `tf-metric tf-kpi${tone ? ` tf-kpi--${tone}` : ''}`
  return onClick ? (
    <Tip text={hint}>
      <button type="button" className={cls} onClick={onClick} {...(pressed === undefined ? {} : { 'aria-pressed': pressed })}>
        {body}
      </button>
    </Tip>
  ) : (
    <div className={cls}>{body}</div>
  )
}

export function Hero({ eyebrow, title, text }: { eyebrow: string; title: string; text: string }) {
  return (
    <section className="tf-hero mb-4">
      <span className="tf-hero__eyebrow">{eyebrow}</span>
      <h2 className="tf-hero__title">{title}</h2>
      <p className="tf-hero__text">{text}</p>
    </section>
  )
}
