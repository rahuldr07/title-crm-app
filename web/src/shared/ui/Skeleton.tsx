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
      <div aria-busy="true" className={cn('tf-skel-hold', className)}>
        {children}
      </div>
    </>
  )
}

const WIDTHS = ['w-24', 'w-40', 'w-32', 'w-20', 'w-28']

function Head({ actions, sub = true }: { actions?: boolean; sub?: boolean }) {
  return (
    <div className="tf-pagehead">
      <div className="tf-pagehead__main">
        <Shimmer className="h-8 w-60 max-w-full" />
        {sub ? <Shimmer className="h-4 w-80 max-w-full" /> : null}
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
        <div key={r} className={cn('flex items-center gap-6 border-b border-(--border) px-4 last:border-b-0 max-[639px]:gap-4', r === 0 ? 'h-(--row-h)' : 'h-[calc(var(--row-h)+0.875rem)]')}>
          {Array.from({ length: cols }, (_, c) => (
            <span key={c} className={cn('grid shrink-0 gap-1.5 max-[639px]:nth-[n+3]:hidden', c === 0 ? 'w-28' : WIDTHS[(r + c) % WIDTHS.length])}>
              <Shimmer className={cn('h-3.5 w-full', r === 0 && 'h-3')} />
              {r > 0 && c < 3 ? <Shimmer className="h-3 w-2/3" /> : null}
            </span>
          ))}
        </div>
      ))}
    </div>
  )
}

function List() {
  return (
    <>
      <Head actions sub={false} />
      <div className="mb-(--gap) flex h-(--ctl-h) gap-2 border-b border-(--border)">
        {WIDTHS.slice(0, 3).map((w, i) => (
          <Shimmer key={i} className={cn('mt-2 h-5', w)} />
        ))}
      </div>
      <Shimmer className="mb-3 h-4 w-72 max-w-full" />
      <div className="mb-(--gap) flex items-center gap-2">
        <Shimmer className="h-(--ctl-h) w-full max-w-md rounded-full" />
        <Shimmer className="ml-auto h-(--ctl-h) w-24 rounded-full" />
      </div>
      <Rows n={10} cols={5} />
    </>
  )
}

function Detail() {
  return (
    <>
      <Head actions />
      <Shimmer className="mb-3 h-4 w-96 max-w-full" />
      <div className="mb-(--gap) flex gap-2">
        {WIDTHS.slice(0, 3).map((w, i) => (
          <Shimmer key={i} className={cn('h-(--ctl-h) rounded-full', w)} />
        ))}
      </div>
      <Block className="mb-(--gap)" lines={2} />
      <div className="grid items-start gap-(--gap) min-[1081px]:grid-cols-[minmax(0,1fr)_340px]">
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

const NEEDS = ['h-18', 'h-18', 'h-15', 'h-15']

function Dashboard() {
  return (
    <>
      <Head actions />
      <Shimmer className="mb-3 h-6 w-44" />
      <div className="mb-(--stack) grid gap-2">
        {NEEDS.map((h, i) => (
          <Shimmer key={i} className={cn('rounded-(--radius-card)', h)} />
        ))}
      </div>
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
        <SettingsBody />
      </div>
    </>
  )
}

function SettingsBody() {
  return (
    <div className="grid gap-(--stack)">
      <div className="grid gap-2">
        <Shimmer className="h-6 w-48" />
        <Shimmer className="h-4 w-80 max-w-full" />
      </div>
      <div className="tf-panel tf-panel--pad grid gap-(--stack)">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="grid gap-2">
            <Shimmer className="h-3.5 w-32" />
            <Shimmer className="h-(--ctl-h) w-full max-w-md rounded-(--radius-ctl)" />
          </div>
        ))}
      </div>
    </div>
  )
}

export function SkeletonPage({ shape, bare }: { shape: PageShape | 'section'; bare?: boolean }) {
  const page = shape === 'section' ? <SettingsBody /> : shape === 'detail' ? <Detail /> : shape === 'dashboard' ? <Dashboard /> : shape === 'settings' ? <Settings /> : <List />
  return bare ? page : <Loading>{page}</Loading>
}
