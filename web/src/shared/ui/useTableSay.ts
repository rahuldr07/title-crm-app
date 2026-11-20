import { useCallback, useEffect, useRef, useState } from 'react'

const HOLD_MS = 1200
const MARK = String.fromCharCode(0x200b)

export function useSayQueue() {
  const [said, setSaid] = useState('')
  const queue = useRef<{ text: string; key: string | undefined }[]>([])
  const busy = useRef(false)
  const turn = useRef(0)
  const quiet = useRef(false)
  const asked = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const pump = useRef<() => void>(() => undefined)
  useEffect(() => {
    pump.current = () => {
      const next = queue.current.shift()
      busy.current = next !== undefined
      if (next === undefined) return
      const head = next.text
      turn.current += 1
      setSaid(turn.current % 2 ? head : `${head}${MARK}`)
      timer.current = setTimeout(() => pump.current(), HOLD_MS)
    }
    return () => clearTimeout(timer.current)
  }, [])
  const say = useCallback((text: string, key?: string) => {
    queue.current = [...queue.current.filter((q) => key === undefined || q.key !== key), { text, key }]
    if (!busy.current) pump.current()
  }, [])
  const hush = useCallback(() => {
    quiet.current = true
  }, [])
  const hushed = useCallback(() => {
    const was = quiet.current
    quiet.current = false
    return was
  }, [])
  const asking = useCallback(() => {
    asked.current = true
  }, [])
  const taken = useCallback(() => {
    const was = asked.current
    asked.current = false
    return was
  }, [])
  return { said, say, hush, hushed, asking, taken }
}

export function useTableSay(x: { say: (text: string) => void; hushed: () => boolean; taken: () => boolean; page: number; pages: number; size: number; matched: number; shown: number; picked: number; grow: boolean; noun: string }) {
  const { say, hushed, taken, page, pages, size, matched, shown, picked, grow, noun } = x
  const prev = useRef({ page, shown, picked })
  useEffect(() => {
    const was = prev.current
    prev.current = { page, shown, picked }
    const asked = taken()
    if (hushed()) return
    if (!grow && was.page !== page) {
      const a = page * size + 1
      const z = Math.min(matched, (page + 1) * size)
      say(`Page ${page + 1} of ${pages}, ${a === z ? `row ${a}` : `rows ${a} to ${z}`}`)
    }
    if (grow && asked && shown > was.shown) say(`Loaded ${shown - was.shown} more · ${shown} of ${matched} ${noun}`)
    if (was.picked !== picked) say(picked ? `${picked} selected` : 'Selection cleared')
  }, [say, hushed, taken, page, pages, size, matched, shown, picked, grow, noun])
}
