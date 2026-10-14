import { describe, expect, it } from 'vitest'
import { createWriteQueue } from '@/shared/lib/writeQueue'

describe('the write queue', () => {
  it('runs writes one at a time, in order, even when an earlier one fails', async () => {
    const queue = createWriteQueue()
    const log: string[] = []
    const slow = (name: string, ms: number, fail = false) =>
      queue.run(async () => {
        log.push(`start ${name}`)
        await new Promise((r) => setTimeout(r, ms))
        log.push(`end ${name}`)
        if (fail) throw new Error(name)
        return name
      })
    const a = slow('a', 20, true)
    const b = slow('b', 1)
    await expect(a).rejects.toThrow('a')
    await expect(b).resolves.toBe('b')
    expect(log).toEqual(['start a', 'end a', 'start b', 'end b'])
  })
})
