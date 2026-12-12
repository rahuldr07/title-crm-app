import type { CSSProperties, ReactNode } from 'react'
import { Icon } from './Icon'
import { Tip } from './Tip'
import { cx, toneText } from './style'
import { useVariant } from '@/shared/lib/appearance'

const ICONS = { alert: 'alert', clock: 'clock', list: 'list', swap: 'swap', check: 'approve', inbox: 'inbox', target: 'bullseye', star: 'star', eye: 'eye', shield: 'shield', repeat: 'repeat', pause: 'pause' } as const

export type KpiIcon = keyof typeof ICONS

const drawn = (icon: string) => (icon in ICONS ? <Icon name={ICONS[icon as KpiIcon]} /> : icon)

const TONE_ICON = { bad: 'alert', warn: 'clock', ok: 'check' } as const

export function Kpis({ children, style, label, plain, compact, variant }: { children: ReactNode; style?: CSSProperties; label?: string; plain?: boolean; compact?: boolean; variant?: 'tile' }) {
  return (
    <div className={cx('tf-kpis', plain && 'tf-kpis--plain', compact && 'tf-kpis--compact')} style={style} data-variant={variant} {...(label ? { role: 'group', 'aria-label': label } : {})}>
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
  tint,
  hint,
  onClick,
  pressed,
}: {
  title: string
  value: ReactNode
  valueTone?: 'ok' | 'warn' | 'bad' | undefined
  valueSize?: number | string
  detail?: ReactNode
  detailTone?: 'ok' | 'warn' | 'bad' | undefined
  tone?: 'warn' | 'bad' | 'ok' | undefined
  icon?: KpiIcon | (string & {})
  tint?: 'blue' | 'plain' | 'green' | 'amber'
  hint?: string
  onClick?: (() => void) | undefined
  pressed?: boolean
}) {
  const shown = valueTone ?? tone
  const reference = useVariant() === 'reference'
  const body = (
    <>
      {reference ? (
        <>
          <span className="tf-metric__icon" aria-hidden="true">
            {drawn(icon ?? (shown ? TONE_ICON[shown] : 'list'))}
          </span>
          <span className="tf-metric__label">{title}</span>
        </>
      ) : (
        <span className="tf-metric__label">
          <span>{title}</span>
          {icon ? <span className="tf-metric__icon">{drawn(icon)}</span> : null}
        </span>
      )}
      <span
        className={cx('tf-metric__value', shown && toneText[shown])}
        style={valueSize === undefined ? undefined : ({ '--kpi-v': typeof valueSize === 'number' ? `${valueSize}px` : valueSize } as CSSProperties)}
      >
        {value}
      </span>
      {detail ? <span className={cx('tf-metric__hint', detailTone && toneText[detailTone])}>{detail}</span> : null}
    </>
  )
  const cls = 'tf-metric tf-kpi'
  return onClick ? (
    <Tip text={hint}>
      <button type="button" className={cls} data-tone={reference ? shown : undefined} data-tint={reference ? undefined : tint} onClick={onClick} {...(pressed === undefined ? {} : { 'aria-pressed': pressed })}>
        {body}
      </button>
    </Tip>
  ) : (
    <div className={cls} data-tone={reference ? shown : undefined} data-tint={reference ? undefined : tint}>
      {body}
    </div>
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
      {eyebrow ? <span className="tf-eyebrow">{eyebrow}</span> : null}
      <h2 className="tf-hero__title">{title}</h2>
      {text ? <p>{text}</p> : null}
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </section>
  )
}
