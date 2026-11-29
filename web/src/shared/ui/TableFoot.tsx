import type { ReactNode } from 'react'
import { counted } from '@/shared/lib/filterSummary'
import { pageList, type FootMode } from '@/shared/lib/tableGrid'
import { PAGE_SIZES, type PageSize } from './tablePrefs'
import { Btn, LinkButton } from './Button'
import { Select } from './Controls'
import { Chevron } from './primitives/select'
import { SkeletonText } from './Skeleton'

interface Foot {
  mode: FootMode
  came: string | undefined
  noun: string
  label: string
  matched: number
  den: number
  index: number
  size: number
  count: number
  selected: number
  partial: boolean
  spoken: string
  clearLabel: string
  onPage: (i: number) => void
  onSize: ((n: PageSize) => void) | undefined
  onClear: () => void
  onCopy: () => void
  onDrop: () => void
}

export function RetryLine({ kept, onRetry }: { kept: boolean; onRetry: (() => void) | undefined }) {
  return (
    <p role="alert" className="tf-more">
      Could not refresh this list. {kept ? 'Showing the last rows loaded.' : ''} <LinkButton onClick={onRetry}>Try again</LinkButton>
    </p>
  )
}

export function TotalsLine({ items, scope }: { items: { label: string; value: ReactNode }[]; scope: boolean }) {
  return (
    <p className="tf-totals">
      {items.map((x) => (
        <span key={x.label}>
          {x.label} <b>{x.value}</b>
        </span>
      ))}
      {scope ? <span className="tf-foot__scope">all pages</span> : null}
    </p>
  )
}

export function TableFoot(p: Foot) {
  const live = <span aria-live="polite" className="sr-only">{p.spoken}</span>
  if (p.mode === 'none') return live
  if (p.mode === 'loading')
    return (
      <>
        <div className="tf-foot" aria-hidden="true">
          <SkeletonText className="w-28" />
        </div>
        {live}
      </>
    )
  if (p.mode === 'selected')
    return (
      <>
        <div className="tf-foot tf-foot--bulk" role="region" aria-label={`Selected ${p.label}`}>
          <span className="tf-foot__count">
            <span>
              <b>{p.selected}</b> selected{p.partial ? ' on this page' : ''}
            </span>
          </span>
          <Btn size="sm" variant="outline" onClick={p.onCopy}>
            Copy
          </Btn>
          <Btn size="sm" variant="outline" onClick={p.onDrop}>
            Clear
          </Btn>
        </div>
        {live}
      </>
    )
  const a = p.index * p.size + 1
  const z = Math.min(p.matched, (p.index + 1) * p.size)
  const range = a === z ? `${a}` : `${a}–${z}`
  const go = (target: number) => {
    if (target >= 0 && target < p.count && target !== p.index) p.onPage(target)
  }
  const step = (target: number, label: string, way: 'prev' | 'next') => (
    <button type="button" className="tf-foot__step" aria-label={label} aria-disabled={target < 0 || target >= p.count} onClick={() => go(target)}>
      <Chevron className={`tf-foot__chev tf-foot__chev--${way}`} />
    </button>
  )
  return (
    <>
      <div className="tf-foot">
        <p className="tf-foot__count">
          <span>
            {p.count > 1 ? `${range} of ` : null}
            <b>{p.mode === 'filtered' || p.count > 1 ? p.matched : counted(p.matched, p.noun)}</b>
            {p.mode === 'filtered' ? ` of ${p.den}` : null}
            {p.mode === 'filtered' || p.count > 1 ? <span className={p.count > 1 ? 'tf-foot__noun' : undefined}> {p.noun}</span> : null}
          </span>
          {p.mode === 'filtered' ? <LinkButton onClick={p.onClear}>{p.clearLabel}</LinkButton> : null}
        </p>
        {p.came ? <span className="tf-foot__loaded">You came back from {p.came}</span> : null}
        {p.onSize ? (
          <span className="tf-foot__size">
            <span aria-hidden="true">Rows per page</span>
            <Select label="Rows per page" className="tf-foot__select" value={String(p.size)} options={PAGE_SIZES.map((n) => [String(n), String(n)] as const)} onChange={(v) => p.onSize?.(Number(v) as PageSize)} />
          </span>
        ) : null}
        {p.count > 1 ? (
          <nav className="tf-foot__pager" aria-label={`Pages of ${p.label}`}>
            {step(p.index - 1, 'Previous page', 'prev')}
            {pageList(p.index, p.count).map((n, i) =>
              n === 'gap' ? (
                <span key={`gap${i}`} className="tf-foot__gap" aria-hidden="true">
                  …
                </span>
              ) : (
                <button key={n} type="button" className="tf-foot__num" aria-label={`Page ${n + 1}`} aria-current={n === p.index ? 'page' : undefined} onClick={() => go(n)}>
                  {n + 1}
                </button>
              ),
            )}
            <span className="tf-foot__of">
              {p.index + 1} / {p.count}
            </span>
            {step(p.index + 1, 'Next page', 'next')}
          </nav>
        ) : null}
      </div>
      {live}
    </>
  )
}
