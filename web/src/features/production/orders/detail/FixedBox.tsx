import type { ReactNode } from 'react'
import { ReadOnly } from '@/shared/ui/Form'
import { cn } from '@/shared/lib/cn'

export function FixedBox({ children, long = false }: { children: ReactNode; long?: boolean }) {
  return (
    <div className={cn('tf-input flex items-center border-dashed bg-surface3 [&>.tf-ro]:min-h-0', long && 'h-auto min-h-(--ctl-h) py-2')}>
      <ReadOnly>{children ?? <span className="text-ink2">Not given</span>}</ReadOnly>
    </div>
  )
}
