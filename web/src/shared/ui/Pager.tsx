import { useState } from 'react'
import { pageList } from '@/shared/lib/tableGrid'
import { Select } from './Controls'
import { Chevron } from './primitives/select'
import { setSize, type PageSize } from './tablePrefs'

const SIZES = [
  ['25', '25'],
  ['50', '50'],
  ['100', '100'],
] as const

const toSize = (v: string): PageSize => (v === '100' ? 100 : v === '50' ? 50 : 25)

export function Pager({
  index,
  size,
  count,
  total,
  noun,
  selected,
  sizes,
  spoken,
  onPage,
}: {
  index: number
  size: number
  count: number
  total: number
  noun: string
  selected: number
  sizes: boolean
  spoken: string
  onPage: (i: number) => void
}) {
  const [said, setSaid] = useState('')
  if (total === 0) return null
  if (total <= Number(SIZES[0][0])) return <span aria-live="polite" className="sr-only">{spoken}</span>
  const Noun = noun.charAt(0).toUpperCase() + noun.slice(1)
  const at = (i: number) => `${i * size + 1}–${Math.min(total, (i + 1) * size)}`
  const go = (target: number) => {
    if (target < 0 || target >= count || target === index) return
    onPage(target)
    setSaid(`${Noun} ${at(target)} of ${total} · page ${target + 1} of ${count}`)
  }
  const step = (target: number, label: string, way: 'prev' | 'next') => (
    <button type="button" className="tf-pages__n tf-pages__step" aria-label={label} aria-disabled={target < 0 || target >= count} onClick={() => go(target)}>
      <Chevron className={`tf-pages__chev tf-pages__chev--${way}`} />
    </button>
  )
  const list = (pages: (number | 'gap')[], span?: string) => (
    <span className="tf-pages__list" data-span={span}>
      {pages.map((n, k) =>
        n === 'gap' ? (
          <span key={`gap${k}`} className="tf-pages__gap" aria-hidden>
            …
          </span>
        ) : (
          <button key={n} type="button" className="tf-pages__n" aria-label={`Page ${n + 1}`} aria-current={n === index ? 'page' : undefined} onClick={() => go(n)}>
            {n + 1}
          </button>
        ),
      )}
    </span>
  )
  const wide = pageList(index, count)
  const narrow = pageList(index, count, 5)
  return (
    <nav aria-label={`Pages of ${noun}`} className="tf-tablefoot">
      <div className="tf-tablefoot__bar">
        <p className="tf-tablefoot__count">
          {Noun} <b>{at(index)}</b> of <b>{total}</b>
          {selected > 0 ? (
            <span className="tf-tablefoot__picked">
              {' · '}
              <b>{selected}</b> selected
            </span>
          ) : null}
        </p>
        <span aria-live="polite" className="sr-only">
          {spoken || said}
        </span>
        {sizes ? (
          <span className="tf-tablefoot__size">
            <span aria-hidden className="tf-tablefoot__rows">
              Rows per page
            </span>
            <Select label="Rows per page" mono className="tf-tablefoot__pick" value={String(size)} options={SIZES} onChange={(v) => setSize(toSize(v))} />
          </span>
        ) : null}
        {count > 1 ? (
          <div className="tf-pages">
            {step(index - 1, 'Previous page', 'prev')}
            {wide.length === narrow.length ? list(wide) : <>{list(wide, 'wide')}{list(narrow, 'narrow')}</>}
            {step(index + 1, 'Next page', 'next')}
          </div>
        ) : null}
      </div>
    </nav>
  )
}
