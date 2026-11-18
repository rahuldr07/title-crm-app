import type { CSSProperties, ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'
import { spaced, type Space } from './style'

export function Card({
  children,
  padded,
  className,
  style,
  id,
  ...s
}: Space & {
  children: ReactNode
  padded?: boolean
  className?: string
  style?: CSSProperties
  id?: string
}) {
  return (
    <div id={id} tabIndex={id ? -1 : undefined} className={cn('tf-panel', padded && 'p-4', className)} style={spaced(s, style)}>
      {children}
    </div>
  )
}

export function CardHead({ title, actions }: { title: ReactNode; actions?: ReactNode }) {
  return (
    <div className="tf-panel__head">
      {typeof title === 'string' ? <h2>{title}</h2> : title}
      {actions ? <div className="ml-auto flex items-center gap-2">{actions}</div> : null}
    </div>
  )
}

export function CardBody({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div className="tf-panel__body" style={style}>
      {children}
    </div>
  )
}

export function Label({ children }: { children: ReactNode }) {
  return <div className="tf-heading mb-2.5">{children}</div>
}
