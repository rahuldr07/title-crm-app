import { useEffect, useRef } from 'react'

export function useTableSay(x: { say: (text: string) => void; page: number; pages: number; size: number; matched: number; shown: number; picked: number; cards: boolean; noun: string }) {
  const { say, page, pages, size, matched, shown, picked, cards, noun } = x
  const prev = useRef({ page, shown, picked })
  useEffect(() => {
    const was = prev.current
    prev.current = { page, shown, picked }
    if (was.page !== page && !cards) {
      const a = page * size + 1
      const z = Math.min(matched, (page + 1) * size)
      say(`Page ${page + 1} of ${pages}, ${a === z ? `row ${a}` : `rows ${a} to ${z}`}`)
    } else if (cards && was.shown < shown) say(`Showing ${shown} of ${matched} ${noun}`)
    else if (was.picked !== picked) say(picked ? `${picked} selected` : 'Selection cleared')
  }, [say, page, pages, size, matched, shown, picked, cards, noun])
}
