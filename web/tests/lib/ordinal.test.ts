import { describe, expect, it } from 'vitest'
import { ordinal } from '@/shared/lib/format'

describe('ordinal', () => {
  it('ends each day the way it is said', () => {
    const said = [1, 2, 3, 4, 10, 11, 12, 13, 21, 22, 23, 30, 31].map(ordinal)
    expect(said).toEqual(['1st', '2nd', '3rd', '4th', '10th', '11th', '12th', '13th', '21st', '22nd', '23rd', '30th', '31st'])
  })
})
