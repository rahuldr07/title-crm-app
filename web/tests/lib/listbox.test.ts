import { describe, expect, it } from 'vitest'
import { filterOpts, needsSearch, step, summarise, type Opt } from '@/shared/lib/listbox'

const opts: Opt<string>[] = [
  { v: 'a', label: 'Cambria, PA', group: 'Pennsylvania', desc: '4 links' },
  { v: 'b', label: 'Boyd, KY', group: 'Kentucky', disabled: 'Closed' },
  { v: 'c', label: 'Luzerne, PA', group: 'Pennsylvania' },
]

describe('filterOpts', () => {
  it('matches on label, group or desc, ignoring case', () => {
    expect(filterOpts(opts, 'cambria').map((o) => o.v)).toEqual(['a'])
    expect(filterOpts(opts, 'PENNSYLVANIA').map((o) => o.v)).toEqual(['a', 'c'])
    expect(filterOpts(opts, '4 LINKS').map((o) => o.v)).toEqual(['a'])
  })
  it('returns everything for an empty query', () => {
    expect(filterOpts(opts, '  ')).toHaveLength(3)
  })
})

describe('step', () => {
  it('skips disabled options', () => {
    expect(step(opts, 0, 1)).toBe(2)
    expect(step(opts, 2, -1)).toBe(0)
  })
  it('wraps around', () => {
    expect(step(opts, 2, 1)).toBe(0)
    expect(step(opts, 0, -1)).toBe(2)
  })
  it('stays put when nothing can be picked', () => {
    expect(step([], 0, 1)).toBe(-1)
  })
})

describe('summarise', () => {
  const clients: Opt<string>[] = [
    { v: 'MGR', label: 'MGR' },
    { v: 'CSS', label: 'CSS' },
    { v: 'TCI', label: 'TCI' },
  ]
  it('names the first and counts the rest', () => {
    expect(summarise(clients, ['MGR', 'CSS', 'TCI'])).toBe('MGR +2')
  })
  it('is empty for nothing and plain for one', () => {
    expect(summarise(clients, [])).toBe('')
    expect(summarise(clients, ['CSS'])).toBe('CSS')
  })
  it('prefers the short name', () => {
    expect(summarise([{ v: 'x', label: 'Cambria, PA', short: 'Cambria' }], ['x'])).toBe('Cambria')
  })
})

describe('needsSearch', () => {
  it('starts past eight options', () => {
    expect(needsSearch(8)).toBe(false)
    expect(needsSearch(9)).toBe(true)
  })
})
