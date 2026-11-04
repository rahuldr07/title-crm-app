import { useState } from 'react'
import { commitDraft, draftChanges, withDraft, type Draft } from '@/shared/lib/draft'

export interface DraftHandle {
  count: number
  fault: string | null
  save: () => boolean
  discard: () => void
}

export interface DraftState<T> extends DraftHandle {
  value: T
  set: <K extends keyof T>(key: K, value: T[K]) => void
}

export function useDraft<T extends object>(saved: T, write: <K extends keyof T>(key: K, value: T[K]) => string | null): DraftState<T> {
  const [draft, setDraft] = useState<Draft<T>>({})
  const [fault, setFault] = useState<string | null>(null)
  return {
    value: withDraft(saved, draft),
    count: draftChanges(saved, draft).length,
    fault,
    set: (key, value) => setDraft((d) => ({ ...d, [key]: value })),
    discard: () => {
      setDraft({})
      setFault(null)
    },
    save: () => {
      const { left, refused } = commitDraft(saved, draft, write)
      setDraft(left)
      setFault(refused)
      return !refused
    },
  }
}
