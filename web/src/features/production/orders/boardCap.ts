export function capped<T>(items: readonly T[], columnOf: (item: T) => string, cap: number): { shown: T[]; counts: Map<string, number> } {
  const counts = new Map<string, number>()
  const shown = items.filter((item) => {
    const key = columnOf(item)
    const n = (counts.get(key) ?? 0) + 1
    counts.set(key, n)
    return n <= cap
  })
  return { shown, counts }
}
