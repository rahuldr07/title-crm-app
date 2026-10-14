import { createStore, useStore } from './store'

export interface WriteQueue {
  run: <T>(task: () => Promise<T>) => Promise<T>
  usePending: () => boolean
}

export function createWriteQueue(): WriteQueue {
  const pending = createStore(0)
  let tail: Promise<unknown> = Promise.resolve()
  return {
    run: <T>(task: () => Promise<T>): Promise<T> => {
      pending.update((n) => n + 1)
      const result = tail.then(task, task)
      tail = result.catch(() => undefined)
      return result.finally(() => pending.update((n) => n - 1))
    },
    usePending: () => useStore(pending) > 0,
  }
}
