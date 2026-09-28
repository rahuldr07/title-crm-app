import { useCallback, useState } from 'react'

export interface FormAlertState {
  fault: { message: string; n: number } | null
  fail: (message: string) => void
  clear: () => void
}

export function useFormAlert(): FormAlertState {
  const [fault, setFault] = useState<FormAlertState['fault']>(null)
  const fail = useCallback((message: string) => setFault((prev) => ({ message, n: (prev?.n ?? 0) + 1 })), [])
  const clear = useCallback(() => setFault(null), [])
  return { fault, fail, clear }
}
