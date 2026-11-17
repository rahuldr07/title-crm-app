import { describe, expect, it } from 'vitest'
import { spanText } from '@/shared/lib/format'

describe('spanText', () => {
  it('prints minutes under an hour and hours with padded minutes above', () => {
    expect(spanText(0)).toBe('0m')
    expect(spanText(25 * 60000 + 59000)).toBe('25m')
    expect(spanText(65 * 60000)).toBe('1h 05m')
    expect(spanText(-5000)).toBe('0m')
  })
})
