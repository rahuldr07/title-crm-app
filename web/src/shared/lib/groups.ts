export interface Group<T, K> {
  key: K
  items: T[]
}

export function groupsOf<T, K>(items: readonly T[], keyOf: (item: T) => K): Group<T, K>[] {
  const groups = new Map<K, T[]>()
  for (const item of items) {
    const key = keyOf(item)
    const held = groups.get(key)
    if (held) held.push(item)
    else groups.set(key, [item])
  }
  return [...groups].map(([key, held]) => ({ key, items: held }))
}
