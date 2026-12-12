import { isValidElement, type ReactElement } from 'react'
import { describe, expect, it } from 'vitest'
import type { WireGiven } from '@/domain/assignment/giveOut.api'
import { givenTree, showLabel } from '@/features/production/assignment/server/given'

type Row = WireGiven['rows'][number]

const DAY = '2026-12-04'

const row = (over: Partial<Row>): Row => ({
  order_id: 'o1',
  number: 'ORD-00001',
  client_name: 'Harbor Title',
  product_name: 'Full search',
  tier: 'standard',
  due_at: '2026-12-05T12:00:00Z',
  stage: 'search',
  department_id: 'd-search',
  department_name: 'Search',
  department_order: 1,
  person_id: 'sam',
  person_name: 'Sam',
  level_name: null,
  source: 'auto',
  placed_by_name: null,
  placed_at: '2026-12-04T06:30:00Z',
  reason: null,
  trace: [],
  ...over,
})

const data: WireGiven = {
  day: DAY,
  rows: [
    row({}),
    row({ order_id: 'o2', number: 'ORD-00002', tier: 'rush', source: 'given_out', placed_by_name: 'Asha Rao' }),
    row({ order_id: 'o3', number: 'ORD-00003', client_name: 'Keystone', source: 'given_out' }),
    row({ order_id: 'o1', stage: 'typing', department_id: 'd-typing', department_name: 'Typing', department_order: 3, person_id: 'tess', person_name: 'Tess', source: 'manual' }),
  ],
  people: [
    { person_id: 'sam', staff_member_id: 'm-sam', person_name: 'Sam', level_name: null, count: 3, load: 3, target: 2 },
    { person_id: 'tess', staff_member_id: null, person_name: 'Tess', level_name: 'Seniors', count: 1, load: 1, target: null },
  ],
}

const said = (when: unknown): string => {
  if (!isValidElement(when)) throw new Error('when is not an element')
  return String((when as ReactElement<{ children: string }>).props.children)
}

describe('the Given out tree', () => {
  it('counts each filter over the whole day and summarises what is shown', () => {
    const tree = givenTree(data, '', 'all')
    expect(tree.counts).toEqual({ all: 4, rush: 1, over: 1, given: 2 })
    expect(tree.summary).toBe('4 stages · 2 people · 1 rush')
    expect(tree.stages.map((s) => s.key)).toEqual(['o1-search', 'o2-search', 'o3-search', 'o1-typing'])
  })

  it('keeps only rush, over-target or given-out rows when asked', () => {
    expect(givenTree(data, '', 'rush').stages.map((s) => s.number)).toEqual(['ORD-00002'])
    expect(givenTree(data, '', 'over').stages.map((s) => s.personId)).toEqual(['sam', 'sam', 'sam'])
    expect(givenTree(data, '', 'given').stages.map((s) => s.number)).toEqual(['ORD-00002', 'ORD-00003'])
  })

  it('finds by person, order number or client, ignoring case and spaces', () => {
    expect(givenTree(data, ' tess ', 'all').stages.map((s) => s.key)).toEqual(['o1-typing'])
    expect(givenTree(data, 'ord-00003', 'all').summary).toBe('1 stage · 1 person')
    expect(givenTree(data, 'KEYSTONE', 'all').stages.map((s) => s.number)).toEqual(['ORD-00003'])
    expect(givenTree(data, 'nobody', 'all').stages).toEqual([])
  })

  it('says how each stage was placed and by whom', () => {
    const tree = givenTree(data, '', 'all')
    const how = tree.stages.map((s) => said(s.when).split(' ').slice(0, -3).join(' '))
    expect(how).toEqual(['Automatic', 'Given out by Asha Rao', 'Given out', 'By hand'])
  })

  it('names the day on a stage placed on another day', () => {
    const earlier = givenTree({ ...data, rows: [row({ placed_at: '2026-12-02T06:30:00Z' })] }, '', 'all')
    const today = givenTree({ ...data, rows: [row({})] }, '', 'all')
    expect(said(earlier.stages[0]?.when).length).toBeGreaterThan(said(today.stages[0]?.when).length)
  })

  it('never calls someone with no target over it', () => {
    const tree = givenTree(data, '', 'all')
    expect(tree.people.get('tess')).toEqual({ id: 'tess', staffId: null, name: 'Tess', level: 'Seniors', load: 1, target: null })
    expect(givenTree(data, 'tess', 'over').stages).toEqual([])
  })

  it('keys one branch per person per department and feeds the flow only the rows shown', () => {
    const tree = givenTree(data, 'tess', 'all')
    expect(tree.personKeys).toEqual(['p:d-search:sam', 'p:d-typing:tess'])
    expect(tree.flow).toEqual([{ client: 'Harbor Title', dept: 'Typing', personId: 'tess', person: 'Tess' }])
    expect(givenTree(data, '', 'rush').flow).toHaveLength(1)
  })

  it('tells the steps that placed a stage in plain words', () => {
    const trace = [
      { rule: 'department', left: 4, note: '4 in Search' },
      { rule: 'rule:Harbor only', left: 3, note: 'Harbor only - 4 to 3' },
      { rule: 'product', left: 3, note: 'Product coverage - 3 to 3' },
      { rule: 'availability', left: 2, note: 'Availability - 3 to 2' },
      { rule: 'target', left: 2, note: 'Daily target - 2 to 2' },
      { rule: 'emptiest', left: 1, note: 'Most room: 5 of 20 before this' },
    ]
    const [shown] = givenTree({ ...data, rows: [row({ trace })] }, '', 'all').stages
    expect(shown?.steps).toEqual(['Department: Search — 4 people', 'Rule “Harbor only” — 3 left', 'Level covers Full search — 3 left', 'Available on the day — 2 left', 'Under target — 2 left', 'Picked: most room 5 of 20'])
    expect(givenTree(data, '', 'all').stages[0]?.steps).toEqual([])
  })

  it('calls the given-out filter by the day it shows', () => {
    expect(showLabel('given', 'Given out today', '2020-01-01')).toBe('Given out that day')
    expect(showLabel('rush', 'Rush', '2020-01-01')).toBe('Rush')
  })
})
