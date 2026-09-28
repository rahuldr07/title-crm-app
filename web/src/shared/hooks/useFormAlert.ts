import { useCallback, useState } from 'react'

export interface FormAlertState {
  fault: { message: string; n: number } | null
  fail: (message: string) => void
  clear: () => void
}

let refusals = 0

export const refusalCount = (): number => refusals

export function useFormAlert(): FormAlertState {
  const [fault, setFault] = useState<FormAlertState['fault']>(null)
  const fail = useCallback((message: string) => {
    refusals += 1
    setFault((prev) => ({ message, n: (prev?.n ?? 0) + 1 }))
  }, [])
  const clear = useCallback(() => setFault(null), [])
  return { fault, fail, clear }
}
