import { createStore, useStoreSlice } from './store'

export type Draft<T> = Partial<T>

export const draftChanges = <T extends object>(saved: T, draft: Draft<T>): (keyof T)[] =>
  (Object.keys(draft) as (keyof T)[]).filter((k) => !Object.is(draft[k], saved[k]))

export const withDraft = <T extends object>(saved: T, draft: Draft<T>): T => ({ ...saved, ...draft })

export function commitDraft<T extends object>(
  saved: T,
  draft: Draft<T>,
  write: <K extends keyof T>(key: K, value: T[K]) => string | null,
): { left: Draft<T>; refused: [keyof T, string][]; wrote: number } {
  const left: Draft<T> = {}
  const refused: [keyof T, string][] = []
  for (const k of draftChanges(saved, draft)) {
    const no = write(k, draft[k] as T[typeof k])
    if (!no) continue
    left[k] = draft[k]
    refused.push([k, no])
  }
  return { left, refused, wrote: draftChanges(saved, draft).length - refused.length }
}

export const unsavedLabel = (n: number): string => (n === 1 ? '1 unsaved change' : `${n} unsaved changes`)

const held = createStore<Record<string, number>>({})

export const holdUnsaved = (id: string, count: number): void => held.update((prev) => ({ ...prev, [id]: count }))

export const releaseUnsaved = (id: string): void =>
  held.update((prev) => Object.fromEntries(Object.entries(prev).filter(([key]) => key !== id)))

export const useUnsavedTotal = (): number => useStoreSlice(held, (all) => Object.values(all).reduce((n, c) => n + c, 0))
