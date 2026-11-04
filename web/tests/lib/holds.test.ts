import { describe, expect, it } from 'vitest'
import { createHolds } from '@/shared/lib/holds'

describe('the dialog busy count', () => {
  it('is busy while any hold is out and idle once all are released', () => {
    const seen: boolean[] = []
    const h = createHolds((b) => seen.push(b))
    const a = h.hold()
    const b = h.hold()
    a()
    a()
    expect(h.count()).toBe(1)
    b()
    expect(seen.at(-1)).toBe(false)
  })

  it('ignores a release from before a reset, so the count never goes below zero', () => {
    const seen: boolean[] = []
    const h = createHolds((b) => seen.push(b))
    const stale = h.hold()
    h.reset()
    const fresh = h.hold()
    stale()
    expect(h.count()).toBe(1)
    expect(seen.at(-1)).toBe(true)
    fresh()
    expect(h.count()).toBe(0)
    expect(seen.at(-1)).toBe(false)
  })
})
