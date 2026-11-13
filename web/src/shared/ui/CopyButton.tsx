import { useEffect, useState } from 'react'
import { IconButton } from './Button'
import { useUi } from './UiProvider'

const SHOWN_MS = 1400

export function CopyButton({ value, what }: { value: string; what: string }) {
  const { toast } = useUi()
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (!done) return
    const timer = window.setTimeout(() => setDone(false), SHOWN_MS)
    return () => window.clearTimeout(timer)
  }, [done])
  const copy = () =>
    void navigator.clipboard.writeText(value).then(
      () => {
        setDone(true)
        toast({ title: `${what[0]?.toUpperCase() ?? ''}${what.slice(1)} copied`, rec: value, tone: 'mini' })
      },
      () => toast({ title: 'Could not copy', text: 'Your browser blocked the clipboard. Select the text and copy it by hand.', tone: 'err' }),
    )
  return (
    <IconButton
      size="icon"
      label={done ? `Copied ${what}` : `Copy ${what}`}
      data-done={done ? '' : undefined}
      className="tf-copy h-7 w-7 min-w-7 align-middle pointer-coarse:h-11 pointer-coarse:w-11 max-[639px]:h-11 max-[639px]:w-11"
      onClick={copy}
    >
      <svg className="tf-copy__icon tf-copy__base" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <rect x="5.5" y="5.5" width="8.5" height="8.5" rx="1.75" />
        <path d="M3.5 10.5h-.25A1.25 1.25 0 0 1 2 9.25v-6A1.25 1.25 0 0 1 3.25 2h6a1.25 1.25 0 0 1 1.25 1.25v.25" />
      </svg>
      <svg className="tf-copy__icon tf-copy__done" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
      </svg>
    </IconButton>
  )
}
