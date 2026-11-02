import { useState } from 'react'
import { Btn } from './Button'

export function Pager({
  index,
  size,
  count,
  total,
  noun,
  onPage,
}: {
  index: number
  size: number
  count: number
  total: number
  noun: string
  onPage: (i: number) => void
}) {
  const [said, setSaid] = useState('')
  if (count < 2) return null
  const Noun = noun.charAt(0).toUpperCase() + noun.slice(1)
  const at = (i: number) => `${i * size + 1}–${Math.min(total, (i + 1) * size)}`
  const step = (target: number, label: string) => {
    const off = target < 0 || target >= count
    return (
      <Btn
        size="sm"
        variant="outline"
        aria-disabled={off}
        className="aria-disabled:cursor-not-allowed aria-disabled:opacity-45 aria-disabled:hover:translate-none"
        onClick={() => {
          if (off) return
          onPage(target)
          setSaid(`${Noun} ${at(target)} of ${total} · page ${target + 1} of ${count}`)
        }}
      >
        {label}
      </Btn>
    )
  }
  return (
    <nav aria-label={`Pages of ${noun}`} className="mt-3 flex flex-wrap items-center gap-2.5 text-small">
      <p className="mr-auto">
        {Noun} <b className="font-mono font-semibold">{at(index)}</b>{' '}
        of <b className="font-mono font-semibold">{total}</b> · page {index + 1} of {count}
      </p>
      <span aria-live="polite" className="sr-only">
        {said}
      </span>
      <div className="flex gap-2.5">
        {step(index - 1, '← Previous')}
        {step(index + 1, 'Next →')}
      </div>
    </nav>
  )
}
