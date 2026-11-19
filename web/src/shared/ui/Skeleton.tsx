import type { ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'
import type { PageShape } from '@/shared/lib/navMenu'

function Shimmer({ className }: { className?: string | undefined }) {
  return <span aria-hidden="true" className={cn('tf-skeleton', className)} />
}

export function Skeleton({ className }: { className?: string }) {
  return <Shimmer className={cn('h-3.5 w-full', className)} />
}

export function SkeletonText({ className }: { className?: string | undefined }) {
  return (
    <span aria-hidden="true" className={cn('flex h-[1lh] items-center', className)}>
      <Shimmer className="h-[0.7lh] w-full" />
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
  return <Shimmer className={cn('h-[1lh] w-18', className)} />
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

const WIDTHS = ['w-24', 'w-40', 'w-32', 'w-20', 'w-28']

function Head({ actions }: { actions?: boolean }) {
  return (
    <div className="tf-pagehead">
      <div className="tf-pagehead__main">
        <Shimmer className="h-8 w-60 max-w-full" />
        <Shimmer className="h-4 w-80 max-w-full" />
      </div>
      {actions ? <Shimmer className="h-(--ctl-h) w-28 rounded-full" /> : null}
    </div>
  )
}

function Block({ className, lines = 4 }: { className?: string; lines?: number }) {
  return (
    <div className={cn('tf-panel tf-panel--pad', className)}>
      <Shimmer className="mb-(--gap) h-5 w-40" />
      <SkeletonLines lines={lines} />
    </div>
  )
}

function Rows({ n, cols }: { n: number; cols: number }) {
  return (
    <div className="tf-panel overflow-hidden">
      {Array.from({ length: n + 1 }, (_, r) => (
        <div key={r} className="flex h-(--row-h) items-center gap-6 border-b border-(--border) px-4 last:border-b-0">
          {Array.from({ length: cols }, (_, c) => (
            <Shimmer key={c} className={cn('h-3.5 shrink-0 max-[639px]:nth-[n+4]:hidden', c === 0 ? 'w-28' : WIDTHS[(r + c) % WIDTHS.length], r === 0 && 'h-3')} />
          ))}
        </div>
      ))}
    </div>
  )
}

function List() {
  return (
    <>
      <Head actions />
      <div className="mb-(--gap) flex flex-wrap gap-2">
        {WIDTHS.slice(0, 4).map((w, i) => (
          <Shimmer key={i} className={cn('h-(--btn-h-sm) rounded-full', w)} />
        ))}
      </div>
      <Rows n={10} cols={5} />
    </>
  )
}

function Detail() {
  return (
    <>
      <Head actions />
      <Block className="mb-(--gap)" lines={2} />
      <div className="grid items-start gap-(--stack) min-[1081px]:grid-cols-[minmax(0,1fr)_340px]">
        <Block lines={9} />
        <div className="grid gap-(--gap)">
          <Block lines={2} />
          <Block lines={4} />
          <Block lines={3} />
        </div>
      </div>
    </>
  )
}

function Dashboard() {
  return (
    <>
      <Head actions />
      <div className="mb-(--stack) grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-(--gap)">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="grid gap-2 py-1">
            <Shimmer className="h-3.5 w-24" />
            <Shimmer className="h-9 w-20" />
            <Shimmer className="h-3.5 w-32" />
          </div>
        ))}
      </div>
      <div className="grid gap-(--stack) min-[1080px]:grid-cols-2">
        <Block lines={7} />
        <Block lines={7} />
      </div>
    </>
  )
}

function Settings() {
  return (
    <>
      <Head />
      <div className="grid items-start gap-(--stack) min-[821px]:grid-cols-[14rem_minmax(0,1fr)]">
        <div className="grid gap-1 max-[820px]:hidden">
          {Array.from({ length: 8 }, (_, i) => (
            <Shimmer key={i} className="h-(--nav-h) rounded-full" />
          ))}
        </div>
        <div className="tf-panel tf-panel--pad grid gap-(--stack)">
          <Shimmer className="h-6 w-48" />
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="grid gap-2">
              <Shimmer className="h-3.5 w-32" />
              <Shimmer className="h-(--ctl-h) w-full max-w-md rounded-(--radius-ctl)" />
            </div>
          ))}
        </div>
      </div>
    </>
  )
}

export function SkeletonPage({ shape }: { shape: PageShape }) {
  return (
    <Loading>
      {shape === 'detail' ? <Detail /> : shape === 'dashboard' ? <Dashboard /> : shape === 'settings' ? <Settings /> : <List />}
    </Loading>
  )
}
