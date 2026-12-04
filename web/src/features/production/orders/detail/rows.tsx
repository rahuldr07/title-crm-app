import type { ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'
import { tagOf, type DocSet, type Target } from '@/shared/lib/docView'
import { Press } from '@/shared/ui/Button'

export type Point = (t: Target | null, show?: boolean) => void

export function Tag({ t, set, onPoint }: { t: Target | null; set: DocSet | null; onPoint: Point }) {
  const text = tagOf(t, set)
  if (!t || !text) return null
  return (
    <Press label={`${text}: show where this was read`} className="tf-badge tf-badge--secondary min-h-6 px-2 text-xs hover:bg-surface3" onClick={() => onPoint(t, true)}>
      {text}
    </Press>
  )
}

export function Row({ t, lit, onPoint, className, children }: { t: Target | null; lit: string | null; onPoint: Point; className?: string | false; children: ReactNode }) {
  return (
    <div
      className={cn('group flex min-h-8 flex-wrap items-center gap-x-2 rounded-xs px-2 text-sm hover:bg-surface3 [&>:last-child]:ml-auto', className, t && lit === t.key && 'ring-2 ring-primary')}
      onPointerEnter={() => onPoint(t)}
      onFocus={() => onPoint(t)}
    >
      {children}
    </div>
  )
}
