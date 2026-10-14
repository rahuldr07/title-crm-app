import { describe, expect, it } from 'vitest'
import { cellText, tabsFor } from '@/features/insight/reports/server/reportTabs'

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

describe('server report cells', () => {
  it('formats each column kind', () => {
    expect(cellText('bps', 9650)).toBe('96.5%')
    expect(cellText('money', '1234.5')).toBe('$1,234.50')
    expect(cellText('count', 12000)).toBe('12,000')
    expect(cellText('text', null)).toBe('—')
  })
})
