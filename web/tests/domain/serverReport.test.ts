import { describe, expect, it } from 'vitest'
import { tabsFor, windowed } from '@/features/insight/reports/server/reportTabs'

describe('server report tabs', () => {
  it('shows revenue only with pricing and quality only with quality.view', () => {
    expect(tabsFor(() => false).map((t) => t.kind)).not.toContain('revenue')
    expect(tabsFor(() => false).map((t) => t.kind)).not.toContain('quality')
    const kinds = tabsFor((c) => c === 'pricing').map((t) => t.kind)
    expect(kinds).toContain('revenue')
    expect(kinds).not.toContain('quality')
    expect(tabsFor((c) => c === 'quality.view').map((t) => t.kind)).toContain('quality')
  })
})

describe('which server reports follow the window', () => {
  it('leaves Aging out, since it counts the orders open now', () => {
    expect(windowed('aging')).toBe(false)
    expect(windowed('turnaround')).toBe(true)
    expect(windowed('sla_breaches')).toBe(true)
  })
})
