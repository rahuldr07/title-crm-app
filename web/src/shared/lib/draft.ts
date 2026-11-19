export type Draft<T> = Partial<T>

export const draftChanges = <T extends object>(saved: T, draft: Draft<T>): (keyof T)[] =>
  (Object.keys(draft) as (keyof T)[]).filter((k) => !Object.is(draft[k], saved[k]))

export const withDraft = <T extends object>(saved: T, draft: Draft<T>): T => ({ ...saved, ...draft })

export function commitDraft<T extends object>(
  saved: T,
  draft: Draft<T>,
  write: <K extends keyof T>(key: K, value: T[K]) => string | null,
): { left: Draft<T>; refused: string | null; key: keyof T | null; wrote: number } {
  const left: Draft<T> = {}
  let refused: string | null = null
  let key: keyof T | null = null
  let wrote = 0
  for (const k of draftChanges(saved, draft)) {
    const no = write(k, draft[k] as T[typeof k])
    if (no) left[k] = draft[k]
    else wrote += 1
    if (no && !refused) {
      refused = no
      key = k
    }
  }
  return { left, refused, key, wrote }
}

export const unsavedLabel = (n: number): string => (n === 1 ? '1 unsaved change' : `${n} unsaved changes`)
