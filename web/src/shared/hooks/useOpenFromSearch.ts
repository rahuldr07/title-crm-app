import { useEffect, useRef } from 'react'

export function useOpenFromSearch<T>(asked: T | undefined, raw: unknown, open: (value: T) => void, clear: () => void): void {
  const opened = useRef<T | null>(null)
  useEffect(() => {
    if (asked === undefined) {
      opened.current = null
      if (raw !== undefined) clear()
      return
    }
    if (opened.current === asked) return
    opened.current = asked
    open(asked)
    clear()
  })
}
