import { describe, expect, it } from 'vitest'
import { capacityTone, loadTone } from '@/domain/orders/metrics'

describe('one capacity rule for the hourly chart and the people', () => {
  it('is amber from 90% and red only past 100%', () => {
    expect(capacityTone(89).meter).toBe('ok')
    expect(capacityTone(90).meter).toBe('warn')
    expect(capacityTone(100).meter).toBe('warn')
    expect(capacityTone(101).meter).toBe('bad')
  })
  it('reads a person at their target as amber, and red only once past it', () => {
    expect(loadTone(10, 20)).toBeUndefined()
    expect(loadTone(18, 20)).toBe('warn')
    expect(loadTone(20, 20)).toBe('warn')
    expect(loadTone(21, 20)).toBe('bad')
  })
})
