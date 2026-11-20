import { useState, type ReactNode, type Ref } from 'react'
import { counted } from '@/shared/lib/filterSummary'
import { typedPage, type FootMode } from '@/shared/lib/tableGrid'
import { Btn, LinkButton } from './Button'
import { Chevron } from './primitives/select'
import { SkeletonText } from './Skeleton'

interface Foot {
  mode: FootMode
  queue: boolean
  came: string | undefined
  noun: string
  label: string
  matched: number
  den: number
  index: number
  size: number
  count: number
  shown: number
  cards: boolean
  selected: number
  partial: boolean
  spoken: string
  clearLabel: string
  onPage: (i: number) => void
  onMore: () => void
  onClear: () => void
  onCopy: () => void
  onDrop: () => void
}

export function QueueEnd({ next, total, noun, ref }: { next: number; total: number; noun: string; ref: Ref<HTMLDivElement> }) {
  return (
    <div ref={ref} className="tf-more" {...(next ? { 'aria-hidden': true } : {})}>
      {next ? null : `That's all ${total} ${noun}.`}
    </div>
  )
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
  const [draft, setDraft] = useState<string>()
  const at = (i: number) => {
    const a = i * p.size + 1
    const z = Math.min(p.matched, (i + 1) * p.size)
    return a === z ? `Row ${a}` : `${a}–${z}`
  }
  const go = (target: number) => {
    setDraft(undefined)
    if (target < 0 || target >= p.count || target === p.index) return
    p.onPage(target)
  }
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
  const paged = p.count > 1 && !p.cards && !p.queue
  const text =
    p.mode === 'filtered' ? (
      <>
        <b>{p.matched}</b> of {p.den} {p.noun}
      </>
    ) : p.queue && p.shown < p.matched ? (
      <>
        Showing {p.shown} of <b>{p.matched}</b> {p.noun}
      </>
    ) : paged ? (
      <>
        {at(p.index)} of <b>{p.matched}</b> {p.noun}
      </>
    ) : (
      <b>{counted(p.matched, p.noun)}</b>
    )
  const step = (target: number, label: string, way: 'prev' | 'next') => (
    <button type="button" className="tf-foot__step" aria-label={label} aria-disabled={target < 0 || target >= p.count} onClick={() => go(target)}>
      <Chevron className={`tf-foot__chev tf-foot__chev--${way}`} />
    </button>
  )
  const left = Math.min(p.size, p.matched - p.shown)
  const Wrap = paged ? 'nav' : 'div'
  return (
    <>
    <Wrap {...(paged ? { 'aria-label': `Pages of ${p.label}` } : {})} className={p.cards ? 'tf-foot tf-foot--cards' : 'tf-foot'}>
      <p className="tf-foot__count">
        <span>{text}</span>
        {p.mode === 'filtered' ? <LinkButton onClick={p.onClear}>{p.clearLabel}</LinkButton> : null}
      </p>
      {paged ? (
        <div className="tf-foot__pager">
          {step(p.index - 1, 'Previous page', 'prev')}
          <label className="tf-foot__page">
            <span className="tf-foot__long">Page</span>
            <input
              className="tf-foot__box"
              inputMode="numeric"
              aria-label="Page number"
              value={draft ?? String(p.index + 1)}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={() => setDraft(undefined)}
              onFocus={(e) => e.target.select()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') go(typedPage(draft ?? '', p.count) ?? p.index)
                else if (e.key === 'Escape') setDraft(undefined)
              }}
            />
            <span>
              <span className="tf-foot__long">of </span>
              <span className="tf-foot__short">/ </span>
              {p.count}
            </span>
          </label>
          {step(p.index + 1, 'Next page', 'next')}
        </div>
      ) : null}
      {p.came ? <span className="tf-foot__loaded">You came back from {p.came}</span> : null}
      {p.cards && !p.queue && left > 0 ? (
        <Btn variant="outline" onClick={p.onMore}>
          Show {left} more · {p.shown} of {p.matched}
        </Btn>
      ) : null}
    </Wrap>
    {live}
    </>
  )
}
