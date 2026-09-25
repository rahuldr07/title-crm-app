import type { ComponentProps } from 'react'
import { cn } from '@/shared/lib/cn'

export function Skeleton({ className, ...props }: ComponentProps<'span'>) {
  return (
    <span
      className={cn(
        'inline-block animate-skel bg-[linear-gradient(90deg,var(--tint2)_25%,var(--hair)_37%,var(--tint2)_63%)] bg-size-[400%_100%] motion-reduce:bg-tint2 motion-reduce:bg-none',
        className,
      )}
      {...props}
    />
  )
}
