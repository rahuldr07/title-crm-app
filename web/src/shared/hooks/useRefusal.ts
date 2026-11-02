import { useState } from 'react'

export function useRefusal(): [string | null, (refused: string | null) => boolean] {
  const [fault, setFault] = useState<string | null>(null)
  return [
    fault,
    (refused) => {
      setFault(refused)
      return !refused
    },
  ]
}
