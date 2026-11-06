import { describe, expect, it } from 'vitest'
import { createStore } from '@/shared/lib/store'
import { clearDemo, holdPersistence, keepIn, type Place } from '@/shared/lib/persisted'

function place(): Place & { data: Map<string, string>; fire: (key: string | null, newValue: string | null) => void } {
  const data = new Map<string, string>()
  const handlers: ((e: StorageEvent) => void)[] = []
  const storage = {
    get length() {
      return data.size
    },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  }
  return {
    data,
    storage,
    events: { addEventListener: (_: 'storage', fn: (e: StorageEvent) => void) => void handlers.push(fn) },
    fire: (key, newValue) => {
      for (const h of handlers) h({ key, newValue, storageArea: storage } as unknown as StorageEvent)
    },
  }
}

interface Book {
  items: { id: string; at: Date }[]
  tags: Set<string>
  seen: Record<string, Date>
}

const seed = (): Book => ({ items: [{ id: 'a', at: new Date(2026, 7, 3) }], tags: new Set(['x']), seen: {} })

const kept = (p: Place, initial: Book = seed()) => {
  const store = createStore(initial)
  keepIn(store, 'book', initial, p)
  return store
}

describe('the demo save', () => {
  it('starts on the seed when nothing is saved', () => {
    const initial = seed()
    expect(kept(place(), initial).get()).toBe(initial)
  })

  it('brings back a change, with its dates and sets, after a reload', () => {
    const p = place()
    kept(p).update((b) => ({ ...b, items: [...b.items, { id: 'b', at: new Date(2026, 7, 4, 9, 30) }], tags: new Set(['x', 'y']), seen: { k: new Date(2026, 7, 5) } }))
    const back = kept(p).get()
    expect(back.items.map((i) => i.id)).toEqual(['a', 'b'])
    expect(back.items[1]?.at).toEqual(new Date(2026, 7, 4, 9, 30))
    expect(back.tags).toEqual(new Set(['x', 'y']))
    expect(back.seen.k).toBeInstanceOf(Date)
  })

  it('tells a reader that subscribed after the load, so a cache built on it catches up', async () => {
    const p = place()
    kept(p).update((b) => ({ ...b, items: [] }))
    const store = kept(p)
    let told = 0
    store.subscribe(() => told++)
    await Promise.resolve()
    expect(told).toBe(1)
  })

  it('throws away a save made from different seed data', () => {
    const p = place()
    kept(p).update((b) => ({ ...b, items: [] }))
    const changed = { ...seed(), items: [{ id: 'z', at: new Date(2026, 0, 1) }] }
    expect(kept(p, changed).get()).toBe(changed)
  })

  it('throws away a save from another schema version', () => {
    const p = place()
    kept(p).update((b) => ({ ...b, items: [] }))
    const [k, raw] = [...p.data][0] ?? ['', '']
    p.data.set(k, raw.replace(/"v":\d+/, '"v":0'))
    expect(kept(p).get().items).toHaveLength(1)
  })

  it('starts on the seed when the save is not JSON or not the right shape', () => {
    const p = place()
    kept(p).update((b) => ({ ...b, items: [] }))
    const [k, raw] = [...p.data][0] ?? ['', '']
    p.data.set(k, '{not json')
    expect(kept(p).get().items).toHaveLength(1)
    p.data.set(k, raw.replace('"items":[]', '"items":"oops"'))
    expect(kept(p).get().items).toHaveLength(1)
    p.data.set(k, raw.replace('"items":[]', '"items":[7]'))
    expect(kept(p).get().items).toHaveLength(1)
  })

  it('keeps working in memory when storage refuses', () => {
    const p = place()
    p.storage.getItem = () => {
      throw new Error('denied')
    }
    p.storage.setItem = () => {
      throw new Error('quota')
    }
    const store = kept(p)
    store.update((b) => ({ ...b, items: [] }))
    expect(store.get().items).toEqual([])
  })

  it('does not save while held, so server data never lands in the demo save', () => {
    const p = place()
    const store = kept(p)
    holdPersistence(true)
    store.update((b) => ({ ...b, items: [] }))
    holdPersistence(false)
    expect(p.data.size).toBe(0)
  })

  it('skips a state the store says is not its own', () => {
    const p = place()
    const initial = { server: false, n: 1 }
    const store = createStore(initial)
    keepIn(store, 'cov', initial, p, { skip: (s) => s.server })
    store.set({ server: true, n: 2 })
    expect(p.data.size).toBe(0)
  })

  it('follows a change made in another tab, and its reset', () => {
    const p = place()
    const writer = kept(p)
    const reader = kept(p)
    writer.update((b) => ({ ...b, items: [] }))
    const [k, raw] = [...p.data][0] ?? ['', '']
    p.fire(k, raw)
    expect(reader.get().items).toEqual([])
    p.fire(k, null)
    expect(reader.get().items).toHaveLength(1)
    p.fire(null, null)
    expect(reader.get().items).toHaveLength(1)
  })

  it('clears every demo save and nothing else on reset', () => {
    const p = place()
    kept(p).update((b) => ({ ...b, items: [] }))
    p.data.set('titlecrm.tables', '{}')
    clearDemo(p.storage)
    expect([...p.data.keys()]).toEqual(['titlecrm.tables'])
    expect(kept(p).get().items).toHaveLength(1)
  })
})
