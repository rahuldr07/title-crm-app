import { describe, expect, it } from 'vitest'
import {
  budgetFrom,
  dayLabel,
  holidaysFrom,
  modeFrom,
  pctToShares,
  runFrom,
  sharesToPct,
  splitIdsFrom,
  tierSplitCount,
  toBps,
  toggleWeekday,
} from '@/domain/sla/sla.map'
import type { WireHoliday, WireSettings, WireSplit } from '@/domain/sla/sla.api'
import type { WireProduct } from '@/domain/clients/clients.api'

const shares = { search: 5000, search_qc: 1100, typing: 2500, typing_qc: 1000, rts: 400 }

const settings: WireSettings = {
  clock_mode: 'business_hours',
  business_start: '09:00',
  business_end: '18:00',
  business_weekdays: [1, 2, 3, 4, 5],
  buffer_bps: 1000,
  at_risk_bps: 8000,
  shares,
  zone: 'America/New_York',
}

const product: WireProduct = { id: 'p1', code: '40Y', name: '40 year', active: true }

const split = (over: Partial<WireSplit> = {}): WireSplit => ({
  id: 's1',
  product_id: 'p1',
  tier: null,
  shares: { search: 6200, search_qc: 1000, typing: 1800, typing_qc: 700, rts: 300 },
  ...over,
})

describe('shares', () => {
  it('reads basis points as stage percentages and back', () => {
    const pct = sharesToPct(shares)
    expect(pct).toEqual({ Search: 50, 'Search QC': 11, Typing: 25, 'Typing QC': 10, RTS: 4 })
    expect(pctToShares(pct)).toEqual(shares)
  })

  it('rounds a fractional percentage to whole basis points', () => {
    expect(pctToShares({ Search: 33.333, 'Search QC': 0, Typing: 0, 'Typing QC': 0, RTS: 0 }).search).toBe(3333)
  })
})

describe('budgetFrom', () => {
  it('maps buffer, base and product overrides', () => {
    const b = budgetFrom(settings, [split()], [product])
    expect(b.buffer).toBe(10)
    expect(b.base.Search).toBe(50)
    expect(b.over).toEqual([{ pr: '40Y', shares: { Search: 62, 'Search QC': 10, Typing: 18, 'Typing QC': 7, RTS: 3 } }])
  })

  it('leaves tier splits out of the overrides and counts them', () => {
    const splits = [split(), split({ id: 's2', product_id: null, tier: 'rush' })]
    expect(budgetFrom(settings, splits, [product]).over).toHaveLength(1)
    expect(tierSplitCount(splits)).toBe(1)
    expect(splitIdsFrom(splits, [product])).toEqual({ '40Y': 's1' })
  })
})

describe('clock', () => {
  it('maps the mode both ways', () => {
    expect(runFrom('always')).toBe('247')
    expect(runFrom('business_hours')).toBe('biz')
    expect(modeFrom('247')).toBe('always')
    expect(modeFrom('biz')).toBe('business_hours')
  })

  it('keeps weekdays sorted when one is toggled', () => {
    expect(toggleWeekday([1, 2, 3, 4, 5], 6, true)).toEqual([1, 2, 3, 4, 5, 6])
    expect(toggleWeekday([1, 2, 3, 4, 5], 3, false)).toEqual([1, 2, 4, 5])
  })

  it('converts a percentage to basis points', () => {
    expect(toBps(12.5)).toBe(1250)
  })
})

describe('holidays', () => {
  const all: WireHoliday[] = [
    { id: 'h2', day: '2026-11-26', name: 'Thanksgiving', calendar: 'client' },
    { id: 'h1', day: '2026-10-12', name: 'Columbus Day', calendar: 'client' },
    { id: 'h3', day: '2026-11-08', name: 'Diwali', calendar: 'staff' },
  ]

  it('splits by calendar and sorts by day', () => {
    expect(holidaysFrom(all, 'client').map((h) => h.id)).toEqual(['h1', 'h2'])
    expect(holidaysFrom(all, 'staff').map((h) => h.name)).toEqual(['Diwali'])
  })

  it('writes a day as month, day, year', () => {
    expect(dayLabel('2026-10-12')).toBe('10/12/2026')
  })
})

describe('holiday years', () => {
  it('reads a year back and two ahead, and refuses a date outside them', async () => {
    const { holidayYears, holidayYearRefusal } = await import('@/domain/sla/sla.map')
    expect(holidayYears(2026)).toEqual([2025, 2026, 2027, 2028])
    expect(holidayYearRefusal('2028-07-04', 2026)).toBeNull()
    expect(holidayYearRefusal('2029-01-01', 2026)).toMatch(/2025 to 2028/)
    expect(holidayYearRefusal('2024-12-31', 2026)).toMatch(/2025 to 2028/)
  })
})
