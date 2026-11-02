import type { ReactNode } from 'react'
import { dueMeta, type Standing } from '@/domain/orders/orderState'
import type { ChipKind } from '@/data/types'
import { Badge } from './primitives/badge'

export const cellChips = 'cell [&_.chip]:max-w-full [&_.chip]:whitespace-normal [&_.chip]:wrap-anywhere [&_.chip.v]:text-body'

export function Chip({ children, kind = 'n', plain }: { children: ReactNode; kind?: ChipKind; plain?: boolean }) {
  return (
    <Badge variant={kind} plain={plain} className={`chip ${kind}`}>
      {children}
    </Badge>
  )
}

export function Due({ at, sent, standing }: { at: Date; sent?: Date | null | undefined; standing?: Standing | undefined }) {
  const { kind, abs, rel } = dueMeta(at, sent, standing)
  return (
    <Badge variant={kind}>
      {abs}
      <span className="font-sans text-eyebrow font-normal whitespace-nowrap text-foreground">{rel}</span>
    </Badge>
  )
}
