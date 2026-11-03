import { describe, expect, it } from 'vitest'
import { cellText, groupText, tabsFor, windowed } from '@/features/insight/reports/server/reportTabs'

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

describe('server report words', () => {
  it('prints age buckets, stage codes and dates as words', () => {
    expect(cellText('text', 'under_1_day', 'bucket')).toBe('Under 1 day')
    expect(cellText('text', 'over_7_days', 'bucket')).toBe('Over 7 days')
    expect(cellText('text', 'search_qc', 'stage')).toBe('Search QC')
    expect(cellText('text', 'typing', 'stage')).toBe('Typing')
    expect(cellText('text', 'Uma Sankar', 'name')).toBe('Uma Sankar')
    expect(cellText('text', '2026-08-03', 'day')).toBe('08/03/2026')
  })

  it('names the grouping in plain words', () => {
    expect(groupText('bucket')).toBe('age')
    expect(groupText('staff')).toBe('person')
    expect(groupText('day')).toBe('day')
  })
})

describe('which server reports follow the window', () => {
  it('leaves Aging out, since it counts the orders open now', () => {
    expect(windowed('aging')).toBe(false)
    expect(windowed('turnaround')).toBe(true)
    expect(windowed('sla_breaches')).toBe(true)
  })

  it('uses the company stage names, and leaves person names alone', () => {
    const names = (k: string) => (k === 'search' ? 'Abstracting' : k)
    expect(cellText('text', 'search', 'name', names)).toBe('Abstracting')
    expect(cellText('text', 'search', 'stage', names)).toBe('Abstracting')
    expect(cellText('text', 'pavan', 'name', names)).toBe('pavan')
  })
})
