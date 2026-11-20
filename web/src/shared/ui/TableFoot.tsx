import { useState } from 'react'
import { counted } from '@/shared/lib/filterSummary'
import { typedPage, type FootMode } from '@/shared/lib/tableGrid'
import { Btn, LinkButton } from './Button'
import { Chevron } from './primitives/select'
import { SkeletonText } from './Skeleton'

interface Foot {
  mode: FootMode
  noun: string
  matched: number
  den: number
  index: number
  size: number
  count: number
  shown: number
  cards: boolean
  selected: number
  spoken: string
  clearLabel: string
  onPage: (i: number) => void
  onMore: () => void
  onClear: () => void
  onCopy: () => void
  onDrop: () => void
}

export function TableFoot(p: Foot) {
  const [said, setSaid] = useState('')
  const [draft, setDraft] = useState<string>()
  const Noun = p.noun.charAt(0).toUpperCase() + p.noun.slice(1)
  const at = (i: number) => `${i * p.size + 1}–${Math.min(p.matched, (i + 1) * p.size)}`
  const go = (target: number) => {
    setDraft(undefined)
    if (target < 0 || target >= p.count || target === p.index) return
    p.onPage(target)
    setSaid(`${Noun} ${at(target)} of ${p.matched} · page ${target + 1} of ${p.count}`)
  }
  const live = <span aria-live="polite" className="sr-only">{p.spoken || said}</span>
  if (p.mode === 'none') return live
  if (p.mode === 'loading') return <div className="tf-foot" aria-hidden="true"><SkeletonText className="w-28" /></div>
  if (p.mode === 'selected')
    return (
      <div className="tf-foot tf-foot--bulk" role="region" aria-label={`Selected ${p.noun}`}>
        <span className="tf-foot__count">
          <span>
            <b>{p.selected}</b> selected
          </span>
        </span>
        <Btn size="sm" variant="outline" onClick={p.onCopy}>
          Copy
        </Btn>
        <Btn size="sm" variant="outline" onClick={p.onDrop}>
          Clear
        </Btn>
      </div>
    )
  const paged = p.count > 1 && !p.cards
  const text =
    p.mode === 'filtered' ? (
      <>
        <b>{p.matched}</b> of {p.den} {p.noun}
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
  return (
    <nav aria-label={`Pages of ${p.noun}`} className={p.cards ? 'tf-foot tf-foot--cards' : 'tf-foot'}>
      <p className="tf-foot__count">
        <span>{text}</span>
        {p.mode === 'filtered' ? <LinkButton onClick={p.onClear}>{p.clearLabel}</LinkButton> : null}
      </p>
      {live}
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
      {p.cards && left > 0 ? (
        <Btn variant="outline" onClick={p.onMore}>
          Show {left} more · {p.shown} of {p.matched}
        </Btn>
      ) : null}
    </nav>
  )
}
