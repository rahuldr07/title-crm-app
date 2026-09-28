import { afterEach, vi } from 'vitest'

const stores = vi.hoisted(() => new Set<{ reset(): void }>())

vi.mock('@/shared/lib/store', async (load) => {
  const real = await load<typeof import('@/shared/lib/store')>()
  return {
    ...real,
    createStore: <T>(initial: T) => {
      const store = real.createStore(initial)
      stores.add(store)
      return store
    },
  }
})

afterEach(() => {
  for (const store of stores) store.reset()
})
