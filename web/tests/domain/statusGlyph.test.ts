import { describe, expect, it } from 'vitest'
import { STATUS } from '@/data/org'
import { statusGlyph } from '@/domain/orders/statusGlyph'

describe('statusGlyph', () => {
  it('numbers the main stages in workflow order', () => {
    const steps = ['search', 'wip', 'sq', 'typing', 'tqc', 'rts', 'upload'].map((c) => statusGlyph(c, STATUS))
    expect(steps).toEqual([1, 1, 2, 3, 4, 5, 6].map((n) => ({ kind: 'step', n })))
  })
  it('pauses on the exception statuses', () => {
    for (const c of ['docreq', 'hold', 'fee', 'eff', 'clar']) expect(statusGlyph(c, STATUS)).toEqual({ kind: 'pause' })
  })
  it('marks sent and canceled', () => {
    expect(statusGlyph('sent', STATUS)).toEqual({ kind: 'done' })
    expect(statusGlyph('canceled', STATUS)).toEqual({ kind: 'canceled' })
    expect(statusGlyph('canc', STATUS)).toEqual({ kind: 'canceled' })
  })
  it('pauses on a status the company added, and throws on an unknown code', () => {
    expect(statusGlyph('mine', { ...STATUS, mine: ['Mine', '#000000'] })).toEqual({ kind: 'pause' })
    expect(() => statusGlyph('nope', STATUS)).toThrow()
  })
})
