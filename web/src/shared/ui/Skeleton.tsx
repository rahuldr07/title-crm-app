import type { ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'
import { Skeleton as Shimmer } from './primitives/skeleton'

export function Skeleton({ className }: { className?: string }) {
  return <Shimmer aria-hidden="true" className={cn('block h-3.5 w-full rounded-sm', className)} />
}

export function SkeletonText({ className }: { className?: string | undefined }) {
  return (
    <span aria-hidden="true" className={cn('flex h-[1lh] items-center', className)}>
      <Shimmer className="h-[0.7lh] w-full rounded-sm" />
    </span>
  )
}

export function SkeletonLines({ lines, className }: { lines: number; className?: string }) {
  return (
    <span aria-hidden="true" className={cn('flex flex-col justify-between gap-3', className)}>
      {Array.from({ length: lines }, (_, i) => (
        <SkeletonText key={i} className={i % 3 === 2 ? 'w-3/5' : undefined} />
      ))}
    </span>
  )
}

export function SkeletonValue({ className }: { className?: string }) {
  return <Shimmer aria-hidden="true" className={cn('block h-[1lh] w-18 rounded-[5px]', className)} />
}

export function Loading({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <>
      <span role="status" className="sr-only">
        Loading…
      </span>
      <div aria-busy="true" className={className}>
        {children}
      </div>
    </>
  )
}
