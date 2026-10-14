import { afterEach, vi } from 'vitest'
import { resetClock } from './clock'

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

vi.mock('@/shared/lib/clock', async (load) => {
  const real = await load<typeof import('@/shared/lib/clock')>()
  const { heldClock } = await import('./clock')
  return { now: (): Date => heldClock() ?? real.now(), wallNow: (): Date => heldClock() ?? real.wallNow() }
})

afterEach(() => {
  resetClock()
  for (const store of stores) store.reset()
})
