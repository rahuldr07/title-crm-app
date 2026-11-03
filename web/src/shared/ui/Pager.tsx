import { useState } from 'react'
import { pageList } from '@/shared/lib/tableGrid'
import { Btn } from './Button'
import { Select } from './Controls'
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
  const Noun = noun.charAt(0).toUpperCase() + noun.slice(1)
  const at = (i: number) => `${i * size + 1}–${Math.min(total, (i + 1) * size)}`
  const go = (target: number) => {
    if (target < 0 || target >= count || target === index) return
    onPage(target)
    setSaid(`${Noun} ${at(target)} of ${total} · page ${target + 1} of ${count}`)
  }
  const step = (target: number, label: string, glyph: string) => (
    <Btn
      size="sm"
      variant="ghost"
      aria-label={label}
      aria-disabled={target < 0 || target >= count}
      className="aria-disabled:cursor-not-allowed aria-disabled:opacity-45"
      onClick={() => go(target)}
    >
      {glyph}
    </Btn>
  )
  return (
    <nav aria-label={`Pages of ${noun}`} className="tf-tablefoot">
      <p className="mr-auto">
        {Noun} <b>{at(index)}</b> of <b>{total}</b>
        {selected > 0 ? (
          <>
            {' · '}
            <b>{selected}</b> selected
          </>
        ) : null}
      </p>
      <span aria-live="polite" className="sr-only">
        {spoken || said}
      </span>
      {sizes ? (
        <span className="flex items-center gap-2">
          <span aria-hidden>Rows per page</span>
          <Select label="Rows per page" className="w-20" value={String(size)} options={SIZES} onChange={(v) => setSize(toSize(v))} />
        </span>
      ) : null}
      {count > 1 ? (
        <div className="tf-pages">
          {step(index - 1, 'Previous page', '←')}
          {pageList(index, count).map((n, k) =>
            n === 'gap' ? (
              <span key={`gap${k}`} aria-hidden>
                …
              </span>
            ) : (
              <button key={n} type="button" className="tf-pages__n" aria-label={`Page ${n + 1}`} aria-current={n === index ? 'page' : undefined} onClick={() => go(n)}>
                {n + 1}
              </button>
            ),
          )}
          {step(index + 1, 'Next page', '→')}
        </div>
      ) : null}
    </nav>
  )
}
