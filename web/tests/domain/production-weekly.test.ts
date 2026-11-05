import { describe, expect, it } from 'vitest'
import type { QcEntry } from '@/data/quality'
import { lostPoints, weeklyAverages } from '@/features/production/my-performance/weekly'

const entry = (d: Date, acc: number, comp: number, fmt: number) => ({ d, acc, comp, fmt }) as unknown as QcEntry

describe('marks lost, week by week', () => {
  it('adds up the marks under 5 on every criterion in the week', () => {
    const to = new Date(2026, 7, 3)
    const rows = [entry(new Date(2026, 7, 3), 5, 4, 5), entry(new Date(2026, 7, 2), 3, 5, 4), entry(new Date(2026, 6, 25), 5, 5, 5)]
    const weeks = weeklyAverages(rows, new Date(2026, 6, 21), to)
    const points = lostPoints(weeks)
    expect(points.at(-1)).toMatchObject({ value: 4, text: '4 marks lost across 2 checks' })
    expect(points.at(-2)).toMatchObject({ value: 0, text: 'nothing lost across 1 check' })
  })
  it('leaves a week with no checks empty rather than zero', () => {
    const weeks = weeklyAverages([], new Date(2026, 6, 27), new Date(2026, 7, 3))
    expect(lostPoints(weeks)[0]?.value).toBeNull()
  })
})
