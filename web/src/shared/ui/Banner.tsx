import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'
import { Glyph } from './IntentIcon'
import { spaced, type Space } from './style'
import { Btn } from './Button'
import { useRouter } from '@tanstack/react-router'
import { ASK_ADMIN, capWords } from '@/domain/auth/capWords'

export type Tone = 'danger' | 'warning' | 'info' | 'success'

const ICON: Record<Tone, ReactNode> = {
  danger: (
    <Glyph>
      <path d="M3.5 14V2M3.5 3h8l-1.6 2.7 1.6 2.8h-8" />
    </Glyph>
  ),
  warning: (
    <Glyph>
      <path d="M8 2 14.5 13.5h-13ZM8 6.5v3M8 11.6v.1" />
    </Glyph>
  ),
  info: (
    <Glyph>
      <circle cx="8" cy="8" r="6.2" />
      <path d="M8 7.4v3.6M8 5v.1" />
    </Glyph>
  ),
  success: (
    <Glyph>
      <circle cx="8" cy="8" r="6.2" />
      <path d="m5.4 8.2 1.8 1.8 3.4-3.6" />
    </Glyph>
  ),
}

export const Lock = () => (
  <Glyph>
    <rect x="3" y="7" width="10" height="7" rx="1.5" />
    <path d="M5.2 7V5a2.8 2.8 0 0 1 5.6 0v2" />
  </Glyph>
)

export function Banner({
  tone = 'info',
  title,
  children,
  below,
  action,
  className,
  style,
  ...rest
}: Space &
  Omit<ComponentProps<'div'>, 'title'> & {
    tone?: Tone
    title?: ReactNode
    below?: ReactNode
    action?: ReactNode
  }) {
  const { margin, top, bottom, ...attrs } = rest
  return (
    <div {...attrs} className={cn(`tf-alert tf-alert--${tone} mb-4`, className)} style={spaced({ margin, top, bottom }, style)}>
      {ICON[tone]}
      {title ? <div className="tf-alert__title">{title}</div> : null}
      {children ? <div className="tf-alert__description">{children}</div> : null}
      {below ? <div className="tf-alert__below">{below}</div> : null}
      {action ? <div className="tf-alert__action">{action}</div> : null}
    </div>
  )
}

export function Refusal({
  cap,
  words,
  what,
  who = ASK_ADMIN,
  back,
  role = 'status',
}: {
  cap: string
  words?: string | undefined
  what: string
  who?: ReactNode
  back?: ReactNode
  role?: 'status' | 'alert'
}) {
  return (
    <div className="tf-refusal" role={role}>
      <Lock />
      <div className="tf-refusal__title">You can’t {what}</div>
      <div>
        Only people who can {words ?? capWords(cap)} can do this. {who}
      </div>
      <div className="tf-refusal__actions">{back ?? <GoBack />}</div>
    </div>
  )
}

function GoBack() {
  const router = useRouter()
  return (
    <Btn size="sm" variant="outline" onClick={() => (window.history.length > 1 ? router.history.back() : void router.navigate({ to: '/' }))}>
      Go back
    </Btn>
  )
}

export function Assumption({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="tf-assume">
      <b>{title}</b>
      {children}
    </div>
  )
}

export function Empty({
  icon,
  title,
  children,
  action,
  good,
}: {
  icon?: ReactNode
  title?: string
  children: ReactNode
  action?: ReactNode
  good?: boolean
}) {
  const mark = icon ?? (good ? ICON.success : null)
  return (
    <div className={good ? 'tf-empty tf-empty--good' : 'tf-empty'}>
      {mark ? <div className="tf-empty__icon">{mark}</div> : null}
      {title ? <h3 className="tf-empty__title">{title}</h3> : null}
      {children ? <p className="tf-empty__text">{children}</p> : null}
      {action}
    </div>
  )
}
