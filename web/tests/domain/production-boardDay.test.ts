import { describe, expect, it } from 'vitest'
import { cardDay } from '@/features/production/orders/orderBoard'

const ref = new Date(2026, 7, 3, 17, 30)

describe('the day a board card says an order is due', () => {
  it('names today, tomorrow and yesterday in words', () => {
    expect(cardDay(new Date(2026, 7, 3, 11, 30), ref)).toBe('Today')
    expect(cardDay(new Date(2026, 7, 4, 9, 0), ref)).toBe('Tomorrow')
    expect(cardDay(new Date(2026, 7, 2, 23, 0), ref)).toBe('Yesterday')
  })
  it('prints any other day as a date', () => {
    expect(cardDay(new Date(2026, 7, 10, 9, 0), ref)).toMatch(/2026/)
  })
})
