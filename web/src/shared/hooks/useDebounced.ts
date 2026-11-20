import { useEffect, useState } from 'react'

export function useDebounced<T>(value: T, ms: number): T {
  const [held, setHeld] = useState(value)
  useEffect(() => {
    const wait = setTimeout(() => setHeld(value), ms)
    return () => clearTimeout(wait)
  }, [value, ms])
  return held
}
