import { Icon } from '@/shared/ui/Icon'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'
import { spaced, type Space } from './style'
import { Btn } from './Button'
import { useRouter } from '@tanstack/react-router'
import { ASK_ADMIN, capWords } from '@/domain/auth/capWords'

export type Tone = 'danger' | 'warning' | 'info' | 'success'

const ICON: Record<Tone, ReactNode> = {
  danger: (
    <Icon name="flag" />
  ),
  warning: (
    <Icon name="alert" />
  ),
  info: (
    <Icon name="info" />
  ),
  success: (
    <Icon name="approve" />
  ),
}

export const Lock = () => (
  <Icon name="lock" />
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
