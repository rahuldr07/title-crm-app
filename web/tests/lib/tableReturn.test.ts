import { describe, expect, it } from 'vitest'
import { noteBack, returnKey, takeBack, type Back } from '@/shared/ui/tableReturn'

const back = (over: Partial<Back> = {}): Back => ({ key: returnKey('/orders', '?pill=open', 'orders'), page: 0, chunks: 2, sort: [{ id: 'Property', desc: false }], top: 400, win: 0, row: 'a', pos: 30, at: 1000, ...over })

describe('coming back to a table', () => {
  it('keeps the column sort with the place, so the opened row is in the same position', () => {
    noteBack(back())
    expect(takeBack(returnKey('/orders', '?pill=open', 'orders'), 2000)?.sort).toEqual([{ id: 'Property', desc: false }])
  })
  it('gives the place back once', () => {
    noteBack(back())
    const key = returnKey('/orders', '?pill=open', 'orders')
    expect(takeBack(key, 2000)).toBeDefined()
    expect(takeBack(key, 2000)).toBeUndefined()
  })
  it('ignores the peek, so a phone returns to the same key', () => {
    expect(returnKey('/orders', '?pill=open&peek=4192254-2', 'orders')).toBe(returnKey('/orders', '?pill=open', 'orders'))
  })
  it('gives nothing for another list or after ten minutes', () => {
    noteBack(back())
    expect(takeBack(returnKey('/orders', '?pill=delivered', 'orders'), 2000)).toBeUndefined()
    noteBack(back())
    expect(takeBack(returnKey('/orders', '?pill=open', 'orders'), 1000 + 600_001)).toBeUndefined()
  })
})
