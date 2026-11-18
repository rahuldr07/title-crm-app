import { describe, expect, it } from 'vitest'
import { cellText, clampPage, clampWidth, featuresOf, fitWidth, frozenWidths, leadClass, isGridKey, keepSelected, pageList, rangeIds, toTsv, cardLayout } from '@/shared/lib/tableGrid'
import { dropView, readPrefs, savedViews, saveView } from '@/shared/ui/tablePrefs'

describe('pageList', () => {
  it('lists every page when there are few', () => expect(pageList(0, 5)).toEqual([0, 1, 2, 3, 4]))
  it('gaps both sides in the middle', () => expect(pageList(9, 20)).toEqual([0, 'gap', 8, 9, 10, 'gap', 19]))
  it('gaps one side near the start', () => expect(pageList(1, 20)).toEqual([0, 1, 2, 3, 4, 'gap', 19]))
  it('gaps one side near the end', () => expect(pageList(18, 20)).toEqual([0, 'gap', 15, 16, 17, 18, 19]))
  it('is one page for a single page', () => expect(pageList(0, 1)).toEqual([0]))
  it('keeps five cells on a phone', () => {
    expect(pageList(0, 18, 5)).toEqual([0, 1, 2, 'gap', 17])
    expect(pageList(8, 18, 5)).toEqual([0, 'gap', 8, 'gap', 17])
    expect(pageList(17, 18, 5)).toEqual([0, 'gap', 15, 16, 17])
    expect(pageList(2, 5, 5)).toEqual([0, 1, 2, 3, 4])
  })
})

describe('widths', () => {
  it('holds a width between 64 and 640', () => {
    expect(clampWidth(10)).toBe(64)
    expect(clampWidth(900)).toBe(640)
    expect(clampWidth(120.6)).toBe(121)
  })
  it('fits to the widest cell plus padding', () => expect(fitWidth([80, 140, 96])).toBe(164))
  it('fits an empty column to the minimum', () => expect(fitWidth([])).toBe(64))
})

describe('selection', () => {
  const ids = ['a', 'b', 'c', 'd', 'e']
  it('takes the run between two rows either way', () => {
    expect(rangeIds(ids, 'b', 'd')).toEqual(['b', 'c', 'd'])
    expect(rangeIds(ids, 'd', 'b')).toEqual(['b', 'c', 'd'])
  })
  it('takes only the target when the anchor is gone', () => expect(rangeIds(ids, 'z', 'c')).toEqual(['c']))
  it('drops ticked rows that left the list', () => expect([...keepSelected(new Set(['a', 'x', 'e']), ids)]).toEqual(['a', 'e']))
})

describe('keys', () => {
  const box = {}
  it('acts on the scroll box itself', () => expect(isGridKey({ key: 'ArrowDown', target: box, currentTarget: box })).toBe(true))
  it('leaves keys typed inside a cell alone', () => expect(isGridKey({ key: ' ', target: {}, currentTarget: box })).toBe(false))
  it('ignores other keys', () => expect(isGridKey({ key: 'a', target: box, currentTarget: box })).toBe(false))
})

describe('copy', () => {
  it('reads text, then the sort value, then the sub line', () => {
    expect(cellText({ v: 'Wayne, MI' })).toBe('Wayne, MI')
    expect(cellText({ v: { type: 'span' }, sort: 3.2 })).toBe('3.2')
    expect(cellText({ v: { type: 'span' }, s: 'Typing QC' })).toBe('Typing QC')
    expect(cellText({ v: { type: 'span' } })).toBe('')
    expect(cellText(undefined)).toBe('')
  })
  it('flattens tabs and line breaks', () => expect(cellText({ v: 'a\tb\nc' })).toBe('a b c'))
  it('joins a sheet Excel can paste', () => expect(toTsv(['Order', 'Age'], [['4180119-1', '3.2d']])).toBe('Order\tAge\n4180119-1\t3.2d'))
})

describe('features', () => {
  it('turns everything but selection on by default', () =>
    expect(featuresOf(undefined, true)).toEqual({ select: false, resize: true, menu: true, keys: true, sizes: true }))
  it('lets a screen pick its parts', () =>
    expect(featuresOf({ select: true, resize: false }, true)).toMatchObject({ select: true, resize: false, menu: true }))
  it('offers no page sizes on an unpaged table', () => expect(featuresOf({ sizes: true }, false).sizes).toBe(false))
})

describe('saved table choices', () => {
  it('keeps good widths and a known page size', () => {
    const p = readPrefs({ widths: { t: { Order: 120, Bad: 'x', Tiny: 5 } }, size: 50 })
    expect(p.widths).toEqual({ t: { Order: 120 } })
    expect(p.size).toBe(50)
  })
  it('drops an unknown page size and junk', () => {
    const p = readPrefs({ size: 33, widths: 'no' })
    expect(p.size).toBeUndefined()
    expect(p.widths).toEqual({})
  })
  it('keeps each person’s saved views and drops a malformed one', () => {
    const p = readPrefs({ views: { us: [{ name: 'Late MGR', search: { cl: 'MGR', dw: 'late' } }, { name: 'Bad', search: { cl: 3 } }], hw: 'no' } })
    expect(p.views).toEqual({ us: [{ name: 'Late MGR', search: { cl: 'MGR', dw: 'late' } }] })
  })
  it('saves a view per person, replaces one of the same name and deletes it', () => {
    saveView('us', 'Late MGR', { cl: 'MGR' })
    saveView('us', 'Late MGR', { cl: 'MGR', dw: 'late' })
    saveView('kb', 'Mine', { w: 'me' })
    expect(savedViews('us')).toEqual([{ name: 'Late MGR', search: { cl: 'MGR', dw: 'late' } }])
    dropView('us', 'Late MGR')
    expect(savedViews('us')).toEqual([])
    expect(savedViews('kb')).toHaveLength(1)
    dropView('kb', 'Mine')
  })
  it('starts empty from nothing', () => expect(readPrefs(null)).toEqual({ density: undefined, columns: {}, widths: {}, size: undefined, views: {} }))
})

describe('lead columns', () => {
  it('pins nothing extra on a plain table', () => expect(leadClass(false)).toBeUndefined())
  it('pins past the tick column', () => expect(leadClass(true)).toBe('tf-table--num'))
})

describe('freezing widths', () => {
  it('keeps every other column inside the limits', () =>
    expect(frozenWidths(['a', 'b', 'c'], [40.4, 900, 120.6], 'b')).toEqual({ a: 64, c: 121 }))
})

describe('phone cards', () => {
  it('leads with the first column, shows the next three, and keeps the pinned column for actions', () =>
    expect(cardLayout([{}, {}, {}, {}, {}, { pin: 'end' }])).toEqual({ primary: 0, secondary: [1, 2, 3], actions: 5 }))
  it('follows the columns that name their part', () =>
    expect(cardLayout([{ card: 'hide' }, { card: 'secondary' }, { card: 'primary' }, {}])).toEqual({ primary: 2, secondary: [1], actions: -1 }))
  it('skips hidden columns when it picks the secondary fields', () =>
    expect(cardLayout([{}, { card: 'hide' }, {}, {}], 2)).toEqual({ primary: 0, secondary: [2, 3], actions: -1 }))
})

describe('clampPage', () => {
  it('keeps a page past the end on the last page and a negative one on the first', () => {
    expect(clampPage(998, 45, 20)).toBe(2)
    expect(clampPage(-3, 45, 20)).toBe(0)
    expect(clampPage(1, 45, 20)).toBe(1)
    expect(clampPage(4, 0, 20)).toBe(0)
  })
})
