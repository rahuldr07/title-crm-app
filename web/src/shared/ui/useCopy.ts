import { useEffect, useState } from 'react'
import { useUi } from './UiProvider'

const SHOWN_MS = 1400

export function useCopy(): { done: boolean; copy: (value: string, what: string) => void } {
  const { toast } = useUi()
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (!done) return
    const timer = window.setTimeout(() => setDone(false), SHOWN_MS)
    return () => window.clearTimeout(timer)
  }, [done])
  const copy = (value: string, what: string) =>
    void navigator.clipboard.writeText(value).then(
      () => {
        setDone(true)
        toast({ title: `${what[0]?.toUpperCase() ?? ''}${what.slice(1)} copied`, rec: value, tone: 'mini' })
      },
      () => toast({ title: 'Could not copy', text: 'Your browser blocked the clipboard. Select the text and copy it by hand.', tone: 'err' }),
    )
  return { done, copy }
}
