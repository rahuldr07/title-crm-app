import { describe, expect, it } from 'vitest'
import { standing } from '@/domain/quality/standing'
import { qcAverage, reasonCounts } from '@/domain/quality/quality'
import type { QcEntry } from '@/data/quality'

const label = (q: number, rated: number, vsPeers: number, ratio: number, team = 4.94) => standing(q, rated, { vsPeers, ratio }, team)[0]

describe('the standing a person is given on Quality and on their profile', () => {
  it('does not call someone slow whose own stages run inside budget, however their peers do', () => {
    expect(label(4.938, 27, -6, 0.78, 4.939)).toBe('Fast and clean')
  })

  it('calls someone slow only when they trail their peers and their own median runs over budget', () => {
    expect(label(4.94, 34, -10, 1.03)).toBe('Careful but slow')
    expect(label(4.94, 34, -10, 0.99)).toBe('Fast and clean')
    expect(label(4.94, 34, -4, 1.2)).toBe('Fast and clean')
  })

  it('treats a gap inside rating noise as holding the quality line', () => {
    expect(label(4.907, 18, 2, 0.84, 4.939)).toBe('Fast and clean')
    expect(label(4.875, 24, -4, 0.83, 4.939)).toBe('Fast and clean')
  })

  it('needs a gap of a tenth of a point that adds up to a whole point across their ratings', () => {
    expect(label(4.7, 20, 0, 0.9)).toBe('Fast, quality below the team')
    expect(label(4.78, 3, 0, 0.9)).toBe('Fast and clean')
    expect(label(4.5, 3, 0, 0.9)).toBe('Fast, quality below the team')
  })

  it('is behind on both only when both hold', () => {
    expect(label(4.6, 30, -12, 1.1)).toBe('Behind on both')
  })
})

describe('averages and reasons read the one score', () => {
  const row = (score: number, note: string | null) => ({ score, note }) as QcEntry
  it('averages the score and counts a reason only below 5', () => {
    expect(qcAverage([row(5, null), row(3, 'Missed a lien')])).toBe(4)
    expect(qcAverage([])).toBeNull()
    expect(reasonCounts([row(3, 'Missed a lien'), row(5, 'Fine'), row(4, 'Missed a lien')])).toEqual([['Missed a lien', 2]])
  })
})
