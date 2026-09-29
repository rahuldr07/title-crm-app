import type { CSSProperties, ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'
import { spaced, type Space } from './style'
import {
  Card as Root,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from './primitives/card'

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
    <Root id={id} className={cn('card [&_.ch_.chip.r]:flex [&_.ch_.chip.r]:gap-2', padded && 'px-[21px] py-[19px]', className)} style={spaced(s, style)}>
      {children}
    </Root>
  )
}

export function CardHead({ title, actions }: { title: ReactNode; actions?: ReactNode }) {
  return (
    <CardHeader className="ch">
      {typeof title === 'string' ? <CardTitle>{title}</CardTitle> : title}
      {actions ? <CardAction>{actions}</CardAction> : null}
    </CardHeader>
  )
}

export function CardBody({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return <CardContent style={style}>{children}</CardContent>
}

export function Label({ children }: { children: ReactNode }) {
  return <CardDescription>{children}</CardDescription>
}
