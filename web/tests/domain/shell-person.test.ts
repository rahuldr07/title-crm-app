import { describe, expect, it } from 'vitest'
import { deskNote, offFloor } from '@/features/configure/people/detail/personDetail'

describe('a person page for someone off the production floor', () => {
  it('treats no department and no target as off the floor, not as a gap', () => {
    expect(offFloor({ dep: [], cap: 0 })).toBe(true)
    expect(offFloor({ dep: [], cap: 12 })).toBe(false)
    expect(offFloor({ dep: ['Search'], cap: 0 })).toBe(false)
  })

  it('says how much of the desk was carried in', () => {
    expect(deskNote({ carried: 5 })).toBe('of today’s still to finish · 5 carried in count toward the target')
    expect(deskNote({ carried: 0 })).toBe('still to finish')
  })
})
