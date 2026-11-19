import { useState } from 'react'
import { commitDraft, draftChanges, withDraft, type Draft } from '@/shared/lib/draft'

export interface DraftHandle {
  count: number
  fault: string | null
  save: () => boolean | number
  discard: () => void
}

export interface DraftState<T> extends DraftHandle {
  value: T
  bad: keyof T | null
  set: <K extends keyof T>(key: K, value: T[K]) => void
}

export function useDraft<T extends object>(saved: T, write: <K extends keyof T>(key: K, value: T[K]) => string | null, names?: Partial<Record<keyof T, string>>): DraftState<T> {
  const [draft, setDraft] = useState<Draft<T>>({})
  const [fault, setFault] = useState<string | null>(null)
  const [bad, setBad] = useState<keyof T | null>(null)
  return {
    value: withDraft(saved, draft),
    count: draftChanges(saved, draft).length,
    fault,
    bad,
    set: (key, value) => setDraft((d) => ({ ...d, [key]: value })),
    discard: () => {
      setDraft({})
      setFault(null)
      setBad(null)
    },
    save: () => {
      const { left, refused, wrote } = commitDraft(saved, draft, write)
      const said = [...new Set(refused.map(([k, why]) => (names?.[k] ? `${names[k]}: ${why}` : why)))]
      setDraft(left)
      setFault(said.join(' ') || null)
      setBad(refused[0]?.[0] ?? null)
      return refused.length ? wrote : true
    },
  }
}

export function useServerDraft<T extends object>(saved: T, write: (next: T) => Promise<string | null>, onSaved: () => void): Omit<DraftState<T>, 'bad'> & { saving: boolean } {
  const [draft, setDraft] = useState<Draft<T>>({})
  const [fault, setFault] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const value = withDraft(saved, draft)
  const run = async () => {
    setSaving(true)
    const refused = await write(value)
    setSaving(false)
    setFault(refused)
    if (refused) return
    setDraft({})
    onSaved()
  }
  return {
    value,
    count: draftChanges(saved, draft).length,
    fault,
    saving,
    set: (key, v) => setDraft((d) => ({ ...d, [key]: v })),
    discard: () => {
      setDraft({})
      setFault(null)
    },
    save: () => {
      if (!saving) void run()
      return false
    },
  }
}
