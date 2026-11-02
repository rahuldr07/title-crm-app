import { describe, expect, it } from 'vitest'
import { durationOf, normalise, overflow } from '@/shared/lib/toastSpec'

const on = () => {}

describe('toast spec', () => {
  it('turns a string into an ok toast', () => {
    expect(normalise('Saved')).toEqual({ tone: 'ok', title: 'Saved' })
  })
  it('keeps the tone it is given', () => {
    expect(normalise({ tone: 'warn', title: 'x' }).tone).toBe('warn')
  })
  it('times each tone', () => {
    expect(durationOf({ title: 'x' })).toBe(4000)
    expect(durationOf({ tone: 'info', title: 'x' })).toBe(5000)
    expect(durationOf({ tone: 'warn', title: 'x' })).toBe(8000)
    expect(durationOf({ tone: 'mini', title: 'x' })).toBe(2000)
  })
  it('gives Undo ten seconds', () => {
    expect(durationOf({ title: 'x', action: { label: 'Undo', on, undo: true } })).toBe(10000)
  })
  it('keeps failures and long work until closed', () => {
    expect(durationOf({ tone: 'err', title: 'x' })).toBe(Infinity)
    expect(durationOf({ tone: 'loading', title: 'x' })).toBe(Infinity)
  })
})

describe('stack cap', () => {
  const ids = (n: number, err: number[] = []) => Array.from({ length: n }, (_, i) => ({ id: i + 1, err: err.includes(i + 1) }))
  it('keeps the newest six of seven', () => {
    expect(overflow(ids(7), 6)).toEqual([1])
  })
  it('dismisses nothing under the cap', () => {
    expect(overflow(ids(6), 6)).toEqual([])
  })
  it('lets a non-error go before an error', () => {
    expect(overflow(ids(7, [1]), 6)).toEqual([2])
  })
})
