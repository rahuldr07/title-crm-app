import { describe, expect, it } from 'vitest'
import { durationOf, normalise } from '@/shared/lib/toastSpec'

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
